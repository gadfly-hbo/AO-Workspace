import { generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DAILY_002_DECLARED_GAPS,
  DAILY_FORMAL_ACTIONS,
  DAILY_FORMAL_TOOLS,
  canonicalJson,
  computeDailyConfigDigest,
  computeDailyDbPathSha256,
  computeRecallBuildDigestFromPackageRoots,
  exportRecallBatch,
  initializeDailyRevocationState,
  isRecall002DailyBinding,
  issueRecallBatch,
  loadDailyQualification,
  openRecallStore,
  previewRecallBatch,
  recordHumanBatchDecision,
  reviewRecallBatch,
  sha256Hex,
} from './index.js';
import type { DailyRecallBinding, RecallSnapshotMeta } from './index.js';
import type { PinnedDailyIssuerKey } from './daily-qualification.js';

const FIXTURE_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../tests/fixtures/g03-wb-01-002-fixture');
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
const T0 = '2026-12-24T10:03:06+08:00';
const T_CUT = '2026-12-25T09:00:00+08:00';
const V11_EXP = '2027-01-23T10:03:06+08:00';
const KEY_VALID_TO = '2027-12-14T00:00:00+08:00';
const STORE_A = 'SYN-R01-SHOP-A';
const STORE_B = 'SYN-R01-SHOP-B';

const traceOf = (binding: DailyRecallBinding) => ({
  ao_rule_version: '1.0.0', external_model_version: 'N/A', ao_code_version: '0.1.0',
  executed_at: T0, dda_snapshot_id: 'SNAP-202611-002', dda_contract_version: '1.3.1',
  doa_contract_version: '0.3.0-draft', daily_binding: binding,
});
const snapOf = (binding: DailyRecallBinding): RecallSnapshotMeta => ({
  snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
  coverage_min_month: '2024-01', coverage_max_month: '2026-11',
  dda_contract_version: '1.3.1', declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: binding,
});

describe.runIf(HAS_FIXTURE)('R01 core long-term authority & historical continuation', () => {
  let work: string;
  let sharedFixture: string;
  let releaseRoot: string;
  let privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  let pinnedIssuers: readonly PinnedDailyIssuerKey[];
  let summary: Record<string, any>;
  let anchors: { entry_id: string; version: string; role: string; sha256: string }[];
  let doaHashes: Record<string, string>;
  let contracts: { c122: string; c131: string };
  let buildDigest: string;
  const cleanups: string[] = [];

  const sha = (p: string) => sha256Hex(readFileSync(p));

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'ao-r01-core-'));
    chmodSync(work, 0o700);
    cleanups.push(work);
    sharedFixture = join(work, 'fixture');
    materializeFixture(sharedFixture);
    summary = JSON.parse(readFileSync(join(sharedFixture, 'fixture-summary.json'), 'utf8'));
    const dkaRoot = join(sharedFixture, 'sources/dka');
    const doaRoot = join(sharedFixture, 'sources/doa');
    const dkaFiles = [
      ['12-01-04', 'v0.2', 'domain', '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md'],
      ['12-01-05', 'v0.1', 'domain', '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md'],
      ['12-01-06', 'v0.1', 'domain', '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md'],
      ['14-03', 'v0.2', 'acceptance', '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md'],
    ] as const;
    anchors = dkaFiles.map(([entry_id, version, role, rel]) => ({ entry_id, version, role, sha256: sha(join(dkaRoot, rel)) }));
    doaHashes = {
      base: sha(join(doaRoot, 'contracts/domain-ontology-contract-v1.json')),
      ext: sha(join(doaRoot, 'contracts/recall-monthly-v1.json')),
      shape: sha(join(doaRoot, 'ontology/validation/recall-monthly-shapes.json')),
      lock: sha(join(doaRoot, 'contracts/recall-monthly-locks.json')),
    };
    const lock = JSON.parse(readFileSync(join(doaRoot, 'contracts/recall-monthly-locks.json'), 'utf8'));
    contracts = {
      c122: lock.contracts.find((c: any) => c.version === '1.2.2').sha256,
      c131: lock.contracts.find((c: any) => c.version === '1.3.1').sha256,
    };
    const mcpRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../ao-mcp');
    const decisionRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../ao-recall-decision');
    buildDigest = computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)!;
    const { publicKey, privateKey: sk } = generateKeyPairSync('ed25519');
    privateKey = sk;
    pinnedIssuers = [{
      authority_id: 'DAPM', issuer_id: 'DAPM-R01-CORE', key_id: 'r01-core-key-1',
      public_key_pem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      public_key_sha256: sha256Hex(publicKey.export({ type: 'spki', format: 'pem' })),
      valid_from: '2026-12-01T00:00:00+08:00', valid_to: KEY_VALID_TO,
    }];
    releaseRoot = join(work, 'release');
    mkdirSync(releaseRoot);
    writeFileSync(join(releaseRoot, 'candidate.sha256'), 'r01-core-cand\n');
    writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"r01":true}\n');
    writeFileSync(join(releaseRoot, 'RELEASE.sha256'), 'r01-release\n');
  });

  afterAll(() => {
    for (const d of cleanups) rmSync(d, { recursive: true, force: true });
  });

  function makeScenario(label: string) {
    const dir = mkdtempSync(join(work, `sc-${label}-`));
    const trustRoot = join(dir, 'trust');
    mkdirSync(trustRoot, { mode: 0o700 });
    chmodSync(trustRoot, 0o700);
    const dbPath = join(dir, 'runtime.sqlite');
    const env = {
      DDA_CONTRACT_PATH: join(sharedFixture, 'sources/dda/domain-data-contract-v1.json'),
      DKA_ROOT: join(sharedFixture, 'sources/dka'),
      DOA_ROOT: join(sharedFixture, 'sources/doa'),
      AO_RECALL_SNAPSHOTS_DIR: join(sharedFixture, 'snapshots'),
      AO_RUNTIME_DB_PATH: dbPath,
    };
    const preStore = openRecallStore(dbPath); preStore.close();
    const statePath = join(dir, 'state', 'revocation-state.json');
    const releaseLockPath = join(trustRoot, 'release-lock.json');
    writeFileSync(releaseLockPath, `${JSON.stringify({
      schema_version: 'ao-recall-daily-release-lock/1', document_kind: 'daily_release_lock',
      release_root: releaseRoot,
      candidate_manifest_sha256: sha(join(releaseRoot, 'candidate.sha256')),
      release_manifest_sha256: sha(join(releaseRoot, 'release-manifest.json')),
      release_sha256_file_digest: sha(join(releaseRoot, 'RELEASE.sha256')),
      build_digest: buildDigest, config_sha256: computeDailyConfigDigest(env),
    })}\n`);

    const writeExcl = (opts: Record<string, unknown> = {}) => {
      const obj: Record<string, unknown> = {
        schema_version: 'ao-recall-exclusion-basis/1', source_kind: 'ao_recall_anomaly_ruling',
        source_id: 'EXCL-R01', authority: 'unit', responsibility: 'unit', status: 'active',
        snapshot_id: 'SNAP-202611-002', manifest_sha256: summary.manifest_sha256,
        db_path_sha256: computeDailyDbPathSha256(env), as_of: T0,
        expires_exclusive: V11_EXP, rulings: [], ...opts,
      };
      writeFileSync(join(trustRoot, 'exclusion-basis.json'), `${JSON.stringify(obj)}\n`);
      return sha(join(trustRoot, 'exclusion-basis.json'));
    };
    const writeGrant = (opts: {
      grantId: string; longTerm?: boolean; validFrom?: string; qualOverrides?: Record<string, unknown>;
      revOverrides?: Record<string, unknown>; exclOverrides?: Record<string, unknown>;
    }) => {
      const exclSha = writeExcl({
        as_of: opts.validFrom ?? T0,
        ...(opts.longTerm ? { term_type: 'until_revoked', expires_exclusive: undefined } : {}),
        ...(opts.exclOverrides ?? {}),
      });
      const qBase: Record<string, unknown> = {
        binding_kind: 'daily_formal_v1', list_purpose: 'operational_candidate_list',
        grant_id: opts.grantId, issuer_id: 'DAPM-R01-CORE', key_id: 'r01-core-key-1',
        authority_ref: 'DAPM-R01-CORE/test', snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2',
        snapshot_contract_sha256: contracts.c122, consumption_contract_version: '1.3.1',
        consumption_contract_sha256: contracts.c131, processing_version: 'member-monthly-snapshot-v2',
        coverage_min_month: '2024-01', coverage_max_month: '2026-11', dda_manifest_sha256: summary.manifest_sha256,
        dka_tag: 'member-recall-2026.12.14', dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
        dka_anchors: anchors, doa_base_version: '0.2.0-draft', doa_monthly_version: '0.3.0-draft',
        doa_base_sha256: doaHashes.base, doa_extension_sha256: doaHashes.ext, doa_shape_sha256: doaHashes.shape,
        doa_lock_sha256: doaHashes.lock,
        candidate_manifest_sha256: sha(join(releaseRoot, 'candidate.sha256')),
        release_manifest_sha256: sha(join(releaseRoot, 'release-manifest.json')),
        release_sha256_file_digest: sha(join(releaseRoot, 'RELEASE.sha256')),
        release_lock_sha256: sha(releaseLockPath), build_digest: buildDigest,
        config_sha256: computeDailyConfigDigest(env), runtime_db_path_sha256: computeDailyDbPathSha256(env),
        allowed_store_codes: [STORE_A, STORE_B],
        allowed_actions: [...DAILY_FORMAL_ACTIONS], allowed_tools: [...DAILY_FORMAL_TOOLS],
        exclusion_source_sha256: exclSha, exclusion_decisions_digest: sha256Hex(canonicalJson([])),
        valid_from: opts.validFrom ?? T0, expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}),
        ...(opts.qualOverrides ?? {}),
      };
      const envelope = (schema: string, kind: string, payload: Record<string, unknown>) => ({
        schema_version: schema, document_kind: kind, payload,
        signature: {
          alg: 'Ed25519', key_id: 'r01-core-key-1',
          signature: sign(null, Buffer.from(canonicalJson({ schema_version: schema, payload }), 'utf8'), privateKey).toString('base64url'),
        },
      });
      const qPath = join(trustRoot, 'qualification.json');
      writeFileSync(qPath, `${JSON.stringify(envelope('ao-recall-daily-qualification/1', 'daily_qualification_grant', qBase))}\n`);
      const qSha = sha(qPath);
      const rBase: Record<string, unknown> = {
        grant_id: opts.grantId, qualification_sha256: qSha, status: 'active', revocation_seq: 1,
        effective_at: T0,
        expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}),
        reason: null, ...(opts.revOverrides ?? {}),
      };
      writeFileSync(join(trustRoot, 'revocation.json'), `${JSON.stringify(envelope('ao-recall-daily-revocation/1', 'daily_qualification_revocation', rBase))}\n`);
      return { qPath, qSha };
    };
    const load = (nowIso: string) => loadDailyQualification(env, {
      trustRootDir: trustRoot, runtimeRoot: releaseRoot, actualBuildDigest: buildDigest,
      pinnedIssuers, revocationStatePath: statePath, now: new Date(nowIso),
    });
    const init = (nowIso: string) => initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: statePath, pinnedIssuers, now: new Date(nowIso),
    });
    const ledgerGrants = () => JSON.parse(readFileSync(statePath, 'utf8')).grants;
    return { dir, trustRoot, dbPath, env, statePath, writeExcl, writeGrant, load, init, ledgerGrants };
  }

  function makeMembers() {
    return [STORE_A, STORE_B].flatMap((store, si) =>
      Array.from({ length: 12 }, (_, i) => ({
        member_key: `mk_${String(si * 100 + i + 1).padStart(64, '0')}`,
        active_months: ['2025-01', '2026-01'], first_order_date: '2025-01-05',
        latest_store_code: store, reachable: true,
      })));
  }
  function createBatchUnder(store: any, binding: DailyRecallBinding, nowIso: string) {
    const createdMs = new Date(nowIso).getTime();
    const now = () => new Date(createdMs);
    const segs = [{ store_code: STORE_A, bucket: 'B2' as const, activity_tier: 'all' as const }, { store_code: STORE_B, bucket: 'B2' as const, activity_tier: 'all' as const }];
    const pv = previewRecallBatch(
      { snapshot: snapOf(binding), stat_month: '2026-10', seed: 'r01-seed', holdout_ratio: 0.2, segments: segs, members: makeMembers() },
      { store, traceability: traceOf(binding), now },
    );
    if (!pv.ok) throw new Error('preview failed');
    const iss = issueRecallBatch(
      { run_id: pv.data.run_id, gate_token: pv.data.gate_token, snapshot: snapOf(binding), stat_month: '2026-10', seed: 'r01-seed', holdout_ratio: 0.2, segments: segs, members: makeMembers() },
      { store, traceability: traceOf(binding), now },
    );
    if (!iss.ok) throw new Error('issue failed');
    return { batchId: iss.data.batch_id, runId: pv.data.run_id, gateToken: pv.data.gate_token, ticket: iss.data.approval_ticket, summaryDigest: iss.data.summary_digest, expiresAtMs: Date.parse(pv.data.expires_at) };
  }

  it('R01-AC1 显式长期跨原30天有效；缺 term_type/未知类型/远期占位不推定长期，短期原语义不变', () => {
    const s = makeScenario('ac1');
    s.writeGrant({ grantId: 'G_LONG_1', longTerm: true });
    s.init(T0);
    expect(() => s.load('2027-06-01T00:00:00+08:00')).not.toThrow();
    const loaded = s.load('2028-02-01T00:00:00+08:00');
    expect(loaded.binding.term_type).toBe('until_revoked');
    expect(loaded.binding.expires_exclusive).toBeUndefined();
    expect(isRecall002DailyBinding(loaded.binding, { now: new Date('2030-01-01T00:00:00Z'), requiredActions: ['batch_issue'] })).toBe(true);
    expect(isRecall002DailyBinding(loaded.binding, { now: new Date(T0) })).toBe(true);

    // 生效起点之前拒绝
    expect(() => s.load('2026-12-24T10:00:00+08:00')).toThrow();
    // 远期占位 / null 占位 / 未知 term_type / 缺 term_type 且无到期：独立新账本场景走 init，拒绝且不创建账本
    const negCases: Array<[string, Record<string, unknown>, boolean]> = [
      ['ph', { expires_exclusive: '2099-01-01T00:00:00Z' }, true],
      ['nul', { expires_exclusive: null }, true],
      ['forever', { term_type: 'forever' }, true],
      ['missing', { expires_exclusive: undefined }, false],
    ];
    for (const [tag, ov, lt] of negCases) {
      const n = makeScenario(`neg-${tag}`);
      n.writeGrant({ grantId: `GRANT_NEG_${tag.toUpperCase()}`, longTerm: lt, qualOverrides: ov });
      expect(() => n.init(T0)).toThrow();
      expect(existsSync(n.statePath)).toBe(false);
    }
    const ld = makeScenario('neg-load');
    ld.writeGrant({ grantId: 'GRANT_BASE_L', longTerm: true });
    ld.init(T0);
    ld.writeGrant({ grantId: 'GRANT_BASE_L', longTerm: true, qualOverrides: { expires_exclusive: '2099-01-01T00:00:00Z' } });
    expect(() => ld.load(T_CUT)).toThrow(/长期日常资格期限字段无效/);
    ld.writeGrant({ grantId: 'GRANT_BASE_L', longTerm: true, qualOverrides: { term_type: 'forever' } });
    expect(() => ld.load(T_CUT)).toThrow(/term_type 期限类型无效/);

    // 短期原语义：在 v11 到期前可加载，到期后拒绝
    const ss = makeScenario('short');
    ss.writeGrant({ grantId: 'G_SHORT', longTerm: false });
    ss.init(T0);
    expect(() => ss.load('2027-01-23T10:00:00+08:00')).not.toThrow();
    expect(() => ss.load(V11_EXP)).toThrow();
  });

  it('R01-AC2 配套撤回/排除文件长期化、公钥窗口存量与新签发分离、撤回优先于公钥到期', () => {
    const s = makeScenario('ac2');
    s.writeGrant({ grantId: 'GRANT_LONG_1', longTerm: true });
    s.init(T0);
    expect(() => s.load('2027-02-01T00:00:00+08:00')).not.toThrow();
    expect(() => s.load('2027-12-13T23:00:00+08:00')).not.toThrow();
    expect(() => s.load(KEY_VALID_TO)).not.toThrow();
    expect(() => s.load('2028-06-01T00:00:00+08:00')).not.toThrow();
    expect(s.load('2028-06-01T00:00:00+08:00').externalKnowledge).toEqual({ valid_from: '2026-12-14', expires_exclusive: '2027-12-14' });

    // 2027-12-14 后新发 G2（自填旧 valid_from/effective_at 与 continuation）禁止登记进账本
    const v11 = makeScenario('ac2-pred');
    v11.writeGrant({ grantId: 'GRANT_LONG_1', longTerm: true });
    v11.init(T0);
    const l1 = v11.load(T_CUT);
    const c = {
      predecessor_grant_id: 'GRANT_LONG_1',
      predecessor_qualification_sha256: l1.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(l1.binding)),
      predecessor_expires_exclusive: '2028-01-01T00:00:00+08:00',
    };
    v11.writeGrant({
      grantId: 'G2_NEW', longTerm: true,
      qualOverrides: { continuation: c },
      revOverrides: { effective_at: T_CUT },
    });
    expect(() => v11.load('2028-01-01T00:00:00+08:00')).toThrow(/公钥/);
    expect(v11.ledgerGrants().G2_NEW).toBeUndefined();

    // 已登记资格在 2028 年做 active 状态推进（自填旧 effective_at）拒绝；已验签撤回在 2028 年仍落墓碑
    expect(() => v11.load(T_CUT)).not.toThrow();
    v11.writeGrant({
      grantId: 'GRANT_LONG_1', longTerm: true,
      revOverrides: { revocation_seq: 2, effective_at: '2027-12-01T00:00:00+08:00' },
    });
    expect(() => v11.load('2028-01-01T00:00:00+08:00')).toThrow(/公钥/);
    v11.writeGrant({
      grantId: 'GRANT_LONG_1', longTerm: true,
      revOverrides: { status: 'revoked', revocation_seq: 3, effective_at: '2028-01-01T00:00:00+08:00' },
    });
    expect(() => v11.load('2028-01-01T00:00:00+08:00')).toThrow(/撤回/);
    v11.writeGrant({ grantId: 'GRANT_LONG_1', longTerm: true });
    expect(() => v11.load('2028-01-02T00:00:00+08:00')).toThrow(/撤回/);

    // 配套文件携带 expires_exclusive 占位拒绝
    const s2 = makeScenario('ac2-excl');
    s2.writeGrant({ grantId: 'G_EX', longTerm: true, exclOverrides: { expires_exclusive: '2099-01-01T00:00:00Z' } });
    s2.init(T0);
    expect(() => s2.load(T_CUT)).toThrow();
    const s3 = makeScenario('ac2-rev');
    expect(() => {
      s3.writeGrant({ grantId: 'G_RV', longTerm: true, revOverrides: { expires_exclusive: '2099-01-01T00:00:00Z' } });
      s3.init(T0);
      s3.load(T_CUT);
    }).toThrow();
    const s4 = makeScenario('ac2-rev-noterm');
    s4.writeGrant({ grantId: 'GRANT_R_NT', longTerm: true });
    s4.init(T0);
    s4.writeGrant({ grantId: 'GRANT_R_NT', longTerm: true, revOverrides: { term_type: undefined } });
    expect(() => s4.load(T_CUT)).toThrow(/撤回记录期限类型无效/);
    const s5 = makeScenario('ac2-rev-noterm2');
    s5.writeGrant({ grantId: 'GRANT_R_NT2', longTerm: true, revOverrides: { term_type: undefined } });
    expect(() => s5.init(T0)).toThrow(/撤回记录期限类型无效/);
    expect(existsSync(s5.statePath)).toBe(false);
  });

  it('R01-AC3 签名认可一次性接续：新增新 grant 账本项、不改前驱项、反例拒绝、防回退', () => {
    const s = makeScenario('ac3');
    s.writeGrant({ grantId: 'G_V11', longTerm: false });
    s.init(T0);
    const v11Loaded = s.load(T0);
    const cont = {
      predecessor_grant_id: 'G_V11',
      predecessor_qualification_sha256: v11Loaded.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(v11Loaded.binding)),
      predecessor_expires_exclusive: V11_EXP,
    };
    const predBefore = JSON.stringify(s.ledgerGrants().G_V11);
    s.writeGrant({ grantId: 'G_LONG', longTerm: true, qualOverrides: { continuation: cont } });
    expect(() => s.load(T_CUT)).not.toThrow();
    expect(JSON.stringify(s.ledgerGrants().G_V11)).toBe(predBefore);
    expect(s.ledgerGrants().G_LONG.qualification_sha256).toBe(sha(s.trustRoot + '/qualification.json'));
    const stateShaAfterFirst = sha(s.statePath);
    expect(() => s.load('2027-06-01T00:00:00+08:00')).not.toThrow();
    expect(sha(s.statePath)).toBe(stateShaAfterFirst);

    // 负例：非 continuation 新 grant 不自动登记
    const sNoCont = makeScenario('ac3-nocont');
    sNoCont.writeGrant({ grantId: 'G_A', longTerm: true });
    sNoCont.init(T0);
    sNoCont.writeGrant({ grantId: 'G_B', longTerm: true });
    expect(() => sNoCont.load(T_CUT)).toThrow(/账本/);

    // 负例：前驱已撤回时禁止接续且不写新条目
    const sRev = makeScenario('ac3-pred-rev');
    sRev.writeGrant({ grantId: 'G_V11', longTerm: false });
    sRev.init(T0);
    const revLoaded = sRev.load(T0);
    const contRev = {
      ...cont,
      predecessor_qualification_sha256: revLoaded.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(revLoaded.binding)),
    };
    sRev.writeGrant({ grantId: 'G_V11', longTerm: false, revOverrides: { status: 'revoked', reason: 'revoke' } });
    expect(() => sRev.load(T_CUT)).toThrow();
    sRev.writeGrant({ grantId: 'G_LONG', longTerm: true, qualOverrides: { continuation: contRev } });
    expect(() => sRev.load(T_CUT)).toThrow();
    expect(sRev.ledgerGrants().G_LONG).toBeUndefined();

    // 负例：前驱摘要错配（自签但摘要与账本前驱不符）拒绝
    const sWrong = makeScenario('ac3-wrong');
    sWrong.writeGrant({ grantId: 'G_V11', longTerm: false });
    sWrong.init(T0);
    sWrong.writeGrant({
      grantId: 'G_LONG', longTerm: true,
      qualOverrides: { continuation: { ...cont, predecessor_qualification_sha256: '0'.repeat(64) } },
    });
    expect(() => sWrong.load(T_CUT)).toThrow();

    // 负例：晚于前驱原到期日才首次接续拒绝（本场景自身前驱；now 在公钥窗口内隔离唯一原因）
    const sLate = makeScenario('ac3-late');
    sLate.writeGrant({ grantId: 'GRANT_V11_LATE', longTerm: false });
    sLate.init(T0);
    const lvLate = sLate.load(T0);
    const contLate = {
      predecessor_grant_id: 'GRANT_V11_LATE', predecessor_qualification_sha256: lvLate.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(lvLate.binding)), predecessor_expires_exclusive: V11_EXP,
    };
    sLate.writeGrant({ grantId: 'GRANT_LONG_LATE', longTerm: true, qualOverrides: { continuation: contLate } });
    expect(() => sLate.load('2027-01-24T00:00:00+08:00')).toThrow(/前驱日常资格已过原有效期/);
    expect(sLate.ledgerGrants().GRANT_LONG_LATE).toBeUndefined();
    sLate.writeGrant({ grantId: 'GRANT_LONG_LATE', longTerm: true, qualOverrides: { continuation: contLate }, revOverrides: { effective_at: '2027-02-01T00:00:00+08:00' } });
    expect(() => sLate.load('2027-01-10T00:00:00+08:00')).toThrow(/撤回状态未生效/);
    expect(sLate.ledgerGrants().GRANT_LONG_LATE).toBeUndefined();

    // M15：撤回墓碑后即使以更高 seq 恢复 active 也拒绝（精确命中 prev.revoked）
    const sSelf = makeScenario('self-rev');
    sSelf.writeGrant({ grantId: 'GRANT_SELF', longTerm: true });
    sSelf.init(T0);
    sSelf.load(T_CUT);
    sSelf.writeGrant({ grantId: 'GRANT_SELF', longTerm: true, revOverrides: { status: 'revoked', revocation_seq: 5, effective_at: '2026-12-26T00:00:00+08:00' } });
    expect(() => sSelf.load('2026-12-26T01:00:00+08:00')).toThrow(/已撤回/);
    sSelf.writeGrant({ grantId: 'GRANT_SELF', longTerm: true, revOverrides: { revocation_seq: 99, effective_at: '2027-01-01T00:00:00+08:00' } });
    expect(() => sSelf.load('2027-01-02T00:00:00+08:00')).toThrow(/曾被撤回/);
  });

  it('R01-AC5 跨原到期日与 v11->新构建接续：原批复盘/锁后可查、未过期审批导出可用、伪造绑定/范围扩张拒绝', () => {
    const s = makeScenario('ac5');
    s.writeGrant({ grantId: 'G_V11', longTerm: false });
    s.init(T0);
    const v11Loaded = s.load(T0);
    const store = openRecallStore(s.dbPath);
    try {
      // 模拟 v11 发布构建 digest 与候选新构建 digest 不同（原批内嵌 v11 binding）
      const priorV11Binding = { ...v11Loaded.binding, build_digest: 'a1'.repeat(32) } as DailyRecallBinding;
      const batchInfo = createBatchUnder(store, priorV11Binding, '2026-12-24T12:00:00+08:00');
      const storedBatch = store.getBatch(batchInfo.batchId)!;
      expect(storedBatch.traceability.daily_binding?.build_digest).toBe('a1'.repeat(32));

      const cont = {
        predecessor_grant_id: 'G_V11',
        predecessor_qualification_sha256: v11Loaded.qualificationSha256,
        predecessor_binding_sha256: sha256Hex(canonicalJson(priorV11Binding)),
        predecessor_expires_exclusive: V11_EXP,
      };
      s.writeGrant({
        grantId: 'G_LONG', longTerm: true,
        qualOverrides: { continuation: cont },
      });
      // 未过期在途：切换后 12:00（30 分钟票据/凭证 TTL 内）审批并导出
      const longLoaded = s.load('2026-12-24T12:03:00+08:00');
      expect(() => recordHumanBatchDecision(
        { approval_ticket: batchInfo.ticket, decision: 'approved', approver_id: 'tester', expected_summary_digest: batchInfo.summaryDigest },
        { store, now: () => new Date('2026-12-24T12:05:00+08:00'), currentDailyBinding: longLoaded.binding } as any,
      )).not.toThrow();
      const exportDeps = {
        store, traceability: traceOf(longLoaded.binding), now: () => new Date('2026-12-24T12:10:00+08:00'),
        exportDir: join(s.dir, 'export'), hmacKey: Buffer.from('0123456789abcdef0123456789abcdef', 'utf8'),
      };
      expect(() => exportRecallBatch(
        { run_id: batchInfo.runId, gate_token: batchInfo.gateToken, batch_id: batchInfo.batchId, dka_entry_versions: priorV11Binding.dka_anchors.map((a) => `${a.entry_id}+${a.version}`).join(','), skill_version: '0.1.0' },
        exportDeps,
      )).not.toThrow();
      // 重复导出同一 gate token 拒绝
      expect(() => exportRecallBatch(
        { run_id: batchInfo.runId, gate_token: batchInfo.gateToken, batch_id: batchInfo.batchId, dka_entry_versions: priorV11Binding.dka_anchors.map((a) => `${a.entry_id}+${a.version}`).join(','), skill_version: '0.1.0' },
        exportDeps,
      )).toThrow();

      // 第二个原批跨原到期日（2027-02-01 > 2027-01-23）复盘写入与读取
      const batch2 = createBatchUnder(store, priorV11Binding, '2026-12-26T10:00:00+08:00');
      const laterNow = () => new Date('2027-02-01T12:00:00+08:00');
      const stored2 = store.getBatch(batch2.batchId)!;
      const outcomes = stored2.strata.map((st) => ({
        store_code: st.store_code, bucket: st.bucket, treatment_count: st.treatment_count,
        control_count: st.control_count, treatment_returned: Math.floor(st.treatment_count / 3),
        control_returned: Math.floor(st.control_count / 5), historical_p0: null,
      }));
      expect(() => reviewRecallBatch(
        { batch_id: batch2.batchId, issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snapOf(longLoaded.binding), stat_month: '2026-10', strata_outcomes: outcomes },
        { store, traceability: traceOf(longLoaded.binding), now: laterNow },
      )).not.toThrow();
      expect(store.getReview(batch2.batchId)).not.toBeNull();

      // 伪造历史 binding（篡改 build_digest 使 predecessor_binding_sha256 不匹配）拒绝复盘且不改锁
      const tamperedPrior = { ...priorV11Binding, build_digest: 'b2'.repeat(32) };
      const batch3 = createBatchUnder(store, priorV11Binding, '2026-12-27T10:00:00+08:00');
      const realB3 = store.getBatch(batch3.batchId)!;
      const fakeStore3 = new Proxy(store as any, {
        get(t, prop, r) {
          if (prop === 'getBatch') return () => ({ ...realB3, traceability: { ...realB3.traceability, daily_binding: tamperedPrior } });
          const val = Reflect.get(t, prop, r); return typeof val === 'function' ? val.bind(t) : val;
        },
      }) as any;
      expect(() => reviewRecallBatch(
        { batch_id: batch3.batchId, issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snapOf(longLoaded.binding), stat_month: '2026-10', strata_outcomes: outcomes },
        { store: fakeStore3, traceability: traceOf(longLoaded.binding), now: laterNow },
      )).toThrow();

      // 当前长期资格缩窄门店范围（不含 STORE_B）：含 STORE_B 的新批次操作拒绝范围越权
      // 另建单店批（仅 STORE_A）与含双店批对照：双店批在 current 收窄后应被拒
      const sNarrow = makeScenario('ac5-narrow');
      sNarrow.writeGrant({ grantId: 'G_V11', longTerm: false });
      sNarrow.init(T0);
      const vN = sNarrow.load(T0);
      const nStore = openRecallStore(sNarrow.dbPath);
      try {
        const nPrior = { ...vN.binding, build_digest: 'a1'.repeat(32) } as DailyRecallBinding;
        const info = createBatchUnder(nStore, nPrior, '2026-12-24T11:00:00+08:00');
        sNarrow.writeGrant({
          grantId: 'G_LONG_N', longTerm: true,
          qualOverrides: {
            allowed_store_codes: [STORE_A],
            continuation: {
              predecessor_grant_id: 'G_V11', predecessor_qualification_sha256: vN.qualificationSha256,
              predecessor_binding_sha256: sha256Hex(canonicalJson(nPrior)), predecessor_expires_exclusive: V11_EXP,
            },
          },
        });
        const narrowLoaded = sNarrow.load(T_CUT);
        const nBatch = nStore.getBatch(info.batchId)!;
        expect(() => reviewRecallBatch(
          { batch_id: info.batchId, issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snapOf(narrowLoaded.binding), stat_month: '2026-10',
            strata_outcomes: nBatch.strata.map((st) => ({ store_code: st.store_code, bucket: st.bucket, treatment_count: st.treatment_count, control_count: st.control_count, treatment_returned: 1, control_returned: 1, historical_p0: null })) },
          { store: nStore, traceability: traceOf(narrowLoaded.binding), now: () => new Date('2027-02-01T12:00:00+08:00') },
        )).toThrow();
        void nPrior;
      } finally {
        nStore.close();
      }

      // 错库（AO_RUNTIME_DB_PATH 指向另一路径）加载长期资格拒绝
      const wrongDbEnv = { ...s.env, AO_RUNTIME_DB_PATH: join(s.dir, 'wrong-other.sqlite') };
      expect(() => loadDailyQualification(wrongDbEnv, {
        trustRootDir: s.trustRoot, runtimeRoot: releaseRoot, actualBuildDigest: buildDigest,
        pinnedIssuers, revocationStatePath: s.statePath, now: new Date('2027-02-01T12:00:00+08:00'),
      })).toThrow(/运行库身份/);
    } finally {
      store.close();
    }
  });

  it('R01-AC3b 非绑定可信私钥签发/伪造签名接续拒绝，错版 release-lock/build_digest 拒绝', () => {
    const s = makeScenario('forgery');
    s.writeGrant({ grantId: 'GRANT_V11_F', longTerm: false });
    s.init(T0);
    const { privateKey: otherKey } = generateKeyPairSync('ed25519');
    // 用不在固定公钥表的私钥签发（key_id 相同但签名不验过）
    const qPath = join(s.trustRoot, 'qualification.json');
    const parsed = JSON.parse(readFileSync(qPath, 'utf8'));
    parsed.payload.term_type = 'until_revoked';
    delete parsed.payload.expires_exclusive;
    parsed.signature.signature = sign(null, Buffer.from(canonicalJson({ schema_version: parsed.schema_version, payload: parsed.payload }), 'utf8'), otherKey).toString('base64url');
    writeFileSync(qPath, `${JSON.stringify(parsed)}\n`);
    expect(() => s.load(T_CUT)).toThrow(/签名校验|未生效/);

    // 错版：build_digest 与当前加载 dist 不一致
    const sVer = makeScenario('wrongver');
    sVer.writeGrant({ grantId: 'GRANT_VER_1', longTerm: true, qualOverrides: { build_digest: 'c3'.repeat(32) } });
    sVer.init(T0);
    expect(() => sVer.load(T_CUT)).toThrow(/构建身份/);
  });

  const mkCont = (qSha: string, predGrantId: string, priorB: DailyRecallBinding) => ({
    predecessor_grant_id: predGrantId, predecessor_qualification_sha256: qSha,
    predecessor_binding_sha256: sha256Hex(canonicalJson(priorB)), predecessor_expires_exclusive: V11_EXP,
  });
  const proxyBatch = (real: any, fakeB: any) => new Proxy(real, {
    get(t, prop, r) {
      if (prop === 'getBatch') return () => fakeB;
      const val = Reflect.get(t, prop, r); return typeof val === 'function' ? val.bind(t) : val;
    },
  }) as any;
  const outcomesFor = (batch: any) => batch.strata.map((st: any) => ({
    store_code: st.store_code, bucket: st.bucket, treatment_count: st.treatment_count,
    control_count: st.control_count, treatment_returned: 1, control_returned: 0, historical_p0: null,
  }));

  it('R01-F4 active 账本写入在全来源/排除校验通过后才提交，晚阶段失败不污染账本且修正后可恢复；S2 前驱事后标记撤回不连带', () => {
    const s = makeScenario('f4-late');
    s.writeGrant({ grantId: 'GRANT_V11_F4', longTerm: false });
    s.init(T0);
    const lv = s.load(T0);
    const cont = mkCont(lv.qualificationSha256, 'GRANT_V11_F4', lv.binding);

    s.writeGrant({ grantId: 'GRANT_LONG_F4', longTerm: true, qualOverrides: { continuation: cont, build_digest: 'd4'.repeat(32) } });
    expect(() => s.load(T_CUT)).toThrow(/构建身份/);
    expect(s.ledgerGrants().GRANT_LONG_F4).toBeUndefined();

    s.writeGrant({ grantId: 'GRANT_LONG_F4', longTerm: true, qualOverrides: { continuation: cont } });
    const exclPath = join(s.trustRoot, 'exclusion-basis.json');
    const goodExcl = readFileSync(exclPath, 'utf8');
    writeFileSync(exclPath, goodExcl + " ");
    expect(() => s.load(T_CUT)).toThrow(/排除/);
    expect(s.ledgerGrants().GRANT_LONG_F4).toBeUndefined();

    writeFileSync(exclPath, goodExcl);
    expect(() => s.load(T_CUT)).not.toThrow();
    expect(s.ledgerGrants().GRANT_LONG_F4.qualification_sha256).toBe(s.load(T_CUT).qualificationSha256);

    const ledgerJson = JSON.parse(readFileSync(s.statePath, 'utf8'));
    ledgerJson.grants.GRANT_V11_F4.revoked = true;
    writeFileSync(s.statePath, JSON.stringify(ledgerJson));
    expect(() => s.load('2027-03-01T00:00:00+08:00')).not.toThrow();
  });

  it('R01-AC5c 定向变异守卫：原批创建时间上下界、来源精确匹配、导出与审批的当前门店范围', () => {
    const s = makeScenario('mut-time');
    s.writeGrant({ grantId: 'GRANT_V11_MT', longTerm: false });
    s.init(T0);
    const lv = s.load(T0);
    const store = openRecallStore(s.dbPath);
    try {
      const info = createBatchUnder(store, lv.binding, '2026-12-24T11:00:00+08:00');
      const realB = store.getBatch(info.batchId)!;
      s.writeGrant({
        grantId: 'GRANT_LONG_MT', longTerm: true,
        qualOverrides: { continuation: mkCont(lv.qualificationSha256, 'GRANT_V11_MT', lv.binding) },
      });
      const longB = s.load(T_CUT).binding;
      const runReview = (fakeB: any) => reviewRecallBatch(
        { batch_id: info.batchId, issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snapOf(longB), stat_month: '2026-10', strata_outcomes: outcomesFor(realB) },
        { store: proxyBatch(store, fakeB), traceability: traceOf(longB), now: () => new Date('2027-02-01T12:00:00+08:00') },
      );
      expect(() => runReview({ ...realB, created_at: V11_EXP })).toThrow();
      expect(store.getReview(info.batchId)).toBeNull();
      expect(() => runReview({ ...realB, created_at: '2026-12-24T09:00:00+08:00' })).toThrow();
      expect(store.getReview(info.batchId)).toBeNull();
    } finally { store.close(); }

    // M9：prior 来源 dka_commit 与 current 不同，但 cont 哈希按 priorAlt 计算（哈希匹配）-> 唯一拦截源是来源精确匹配
    const s9 = makeScenario('mut-source');
    s9.writeGrant({ grantId: 'GRANT_V11_M9', longTerm: false });
    s9.init(T0);
    const lv9 = s9.load(T0);
    const priorAlt = { ...lv9.binding, dka_commit: 'f'.repeat(40) } as DailyRecallBinding;
    const st9 = openRecallStore(s9.dbPath);
    try {
      const i9 = createBatchUnder(st9, lv9.binding, '2026-12-24T11:00:00+08:00');
      const real9 = st9.getBatch(i9.batchId)!;
      s9.writeGrant({
        grantId: 'GRANT_LONG_M9', longTerm: true,
        qualOverrides: { continuation: mkCont(lv9.qualificationSha256, 'GRANT_V11_M9', priorAlt) },
      });
      const long9 = s9.load(T_CUT).binding;
      expect(() => reviewRecallBatch(
        { batch_id: i9.batchId, issue_snapshot_id: 'SNAP-202611-002', review_snapshot: snapOf(long9), stat_month: '2026-10', strata_outcomes: outcomesFor(real9) },
        { store: proxyBatch(st9, { ...real9, traceability: { ...real9.traceability, daily_binding: priorAlt } }), traceability: traceOf(long9), now: () => new Date('2027-02-01T12:00:00+08:00') },
      )).toThrow(/不符|不一致/);
      expect(st9.getReview(i9.batchId)).toBeNull();
    } finally { st9.close(); }

    // M11a + S3：含双店的已批准/未批准原批，当前长期资格缩窄到仅 STORE_A -> 导出与审批均拒绝
    const sEs = makeScenario('mut-scope');
    sEs.writeGrant({ grantId: 'GRANT_V11_ES', longTerm: false });
    sEs.init(T0);
    const lvEs = sEs.load(T0);
    const stEs = openRecallStore(sEs.dbPath);
    try {
      const infoA = createBatchUnder(stEs, lvEs.binding, '2026-12-24T11:00:00+08:00');
      recordHumanBatchDecision(
        { approval_ticket: infoA.ticket, decision: 'approved', approver_id: 't', expected_summary_digest: infoA.summaryDigest },
        { store: stEs, now: () => new Date('2026-12-24T11:05:00+08:00'), currentDailyBinding: lvEs.binding },
      );
      const infoPending = createBatchUnder(stEs, lvEs.binding, '2026-12-24T11:00:00+08:00');
      sEs.writeGrant({
        grantId: 'GRANT_LONG_ES', longTerm: true,
        qualOverrides: {
          allowed_store_codes: [STORE_A],
          continuation: mkCont(lvEs.qualificationSha256, 'GRANT_V11_ES', lvEs.binding),
        },
      });
      const narrowB = sEs.load('2026-12-24T11:08:00+08:00').binding;
      expect(() => exportRecallBatch(
        { run_id: infoA.runId, gate_token: infoA.gateToken, batch_id: infoA.batchId, dka_entry_versions: lvEs.binding.dka_anchors.map((a) => `${a.entry_id}+${a.version}`).join(','), skill_version: '0.1.0' },
        { store: stEs, traceability: traceOf(narrowB), now: () => new Date('2026-12-24T11:10:00+08:00'), exportDir: join(sEs.dir, 'exp'), hmacKey: Buffer.from('0123456789abcdef0123456789abcdef', 'utf8') },
      )).toThrow(/不在 002 日常正式资格获准范围/);
      expect(existsSync(join(sEs.dir, 'exp', infoA.batchId))).toBe(false);

      expect(() => recordHumanBatchDecision(
        { approval_ticket: infoPending.ticket, decision: 'approved', approver_id: 't', expected_summary_digest: infoPending.summaryDigest },
        { store: stEs, now: () => new Date('2026-12-24T11:05:00+08:00'), currentDailyBinding: narrowB },
      )).toThrow(/不在 002 日常正式资格获准范围/);
      expect(stEs.getLatestApproval(infoPending.batchId)).toBeNull();
    } finally { stEs.close(); }
  });
});
