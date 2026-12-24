import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as monthly from '../upstream/recall-monthly.js';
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

const fixtures = { AO_RECALL_SYNTHETIC_FIXTURES: '1' };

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
        synthetic: true,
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

    expect(() => readSnapshotManifest(snapshotsDir, 'SNAP-REAL-OK')).toThrow();
    const okMeta = readSnapshotManifest(snapshotsDir, 'SNAP-REAL-OK', fixtures);
    expect(okMeta.snapshot.snapshot_id).toBe('SNAP-REAL-OK');
    expect(okMeta.snapshot.published).toBe(true);
    expect(okMeta.snapshot.quality_passed).toBe(true);

    const badGate = readSnapshotManifest(snapshotsDir, 'SNAP-BAD-GATE', fixtures);
    expect(badGate.snapshot.quality_passed).toBe(false);

    const badRec = readSnapshotManifest(snapshotsDir, 'SNAP-BAD-REC', fixtures);
    expect(badRec.snapshot.quality_passed).toBe(false);
  });

  it('拒绝错包、无身份、撤回和订单伪装，默认选择不回退无效目录', () => {
    const id = 'SNAP-INVALID';
    const file = join(writeSnapshotFixture(snapshotsDir, id), 'manifest.json');
    const base = JSON.parse(readFileSync(file, 'utf8'));
    for (const delta of [
      { snapshot_id: 'OTHER' }, { snapshot_id: undefined }, { contract_version: undefined },
      { snapshot_kind: 'member_order_fact' }, { published: false }, { status: 'withdrawn' },
      { revoked: true }, { synthetic: false }, { contract_version: '9.9.9' },
    ]) {
      writeFileSync(file, JSON.stringify({ ...base, ...delta }));
      expect(() => readSnapshotManifest(snapshotsDir, id, fixtures), JSON.stringify(delta)).toThrow();
    }
    const adapter = createParquetRecallAdapter({ env: fixtures, snapshotsDir });
    expect(adapter.resolveLatestSnapshotId()).toBeNull();
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-003');
    expect(adapter.resolveLatestSnapshotId()).toBeNull();
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-001');
    writeSnapshotFixture(snapshotsDir, 'SNAP-202611-002');
    expect(adapter.resolveLatestSnapshotId()).toBeNull();
  });

  it('003 精确、大小写与空白标识均在读取文件内容前按标识拒绝（含目录存在但 manifest 损坏）', () => {
    const brokenRoot = join(tempRoot, 'broken-003-snapshots');
    const broken003 = join(brokenRoot, 'SNAP-202611-003');
    mkdirSync(broken003, { recursive: true });
    writeFileSync(join(broken003, 'manifest.json'), '{broken-json');
    for (const variant of ['SNAP-202611-003', 'snap-202611-003', ' SNAP-202611-003 ', 'snap-202611-003 ']) {
      expect(() => readSnapshotManifest(brokenRoot, variant, fixtures), variant).toThrow(/按标识拒绝/);
      expect(() => readSnapshotManifest(join(snapshotsDir, 'no-such-dir'), variant, fixtures), variant).toThrow(
        /按标识拒绝/,
      );
    }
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
        env: { ...fixtures, [AO_RECALL_SNAPSHOTS_DIR_ENV]: snapshotsDir },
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
    expect(defaultJson['source']).toBe('synthetic');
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
      env: fixtures, snapshotsDir,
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

  it('身份断档仅在资格画像通过时生效，环境开关与缺少月度凭据无效', () => {
    expect(monthly.identityGapFor({}, undefined)).toBeUndefined();
    expect(monthly.identityGapFor({ AO_IDENTITY_GAP: 'true' }, undefined)).toBeUndefined();
    expect(() => monthly.loadMonthlyProfile({})).toThrow();
    const fake = {
      receipt: { status: 'adopted', daily_use: false, business_writes: false },
      allowedTools: monthly.MONTHLY_READ_TOOLS,
    } as unknown as monthly.MonthlyProfile;
    expect(monthly.monthlyAllowsTool(fake, 'ao_recall_origin_matrix')).toBe(false);
  });

  it('适配器直接拒绝显式空 store_codes（来源/沉睡池/异常），不执行查询', () => {
    const id = 'SNAP-EMPTY-STORE';
    writeSnapshotFixture(snapshotsDir, id);
    const runner = vi.fn(() => {
      throw new Error('不应执行查询');
    });
    const adapter = createParquetRecallAdapter({ snapshotsDir, env: fixtures, runDuckDbQuery: runner });
    expect(() => adapter.queryOriginMatrix({
      snapshotId: id, startMode: 'fixed', startMonth: '2024-01', analysisMonths: ['2026-11'], storeCodes: [], excludedMemberKeys: [],
    })).toThrow(expect.objectContaining({ code: 'RECALL_INPUT_INVALID' }));
    expect(() => adapter.queryDormantPool({
      snapshotId: id, statMonth: '2026-11', storeCodes: [], excludedMemberKeys: [], anomalyThreshold: 11, confirmedOrExcludedAnomalyKeys: [],
    })).toThrow(expect.objectContaining({ code: 'RECALL_INPUT_INVALID' }));
    expect(() => adapter.queryAnomalyCandidates({
      snapshotId: id, statMonth: '2026-11', storeCodes: [], anomalyThreshold: 11,
    })).toThrow(expect.objectContaining({ code: 'RECALL_INPUT_INVALID' }));
    expect(runner).not.toHaveBeenCalled();
  });

  it('异常候选拒绝越界统计月与不足 12 个月观察窗口（专用覆盖检查）', () => {
    const id = 'SNAP-ANOM-COV';
    writeSnapshotFixture(snapshotsDir, id, { coverage_min_month: '2024-01', coverage_max_month: '2026-11' });
    const runner = vi.fn(() => ({
      total_candidates: 0, candidates_by_store: [], status_counts: { candidate: 0, excluded: 0, kept: 0, revoked: 0 },
    }));
    const adapter = createParquetRecallAdapter({ snapshotsDir, env: fixtures, runDuckDbQuery: runner });
    for (const statMonth of ['2023-12', '2026-12', '2024-06']) {
      expect(() => adapter.queryAnomalyCandidates({ snapshotId: id, statMonth, anomalyThreshold: 11 }), statMonth)
        .toThrow(expect.objectContaining({ code: 'COVERAGE_INSUFFICIENT' }));
    }
    expect(runner).not.toHaveBeenCalled();
    expect(adapter.queryAnomalyCandidates({ snapshotId: id, statMonth: '2024-12', anomalyThreshold: 11 }).stat_month).toBe('2024-12');
    expect(runner).toHaveBeenCalledTimes(1);
  });

  maybeDuckDbIt('身份断档只接受精确组合，保留活跃分母、历史归属和独立待核', () => {
    const id = 'SNAP-GAP-SYN';
    const dir = writeSnapshotFixture(snapshotsDir, id, { createParquets: false });
    const py = process.env[AO_DUCKDB_PYTHON_ENV] || 'python3';
    execFileSync(py, ['-c', `
import sys, duckdb
con = duckdb.connect()
con.execute("create table d as select 'X' || i as member_key, date '2026-07-01' as first_order_date, 'S' as latest_service_store_code from range(20001) t(i)")
con.execute("insert into d values ('Return', '2025-02-01','S'),('Pending','2025-03-01','S'),('Early','2026-10-01','S')")
con.execute("create table f as select member_key,'2026-07' as stat_month from d where member_key like 'X%'")
con.execute("insert into f values ('Return','2026-06'),('Return','2026-07'),('Pending','2026-07'),('Early','2026-08')")
con.table("d").write_parquet(sys.argv[1])
con.table("f").write_parquet(sys.argv[2])
`, join(dir, 'dim_member_profile.parquet'), join(dir, 'fact_member_monthly_active.parquet')]);
    const adapter = createParquetRecallAdapter({ env: fixtures, snapshotsDir, pythonBin: py });
    const query = (month: string, start = '2024-01', storeCodes?: string[]) => adapter.queryOriginMatrix({
      snapshotId: id, startMode: 'fixed', startMonth: start, analysisMonths: [month],
      ...(storeCodes ? { storeCodes } : {}), excludedMemberKeys: [],
    });
    expect(() => query('2026-07')).toThrow(/首单/);
    // 仅替代已核的策略选择，SQL、汇总和拒绝逻辑用真实 DuckDB。
    const accepted: monthly.MonthlyGapPolicy = { id: 'test-only', sha256: 'test-only', triples: [
      ['2026-07', '2025-02', '2026-06'] as const, ['2026-07', '2025-03', '2026-07'] as const,
    ] };
    const proof = vi.spyOn(monthly, 'identityGapFor').mockReturnValue(accepted);
    try {
      const wide = query('2026-07');
      expect(wide.data_readiness).toBe('degraded');
      expect(wide.rows[0]).toMatchObject({ total_members: 20003, pending_count: 1,
        matrix_status: 'pending_review', identity_check: 'pass', identity_gap: { policy_id: 'test-only' } });
      const counts = (d: typeof wide) => Object.fromEntries(d.rows[0]!.sources.map(s => [s.category, s.count]));
      expect(counts(wide)).toEqual({ '2026-06': 1, pure_new: 20001, pending_verification: 1 });
      expect(counts(query('2026-07', '2026-07'))).toEqual({
        pre_start_history: 1, pure_new: 20001, pending_verification: 1,
      });
      expect(() => query('2026-08')).toThrow(/首单/);
      expect(() => query('2026-07', '2024-01', ['S'])).toThrow(/首单/);
      const variants: readonly (readonly (readonly [string, string, string])[])[] = [
        [],
        accepted.triples.slice(1),
        [...accepted.triples, ['2026-07', '2025-01', '2026-07'] as const],
        [['2026-07', '2025-03', '2026-06'] as const, ['2026-07', '2025-02', '2026-07'] as const],
      ];
      for (const triples of variants) {
        proof.mockReturnValue({ ...accepted, triples });
        expect(() => query('2026-07', '2026-07')).toThrow(/首单/);
      }
    } finally { proof.mockRestore(); }
  });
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
            per_month_store = (m.get("month_stores") or {}).get(ym, m["latest_store_code"])
            con.execute("INSERT INTO fact VALUES (?, ?, ?)", [m["member_key"], ym, per_month_store])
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
        original_store = copy_m["latest_store_code"]
        copy_m["active_months"].append("2026-12")
        copy_m["month_stores"] = {ym: ("SHOP-PQ-99" if ym == "2026-12" else original_store) for ym in copy_m["active_months"]}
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

      const adapter = createParquetRecallAdapter({ env: fixtures, snapshotsDir, pythonBin: pyBin });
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
  maybeDuckDbIt(
    'review_outcomes 独立手算对照：换店归历史服务店、原组覆盖、对照回流、去重与越界月份',
    () => {
      const pyBin = process.env[AO_DUCKDB_PYTHON_ENV] || 'python3';
      const handId = 'SNAP-PARQUET-REVIEW-HAND-2026-12';
      const handDir = writeSnapshotFixture(snapshotsDir, handId, {
        coverage_min_month: '2024-09',
        coverage_max_month: '2026-12',
      });
      const mkTreatSwitch = 'mk_' + '1'.repeat(64);
      const mkControlReturn = 'mk_' + '2'.repeat(64);
      const mkTreatGroup = 'mk_' + '3'.repeat(64);
      const factRows: [string, string, string][] = [
        // mk_1（实验组·换店）：统计月 2026-11 前最近活跃 2026-03 在 SHOP-A；观察月 2026-12 换店到 SHOP-B（并重复一行验证去重）
        [mkTreatSwitch, '2026-03', 'SHOP-A'],
        [mkTreatSwitch, '2026-12', 'SHOP-B'],
        [mkTreatSwitch, '2026-12', 'SHOP-B'],
        // mk_2（对照组·回流）：统计月前最近活跃 2026-01 在 SHOP-A；观察月 2026-12 在 SHOP-B 回流
        [mkControlReturn, '2026-01', 'SHOP-A'],
        [mkControlReturn, '2026-12', 'SHOP-B'],
        // mk_3（实验组·原组）：历史活跃 2026-02 在 SHOP-A；treatmentByStore 冻结原组 SHOP-G；观察月 2026-12 换店 SHOP-B 回流
        [mkTreatGroup, '2026-02', 'SHOP-A'],
        [mkTreatGroup, '2026-12', 'SHOP-B'],
      ];
      const dimRows: [string, string, string][] = [
        [mkTreatSwitch, '2024-09-01', 'SHOP-B'],
        [mkControlReturn, '2024-09-01', 'SHOP-B'],
        [mkTreatGroup, '2024-09-01', 'SHOP-B'],
      ];
      execFileSync(pyBin, ['-c', `
import json, sys, duckdb
p = json.loads(sys.stdin.read())
con = duckdb.connect()
con.execute("CREATE TABLE dim (member_key VARCHAR, first_order_date DATE, latest_service_store_code VARCHAR)")
con.executemany("INSERT INTO dim VALUES (?, CAST(? AS DATE), ?)", p["dim"])
con.execute(f"COPY dim TO '{p['dir']}/dim_member_profile.parquet' (FORMAT PARQUET)")
con.execute("CREATE TABLE fact (member_key VARCHAR, stat_month VARCHAR, service_store_code VARCHAR)")
con.executemany("INSERT INTO fact VALUES (?, ?, ?)", p["fact"])
con.execute(f"COPY fact TO '{p['dir']}/fact_member_monthly_active.parquet' (FORMAT PARQUET)")
`], { input: JSON.stringify({ dir: handDir, fact: factRows, dim: dimRows }), encoding: 'utf8' });
      const adapter = createParquetRecallAdapter({ env: fixtures, snapshotsDir, pythonBin: pyBin });
      const strata = [
        { store_code: 'SHOP-A', bucket: 'B2' as const, eligible_count: 2, treatment_count: 1, control_count: 1, no_lift: true },
        { store_code: 'SHOP-G', bucket: 'B2' as const, eligible_count: 1, treatment_count: 1, control_count: 0, no_lift: true },
        { store_code: 'SHOP-B', bucket: 'B2' as const, eligible_count: 1, treatment_count: 0, control_count: 0, no_lift: true },
      ];
      const hand = adapter.queryReviewStrataOutcomes({
        reviewSnapshotId: handId,
        statMonth: '2026-11',
        observationMonth: '2026-12',
        strata,
        treatmentMemberKeys: [mkTreatSwitch, mkTreatGroup],
        controlMemberKeys: [mkControlReturn],
        treatmentByStore: { 'SHOP-G': [mkTreatGroup] },
      });
      // 手算：
      // - SHOP-A/B2：mk_1（实验，2026-03→R=8 B2，去重后 1 人，观察月回流 1）与 mk_2（对照，2026-01→R=10 B2，观察月换店回流仍归原服务店 1）
      // - SHOP-G/B2：mk_3 由 treatmentByStore 锁定原组/原店 SHOP-G（R=9 B2），观察月换店回流仍记 SHOP-G
      // - SHOP-B/B2：新店不吸收换店成员（0/0）
      expect(hand).toEqual([
        expect.objectContaining({ store_code: 'SHOP-A', bucket: 'B2', treatment_count: 1, control_count: 1, treatment_returned: 1, control_returned: 1 }),
        expect.objectContaining({ store_code: 'SHOP-G', bucket: 'B2', treatment_count: 1, control_count: 0, treatment_returned: 1, control_returned: 0 }),
        expect.objectContaining({ store_code: 'SHOP-B', bucket: 'B2', treatment_count: 0, control_count: 0, treatment_returned: 0, control_returned: 0 }),
      ]);
      // 越界观察月（超出复盘快照 coverage_max 2026-12）：不产生虚构回流，人数归属不变
      const beyondObs = adapter.queryReviewStrataOutcomes({
        reviewSnapshotId: handId,
        statMonth: '2026-11',
        observationMonth: '2027-01',
        strata,
        treatmentMemberKeys: [mkTreatSwitch, mkTreatGroup],
        controlMemberKeys: [mkControlReturn],
        treatmentByStore: { 'SHOP-G': [mkTreatGroup] },
      });
      expect(beyondObs[0]).toMatchObject({ store_code: 'SHOP-A', bucket: 'B2', treatment_count: 1, control_count: 1, treatment_returned: 0, control_returned: 0 });
      expect(beyondObs[1]).toMatchObject({ store_code: 'SHOP-G', bucket: 'B2', treatment_count: 1, treatment_returned: 0 });
      // 越界统计月（早于 coverage_min 2024-09）：历史对照与回流均不伪造，返回 0 回流
      const beforeCoverage = adapter.queryReviewStrataOutcomes({
        reviewSnapshotId: handId,
        statMonth: '2024-08',
        observationMonth: '2024-09',
        strata,
        treatmentMemberKeys: [mkTreatSwitch, mkTreatGroup],
        controlMemberKeys: [mkControlReturn],
        treatmentByStore: { 'SHOP-G': [mkTreatGroup] },
      });
      expect(beforeCoverage.every((x) => x.treatment_returned === 0 && x.control_returned === 0)).toBe(true);
    },
  );
});
