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
  initializeDailyRevocationState,
  isRecall002DailyBinding,
  issueRecallBatch,
  loadDailyQualification,
  openRecallStore,
  previewRecallBatch,
  recordHumanBatchDecision,
  sha256Hex,
} from '@ao/core';
import type { DailyRecallBinding, RecallMemberRecord, RecallSnapshotMeta } from '@ao/core';
import type { PinnedDailyIssuerKey } from '@ao/core';
import { loadDailyQualificationProfile } from '../upstream/recall-daily-formal.js';
import { monthlyAllowsAction, monthlyAllowsTool } from '../upstream/recall-monthly.js';
import { resolveDoaShaclContext } from './recall-doa-gate.js';
import { exportRecallDeliveryPack } from './recall-delivery.js';
import { createRecallRuntimeTools } from './recall-tools.js';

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
const V11_EXP = '2027-01-23T10:03:06+08:00';
const KEY_VALID_TO = '2027-12-14T00:00:00+08:00';
const STORE_A = 'R01-SHOP-MCP-A';
const STORE_B = 'R01-SHOP-MCP-B';
const SEGS = [{ store_code: STORE_A, bucket: 'B2' as const, activity_tier: 'all' as const }];

describe.runIf(HAS_FIXTURE)('R01 MCP runtime & decision HTTP long-term continuation', () => {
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
    work = mkdtempSync(join(tmpdir(), 'ao-r01-mcp-'));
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
    const mcpRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const decisionRoot = resolve(mcpRoot, '../ao-recall-decision');
    buildDigest = computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)!;
    const { publicKey, privateKey: sk } = generateKeyPairSync('ed25519');
    privateKey = sk;
    pinnedIssuers = [{
      authority_id: 'DAPM', issuer_id: 'DAPM-R01-MCP', key_id: 'r01-mcp-key-1',
      public_key_pem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      public_key_sha256: sha256Hex(publicKey.export({ type: 'spki', format: 'pem' })),
      valid_from: '2026-12-01T00:00:00+08:00', valid_to: KEY_VALID_TO,
    }];
    releaseRoot = join(work, 'release');
    mkdirSync(releaseRoot);
    writeFileSync(join(releaseRoot, 'candidate.sha256'), 'r01-mcp-cand\n');
    writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"r01":true}\n');
    writeFileSync(join(releaseRoot, 'RELEASE.sha256'), 'r01-mcp-release\n');
  });

  afterAll(() => {
    for (const d of cleanups) rmSync(d, { recursive: true, force: true });
  });

  function makeScenario(label: string) {
    const dir = mkdtempSync(join(work, `mcp-${label}-`));
    const trustRoot = join(dir, 'trust');
    mkdirSync(trustRoot, { mode: 0o700 });
    chmodSync(trustRoot, 0o700);
    const dbPath = join(dir, 'runtime.sqlite');
    const exportDir = join(dir, 'export');
    const deliveryDir = join(dir, 'delivery');
    mkdirSync(exportDir); mkdirSync(deliveryDir);
    const env: Record<string, string> = {
      DDA_CONTRACT_PATH: join(sharedFixture, 'sources/dda/domain-data-contract-v1.json'),
      DKA_ROOT: join(sharedFixture, 'sources/dka'),
      DOA_ROOT: join(sharedFixture, 'sources/doa'),
      AO_RECALL_SNAPSHOTS_DIR: join(sharedFixture, 'snapshots'),
      AO_RUNTIME_DB_PATH: dbPath,
      AO_RECALL_EXPORT_DIR: exportDir,
      AO_RECALL_DELIVERY_DIR: deliveryDir,
      AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:9',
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

    const writeGrant = (opts: {
      grantId: string; longTerm?: boolean; validFrom?: string; qualOverrides?: Record<string, unknown>;
      revOverrides?: Record<string, unknown>; stores?: string[];
    }) => {
      writeFileSync(join(trustRoot, 'exclusion-basis.json'), `${JSON.stringify({
        schema_version: 'ao-recall-exclusion-basis/1', source_kind: 'ao_recall_anomaly_ruling',
        source_id: 'EXCL-R01-MCP', authority: 'unit', responsibility: 'unit', status: 'active',
        snapshot_id: 'SNAP-202611-002', manifest_sha256: summary.manifest_sha256,
        db_path_sha256: computeDailyDbPathSha256(env), as_of: T0,
        expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), rulings: [],
      })}\n`);
      const payload: Record<string, unknown> = {
        binding_kind: 'daily_formal_v1', list_purpose: 'operational_candidate_list',
        grant_id: opts.grantId, issuer_id: 'DAPM-R01-MCP', key_id: 'r01-mcp-key-1',
        authority_ref: 'DAPM-R01-MCP/test', snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2',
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
        allowed_store_codes: opts.stores ?? [STORE_A, STORE_B],
        allowed_actions: [...DAILY_FORMAL_ACTIONS], allowed_tools: [...DAILY_FORMAL_TOOLS],
        exclusion_source_sha256: sha(join(trustRoot, 'exclusion-basis.json')),
        exclusion_decisions_digest: sha256Hex(canonicalJson([])),
        valid_from: opts.validFrom ?? T0, expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), ...(opts.qualOverrides ?? {}),
      };
      const envelope = (schema: string, kind: string, body: Record<string, unknown>) => ({
        schema_version: schema, document_kind: kind, payload: body,
        signature: {
          alg: 'Ed25519', key_id: 'r01-mcp-key-1',
          signature: sign(null, Buffer.from(canonicalJson({ schema_version: schema, payload: body }), 'utf8'), privateKey).toString('base64url'),
        },
      });
      const qPath = join(trustRoot, 'qualification.json');
      writeFileSync(qPath, `${JSON.stringify(envelope('ao-recall-daily-qualification/1', 'daily_qualification_grant', payload))}\n`);
      const rBody: Record<string, unknown> = {
        grant_id: opts.grantId, qualification_sha256: sha(qPath), status: 'active', revocation_seq: 1,
        effective_at: T0,
        expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), reason: null, ...(opts.revOverrides ?? {}),
      };
      writeFileSync(join(trustRoot, 'revocation.json'), `${JSON.stringify(envelope('ao-recall-daily-revocation/1', 'daily_qualification_revocation', rBody))}\n`);
      return { qSha: sha(qPath) };
    };
    const loadCore = (now: Date) => loadDailyQualification(env, {
      trustRootDir: trustRoot, runtimeRoot: releaseRoot, actualBuildDigest: buildDigest,
      pinnedIssuers, revocationStatePath: statePath, now,
    });
    const loadProfile = (now: Date) => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now, pinnedIssuers, revocationStatePath: statePath,
    });
    const init = (now: Date) => initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: statePath, pinnedIssuers, now,
    });
    return { dir, trustRoot, dbPath, exportDir, deliveryDir, env, statePath, writeGrant, loadCore, loadProfile, init };
  }

  function makeMembers() {
    return Array.from({ length: 12 }, (_, i) => ({
      member_key: `mk_${String(i + 1).padStart(64, '0')}`, active_months: ['2025-01', '2026-01'],
      first_order_date: '2025-01-05', latest_store_code: STORE_A, reachable: true,
    })) satisfies RecallMemberRecord[];
  }

  function makeKernelBatch(s: ReturnType<typeof makeScenario>, binding: DailyRecallBinding, createdIso: string) {
    const store = openRecallStore(s.dbPath);
    const nowMs = Date.parse(createdIso);
    const now = () => new Date(nowMs);
    const snapshot: RecallSnapshotMeta = {
      snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
      coverage_min_month: '2024-01', coverage_max_month: '2026-11',
      dda_contract_version: '1.3.1', declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: binding,
    };
    const trace = {
      ao_rule_version: '1.0.0', external_model_version: 'N/A', dda_snapshot_id: 'SNAP-202611-002',
      dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft', daily_binding: binding,
    };
    const pv = previewRecallBatch(
      { snapshot, stat_month: '2026-10', seed: 'mcp-seed', holdout_ratio: 0.2, segments: SEGS, members: makeMembers() },
      { store, traceability: trace, now },
    );
    if (!pv.ok) throw new Error('preview failed');
    const iss = issueRecallBatch(
      { run_id: pv.data.run_id, gate_token: pv.data.gate_token, snapshot, stat_month: '2026-10', seed: 'mcp-seed', holdout_ratio: 0.2, segments: SEGS, members: makeMembers() },
      { store, traceability: trace, now },
    );
    if (!iss.ok) throw new Error('issue failed');
    store.close();
    return { batchId: iss.data.batch_id, summaryDigest: iss.data.summary_digest, createdIso };
  }

  it('R01-AC4 隔离 2027-12-14 边界：产品长期资格仍有效，外部知识锚点到期阻断在线 read/DKA 知识查询动作', () => {
    const s = makeScenario('boundary');
    s.writeGrant({ grantId: 'G_LONG_BND', longTerm: true });
    s.init(new Date(T0));
    const beforeBnd = new Date('2027-12-13T23:59:59+08:00');
    const atBnd = new Date(KEY_VALID_TO); // 2027-12-14T00:00:00+08:00（公钥 valid_to 与知识 expires_exclusive 边界同日）

    const pBefore = s.loadProfile(beforeBnd);
    expect(monthlyAllowsTool(pBefore, 'dka_get_recall_rules', beforeBnd)).toBe(true);
    expect(monthlyAllowsAction(pBefore, 'read', beforeBnd)).toBe(true);

    // 到期日产品资格仍可加载（账本存量签名验证），但外部知识窗口失效阻断在线业务动作
    const pAt = s.loadProfile(atBnd);
    expect(isRecall002DailyBinding(pAt.dailyGrant, { now: atBnd, requiredActions: ['batch_issue'] })).toBe(true);
    expect(monthlyAllowsTool(pAt, 'dka_get_recall_rules', atBnd)).toBe(false);
    expect(monthlyAllowsAction(pAt, 'read', atBnd)).toBe(false);
    expect(monthlyAllowsAction(pAt, 'batch_issue', atBnd)).toBe(false);

    // 模拟 2030 年产品长期资格仍有效且外部知识窗口仍失效（不自动恢复）
    const far = new Date('2030-01-01T00:00:00+08:00');
    const pFar = s.loadProfile(far);
    expect(isRecall002DailyBinding(pFar.dailyGrant, { now: far })).toBe(true);
    expect(monthlyAllowsAction(pFar, 'read', far)).toBe(false);
  });

  it('R01-AC6 同进程在途 preview 跨切换完成 issue；换进程丢托管与过期凭证拒绝复活/重发', async () => {
    const s = makeScenario('custody');
    s.writeGrant({ grantId: 'G_V11_C', longTerm: false });
    s.init(new Date(T0));
    const v11Loaded = s.loadCore(new Date('2026-12-24T11:00:00+08:00'));
    let clockMs = Date.parse('2026-12-24T11:00:00+08:00');
    const profileLoader = (_env: Record<string, string>) => s.loadProfile(new Date(clockMs));
    const fakeAdapter = {
      hasSnapshot: () => true,
      readManifest: () => {
        const profile = profileLoader(s.env);
        return {
          monthly: profile,
          snapshot: {
            snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
            coverage_min_month: '2024-01', coverage_max_month: '2026-11', dda_contract_version: '1.3.1',
            declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: profile.dailyGrant,
          },
          snapshotDir: join(s.dir, 'fake-snap'),
        };
      },
      fetchSegmentMembers: () => makeMembers(),
    } as any;
    const mkCtx = () => ({
      runtimeContext: { now: () => new Date(clockMs) } as any,
      getRecallStore: () => openRecallStore(s.dbPath),
      recallAdapter: fakeAdapter,
      env: s.env,
      profileLoader: profileLoader as any,
    });
    // 注意 getRecallStore 每次返回新 store 会泄漏句柄，改为固定共享 store 并在测试后关闭
    const sharedStore = openRecallStore(s.dbPath);
    const ctx = { ...mkCtx(), getRecallStore: () => sharedStore };
    try {
      const tools1 = createRecallRuntimeTools(ctx as any);
      const findTool = (tools: readonly any[], name: string) => tools.find((t) => t.name === name)!;
      const issueTool1 = findTool(tools1, 'ao_recall_issue_batch');
      const pv = await issueTool1.handler({ action: 'preview', snapshot_id: 'SNAP-202611-002', stat_month: '2026-10', segments: SEGS });
      if (!pv.ok) throw new Error('preview failed');
      const runId = pv.structuredContent.run_id as string;

      // 原进程内换长期资格（模拟不重启进程仅重读资格，在途托管仍在）
      const cont = {
        predecessor_grant_id: 'G_V11_C', predecessor_qualification_sha256: v11Loaded.qualificationSha256,
        predecessor_binding_sha256: sha256Hex(canonicalJson(v11Loaded.binding)), predecessor_expires_exclusive: V11_EXP,
      };
      s.writeGrant({ grantId: 'G_LONG_C', longTerm: true, qualOverrides: { continuation: cont }, revOverrides: { effective_at: '2026-12-24T11:02:00+08:00' } });
      clockMs = Date.parse('2026-12-24T11:05:00+08:00');
      const iss = await issueTool1.handler({ action: 'issue', run_id: runId, snapshot_id: 'SNAP-202611-002', stat_month: '2026-10', segments: SEGS });
      if (!iss.ok) throw new Error('issue failed');
      const batchId = iss.structuredContent.batch_id as string;

      // 换进程（新工具实例 sessionGateCustody 为空）：导出与重复建批均被拒，不复活凭证
      const tools2 = createRecallRuntimeTools(ctx as any);
      const issueTool2 = findTool(tools2, 'ao_recall_issue_batch');
      const expAfterRestart = await issueTool2.handler({ action: 'export', run_id: runId, batch_id: batchId });
      expect(expAfterRestart.ok).toBe(false);
      expect((expAfterRestart.output as any).error.code).toBe('GATE_TOKEN_INVALID');
      const reIssueAfterRestart = await issueTool2.handler({ action: 'issue', run_id: runId, snapshot_id: 'SNAP-202611-002', stat_month: '2026-10', segments: SEGS });
      expect(reIssueAfterRestart.ok).toBe(false);
      expect((reIssueAfterRestart.output as any).error.code).toBe('GATE_TOKEN_INVALID');

      // 过期凭证拒绝（同进程 custody 超 TTL）：重新预览后推进时钟超过 expires_at
      const pv2 = await issueTool1.handler({ action: 'preview', snapshot_id: 'SNAP-202611-002', stat_month: '2026-10', segments: SEGS });
      if (!pv2.ok) throw new Error('preview2 failed');
      const expMs = Date.parse(pv2.structuredContent.expires_at as string);
      clockMs = expMs + 1000;
      const issueExpired = await issueTool1.handler({ action: 'issue', run_id: pv2.structuredContent.run_id, snapshot_id: 'SNAP-202611-002', stat_month: '2026-10', segments: SEGS });
      expect(issueExpired.ok).toBe(false);
      expect((issueExpired.output as any).error.code).toBe('GATE_TOKEN_INVALID');
    } finally {
      sharedStore.close();
    }
  });

  it('R01-AC5b MCP review_batch run/get 跨接续与复盘包、锁后拒重算，dka_get_recall_rules 在 2027-12-14 边界阻断', async () => {
    // 1) dka_get_recall_rules 工具handler边界
    const sb = makeScenario('dka-tool');
    sb.writeGrant({ grantId: 'G_LONG_DKA', longTerm: true });
    sb.init(new Date(T0));
    const { createRecallUpstreamTools } = await import('../upstream/recall-tools.js');
    let toolClock = new Date('2027-12-13T23:00:00+08:00');
    const upTools = createRecallUpstreamTools({ contract: {} } as any, sb.env, {
      profileLoader: (_env: Record<string, string>) => sb.loadProfile(toolClock),
      now: () => toolClock,
    } as any);
    const dkaTool = upTools.find((t) => t.name === 'dka_get_recall_rules')!;
    expect((await dkaTool.handler({})).ok).toBe(true);
    toolClock = new Date(KEY_VALID_TO);
    const dkaAfter = await dkaTool.handler({});
    expect(dkaAfter.ok).toBe(false);

    // 2) 原 v11 批次跨原到期后 review_batch run（含复盘包）与换实例 review_get
    const s = makeScenario('mcp-review');
    s.writeGrant({ grantId: 'G_V11_R', longTerm: false });
    s.init(new Date(T0));
    const v11Loaded = s.loadCore(new Date('2026-12-24T11:00:00+08:00'));
    const b = makeKernelBatch(s, v11Loaded.binding, '2026-12-24T11:00:00+08:00');
    {
      const st0 = openRecallStore(s.dbPath);
      try {
        recordHumanBatchDecision(
          { approval_ticket: st0.getBatch(b.batchId)!.approval_ticket, decision: 'approved', approver_id: 'tester', expected_summary_digest: b.summaryDigest },
          { store: st0, now: () => new Date('2026-12-24T11:05:00+08:00') },
        );
      } finally { st0.close(); }
    }
    const cont = {
      predecessor_grant_id: 'G_V11_R', predecessor_qualification_sha256: v11Loaded.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(v11Loaded.binding)), predecessor_expires_exclusive: V11_EXP,
    };
    s.writeGrant({ grantId: 'G_LONG_R', longTerm: true, qualOverrides: { continuation: cont } });
    s.loadCore(new Date('2026-12-24T11:30:00+08:00')); // 先在原到期前完成一次性接续账本登记
    const clockMs = Date.parse('2027-02-01T12:00:00+08:00');
    const sharedStore = openRecallStore(s.dbPath);
    const fakeAdapter = {
      hasSnapshot: () => true,
      readManifest: () => {
        const profile = s.loadProfile(new Date(clockMs));
        return {
          monthly: profile,
          snapshot: {
            snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
            coverage_min_month: '2024-01', coverage_max_month: '2026-11', dda_contract_version: '1.3.1',
            declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: profile.dailyGrant,
          },
          snapshotDir: join(s.dir, 'fake-snap'),
        };
      },
      queryReviewStrataOutcomes: (input: any) =>
        input.strata.map((st: any) => ({
          store_code: st.store_code, bucket: st.bucket, treatment_count: st.treatment_count,
          control_count: st.control_count, treatment_returned: Math.floor(st.treatment_count / 3),
          control_returned: Math.floor(st.control_count / 5), historical_p0: null,
        })),
    } as any;
    try {
      const ctx = {
        runtimeContext: { now: () => new Date(clockMs) } as any,
        getRecallStore: () => sharedStore, recallAdapter: fakeAdapter, env: s.env,
        profileLoader: ((_env: Record<string, string>) => s.loadProfile(new Date(clockMs))) as any,
      };
      const tools = createRecallRuntimeTools(ctx as any);
      const reviewTool = tools.find((t) => t.name === 'ao_recall_review_batch')!;
      const runRes = await reviewTool.handler({
        action: 'run', batch_id: b.batchId, review_snapshot_id: 'SNAP-202611-002', include_delivery_pack: true,
      });
      if (!runRes.ok) throw new Error('review run failed');
      expect(runRes.ok).toBe(true);
      expect((runRes.structuredContent as any).locked).toBe(true);

      // 已锁复盘 action=get 跨新实例可读且不改变锁定结论
      const tools2 = createRecallRuntimeTools(ctx as any);
      const reviewTool2 = tools2.find((t) => t.name === 'ao_recall_review_batch')!;
      const getRes = await reviewTool2.handler({ action: 'get', batch_id: b.batchId });
      if (!getRes.ok) throw new Error('review get failed');
      expect(getRes.ok).toBe(true);
      expect((getRes.structuredContent as any).locked).toBe(true);
      expect(canonicalJson((getRes.structuredContent as any).strata)).toBe(canonicalJson((runRes.structuredContent as any).strata));

      // 已锁复盘重跑拒绝
      const runAgain = await reviewTool.handler({ action: 'run', batch_id: b.batchId, review_snapshot_id: 'SNAP-202611-002' });
      expect(runAgain.ok).toBe(false);
      expect((runAgain.output as any).error.code).toBe('RECALL_REVIEW_LOCKED');
    } finally {
      sharedStore.close();
    }
  });

  it('R01-AC5d 交付包按当前长期资格门店范围拒绝越权历史批（收窄店码反例）', () => {
    const s = makeScenario('delivery-scope');
    s.writeGrant({ grantId: 'G_V11_D', longTerm: false, stores: [STORE_A] });
    s.init(new Date(T0));
    const v11Loaded = s.loadCore(new Date('2026-12-24T11:00:00+08:00'));
    const b = makeKernelBatch(s, v11Loaded.binding, '2026-12-24T11:00:00+08:00');
    {
      const st0 = openRecallStore(s.dbPath);
      try {
        recordHumanBatchDecision(
          { approval_ticket: st0.getBatch(b.batchId)!.approval_ticket, decision: 'approved', approver_id: 'tester', expected_summary_digest: b.summaryDigest },
          { store: st0, now: () => new Date('2026-12-24T11:05:00+08:00') },
        );
      } finally { st0.close(); }
    }
    const cont = {
      predecessor_grant_id: 'G_V11_D', predecessor_qualification_sha256: v11Loaded.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(v11Loaded.binding)), predecessor_expires_exclusive: V11_EXP,
    };
    s.writeGrant({ grantId: 'G_LONG_NARROW_D', longTerm: true, stores: ['R01-SHOP-MCP-Z'], qualOverrides: { continuation: cont } });
    const deliveryNow = new Date('2026-12-24T11:30:00+08:00');
    const narrowProfile = s.loadProfile(deliveryNow);
    const narrowGrant = narrowProfile.dailyGrant;
    if (narrowGrant === undefined) throw new Error('narrow long-term grant missing');
    const snapshot: RecallSnapshotMeta = {
      snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
      coverage_min_month: '2024-01', coverage_max_month: '2026-11', dda_contract_version: '1.3.1',
      declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: narrowGrant,
    };
    const doaCtx = { ...resolveDoaShaclContext(s.env), snapshot, monthly: narrowProfile };
    const store = openRecallStore(s.dbPath);
    try {
      expect(() => exportRecallDeliveryPack({
        batch_id: b.batchId, store, env: s.env, snapshot, doaContext: doaCtx, exportFiles: [], now: deliveryNow,
      })).toThrow(/所选门店不在 002 日常正式资格获准范围/);
    } finally {
      store.close();
    }
  });

});
