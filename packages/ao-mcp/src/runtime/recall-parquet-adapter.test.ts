import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  RECALL_EXPORT_DIR_ENV,
  RUNTIME_DB_PATH_ENV,
  buildDormantPool,
  buildOriginMatrix,
  evaluateAnomalyCandidates,
  openRecallStore,
  recordHumanBatchDecision,
} from '@ao/core';
import type { RecallMemberRecord, RecallSnapshotMeta } from '@ao/core';
import { createAoRuntimeServer } from './server.js';
import { AO_RECALL_DELIVERY_DIR_ENV } from './recall-delivery.js';
import { createUpstreamReadonlyServer } from '../upstream/server.js';
import {
  AO_DUCKDB_PYTHON_ENV,
  AO_RECALL_SNAPSHOTS_DIR_ENV,
  createParquetRecallAdapter,
  readSnapshotManifest,
  resolveSnapshotsDir,
} from './recall-parquet-adapter.js';
import type { DuckDbQueryRequest } from './recall-parquet-adapter.js';

const NOW = () => new Date('2026-12-16T04:00:00.000Z');

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-parquet-test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function firstText(result: Awaited<ReturnType<Client['callTool']>>): string {
  const block = (result.content as { type: string; text?: string }[])[0];
  return block?.text ?? '';
}

function parseJson(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  return JSON.parse(firstText(result)) as Record<string, unknown>;
}

function writeSnapshotFixture(
  snapshotsDir: string,
  snapshotId: string,
  overrides: {
    readonly coverage_min_month?: string;
    readonly coverage_max_month?: string;
    readonly passed?: boolean;
    readonly reconciliationStatus?: string;
    readonly createParquets?: boolean;
    readonly malformedManifest?: boolean;
  } = {},
): string {
  const snapDir = join(snapshotsDir, snapshotId);
  mkdirSync(snapDir, { recursive: true });
  if (overrides.malformedManifest) {
    writeFileSync(join(snapDir, 'manifest.json'), '{broken json', 'utf8');
  } else {
    writeFileSync(
      join(snapDir, 'manifest.json'),
      JSON.stringify({
        contract_version: '1.1.0',
        coverage_min_month: overrides.coverage_min_month ?? '2024-01',
        coverage_max_month: overrides.coverage_max_month ?? '2026-11',
        snapshot_id: snapshotId,
        quality_result: {
          gate: {
            passed: overrides.passed ?? true,
            baseline_rate: 0.0002,
          },
          first_order: { dated_members: 10, unstable_members: 0 },
          totals: { anomaly_rate: 0.001, dim_rows: 10, fact_rows: 20 },
          reconciliation: {
            status: overrides.reconciliationStatus ?? 'PASS',
          },
        },
      }),
      'utf8',
    );
  }
  if (overrides.createParquets !== false) {
    // 占位 parquet 文件（mock duckDbRunner 用例仅校验文件存在；真 DuckDB 用例会写入真实 Parquet）
    writeFileSync(join(snapDir, 'fact_member_monthly_active.parquet'), 'PAR1', 'utf8');
    writeFileSync(join(snapDir, 'dim_member_profile.parquet'), 'PAR1', 'utf8');
  }
  return snapDir;
}

function hasPythonDuckDb(): boolean {
  try {
    execFileSync(process.env[AO_DUCKDB_PYTHON_ENV] || 'python3', ['-c', 'import duckdb'], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

describe('RecallParquetSnapshotAdapter（R5 / #39：只读 Parquet 适配器与方案 A 护栏）', () => {
  let tempRoot: string;
  let snapshotsDir: string;
  let dbPath: string;
  let exportDir: string;
  let deliveryDir: string;
  let hmacKeyPath: string;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'ao-r5-parquet-'));
    snapshotsDir = join(tempRoot, 'snapshots');
    dbPath = join(tempRoot, 'ao-runtime.sqlite');
    exportDir = join(tempRoot, 'export');
    deliveryDir = join(tempRoot, 'delivery');
    hmacKeyPath = join(tempRoot, 'recall-hmac.key');
    mkdirSync(snapshotsDir, { recursive: true });
    mkdirSync(exportDir, { recursive: true });
    mkdirSync(deliveryDir, { recursive: true });
    writeFileSync(hmacKeyPath, Buffer.alloc(32, 0x55));
  });

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  function runtimeEnv(): Record<string, string> {
    return {
      [RUNTIME_DB_PATH_ENV]: dbPath,
      [RECALL_EXPORT_DIR_ENV]: exportDir,
      [AO_RECALL_DELIVERY_DIR_ENV]: deliveryDir,
      AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
      [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir,
    };
  }

  it('校验路径安全边界、snapshot_id 合法性与损坏/缺失/未质检快照 Fail-Closed', () => {
    expect(() => resolveSnapshotsDir({ [AO_RECALL_SNAPSHOTS_DIR_ENV]: 'relative/dir' })).toThrow(
      /绝对路径/,
    );
    expect(() =>
      resolveSnapshotsDir({ [AO_RECALL_SNAPSHOTS_DIR_ENV]: resolve('.') }),
    ).toThrow(/仓库/);

    // 即使在非 Git 目录（如 WorkBuddy cwd=$HOME / tmp）运行，也不得误杀仓库外路径，仍阻断仓库内路径
    const origCwd = process.cwd();
    const repoDir = resolve('.');
    try {
      process.chdir(tmpdir());
      expect(resolveSnapshotsDir({ [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir })).toBeTruthy();
      expect(() =>
        resolveSnapshotsDir({ [AO_RECALL_SNAPSHOTS_DIR_ENV]: repoDir }),
      ).toThrow(/仓库/);
    } finally {
      process.chdir(origCwd);
    }

    writeSnapshotFixture(snapshotsDir, 'SNAP-REAL-OK');
    writeSnapshotFixture(snapshotsDir, 'SNAP-BAD-GATE', { passed: false });
    writeSnapshotFixture(snapshotsDir, 'SNAP-BAD-REC', { reconciliationStatus: 'FAIL' });
    writeSnapshotFixture(snapshotsDir, 'SNAP-BAD-JSON', { malformedManifest: true });
    writeSnapshotFixture(snapshotsDir, 'SNAP-NO-PARQUET', { createParquets: false });

    expect(() => readSnapshotManifest(snapshotsDir, '../escape')).toThrow(/非法/);
    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-MISSING')).toThrow(/未找到/);
    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-BAD-JSON')).toThrow(/manifest/);
    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-NO-PARQUET')).toThrow(/parquet/);

    const okMeta = readSnapshotManifest(snapshotsDir, 'SNAP-REAL-OK');
    expect(okMeta.snapshot.snapshot_id).toBe('SNAP-REAL-OK');
    expect(okMeta.snapshot.published).toBe(true);
    expect(okMeta.snapshot.quality_passed).toBe(true);

    const badGate = readSnapshotManifest(snapshotsDir, 'SNAP-BAD-GATE');
    expect(badGate.snapshot.quality_passed).toBe(false);

    const badRec = readSnapshotManifest(snapshotsDir, 'SNAP-BAD-REC');
    expect(badRec.snapshot.quality_passed).toBe(false);
  });

  it('上游 dda_get_member_snapshot_meta 支持读取真实快照 manifest 并在坏质量/未知快照时 Fail-Closed', async () => {
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-001', {
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-11',
      passed: true,
    });
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-BAD', {
      passed: false,
    });

    const up = await connect(
      createUpstreamReadonlyServer({
        env: { [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
        includeRecall: true,
      }),
    );

    const metaDefault = await up.callTool({
      name: 'dda_get_member_snapshot_meta',
      arguments: {},
    });
    expect(metaDefault.isError).toBe(false);
    const defaultJson = parseJson(metaDefault);
    expect(defaultJson['snapshot_id']).toBe('SNAP-202611-001');
    expect(defaultJson['source']).toBe('real');
    expect(defaultJson['coverage_min_month']).toBe('2024-01');
    expect(defaultJson['quality_passed']).toBe(true);

    const metaBad = await up.callTool({
      name: 'dda_get_member_snapshot_meta',
      arguments: { snapshot_id: 'SNAP-202611-BAD' },
    });
    expect(metaBad.isError).toBe(false);
    expect(parseJson(metaBad)['quality_passed']).toBe(false);

    const metaMissing = await up.callTool({
      name: 'dda_get_member_snapshot_meta',
      arguments: { snapshot_id: 'SNAP-DOES-NOT-EXIST' },
    });
    expect(metaMissing.isError).toBe(true);
  });

  it('Mock DuckDB Runner：验证 L1 方案 A 阻断、L2 存量/预警/ANOMALY_UNCONFIRMED、L3 导出与 L4 复盘及零 PII（I5）', async () => {
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-001', {
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-11',
    });
    writeSnapshotFixture(snapshotsDir, 'SNAP-202612-001', {
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-12',
    });
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-BAD', {
      passed: false,
    });

    const seenOps: DuckDbQueryRequest[] = [];
    let simulateFirstOrderConflict = false;

    const adapter = createParquetRecallAdapter({
      snapshotsDir,
      runDuckDbQuery: (req) => {
        seenOps.push(req);
        if (req.operation === 'origin_matrix') {
          if (simulateFirstOrderConflict) {
            return {
              rows: [
                {
                  analysis_month: '2026-11',
                  start_month: req.payload['start_mode'] === 'fixed' ? req.payload['start_month'] : '2024-12',
                  conflict_early_active_count: 0,
                  conflict_missing_fo_month_count: 1,
                  total_members: 100,
                  pure_new_count: 40,
                  pre_start_count: 10,
                  pending_count: 0,
                  month_counts: [{ category: '2026-10', count: 50 }],
                },
              ],
            };
          }
          return {
            rows: [
              {
                analysis_month: '2026-11',
                start_month: '2026-03',
                conflict_early_active_count: 0,
                conflict_missing_fo_month_count: 0,
                total_members: 100,
                pure_new_count: 45,
                pre_start_count: 15,
                pending_count: 0,
                month_counts: [
                  { category: '2026-10', count: 30 },
                  { category: '2026-09', count: 10 },
                  { category: '2026-08', count: 0 }, // 校验省略 count=0
                ],
              },
            ],
          };
        }
        if (req.operation === 'dormant_pool') {
          return {
            total_members: 30,
            has_insufficient_coverage: false,
            unconfirmed_anomaly_count: 2,
            pending_review_count: 0,
            tier_counts: { high_freq_active: 5, other_member: 25 },
            pools: [
              { bucket: 'B0', current_pool_count: 10, prior_pool_count: 10, returned_count: 3 },
              { bucket: 'B1', current_pool_count: 5, prior_pool_count: 4, returned_count: 1 },
              { bucket: 'B2', current_pool_count: 8, prior_pool_count: 8, returned_count: 2 },
              { bucket: 'B3', current_pool_count: 5, prior_pool_count: 5, returned_count: 1 },
              { bucket: 'B4', current_pool_count: 2, prior_pool_count: 0, returned_count: 0 },
            ],
            critical_warning_summary: [
              {
                store_code: 'SHOP-REAL-01',
                r_months: 6,
                current_bucket: 'B1',
                next_bucket: 'B2',
                member_count: 2,
              },
            ],
          };
        }
        if (req.operation === 'anomaly_candidates') {
          return {
            total_candidates: 2,
            candidates_by_store: [{ store_code: 'SHOP-REAL-01', count: 2 }],
            status_counts: { candidate: 2, excluded: 0, kept: 0, revoked: 0 },
          };
        }
        if (req.operation === 'fetch_segment_members') {
          const members: RecallMemberRecord[] = [];
          for (let i = 1; i <= 10; i += 1) {
            members.push({
              member_key: `mk_${String(i).padStart(64, 'a')}`,
              active_months: ['2026-02'],
              first_order_date: '2025-01-01',
              latest_store_code: 'SHOP-REAL-01',
              reachable: true,
            });
          }
          return { members };
        }
        if (req.operation === 'review_outcomes') {
          return {
            strata_outcomes: [
              {
                store_code: 'SHOP-REAL-01',
                bucket: 'B2',
                treatment_count: 8,
                control_count: 2,
                treatment_returned: 3,
                control_returned: 0,
                historical_p0: 0.1,
              },
            ],
          };
        }
        throw new Error(`Unexpected op: ${String(req.operation)}`);
      },
    });

    const rt = createAoRuntimeServer({
      env: runtimeEnv(),
      includeRecall: true,
      recallAdapter: adapter,
      now: NOW,
    });
    const client = await connect(rt.server);

    // 1. 坏质量快照 -> UPSTREAM_QUALITY_BLOCKED
    const badQuality = await client.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: { snapshot_id: 'SNAP-202611-BAD', stat_month: '2026-11' },
    });
    expect(badQuality.isError).toBe(true);
    expect(firstText(badQuality)).toContain('UPSTREAM_QUALITY_BLOCKED');

    // 2. 方案 A：首单护栏真实命中 -> FIRST_ORDER_CONFLICT_BLOCKED，且不泄露 mk_
    simulateFirstOrderConflict = true;
    const conflict = await client.callTool({
      name: 'ao_recall_origin_matrix',
      arguments: {
        snapshot_id: 'SNAP-202611-001',
        start_mode: 'fixed',
        start_month: '2024-01',
        analysis_months: ['2026-11'],
      },
    });
    expect(conflict.isError).toBe(true);
    expect(firstText(conflict)).toContain('FIRST_ORDER_CONFLICT_BLOCKED');
    expect(firstText(conflict)).not.toMatch(/mk_[0-9a-f]{64}/i);

    // 3. 干净窗口 L1 -> 省略 count=0，零 member_key
    simulateFirstOrderConflict = false;
    const origin = await client.callTool({
      name: 'ao_recall_origin_matrix',
      arguments: {
        snapshot_id: 'SNAP-202611-001',
        start_mode: 'fixed',
        start_month: '2026-03',
        analysis_months: ['2026-11'],
      },
    });
    expect(origin.isError, firstText(origin)).toBe(false);
    const originData = parseJson(origin)['data'] as {
      rows: { sources: { category: string; count: number }[]; total_members: number }[];
    };
    expect(originData.rows[0]!.total_members).toBe(100);
    expect(originData.rows[0]!.sources.every((s) => s.count > 0)).toBe(true);

    // 4. L2 存量池 & exclude_unconfirmed_candidates -> ANOMALY_UNCONFIRMED
    const pool = await client.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: { snapshot_id: 'SNAP-202611-001', stat_month: '2026-11' },
    });
    expect(pool.isError).toBe(false);
    expect((parseJson(pool)['data'] as { pending_review_count: number }).pending_review_count).toBe(0);
    const poolBlocked = await client.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: {
        snapshot_id: 'SNAP-202611-001',
        stat_month: '2026-11',
        exclude_unconfirmed_candidates: true,
      },
    });
    expect(poolBlocked.isError).toBe(true);
    expect(firstText(poolBlocked)).toContain('ANOMALY_UNCONFIRMED');

    // 5. Anomaly list（零 member_key）
    const anomaly = await client.callTool({
      name: 'ao_recall_anomaly_review',
      arguments: { action: 'list', snapshot_id: 'SNAP-202611-001', stat_month: '2026-11' },
    });
    expect(anomaly.isError).toBe(false);
    expect(firstText(anomaly)).not.toMatch(/mk_[0-9a-f]{64}/i);

    // 6. L3 preview -> issue -> 人工签核 -> export -> L4 review
    const segments = [{ store_code: 'SHOP-REAL-01', bucket: 'B2', activity_tier: 'all' }];
    const prev = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-202611-001',
        stat_month: '2026-11',
        seed: 'r5-mock-seed',
        holdout_ratio: 0.2,
        segments,
      },
    });
    expect(prev.isError, firstText(prev)).toBe(false);
    const prevData = parseJson(prev)['data'] as { run_id: string; gate_token: string };

    const issued = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: prevData.run_id,
        gate_token: prevData.gate_token,
        snapshot_id: 'SNAP-202611-001',
        stat_month: '2026-11',
        seed: 'r5-mock-seed',
        holdout_ratio: 0.2,
        segments,
      },
    });
    expect(issued.isError, firstText(issued)).toBe(false);
    const issuedData = parseJson(issued)['data'] as {
      batch_id: string;
      approval_ticket: string;
      summary_digest: string;
    };

    const store = openRecallStore(dbPath);
    recordHumanBatchDecision(
      {
        approval_ticket: issuedData.approval_ticket,
        decision: 'approved',
        approver_id: 'local-user-01',
        expected_summary_digest: issuedData.summary_digest,
      },
      { store, now: NOW },
    );
    store.close();

    const exp = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'export',
        run_id: prevData.run_id,
        gate_token: prevData.gate_token,
        batch_id: issuedData.batch_id,
      },
    });
    expect(exp.isError, firstText(exp)).toBe(false);
    const expData = parseJson(exp)['data'] as {
      export_files: { path: string }[];
      delivery_pack: { manifest_path: string };
    };
    const exportReq = JSON.parse(readFileSync(expData.export_files[0]!.path, 'utf8')) as {
      schema_version: string;
      member_keys: string[];
    };
    expect(exportReq.schema_version).toBe('recall-restore-request/1');
    expect(exportReq.member_keys.length).toBe(8);
    expect(existsSync(expData.delivery_pack.manifest_path)).toBe(true);

    const revEarly = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        batch_id: issuedData.batch_id,
        review_snapshot_id: 'SNAP-202611-001',
      },
    });
    expect(revEarly.isError).toBe(true);
    expect(firstText(revEarly)).toContain('REVIEW_SNAPSHOT_NOT_READY');

    const rev = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        batch_id: issuedData.batch_id,
        review_snapshot_id: 'SNAP-202612-001',
        include_delivery_pack: true,
      },
    });
    expect(rev.isError, firstText(rev)).toBe(false);
    expect((parseJson(rev)['data'] as { locked: boolean }).locked).toBe(true);
    expect(seenOps.map((o) => o.operation)).toContain('review_outcomes');

    await rt.close();
  });

  const maybeDuckDbIt = hasPythonDuckDb() ? it : it.skip;
  maybeDuckDbIt(
    '真 DuckDB 引擎合成 Parquet 对照：与 @ao/core 内存内核 100% 零差异并命中首单/缺列毒丸',
    () => {
      const pyBin = process.env[AO_DUCKDB_PYTHON_ENV] || 'python3';
      const cleanId = 'SNAP-PARQUET-CLEAN-2026-11';
      const reviewId = 'SNAP-PARQUET-REVIEW-2026-12';
      const conflictId = 'SNAP-PARQUET-FO-CONFLICT';
      const badColId = 'SNAP-PARQUET-BAD-SCHEMA';
      const histMixId = 'SNAP-PARQUET-HIST-MIX';
      writeSnapshotFixture(snapshotsDir, cleanId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-11',
      });
      writeSnapshotFixture(snapshotsDir, reviewId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-12',
      });
      writeSnapshotFixture(snapshotsDir, conflictId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-11',
      });
      writeSnapshotFixture(snapshotsDir, badColId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-11',
      });
      writeSnapshotFixture(snapshotsDir, histMixId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-11',
      });

      const cleanMembers: RecallMemberRecord[] = [
        {
          member_key: 'mk_' + '1'.repeat(64),
          active_months: ['2026-09', '2026-11'],
          first_order_date: '2026-09-15',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + '2'.repeat(64),
          active_months: ['2026-11'],
          first_order_date: '2026-11-02',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + '3'.repeat(64),
          active_months: ['2026-11'],
          first_order_date: '2022-05-01',
          latest_store_code: 'SHOP-PQ-02',
          reachable: true,
        },
        {
          member_key: 'mk_' + '4'.repeat(64),
          active_months: ['2026-03'],
          first_order_date: '2024-01-01',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + '5'.repeat(64),
          active_months: ['2026-05'],
          first_order_date: '2025-01-01',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + '6'.repeat(64),
          active_months: [
            '2025-12',
            '2026-01',
            '2026-02',
            '2026-03',
            '2026-04',
            '2026-05',
            '2026-06',
            '2026-07',
            '2026-08',
            '2026-09',
            '2026-11',
          ],
          first_order_date: '2025-01-01',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
      ];

      // 写合成 Parquet 到临时目录
      const genScript = `
import json, sys, duckdb
req = json.loads(sys.stdin.read())
con = duckdb.connect()
def write_snap(snap_dir, members, bad_schema=False):
    con.execute("CREATE OR REPLACE TABLE dim (member_key VARCHAR, first_order_date DATE, latest_service_store_code VARCHAR)")
    con.execute("CREATE OR REPLACE TABLE fact (member_key VARCHAR, stat_month VARCHAR, service_store_code VARCHAR)")
    for m in members:
        con.execute("INSERT INTO dim VALUES (?, CAST(? AS DATE), ?)", [m["member_key"], m["first_order_date"], m["latest_store_code"]])
        for ym in m["active_months"]:
            con.execute("INSERT INTO fact VALUES (?, ?, ?)", [m["member_key"], ym, m["latest_store_code"]])
    con.execute(f"COPY dim TO '{snap_dir}/dim_member_profile.parquet' (FORMAT PARQUET)")
    if bad_schema:
        con.execute(f"COPY (SELECT member_key FROM fact) TO '{snap_dir}/fact_member_monthly_active.parquet' (FORMAT PARQUET)")
    else:
        con.execute(f"COPY fact TO '{snap_dir}/fact_member_monthly_active.parquet' (FORMAT PARQUET)")

write_snap(req["clean_dir"], req["clean_members"])
review_members = []
for idx_m, m in enumerate(req["clean_members"]):
    copy_m = dict(m)
    copy_m["active_months"] = list(m["active_months"])
    # mk_4（实验组）和 mk_5（对照组）在观察月 2026-12 到他店复购，验证跨店复购不丢失归因
    if copy_m["member_key"] in ("mk_" + "4" * 64, "mk_" + "5" * 64):
        copy_m["active_months"].append("2026-12")
        copy_m["latest_store_code"] = "SHOP-PQ-99"
    review_members.append(copy_m)
write_snap(req["review_dir"], review_members)
conflict_members = list(req["clean_members"]) + [{
    "member_key": "mk_" + "9"*64,
    "active_months": ["2026-11"],
    "first_order_date": "2026-02-10",
    "latest_store_code": "SHOP-PQ-01"
}]
write_snap(req["conflict_dir"], conflict_members)
write_snap(req["hist_mix_dir"], req["hist_members"])
write_snap(req["bad_col_dir"], req["clean_members"], bad_schema=True)
`;
      const histMembers: RecallMemberRecord[] = [
        {
          member_key: 'mk_' + 'a'.repeat(64),
          active_months: ['2026-10'],
          first_order_date: '2026-10-01',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + 'b'.repeat(64),
          active_months: ['2026-11'],
          first_order_date: '2026-11-05',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + 'c'.repeat(64),
          active_months: ['2026-09', '2026-11'],
          first_order_date: '2026-11-05',
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
        {
          member_key: 'mk_' + 'd'.repeat(64),
          active_months: [],
          first_order_date: null,
          latest_store_code: 'SHOP-PQ-01',
          reachable: true,
        },
      ];
      execFileSync(pyBin, ['-c', genScript], {
        input: JSON.stringify({
          clean_dir: join(snapshotsDir, cleanId),
          review_dir: join(snapshotsDir, reviewId),
          conflict_dir: join(snapshotsDir, conflictId),
          hist_mix_dir: join(snapshotsDir, histMixId),
          bad_col_dir: join(snapshotsDir, badColId),
          clean_members: cleanMembers,
          hist_members: histMembers,
        }),
        encoding: 'utf8',
      });

      const adapter = createParquetRecallAdapter({ snapshotsDir, pythonBin: pyBin });
      const cleanSnap: RecallSnapshotMeta = {
        snapshot_id: cleanId,
        published: true,
        quality_passed: true,
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-11',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        dda_contract_version: '1.1.0',
      };

      // 与 @ao/core 内存内核 1:1 比对 L1
      const memL1 = buildOriginMatrix(
        {
          snapshot: cleanSnap,
          start_mode: 'fixed',
          start_month: '2026-08',
          analysis_months: ['2026-10', '2026-11'],
          members: cleanMembers,
        },
        {
          traceability: {
            dda_contract_version: '1.1.0',
            dda_snapshot_id: cleanId,
            doa_contract_version: '0.2.0-draft',
            ao_rule_version: '1.0.0',
            external_model_version: 'N/A',
          },
          now: NOW,
        },
      );
      expect(memL1.ok).toBe(true);
      if (!memL1.ok) throw new Error('expected memL1 ok');
      const pqL1 = adapter.queryOriginMatrix({
        snapshotId: cleanId,
        startMode: 'fixed',
        startMonth: '2026-08',
        analysisMonths: ['2026-10', '2026-11'],
        excludedMemberKeys: [],
      });
      expect(pqL1.rows.map((r) => ({ ...r, assignments: undefined }))).toEqual(
        memL1.data.rows.map((r) => ({
          analysis_month: r.analysis_month,
          start_month: r.start_month,
          matrix_status: r.matrix_status,
          total_members: r.total_members,
          identity_check: r.identity_check,
          sources: r.sources,
          pending_count: r.assignments.filter((a) => a.origin_type === 'pending_verification').length,
          reserved_month_cells: r.reserved_month_cells,
          assignments: undefined,
        })),
      );

      // 与 @ao/core 内存内核 1:1 比对 L2 + 异常候选
      const store = openRecallStore(dbPath);
      const memL2 = buildDormantPool(
        { snapshot: cleanSnap, stat_month: '2026-11', members: cleanMembers },
        {
          traceability: {
            dda_contract_version: '1.1.0',
            dda_snapshot_id: cleanId,
            doa_contract_version: '0.2.0-draft',
            ao_rule_version: '1.0.0',
            external_model_version: 'N/A',
          },
          store,
          now: NOW,
        },
      );
      expect(memL2.ok).toBe(true);
      if (!memL2.ok) throw new Error('expected memL2 ok');
      const pqL2 = adapter.queryDormantPool({
        snapshotId: cleanId,
        statMonth: '2026-11',
        excludedMemberKeys: [],
        anomalyThreshold: 11,
        confirmedOrExcludedAnomalyKeys: [],
      });
      expect(pqL2.pools).toEqual(memL2.data.pools);
      expect(pqL2.total_members).toBe(memL2.data.assignments.length);
      expect(pqL2.pending_review_count).toBe(memL2.data.pending_review_count);
      expect(
        pqL2.pools.reduce((acc, p) => acc + p.current_pool_count, 0) + pqL2.pending_review_count,
      ).toBe(pqL2.total_members);

      // Bugfix #52：历史月 stat_month='2026-10' 查询（cleanSnap max='2026-11'），验证排除 2026-11 未来新客并与内存内核 1:1 零差异
      const memL2Hist = buildDormantPool(
        { snapshot: cleanSnap, stat_month: '2026-10', members: cleanMembers },
        {
          traceability: {
            dda_contract_version: '1.1.0',
            dda_snapshot_id: cleanId,
            doa_contract_version: '0.2.0-draft',
            ao_rule_version: '1.0.0',
            external_model_version: 'N/A',
          },
          store,
          now: NOW,
        },
      );
      expect(memL2Hist.ok).toBe(true);
      if (!memL2Hist.ok) throw new Error('expected memL2Hist ok');
      const pqL2Hist = adapter.queryDormantPool({
        snapshotId: cleanId,
        statMonth: '2026-10',
        excludedMemberKeys: [],
        anomalyThreshold: 11,
        confirmedOrExcludedAnomalyKeys: [],
      });
      expect(pqL2Hist.pools).toEqual(memL2Hist.data.pools);
      expect(pqL2Hist.total_members).toBe(memL2Hist.data.assignments.length);
      expect(pqL2Hist.pending_review_count).toBe(memL2Hist.data.pending_review_count);
      expect(pqL2Hist.data_readiness).toBe(memL2Hist.data.data_readiness);
      expect(
        pqL2Hist.pools.reduce((acc, p) => acc + p.current_pool_count, 0) + pqL2Hist.pending_review_count,
      ).toBe(pqL2Hist.total_members);

      // Bugfix #52 混合边界真 DuckDB 对照：未来新客排除 + 早于首单冲突保留 + 首单缺失待核（pending_review_count=1）
      const histMixSnap: RecallSnapshotMeta = {
        ...cleanSnap,
        snapshot_id: histMixId,
      };
      const memMix = buildDormantPool(
        { snapshot: histMixSnap, stat_month: '2026-10', members: histMembers },
        {
          traceability: {
            dda_contract_version: '1.1.0',
            dda_snapshot_id: histMixId,
            doa_contract_version: '0.2.0-draft',
            ao_rule_version: '1.0.0',
            external_model_version: 'N/A',
          },
          store,
          now: NOW,
        },
      );
      expect(memMix.ok).toBe(true);
      if (!memMix.ok) throw new Error('expected memMix ok');
      const pqMix = adapter.queryDormantPool({
        snapshotId: histMixId,
        statMonth: '2026-10',
        excludedMemberKeys: [],
        anomalyThreshold: 11,
        confirmedOrExcludedAnomalyKeys: [],
      });
      expect(pqMix.total_members).toBe(3);
      expect(pqMix.pending_review_count).toBe(1);
      expect(pqMix.data_readiness).toBe('degraded');
      expect(pqMix.pools).toEqual(memMix.data.pools);
      expect(pqMix.total_members).toBe(memMix.data.assignments.length);
      expect(pqMix.pending_review_count).toBe(memMix.data.pending_review_count);
      expect(pqMix.data_readiness).toBe(memMix.data.data_readiness);
      expect(
        pqMix.pools.reduce((acc, p) => acc + p.current_pool_count, 0) + pqMix.pending_review_count,
      ).toBe(pqMix.total_members);

      const memAnom = evaluateAnomalyCandidates(
        { stat_month: '2026-11', members: cleanMembers },
        { store },
      );
      const pqAnom = adapter.queryAnomalyCandidates({
        snapshotId: cleanId,
        statMonth: '2026-11',
        anomalyThreshold: 11,
      });
      expect(pqAnom.total_candidates).toBe(memAnom.candidates.length);

      // P1-2：按门店过滤时，若全局仍存在未确认高频异常候选，excludeUnconfirmedCandidates 仍必须阻断 ANOMALY_UNCONFIRMED
      expect(() =>
        adapter.queryDormantPool({
          snapshotId: cleanId,
          statMonth: '2026-11',
          storeCodes: ['SHOP-PQ-02'],
          excludeUnconfirmedCandidates: true,
          excludedMemberKeys: [],
          anomalyThreshold: 11,
          confirmedOrExcludedAnomalyKeys: [],
        }),
      ).toThrow(/ANOMALY_UNCONFIRMED|异常候选/);

      // P0 / P1-1：真 DuckDB 实测 L4 review_outcomes（零 ? 绑定错位 + 跨店复购归回原签发门店分层 + historical_p0）
      const outcomes = adapter.queryReviewStrataOutcomes({
        reviewSnapshotId: reviewId,
        issueSnapshotId: cleanId,
        statMonth: '2026-11',
        observationMonth: '2026-12',
        strata: [
          {
            store_code: 'SHOP-PQ-01',
            bucket: 'B2',
            eligible_count: 1,
            treatment_count: 1,
            control_count: 0,
            no_lift: true,
          },
          {
            store_code: 'SHOP-PQ-01',
            bucket: 'B1',
            eligible_count: 1,
            treatment_count: 0,
            control_count: 1,
            no_lift: true,
          },
        ],
        treatmentMemberKeys: ['mk_' + '4'.repeat(64)],
        controlMemberKeys: ['mk_' + '5'.repeat(64)],
        treatmentByStore: { 'SHOP-PQ-01': ['mk_' + '4'.repeat(64)] },
      });
      expect(outcomes).toHaveLength(2);
      expect(outcomes[0]).toMatchObject({
        store_code: 'SHOP-PQ-01',
        bucket: 'B2',
        treatment_count: 1,
        control_count: 0,
        treatment_returned: 1,
        control_returned: 0,
      });
      expect(outcomes[1]).toMatchObject({
        store_code: 'SHOP-PQ-01',
        bucket: 'B1',
        treatment_count: 0,
        control_count: 1,
        treatment_returned: 0,
        control_returned: 1,
      });
      expect(outcomes[0]!.historical_p0).toBeGreaterThan(0);
      expect(outcomes[0]!.historical_p0).toBeLessThan(0.95);
      store.close();

      // 方案 A 首单冲突毒丸（2026-02 首单但缺 2026-02 活跃行）-> FIRST_ORDER_CONFLICT_BLOCKED
      expect(() =>
        adapter.queryOriginMatrix({
          snapshotId: conflictId,
          startMode: 'fixed',
          startMonth: '2026-01',
          analysisMonths: ['2026-11'],
          excludedMemberKeys: [],
        }),
      ).toThrow(/FIRST_ORDER_CONFLICT_BLOCKED|首单/);

      // 缺列损坏 Parquet 毒丸 -> Fail-Closed
      expect(() =>
        adapter.queryOriginMatrix({
          snapshotId: badColId,
          startMode: 'fixed',
          startMonth: '2026-08',
          analysisMonths: ['2026-11'],
          excludedMemberKeys: [],
        }),
      ).toThrow();
    },
  );
});
