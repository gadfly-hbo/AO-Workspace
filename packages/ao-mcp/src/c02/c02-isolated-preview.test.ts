import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  C02_ALLOWED_ACTIONS,
  C02_ALLOWED_TOOLS,
  C02_C01_AS_OF,
  C02_C01_SUMMARY_SHA256,
  C02_CONSUMPTION_STATE_FILENAME,
  C02_DOA_PURPOSE_SCOPE_SHA256,
  C02_EMPTY_EXCLUSION_DECISIONS_DIGEST,
  C02_EXCLUSION_FILENAME,
  C02_EXCLUSION_SCHEMA,
  C02_PURPOSE,
  C02_QUALIFICATION_FILENAME,
  C02_QUALIFICATION_SCHEMA,
  C02_RELEASE_LOCK_FILENAME,
  C02_RELEASE_LOCK_SCHEMA,
  C02_REVOCATION_FILENAME,
  C02_REVOCATION_SCHEMA,
  C02_REVOCATION_STATE_FILENAME,
  C02_RUNTIME_DB_PATH_ENV,
  C02_WORK_ORDER_ID,
  PINNED_C02_TRUSTED_ISSUERS,
  PINNED_DAILY_TRUSTED_ISSUERS,
  canonicalJson,
  computeC02ConfigDigest,
  computeC02DbPathSha256,
  computeRecallBuildDigestFromPackageRoots,
  initializeC02RevocationState,
  loadC02IsolatedPreviewQualification,
  loadDailyQualification,
  openRecallStore,
  preflightC02IsolatedPreviewQualification,
  previewRecallBatch,
  issueRecallBatch,
  recordHumanBatchDecision,
  exportRecallBatch,
  reviewRecallBatch,
  sha256Hex,
} from '@ao/core';
import type { PinnedC02IssuerKey } from '@ao/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createRecallC02PreviewServer } from './preview-server.js';
import { loadC02IsolatedPreviewProfile } from '../upstream/recall-c02-preview.js';
import { loadDailyQualificationProfile } from '../upstream/recall-daily-formal.js';
import { monthlyAllowsAction, monthlyAllowsTool } from '../upstream/recall-monthly.js';

const FIXTURE_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../tests/fixtures/g03-wb-01-002-fixture');
const NOW = new Date('2026-12-23T22:15:00+08:00');
const HAS_FIXTURE = existsSync(join(FIXTURE_SRC, 'fixture-summary.json'));
function materializeFixture(dest: string): void {
  cpSync(FIXTURE_SRC, dest, { recursive: true });
  const snapDir = join(dest, 'snapshots', 'SNAP-202611-002');
  for (const table of ['dim_shop', 'dim_member_profile', 'fact_member_monthly_active']) {
    const encoded = readFileSync(join(snapDir, `${table}.parquet.b64`), 'utf8');
    writeFileSync(join(snapDir, `${table}.parquet`), Buffer.from(encoded, 'base64'));
    rmSync(join(snapDir, `${table}.parquet.b64`));
  }
}
const PYTHON_BIN = process.env['AO_DUCKDB_PYTHON'] ?? '/usr/bin/python3';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const shaFile = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

function hasDuckDb(): boolean {
  try {
    execFileSync(PYTHON_BIN, ['-c', 'import duckdb'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const TARGET_STORE = 'SYN_C02_STORE_A';
const OTHER_STORE = 'SYN_C02_STORE_B';
const TARGET_STORE_SHA = sha256Hex(TARGET_STORE);

function writeSynthetic002SnapshotWithNovSwitch(
  snapshotsDir: string,
  manifestOverrides: Record<string, unknown> = {},
): {
  readonly manifestSha256: string;
  readonly snapshotDir: string;
} {
  const snapDir = join(snapshotsDir, 'SNAP-202611-002');
  mkdirSync(snapDir, { recursive: true });
  const factName = 'fact_member_monthly_active_001.parquet';
  const dimName = 'dim_member_profile_001.parquet';
  const shopName = 'dim_shop_002.parquet';

  // 合成数据（仅使用虚构编码）：
  // - 11 名目标店 B2（2026-10 时 R ∈ [7, 12]，即最近 ≤2026-10 活跃月 ∈ [2025-10, 2026-03]）
  //   其中 2 名在 2026-11 消费并切换至 OTHER_STORE（档案 latest_service_store_code 被 11 月污染为 OTHER_STORE）
  // - 边界排除：
  //   * R=6（2026-04）→ B1，排除
  //   * R=13（2025-09）→ B3，排除
  //   * 10 月在 OTHER_STORE、11 月切回 TARGET_STORE → 截至 10 月非目标店，排除
  //   * 10 月服务店 NULL/空串 → 排除
  //   * 仅 2026-11 活跃 → 排除
  const factRows: [string, string, string | null][] = [];
  const dimRows: [string, string, string | null][] = [];

  // 9 名稳定 B2 成员（2025-10 含 R=12 边界、2026-03 含 R=7 边界）
  const stableMonths = [
    '2025-10', // R=12 边界纳入
    '2025-11',
    '2025-12',
    '2026-01',
    '2026-02',
    '2026-03', // R=7 边界纳入
    '2025-10',
    '2026-01',
    '2026-03',
  ];
  stableMonths.forEach((ym, idx) => {
    const mk = `mk_c02_syn_stable_${String(idx + 1).padStart(2, '0')}`;
    factRows.push([mk, ym, TARGET_STORE]);
    dimRows.push([mk, '2025-01-10', TARGET_STORE]);
  });

  // 2 名 10 月归属 TARGET_STORE、11 月跨店到 OTHER_STORE（dim.latest 被 11 月污染）
  for (let i = 1; i <= 2; i += 1) {
    const mk = `mk_c02_syn_switched_out_${String(i).padStart(2, '0')}`;
    factRows.push([mk, i === 1 ? '2025-12' : '2026-02', TARGET_STORE]);
    factRows.push([mk, '2026-11', OTHER_STORE]);
    dimRows.push([mk, '2025-01-15', OTHER_STORE]); // 被 11 月污染
  }

  // 反例干扰成员（均不得计入 TARGET_STORE 2026-10 B2）
  factRows.push(['mk_c02_syn_r6', '2026-04', TARGET_STORE]);
  dimRows.push(['mk_c02_syn_r6', '2025-01-20', TARGET_STORE]);

  factRows.push(['mk_c02_syn_r13', '2025-09', TARGET_STORE]);
  dimRows.push(['mk_c02_syn_r13', '2025-01-21', TARGET_STORE]);

  // 10 月在 OTHER_STORE，11 月切回 TARGET_STORE（dim.latest 指向 TARGET_STORE，绝不能被提前筛入！）
  factRows.push(['mk_c02_syn_switched_in', '2026-01', OTHER_STORE]);
  factRows.push(['mk_c02_syn_switched_in', '2026-11', TARGET_STORE]);
  dimRows.push(['mk_c02_syn_switched_in', '2025-02-01', TARGET_STORE]);

  // 10 月最近活跃门店为 NULL / 空白
  factRows.push(['mk_c02_syn_null_store', '2026-02', null]);
  dimRows.push(['mk_c02_syn_null_store', '2025-02-02', TARGET_STORE]);

  // 仅 11 月活跃
  factRows.push(['mk_c02_syn_nov_only', '2026-11', TARGET_STORE]);
  dimRows.push(['mk_c02_syn_nov_only', '2026-11-05', TARGET_STORE]);

  const shopRows = [
    [TARGET_STORE, '合成门店A', '已开业', '已开业'],
    [OTHER_STORE, '合成门店B', '已开业', '已开业'],
  ];

  const py = `
import duckdb, json, sys
p = json.loads(sys.stdin.read())
con = duckdb.connect()
con.execute("CREATE TABLE fact (member_key VARCHAR, stat_month VARCHAR, service_store_code VARCHAR)")
con.executemany("INSERT INTO fact VALUES (?, ?, ?)", p["fact"])
con.execute("COPY fact TO ? (FORMAT PARQUET)", [p["fact_path"]])
con.execute("CREATE TABLE dim (member_key VARCHAR, first_order_date DATE, latest_service_store_code VARCHAR)")
con.executemany("INSERT INTO dim VALUES (?, CAST(? AS DATE), ?)", p["dim"])
con.execute("COPY dim TO ? (FORMAT PARQUET)", [p["dim_path"]])
con.execute("CREATE TABLE shop (shop_code VARCHAR, shop_name VARCHAR, store_status VARCHAR, business_status VARCHAR)")
con.executemany("INSERT INTO shop VALUES (?, ?, ?, ?)", p["shop"])
con.execute("COPY shop TO ? (FORMAT PARQUET)", [p["shop_path"]])
`;
  const factPath = join(snapDir, factName);
  const dimPath = join(snapDir, dimName);
  const shopPath = join(snapDir, shopName);
  execFileSync(PYTHON_BIN, ['-c', py], {
    input: JSON.stringify({
      fact: factRows,
      dim: dimRows,
      shop: shopRows,
      fact_path: factPath,
      dim_path: dimPath,
      shop_path: shopPath,
    }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  // 严格对齐 DDA scripts/ingest_member_monthly.py#L1102-L1112 的 9 个顶层键（默认不含 published/status）
  const manifest: Record<string, unknown> = {
    contract_version: '1.2.2',
    coverage_max_month: '2026-11',
    coverage_min_month: '2024-01',
    dim_shop_coverage: {
      matched_distinct_store_codes: 2,
      unmatched_distinct_store_codes: 0,
    },
    processing_version: 'member-monthly-snapshot-v2',
    quality_result: {
      gate: { passed: true, baseline_rate: 0.001 },
      reconciliation: { status: 'PASS' },
      totals: { anomaly_rate: 0.001, dim_rows: dimRows.length, fact_rows: factRows.length },
    },
    snapshot_id: 'SNAP-202611-002',
    source_batch_ids: ['SYN-BATCH-001', 'SYN-BATCH-002'],
    tables: {
      dim_member_profile: {
        bytes: readFileSync(dimPath).byteLength,
        file: dimName,
        row_count: dimRows.length,
        sha256: shaFile(dimPath),
      },
      dim_shop: {
        bytes: readFileSync(shopPath).byteLength,
        file: shopName,
        row_count: shopRows.length,
        sha256: shaFile(shopPath),
      },
      fact_member_monthly_active: {
        bytes: readFileSync(factPath).byteLength,
        file: factName,
        row_count: factRows.length,
        sha256: shaFile(factPath),
      },
    },
    ...manifestOverrides,
  };
  const manifestPath = join(snapDir, 'manifest.json');
  writeFileSync(manifestPath, `${JSON.stringify(manifest)}\n`, 'utf8');
  const manifestSha256 = shaFile(manifestPath);
  const tablesObj = manifest['tables'] as Record<string, { sha256: string }>;
  const sums = [
    `${manifestSha256}  manifest.json`,
    `${tablesObj['fact_member_monthly_active']!.sha256}  ${factName}`,
    `${tablesObj['dim_member_profile']!.sha256}  ${dimName}`,
    `${tablesObj['dim_shop']!.sha256}  ${shopName}`,
  ].sort().join('\n') + '\n';
  writeFileSync(join(snapDir, 'SHA256SUMS'), sums, 'utf8');
  return { manifestSha256, snapshotDir: snapDir };
}

function signC02Envelope(
  schemaVersion: string,
  documentKind: string,
  keyId: string,
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  payload: Record<string, unknown>,
): string {
  const sig = sign(
    null,
    Buffer.from(canonicalJson({ schema_version: schemaVersion, document_kind: documentKind, payload }), 'utf8'),
    privateKey,
  ).toString('base64url');
  return `${JSON.stringify({
    schema_version: schemaVersion,
    document_kind: documentKind,
    payload,
    signature: { alg: 'Ed25519', key_id: keyId, signature: sig },
  }, null, 2)}\n`;
}

describe.runIf(HAS_FIXTURE && hasDuckDb())('G03-WB-01/002-C02 方案 A 专用隔离预览', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  let work: string;
  let releaseRoot: string;
  let envBase: Record<string, string>;
  let testPrivateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  let testIssuers: readonly PinnedC02IssuerKey[];
  let manifestSha256: string;
  let basePayload: Record<string, unknown>;
  let seq = 0;

  const makeIsolatedCase = (label: string) => {
    seq += 1;
    const caseDir = join(work, `case-${label}-${seq}`);
    const trustRoot = join(caseDir, 'trust');
    const stateRoot = join(caseDir, 'state');
    const dbPath = join(caseDir, 'c02-isolated.sqlite');
    mkdirSync(trustRoot, { recursive: true, mode: 0o700 });
    mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
    chmodSync(trustRoot, 0o700);
    chmodSync(stateRoot, 0o700);
    writeFileSync(dbPath, '', { mode: 0o600 });
    const env = { ...envBase, [C02_RUNTIME_DB_PATH_ENV]: dbPath };
    return { caseDir, trustRoot, stateRoot, dbPath, env };
  };

  const writeBundle = (
    c: ReturnType<typeof makeIsolatedCase>,
    overrides: Record<string, unknown> = {},
    revOverrides: Record<string, unknown> = {},
    initLedger = true,
    manifestShaOverride?: string,
  ) => {
    const exclObj = {
      schema_version: C02_EXCLUSION_SCHEMA,
      document_kind: 'c02_ephemeral_empty_exclusion_basis',
      work_order_id: C02_WORK_ORDER_ID,
      status: 'active',
      snapshot_id: 'SNAP-202611-002',
      manifest_sha256: manifestShaOverride ?? manifestSha256,
      c01_summary_sha256: C02_C01_SUMMARY_SHA256,
      c01_as_of: C02_C01_AS_OF,
      user_zero_external_exclusion_confirmed: true,
      user_decision_scope: 'C02_only_not_daily_default_not_historical_backfill',
      effective_exclusion_count: 0,
      rulings: [],
      as_of: '2026-12-23T22:00:00+08:00',
      expires_exclusive: '2026-12-24T02:00:00+08:00',
    };
    const exclPath = join(c.trustRoot, C02_EXCLUSION_FILENAME);
    writeFileSync(exclPath, `${JSON.stringify(exclObj, null, 2)}\n`, { mode: 0o600 });
    const exclSha = shaFile(exclPath);

    const payload: Record<string, unknown> = {
      ...basePayload,
      runtime_db_path_sha256: computeC02DbPathSha256(c.env),
      exclusion_source_sha256: exclSha,
      exclusion_decisions_digest: C02_EMPTY_EXCLUSION_DECISIONS_DIGEST,
      ...overrides,
    };
    const lockObj = {
      schema_version: C02_RELEASE_LOCK_SCHEMA,
      document_kind: 'c02_isolated_preview_release_lock',
      work_order_id: C02_WORK_ORDER_ID,
      release_root: releaseRoot,
      candidate_manifest_sha256: payload['candidate_manifest_sha256'],
      release_manifest_sha256: payload['release_manifest_sha256'],
      release_sha256_file_digest: payload['release_sha256_file_digest'],
      build_digest: payload['build_digest'],
      config_sha256: payload['config_sha256'],
    };
    const lockPath = join(c.trustRoot, C02_RELEASE_LOCK_FILENAME);
    writeFileSync(lockPath, `${JSON.stringify(lockObj, null, 2)}\n`, { mode: 0o600 });
    payload['release_lock_sha256'] = shaFile(lockPath);

    const qualText = signC02Envelope(
      C02_QUALIFICATION_SCHEMA,
      'c02_isolated_preview_grant',
      testIssuers[0]!.key_id,
      testPrivateKey,
      payload,
    );
    const qualPath = join(c.trustRoot, C02_QUALIFICATION_FILENAME);
    writeFileSync(qualPath, qualText, { mode: 0o600 });
    const qualSha = shaFile(qualPath);

    const revPayload: Record<string, unknown> = {
      work_order_id: C02_WORK_ORDER_ID,
      grant_id: payload['grant_id'],
      run_id: payload['run_id'],
      qualification_sha256: qualSha,
      status: 'active',
      revocation_seq: 1,
      effective_at: '2026-12-23T22:00:00+08:00',
      expires_exclusive: '2026-12-24T02:00:00+08:00',
      reason: null,
      ...revOverrides,
    };
    const revPath = join(c.trustRoot, C02_REVOCATION_FILENAME);
    writeFileSync(
      revPath,
      signC02Envelope(
        C02_REVOCATION_SCHEMA,
        'c02_isolated_preview_revocation',
        testIssuers[0]!.key_id,
        testPrivateKey,
        revPayload,
      ),
      { mode: 0o600 },
    );
    if (initLedger) {
      initializeC02RevocationState({
        trustRootDir: c.trustRoot,
        stateRootDir: c.stateRoot,
        pinnedIssuers: testIssuers,
        now: NOW,
      });
    }
    return { qualPath, revPath, qualSha, payload, revPayload };
  };

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'ao-c02-plan-a-unit-'));
    chmodSync(work, 0o700);
    materializeFixture(join(work, 'fixture'));
    const fixture = join(work, 'fixture');
    const summary = JSON.parse(readFileSync(join(fixture, 'fixture-summary.json'), 'utf8'));
    const snapshotsDir = join(work, 'snapshots');
    mkdirSync(snapshotsDir, { recursive: true });
    manifestSha256 = writeSynthetic002SnapshotWithNovSwitch(snapshotsDir).manifestSha256;

    envBase = {
      DDA_CONTRACT_PATH: join(fixture, 'sources/dda/domain-data-contract-v1.json'),
      DKA_ROOT: join(fixture, 'sources/dka'),
      DOA_ROOT: join(fixture, 'sources/doa'),
      AO_RECALL_SNAPSHOTS_DIR: snapshotsDir,
      AO_DUCKDB_PYTHON: PYTHON_BIN,
    };

    releaseRoot = join(work, 'release');
    mkdirSync(releaseRoot, { recursive: true });
    writeFileSync(join(releaseRoot, 'candidate.sha256'), 'cand-placeholder\n');
    writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"status":"inactive"}\n');
    writeFileSync(join(releaseRoot, 'RELEASE.sha256'), 'rel-placeholder\n');

    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    testPrivateKey = privateKey;
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    testIssuers = Object.freeze([
      Object.freeze({
        authority_id: 'DAPM',
        issuer_id: 'dapm-g03-wb-01-002-c02',
        key_id: 'c02-test-isolated-key',
        alg: 'Ed25519',
        work_order_id: C02_WORK_ORDER_ID,
        purpose: 'isolated_real_preview_only',
        daily_use: false,
        public_key_pem: pubPem,
        public_key_sha256: sha256Hex(pubPem),
      }),
    ]);

    const buildDigest = computeRecallBuildDigestFromPackageRoots(
      join(REPO_ROOT, 'packages/ao-mcp'),
      join(REPO_ROOT, 'packages/ao-recall-decision'),
    )!;
    const doaLock = JSON.parse(readFileSync(join(envBase['DOA_ROOT']!, 'contracts/recall-monthly-locks.json'), 'utf8'));
    const publishedSha = doaLock.contracts.find((x: { version: string }) => x.version === '1.2.2').sha256;

    basePayload = {
      binding_kind: 'c02_isolated_preview_v1',
      work_order_id: C02_WORK_ORDER_ID,
      purpose: C02_PURPOSE,
      daily_use: false,
      reusable: false,
      grant_id: 'C02-GRANT-SYN-001',
      run_id: 'C02-RUN-SYN-001',
      issuer_id: 'dapm-g03-wb-01-002-c02',
      key_id: testIssuers[0]!.key_id,
      authority_ref: 'DAPM-C02-SYN-TEST',
      snapshot_id: 'SNAP-202611-002',
      snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: publishedSha,
      consumption_contract_version: '1.3.1',
      consumption_contract_sha256: shaFile(envBase['DDA_CONTRACT_PATH']!),
      processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01',
      coverage_max_month: '2026-11',
      dda_manifest_sha256: manifestSha256,
      dka_tag: summary.dka_tag ?? 'member-recall-2026.12.14',
      dka_commit: summary.dka_commit ?? 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
      dka_anchors: doaLock.knowledge.anchors,
      doa_base_version: '0.2.0-draft',
      doa_monthly_version: '0.3.0-draft',
      doa_base_sha256: shaFile(join(envBase['DOA_ROOT']!, 'contracts/domain-ontology-contract-v1.json')),
      doa_extension_sha256: shaFile(join(envBase['DOA_ROOT']!, 'contracts/recall-monthly-v1.json')),
      doa_shape_sha256: shaFile(join(envBase['DOA_ROOT']!, 'ontology/validation/recall-monthly-shapes.json')),
      doa_lock_sha256: shaFile(join(envBase['DOA_ROOT']!, 'contracts/recall-monthly-locks.json')),
      doa_purpose_scope_sha256: C02_DOA_PURPOSE_SCOPE_SHA256,
      candidate_manifest_sha256: shaFile(join(releaseRoot, 'candidate.sha256')),
      release_manifest_sha256: shaFile(join(releaseRoot, 'release-manifest.json')),
      release_sha256_file_digest: shaFile(join(releaseRoot, 'RELEASE.sha256')),
      release_lock_sha256: '0'.repeat(64),
      build_digest: buildDigest,
      config_sha256: computeC02ConfigDigest(envBase),
      allowed_store_code_sha256: TARGET_STORE_SHA,
      stat_month: '2026-10',
      max_observation_month: '2026-10',
      bucket: 'B2',
      activity_tier: 'all',
      holdout_ratio: 0.2,
      max_runs: 1,
      max_previews: 1,
      max_token_writes: 1,
      allowed_actions: [...C02_ALLOWED_ACTIONS],
      allowed_tools: [...C02_ALLOWED_TOOLS],
      list_purpose: 'operational_candidate_list',
      c01_summary_sha256: C02_C01_SUMMARY_SHA256,
      valid_from: '2026-12-23T22:00:00+08:00',
      expires_exclusive: '2026-12-24T02:00:00+08:00',
    };
  });

  afterAll(() => {
    if (work && existsSync(work)) rmSync(work, { recursive: true, force: true });
  });

  it('固化 DAPM C02 公开验签公钥且与日常正式公钥物理隔离', () => {
    expect(PINNED_C02_TRUSTED_ISSUERS).toHaveLength(1);
    expect(PINNED_C02_TRUSTED_ISSUERS[0]!.public_key_sha256).toBe(
      'fa4d9cf72718f3ad441c126b6fb7405ca8cec513e83fc8171d849f58ab0cdf14',
    );
    expect(sha256Hex(PINNED_C02_TRUSTED_ISSUERS[0]!.public_key_pem)).toBe(
      PINNED_C02_TRUSTED_ISSUERS[0]!.public_key_sha256,
    );
    // 日常正式表仅固定 DAPM 日常公钥，与 C02 公钥相互独立
    expect(PINNED_DAILY_TRUSTED_ISSUERS).toHaveLength(1);
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.issuer_id).toBe('dapm-g03-wb-01-002-daily');
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.public_key_sha256).toBe(
      'e4b1e1edfff30f00471688b8117db3960ff2be9ffc1be5e46049a7fac480a5b9',
    );
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.public_key_sha256).not.toBe(
      PINNED_C02_TRUSTED_ISSUERS[0]!.public_key_sha256,
    );
  });

  it('正向链：预检不消费；11 月跨店换店截期、B2 边界 6/7/12/13、11→8/3 向上取整、脱敏输出、单次关闭', async () => {
    const c = makeIsolatedCase('happy');
    writeBundle(c);

    // 预检不读快照、不写消费账本
    const buildDigest = basePayload['build_digest'] as string;
    const pre = preflightC02IsolatedPreviewQualification(c.env, {
      trustRootDir: c.trustRoot,
      stateRootDir: c.stateRoot,
      runtimeRoot: releaseRoot,
      actualBuildDigest: buildDigest,
      pinnedIssuers: testIssuers,
      now: NOW,
    });
    expect(pre.binding.grant_id).toBe('C02-GRANT-SYN-001');
    expect(existsSync(join(c.stateRoot, C02_CONSUMPTION_STATE_FILENAME))).toBe(false);

    // 生产默认固定表拒绝测试密钥签名资格
    expect(() =>
      loadC02IsolatedPreviewQualification(c.env, {
        trustRootDir: c.trustRoot,
        stateRootDir: c.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: buildDigest,
        now: NOW,
      }),
    ).toThrow(/固定 C02 验签表/);

    // 日常加载器拒绝加载 C02 资格
    expect(() =>
      loadDailyQualification(c.env, {
        trustRootDir: c.trustRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: buildDigest,
        now: NOW,
      }),
    ).toThrow();

    // 启动隔离预览 MCP 服务（首次读包前原子占用）
    const srv = createRecallC02PreviewServer({
      env: c.env,
      trustRootDir: c.trustRoot,
      stateRootDir: c.stateRoot,
      runtimeRootDir: releaseRoot,
      pinnedIssuers: testIssuers,
      now: () => NOW,
    });
    expect(existsSync(join(c.stateRoot, C02_CONSUMPTION_STATE_FILENAME))).toBe(true);

    const [ct, st] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'c02-test-client', version: '0.0.0' });
    await Promise.all([srv.server.connect(st), client.connect(ct)]);

    // 工具发现仅含 3 项
    const listed = await client.listTools();
    expect(listed.tools.map((t) => t.name).sort()).toEqual([...C02_ALLOWED_TOOLS].sort());

    // 隐藏工具直接调用拒绝
    for (const denied of ['dda_search_stores', 'ao_recall_origin_matrix', 'ao_recall_review_batch']) {
      const denyRes = await client.callTool({ name: denied, arguments: {} });
      expect(denyRes.isError).toBe(true);
    }

    // 错店、错月、错档、错层级、错比例、多段全拒且不消费 preview
    const badCalls = [
      { stat_month: '2026-10', holdout_ratio: 0.2, segments: [{ store_code: OTHER_STORE, bucket: 'B2', activity_tier: 'all' }] },
      { stat_month: '2026-11', holdout_ratio: 0.2, segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }] },
      { stat_month: '2026-10', holdout_ratio: 0.2, segments: [{ store_code: TARGET_STORE, bucket: 'B1', activity_tier: 'all' }] },
      { stat_month: '2026-10', holdout_ratio: 0.2, segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'high_freq_active' }] },
      { stat_month: '2026-10', holdout_ratio: 0.25, segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }] },
      {
        stat_month: '2026-10',
        holdout_ratio: 0.2,
        segments: [
          { store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' },
          { store_code: OTHER_STORE, bucket: 'B2', activity_tier: 'all' },
        ],
      },
    ];
    for (const bad of badCalls) {
      const r = await client.callTool({
        name: 'ao_recall_issue_batch',
        arguments: { action: 'preview', snapshot_id: 'SNAP-202611-002', ...bad },
      });
      expect(r.isError).toBe(true);
    }

    // issue / export 拒绝
    for (const act of ['issue', 'export']) {
      const r = await client.callTool({
        name: 'ao_recall_issue_batch',
        arguments: { action: act, snapshot_id: 'SNAP-202611-002' },
      });
      expect(r.isError).toBe(true);
    }

    // 唯一合法 preview（严格对齐校正稿模板参数：带 snapshot_id，不带 seed）
    const okRes = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-202611-002',
        stat_month: '2026-10',
        holdout_ratio: 0.2,
        segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }],
      },
    });
    expect(okRes.isError).toBeFalsy();
    const okText = ((okRes.content as { text: string }[])[0]!).text;
    // 不泄露 gate_token 或门店明文或会员键
    expect(okText).not.toContain('GATE-');
    expect(okText).not.toContain(TARGET_STORE);
    expect(okText).not.toContain('mk_c02_syn_');

    const okJson = JSON.parse(okText) as { ok: boolean; data: Record<string, any> };
    expect(okJson.ok).toBe(true);
    expect(okJson.data.gate_token_redacted).toBe(true);
    expect(okJson.data.contact_eligibility_assessed).toBe(false);
    expect(okJson.data.strata).toHaveLength(1);
    expect(okJson.data.strata[0]).toMatchObject({
      store_code_sha256: TARGET_STORE_SHA,
      bucket: 'B2',
      eligible_count: 11,
      treatment_count: 8,
      control_count: 3,
      no_lift: false,
    });
    expect(okJson.data.isolated_db_row_counts).toEqual({
      ao_recall_gate_token: 1,
      ao_recall_batch: 0,
      ao_recall_approval: 0,
      ao_recall_review: 0,
      ao_recall_anomaly_ruling: 0,
    });

    // 第二次 preview 拒绝
    const second = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-202611-002',
        stat_month: '2026-10',
        seed: 'c02-syn-seed-002',
        holdout_ratio: 0.2,
        segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }],
      },
    });
    expect(second.isError).toBe(true);

    // 关闭后重入拒绝（同库命中空库守卫；直接再占用命中单次消费守卫）
    await srv.close('completed_synthetic');
    await client.close();
    expect(() =>
      createRecallC02PreviewServer({
        env: c.env,
        trustRootDir: c.trustRoot,
        stateRootDir: c.stateRoot,
        runtimeRootDir: releaseRoot,
        pinnedIssuers: testIssuers,
        now: () => NOW,
      }),
    ).toThrow(/空库|占用|重入/);
    expect(() =>
      preflightC02IsolatedPreviewQualification(c.env, {
        trustRootDir: c.trustRoot,
        stateRootDir: c.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: buildDigest,
        pinnedIssuers: testIssuers,
        now: NOW,
      }),
    ).toThrow(/占用|重入/);
  });

  it('拒绝撤回与旧状态回放、缺账本不自建、非空库拒绝、跨通道隔离', () => {
    // 1. 缺账本拒绝且不自动创建
    const cNoLedger = makeIsolatedCase('no-ledger');
    writeBundle(cNoLedger, {}, {}, false);
    expect(() =>
      loadC02IsolatedPreviewQualification(cNoLedger.env, {
        trustRootDir: cNoLedger.trustRoot,
        stateRootDir: cNoLedger.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: basePayload['build_digest'] as string,
        pinnedIssuers: testIssuers,
        verifySnapshotFiles: false,
        now: NOW,
      }),
    ).toThrow(/账本缺失/);
    expect(existsSync(join(cNoLedger.stateRoot, C02_REVOCATION_STATE_FILENAME))).toBe(false);

    // 2. 撤回后旧 active 无法恢复（含重读）
    const cRev = makeIsolatedCase('revoked');
    const bRev = writeBundle(cRev);
    const oldRevBytes = readFileSync(bRev.revPath);
    writeFileSync(
      bRev.revPath,
      signC02Envelope(
        C02_REVOCATION_SCHEMA,
        'c02_isolated_preview_revocation',
        testIssuers[0]!.key_id,
        testPrivateKey,
        { ...bRev.revPayload, status: 'revoked', revocation_seq: 2, reason: 'synthetic_revoke' },
      ),
      { mode: 0o600 },
    );
    expect(() =>
      loadC02IsolatedPreviewQualification(cRev.env, {
        trustRootDir: cRev.trustRoot,
        stateRootDir: cRev.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: basePayload['build_digest'] as string,
        pinnedIssuers: testIssuers,
        verifySnapshotFiles: false,
        now: NOW,
      }),
    ).toThrow(/已撤回/);
    // 还原旧 active 撤回文件仍拒绝
    writeFileSync(bRev.revPath, oldRevBytes, { mode: 0o600 });
    expect(() =>
      loadC02IsolatedPreviewQualification(cRev.env, {
        trustRootDir: cRev.trustRoot,
        stateRootDir: cRev.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: basePayload['build_digest'] as string,
        pinnedIssuers: testIssuers,
        verifySnapshotFiles: false,
        now: NOW,
      }),
    ).toThrow(/曾被撤回/);

    // 3. 删账本后仍拒绝且不自建
    unlinkSync(join(cRev.stateRoot, C02_REVOCATION_STATE_FILENAME));
    expect(() =>
      loadC02IsolatedPreviewQualification(cRev.env, {
        trustRootDir: cRev.trustRoot,
        stateRootDir: cRev.stateRoot,
        runtimeRoot: releaseRoot,
        actualBuildDigest: basePayload['build_digest'] as string,
        pinnedIssuers: testIssuers,
        verifySnapshotFiles: false,
        now: NOW,
      }),
    ).toThrow(/账本缺失/);
    expect(existsSync(join(cRev.stateRoot, C02_REVOCATION_STATE_FILENAME))).toBe(false);

    // 4. 非空隔离库拒绝启动
    const cDirtyDb = makeIsolatedCase('dirty-db');
    writeBundle(cDirtyDb);
    const store = openRecallStore(cDirtyDb.dbPath);
    store.createGateToken({
      gate_token: 'GATE-DIRTY',
      run_id: 'RUN-DIRTY',
      params_digest: 'a'.repeat(64),
      expires_at: '2026-12-24T00:00:00Z',
      stage: 'previewed',
      batch_id: null,
      created_at: '2026-12-23T12:00:00Z',
    });
    store.close();
    expect(() =>
      createRecallC02PreviewServer({
        env: cDirtyDb.env,
        trustRootDir: cDirtyDb.trustRoot,
        stateRootDir: cDirtyDb.stateRoot,
        runtimeRootDir: releaseRoot,
        pinnedIssuers: testIssuers,
        now: () => NOW,
      }),
    ).toThrow(/空库/);

    // 5. 跨通道隔离：C02 profile 仅放行 read/batch_preview，日常加载器拒绝
    const cIso = makeIsolatedCase('cross-channel');
    writeBundle(cIso);
    const profile = loadC02IsolatedPreviewProfile(cIso.env, {
      trustRootDir: cIso.trustRoot,
      stateRootDir: cIso.stateRoot,
      runtimeRootDir: releaseRoot,
      pinnedIssuers: testIssuers,
      verifySnapshotFiles: false,
      now: NOW,
    });
    expect(profile.receipt.daily_use).toBe(false);
    expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch', NOW)).toBe(true);
    expect(monthlyAllowsTool(profile, 'dda_search_stores', NOW)).toBe(false);
    expect(monthlyAllowsAction(profile, 'read', NOW)).toBe(true);
    expect(monthlyAllowsAction(profile, 'batch_preview', NOW)).toBe(true);
    expect(monthlyAllowsAction(profile, 'batch_issue', NOW)).toBe(false);
    expect(monthlyAllowsAction(profile, 'batch_export', NOW)).toBe(false);
    expect(monthlyAllowsAction(profile, 'review_run', NOW)).toBe(false);
    expect(() =>
      loadDailyQualificationProfile(cIso.env, {
        trustRootDir: cIso.trustRoot,
        runtimeRootDir: releaseRoot,
        now: NOW,
      }),
    ).toThrow();

    // 6. 内核层硬拒 C02 绑定用于 issue / export / review / 11 月泄露
    const kStore = openRecallStore(join(cIso.caseDir, 'kernel.sqlite'));
    try {
      const b = profile.c02PreviewGrant!;
      const snap = {
        snapshot_id: 'SNAP-202611-002',
        published: true,
        quality_passed: true,
        coverage_min_month: '2024-01',
        coverage_max_month: '2026-11',
        dda_contract_version: '1.3.1',
        declared_gaps: ['coupon_redemption', 'inventory_availability'],
        c02_preview_binding: b,
      };
      const trace = {
        dda_snapshot_id: 'SNAP-202611-002',
        dda_contract_version: '1.3.1',
        doa_contract_version: '0.3.0-draft',
        c02_preview_binding: b,
      };
      // 11 月活跃成员泄漏在内核层被拒绝
      expect(() =>
        previewRecallBatch(
          {
            snapshot: snap,
            stat_month: '2026-10',
            holdout_ratio: 0.2,
            segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }],
            members: [{ member_key: 'mk_leak', active_months: ['2026-01', '2026-11'], latest_store_code: TARGET_STORE }],
          },
          { store: kStore, traceability: trace, now: () => NOW },
        ),
      ).toThrow(/2026-10/);
      expect(() =>
        issueRecallBatch(
          {
            run_id: 'R', gate_token: 'G', snapshot: snap, stat_month: '2026-10', seed: 's',
            segments: [{ store_code: TARGET_STORE, bucket: 'B2', activity_tier: 'all' }],
            members: [],
          },
          { store: kStore, traceability: trace, now: () => NOW },
        ),
      ).toThrow(/严禁签发/);
      expect(() =>
        reviewRecallBatch(
          {
            batch_id: 'B', issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snap,
            stat_month: '2026-10', strata_outcomes: [],
          },
          { store: kStore, traceability: trace, now: () => NOW },
        ),
      ).toThrow(/严禁执行次月复盘/);
      expect(() =>
        exportRecallBatch(
          { run_id: 'R', gate_token: 'G', batch_id: 'B', dka_entry_versions: 'x', skill_version: '0.1.0' },
          { store: kStore, traceability: trace, now: () => NOW },
        ),
      ).toThrow();
    } finally {
      kStore.close();
    }

    // 确认未使用 DatabaseSync 以外的遗留，满足 lint
    expect(DatabaseSync).toBeDefined();
    expect(recordHumanBatchDecision).toBeDefined();
  });

  it('兼容 9 键无发布标志清单与显式 published=true，并精准拒绝非发布/撤回/非月度用途', async () => {
    const prepareVariant = (name: string, overrides: Record<string, unknown>) => {
      const cCase = makeIsolatedCase(name);
      const snapRootV = join(cCase.caseDir, 'snapshots');
      const snapV = writeSynthetic002SnapshotWithNovSwitch(snapRootV, overrides);
      const envV = { ...cCase.env, AO_RECALL_SNAPSHOTS_DIR: snapRootV };
      const configShaV = computeC02ConfigDigest(envV);
      writeBundle(
        { ...cCase, env: envV },
        { dda_manifest_sha256: snapV.manifestSha256, config_sha256: configShaV },
        { config_sha256: configShaV },
        true,
        snapV.manifestSha256,
      );
      return { cCase, envV };
    };

    // 正向兼容：显式 published: true, status: 'published'
    const exp = prepareVariant('explicit-published', {
      published: true,
      status: 'published',
    });
    const srvExp = createRecallC02PreviewServer({
      env: exp.envV,
      trustRootDir: exp.cCase.trustRoot,
      stateRootDir: exp.cCase.stateRoot,
      runtimeRootDir: releaseRoot,
      pinnedIssuers: testIssuers,
      now: () => NOW,
    });
    await srvExp.close('completed_explicit_published');

    // 6 项反例：均重新绑定 manifest_sha256 以确保精准命中发布/用途状态分支而非摘要校验
    const badVariants: readonly { name: string; overrides: Record<string, unknown> }[] = [
      { name: 'published-false', overrides: { published: false } },
      { name: 'published-string-true', overrides: { published: 'true' } },
      { name: 'status-draft', overrides: { status: 'draft' } },
      { name: 'revoked-true', overrides: { revoked: true } },
      { name: 'withdrawn-true', overrides: { withdrawn: true } },
      { name: 'non-monthly-kind', overrides: { snapshot_kind: 'member_order_fact' } },
    ];
    for (const variant of badVariants) {
      const v = prepareVariant(`neg-${variant.name}`, variant.overrides);
      expect(() =>
        createRecallC02PreviewServer({
          env: v.envV,
          trustRootDir: v.cCase.trustRoot,
          stateRootDir: v.cCase.stateRoot,
          runtimeRootDir: releaseRoot,
          pinnedIssuers: testIssuers,
          now: () => NOW,
        }),
      ).toThrow(/002 快照发布身份、用途或发布状态不符/);
      const cons = JSON.parse(
        readFileSync(join(v.cCase.stateRoot, C02_CONSUMPTION_STATE_FILENAME), 'utf8'),
      ) as Record<string, unknown>;
      expect(cons['exit_status']).toBe('closed_init_failed');
      expect(cons['preview_count']).toBe(0);
      expect(cons['token_write_count']).toBe(0);
      expect(readFileSync(v.cCase.dbPath).byteLength).toBe(0);
    }
  });

  it('C02 时钟边界：有效期内允许，到期瞬间及之后拒绝，默认时钟受控并可恢复', () => {
    const cClock = makeIsolatedCase('clock-boundary');
    writeBundle(cClock);
    const loadAt = (now: Date) =>
      loadC02IsolatedPreviewProfile(cClock.env, {
        trustRootDir: cClock.trustRoot,
        stateRootDir: cClock.stateRoot,
        runtimeRootDir: releaseRoot,
        pinnedIssuers: testIssuers,
        verifySnapshotFiles: false,
        now,
      });
    const expiry = new Date('2026-12-24T02:00:00+08:00');
    const afterExpiry = new Date('2026-12-24T02:00:01+08:00');
    const profile = loadAt(NOW);
    try {
      // 有效期内（含起点后）允许
      vi.setSystemTime(NOW);
      expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch', NOW)).toBe(true);
      expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch')).toBe(true);
      expect(monthlyAllowsAction(profile, 'read', NOW)).toBe(true);
      // 到期瞬间（expires_exclusive 严格排他）拒绝
      vi.setSystemTime(expiry);
      expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch', expiry)).toBe(false);
      expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch')).toBe(false);
      expect(monthlyAllowsAction(profile, 'read', expiry)).toBe(false);
      // 到期之后拒绝
      vi.setSystemTime(afterExpiry);
      expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch', afterExpiry)).toBe(false);
      expect(monthlyAllowsAction(profile, 'read', afterExpiry)).toBe(false);
      expect(monthlyAllowsAction(profile, 'read')).toBe(false);
      // 加载器在到期瞬间及之后亦拒绝
      expect(() => loadAt(expiry)).toThrow();
      expect(() => loadAt(afterExpiry)).toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});
