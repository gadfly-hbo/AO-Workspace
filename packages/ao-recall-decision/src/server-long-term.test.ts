import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer as createNetServer } from 'node:net';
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
  issueRecallBatch,
  loadDailyQualification,
  openRecallStore,
  previewRecallBatch,
  sha256Hex,
} from '@ao/core';
import type { DailyRecallBinding } from '@ao/core';
import type { PinnedDailyIssuerKey } from '@ao/core';
import { createRecallDecisionServer } from './index.js';

const FIXTURE_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../tests/fixtures/g03-wb-01-002-fixture');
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
const STORE_A = 'R01-DEC-SHOP-A';
const SEGS = [{ store_code: STORE_A, bucket: 'B2' as const, activity_tier: 'all' as const }];

async function freePort(): Promise<number> {
  return new Promise((resolveP, rejectP) => {
    const srv = createNetServer();
    srv.once('error', rejectP);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr !== null ? addr.port : 0;
      srv.close(() => resolveP(p));
    });
  });
}

describe.runIf(HAS_FIXTURE)('R01 decision HTTP server continuation & expiry boundaries', () => {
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

  const sha = (p: string) => sha256Hex(readFileSync(p));

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'ao-r01-dec-'));
    chmodSync(work, 0o700);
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
    const decisionRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const mcpRoot = resolve(decisionRoot, '../ao-mcp');
    buildDigest = computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)!;
    const { publicKey, privateKey: sk } = generateKeyPairSync('ed25519');
    privateKey = sk;
    pinnedIssuers = [{
      authority_id: 'DAPM', issuer_id: 'DAPM-R01-DEC', key_id: 'r01-dec-key-1',
      public_key_pem: publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      public_key_sha256: sha256Hex(publicKey.export({ type: 'spki', format: 'pem' })),
      valid_from: '2026-12-01T00:00:00+08:00', valid_to: KEY_VALID_TO,
    }];
    releaseRoot = join(work, 'release');
    mkdirSync(releaseRoot);
    writeFileSync(join(releaseRoot, 'candidate.sha256'), 'r01-dec-cand\n');
    writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"r01d":true}\n');
    writeFileSync(join(releaseRoot, 'RELEASE.sha256'), 'r01-dec-release\n');
  });

  afterAll(() => {
    rmSync(work, { recursive: true, force: true });
  });

  function makeScenario(label: string) {
    const dir = mkdtempSync(join(work, `dec-${label}-`));
    const trustRoot = join(dir, 'trust');
    mkdirSync(trustRoot, { mode: 0o700 });
    chmodSync(trustRoot, 0o700);
    const dbPath = join(dir, 'runtime.sqlite');
    const pre = openRecallStore(dbPath); pre.close();
    const env: Record<string, string> = {
      DDA_CONTRACT_PATH: join(sharedFixture, 'sources/dda/domain-data-contract-v1.json'),
      DKA_ROOT: join(sharedFixture, 'sources/dka'),
      DOA_ROOT: join(sharedFixture, 'sources/doa'),
      AO_RECALL_SNAPSHOTS_DIR: join(sharedFixture, 'snapshots'),
      AO_RUNTIME_DB_PATH: dbPath,
    };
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
      grantId: string; longTerm?: boolean; qualOverrides?: Record<string, unknown>; revOverrides?: Record<string, unknown>;
    }) => {
      writeFileSync(join(trustRoot, 'exclusion-basis.json'), `${JSON.stringify({
        schema_version: 'ao-recall-exclusion-basis/1', source_kind: 'ao_recall_anomaly_ruling',
        source_id: 'EXCL-R01-DEC', authority: 'unit', responsibility: 'unit', status: 'active',
        snapshot_id: 'SNAP-202611-002', manifest_sha256: summary.manifest_sha256,
        db_path_sha256: computeDailyDbPathSha256(env), as_of: T0,
        expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), rulings: [],
      })}\n`);
      const payload: Record<string, unknown> = {
        binding_kind: 'daily_formal_v1', list_purpose: 'operational_candidate_list',
        grant_id: opts.grantId, issuer_id: 'DAPM-R01-DEC', key_id: 'r01-dec-key-1',
        authority_ref: 'DAPM-R01-DEC/test', snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2',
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
        allowed_store_codes: [STORE_A], allowed_actions: [...DAILY_FORMAL_ACTIONS], allowed_tools: [...DAILY_FORMAL_TOOLS],
        exclusion_source_sha256: sha(join(trustRoot, 'exclusion-basis.json')),
        exclusion_decisions_digest: sha256Hex(canonicalJson([])),
        valid_from: T0, expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), ...(opts.qualOverrides ?? {}),
      };
      const envelope = (schema: string, kind: string, body: Record<string, unknown>) => ({
        schema_version: schema, document_kind: kind, payload: body,
        signature: {
          alg: 'Ed25519', key_id: 'r01-dec-key-1',
          signature: sign(null, Buffer.from(canonicalJson({ schema_version: schema, payload: body }), 'utf8'), privateKey).toString('base64url'),
        },
      });
      const qPath = join(trustRoot, 'qualification.json');
      writeFileSync(qPath, `${JSON.stringify(envelope('ao-recall-daily-qualification/1', 'daily_qualification_grant', payload))}\n`);
      const rBody: Record<string, unknown> = {
        grant_id: opts.grantId, qualification_sha256: sha(qPath), status: 'active', revocation_seq: 1,
        effective_at: T0, expires_exclusive: opts.longTerm ? undefined : V11_EXP,
        ...(opts.longTerm ? { term_type: 'until_revoked' } : {}), reason: null, ...(opts.revOverrides ?? {}),
      };
      writeFileSync(join(trustRoot, 'revocation.json'), `${JSON.stringify(envelope('ao-recall-daily-revocation/1', 'daily_qualification_revocation', rBody))}\n`);
    };
    const loadCore = (now: Date) => loadDailyQualification(env, {
      trustRootDir: trustRoot, runtimeRoot: releaseRoot, actualBuildDigest: buildDigest,
      pinnedIssuers, revocationStatePath: statePath, now,
    });
    const init = (now: Date) => initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: statePath, pinnedIssuers, now,
    });
    return { dir, env, statePath, writeGrant, loadCore, init };
  }

  function makeBatch(s: ReturnType<typeof makeScenario>, binding: DailyRecallBinding, createdIso: string) {
    const store = openRecallStore(join(s.dir, 'runtime.sqlite'));
    const now = () => new Date(createdIso);
    const members = Array.from({ length: 12 }, (_, i) => ({
      member_key: `mk_${String(i + 1).padStart(64, '0')}`, active_months: ['2025-01', '2026-01'],
      first_order_date: '2025-01-05', latest_store_code: STORE_A, reachable: true,
    }));
    const snapshot = {
      snapshot_id: 'SNAP-202611-002', published: true, quality_passed: true,
      coverage_min_month: '2024-01', coverage_max_month: '2026-11', dda_contract_version: '1.3.1',
      declared_gaps: [...DAILY_002_DECLARED_GAPS], daily_binding: binding,
    };
    const trace = {
      ao_rule_version: '1.0.0', external_model_version: 'N/A', dda_snapshot_id: 'SNAP-202611-002',
      dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft', daily_binding: binding,
    };
    const pv = previewRecallBatch({ snapshot, stat_month: '2026-10', seed: 's', holdout_ratio: 0.2, segments: SEGS, members }, { store, traceability: trace, now });
    if (!pv.ok) throw new Error('pv failed');
    const iss = issueRecallBatch({ run_id: pv.data.run_id, gate_token: pv.data.gate_token, snapshot, stat_month: '2026-10', seed: 's', holdout_ratio: 0.2, segments: SEGS, members }, { store, traceability: trace, now });
    if (!iss.ok) throw new Error('iss failed');
    store.close();
    return { batchId: iss.data.batch_id, summaryDigest: iss.data.summary_digest };
  }

  it('R01-AC5 HTTP 终审：跨切换未过期票据批准、过期票据 410 不复活、跨原到期已批可查看、外部知识失效拒批、撤回阻断', async () => {
    const s = makeScenario('http');
    s.writeGrant({ grantId: 'G_V11_H', longTerm: false });
    s.init(new Date(T0));
    const v11Loaded = s.loadCore(new Date(T0));
    const created = makeBatch(s, v11Loaded.binding, '2026-12-24T11:00:00+08:00');
    const expiredBatch = makeBatch(s, v11Loaded.binding, '2026-12-24T11:00:00+08:00');
    const futureBatch = makeBatch(s, v11Loaded.binding, '2026-12-24T11:00:00+08:00');

    const cont = {
      predecessor_grant_id: 'G_V11_H', predecessor_qualification_sha256: v11Loaded.qualificationSha256,
      predecessor_binding_sha256: sha256Hex(canonicalJson(v11Loaded.binding)), predecessor_expires_exclusive: V11_EXP,
    };
    s.writeGrant({ grantId: 'G_LONG_H', longTerm: true, qualOverrides: { continuation: cont }, revOverrides: { effective_at: '2026-12-24T11:05:00+08:00' } });

    let clockMs = Date.parse('2026-12-24T11:10:00+08:00');
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const handle = await createRecallDecisionServer({
      env: s.env, port, now: () => new Date(clockMs), resolveApprover: () => 'test-approver',
      qualificationProfileLoader: () => {
        const loaded = s.loadCore(new Date(clockMs));
        return { dailyGrant: loaded.binding, externalKnowledgeWindow: loaded.externalKnowledge };
      },
    });
    const postDecide = (batchId: string, digest: string) => fetch(`${baseUrl}/api/batches/${encodeURIComponent(batchId)}/decide`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', expected_summary_digest: digest }),
    });
    try {
      expect((await fetch(`${baseUrl}/batches/${encodeURIComponent(created.batchId)}`)).status).toBe(200);
      expect((await postDecide(created.batchId, created.summaryDigest)).status).toBe(200);

      clockMs = Date.parse('2026-12-24T14:00:00+08:00');
      expect((await postDecide(expiredBatch.batchId, expiredBatch.summaryDigest)).status).toBe(410);

      clockMs = Date.parse('2027-02-01T12:00:00+08:00');
      expect((await fetch(`${baseUrl}/batches/${encodeURIComponent(created.batchId)}`)).status).toBe(200);
      expect((await postDecide(futureBatch.batchId, futureBatch.summaryDigest)).status).toBe(410);

      // S3：当前长期资格门店范围缩窄（批含 R01-DEC-SHOP-A，另造仅授权其他店的长期资格需重签 continuation -> 用不含该批门店的有效店码子集）
      // 本场景批只含 R01-DEC-SHOP-A，构造当前资格 allowed_store_codes=['R01-DEC-SHOP-Z']（非空合法集合）并签入 continuation 后，未过期票据批准应被拒（范围守卫）
      // effective_at 必须 <= 测试时钟（11:11 <= 11:12），否则窄资格加载失败会因「撤回状态未生效」提前 409 而测不到门店范围守卫
      s.writeGrant({ grantId: 'G_LONG_H2', longTerm: true, qualOverrides: { allowed_store_codes: ['R01-DEC-SHOP-Z'], continuation: cont }, revOverrides: { effective_at: '2026-12-24T11:11:00+08:00' } });
      // 直接对前面未批准 futureBatch 测：clock 回拨到其票据未过期时刻（2026-12-24T11:12）但当前资格为窄店码 -> 拒绝 409 且为门店范围守卫文案
      clockMs = Date.parse('2026-12-24T11:12:00+08:00');
      // futureBatch 的 continuation 已匹配新 cont（predecessor 不变）；资格哈希变了不影响 continuation（只绑 predecessor）
      const rScope = await postDecide(futureBatch.batchId, futureBatch.summaryDigest);
      expect(rScope.status).toBe(409);
      expect(JSON.stringify(await rScope.json())).toMatch(/所选门店不在 002 日常正式资格获准范围/);
      const scopeStore = openRecallStore(join(s.dir, 'runtime.sqlite'));
      let futureTicket: string;
      try {
        futureTicket = scopeStore.getBatch(futureBatch.batchId)!.approval_ticket;
      } finally {
        scopeStore.close();
      }
      const rTicketScope = await fetch(`${baseUrl}/api/decisions/${encodeURIComponent(futureTicket)}/decide`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved', expected_summary_digest: futureBatch.summaryDigest }),
      });
      expect(rTicketScope.status).toBe(409);
      expect(JSON.stringify(await rTicketScope.json())).toMatch(/所选门店不在 002 日常正式资格获准范围/);

      s.writeGrant({ grantId: 'G_LONG_H', longTerm: true, qualOverrides: { continuation: cont }, revOverrides: { status: 'revoked', revocation_seq: 2, effective_at: '2027-02-02T00:00:00+08:00' } });
      clockMs = Date.parse('2027-02-03T12:00:00+08:00');
      expect((await fetch(`${baseUrl}/batches/${encodeURIComponent(futureBatch.batchId)}`)).status).toBe(409);
    } finally {
      await handle.close();
    }
  });

  it('R01-AC4b 终审守卫在外部知识窗口失效时阻断签核动作（不受理拒绝），view 仍可按票据状态呈现', async () => {
    const s = makeScenario('ext-know');
    s.writeGrant({ grantId: 'G_LONG_EK', longTerm: true });
    s.init(new Date(T0));
    const binding = s.loadCore(new Date('2026-12-24T11:00:00+08:00')).binding;
    const b2 = makeBatch(s, binding, '2027-12-13T23:58:00+08:00');
    let clockMs = Date.parse('2027-12-14T00:02:00+08:00'); // 建批后 4 分钟，票据与 gate 15 分钟 TTL 均未过期，但外部知识上海日期已为 2027-12-14
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const handle = await createRecallDecisionServer({
      env: s.env, port, now: () => new Date(clockMs), resolveApprover: () => 'test-approver',
      qualificationProfileLoader: () => {
        const loaded = s.loadCore(new Date(clockMs));
        return { dailyGrant: loaded.binding, externalKnowledgeWindow: loaded.externalKnowledge };
      },
    });
    try {
      const r = await fetch(`${baseUrl}/api/batches/${encodeURIComponent(b2.batchId)}/decide`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved', expected_summary_digest: b2.summaryDigest }),
      });
      expect(r.status).toBe(409);
      const j = await r.json() as { error?: { code?: string; message?: string } };
      expect(j.error?.code).toBe('RECALL_INPUT_INVALID');
      expect(j.error?.message).toMatch(/外部 DKA\/DOA 知识锚点/);
      // 长期资格未被撤回：view 守卫不抛错（返回正常视图 200 pending）
      const v = await fetch(`${baseUrl}/batches/${encodeURIComponent(b2.batchId)}`);
      expect(v.status).toBe(200);
    } finally {
      await handle.close();
    }
  });
});
