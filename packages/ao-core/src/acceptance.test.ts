import { generateKeyPairSync, createHash, sign as cryptoSign } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ACCEPTANCE_PERMIT_FILENAME,
  ACCEPTANCE_REVOCATION_FILENAME,
  ACCEPTANCE_TRUST_FILENAME,
  ACCEPTANCE_WINDOW_DIR_ENV,
  computeAcceptanceMachineBinding,
  computeAcceptancePackageBuild,
  loadAcceptanceContext,
  claimAcceptanceRole,
  assertAcceptanceRoleOccupancy,
  startAcceptanceWatch,
  type AcceptancePermitPayload,
  type AcceptanceReleaseBinding,
  type AcceptanceRole,
} from './acceptance.js';

function canonical(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v as Record<string, unknown>).sort().map((k) => [k, sort((v as Record<string, unknown>)[k])]));
    }
    return v;
  };
  return JSON.stringify(sort(value));
}
function sha(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

interface Harness {
  root: string;
  windowDir: string;
  evidenceRoot: string;
  permitPath: string;
  revocationPath: string;
  release: AcceptanceReleaseBinding;
  permitPayload: AcceptancePermitPayload;
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  publicKeyPem: string;
  writePermit: (payload?: AcceptancePermitPayload) => void;
  writeRevocation: (state: 'active' | 'revoked' | 'unknown', overrides?: Record<string, unknown>) => void;
  contexts: (role?: AcceptanceRole, now?: Date) => {
    env: Record<string, string>;
    executablePath: string;
    role: AcceptanceRole;
    now: Date;
  };
}

function makeHarness(now = new Date('2026-12-21T06:00:00.000Z')): Harness {
  const root = mkdtempSync(join(tmpdir(), 'ao-acceptance-core-'));
  const windowDir = join(root, 'window');
  const evidenceRoot = join(root, 'evidence');
  const releaseRoot = join(root, 'release');
  mkdirSync(windowDir, { mode: 0o700 });
  mkdirSync(evidenceRoot, { mode: 0o700 });
  chmodSync(windowDir, 0o700);
  chmodSync(evidenceRoot, 0o700);
  const coreDir = join(releaseRoot, 'shared-core');
  mkdirSync(join(coreDir, 'dist'), { recursive: true });
  writeFileSync(join(coreDir, 'dist/index.js'), 'export const core = 1;\n');
  function pkg(name: 'ao-mcp' | 'ao-recall-decision', endpoint: string): void {
    const dir = join(releaseRoot, 'packages', name);
    mkdirSync(join(dir, 'dist/bin'), { recursive: true });
    mkdirSync(join(dir, 'node_modules/.pnpm/dep@1/node_modules'), { recursive: true });
    mkdirSync(join(dir, 'node_modules/@ao'), { recursive: true });
    if (!existsSync(join(dir, 'node_modules/@ao/core'))) symlinkSync(coreDir, join(dir, 'node_modules/@ao/core'), 'dir');
    writeFileSync(join(dir, 'dist/bin', endpoint), `console.log('${endpoint}');\n`);
    writeFileSync(join(dir, 'node_modules/.pnpm/dep@1/node_modules/dep.js'), 'export const dep = 1;\n');
    writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: `@ao/${name}` })}\n`);
    writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  }
  pkg('ao-mcp', 'upstream.js');
  pkg('ao-mcp', 'runtime.js');
  pkg('ao-recall-decision', 'preview.js');
  mkdirSync(join(releaseRoot, 'acceptance'), { recursive: true });
  writeFileSync(join(releaseRoot, 'acceptance/independent-recompute.py'), 'print(1)\n');
  writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"synthetic":true}\n');
  writeFileSync(join(releaseRoot, 'candidate.sha256'), `${'1'.repeat(64)}  a.ts\n${'2'.repeat(64)}  b.ts\n`);
  const walkAll = (dir: string): string[] => {
    const out: string[] = [];
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) out.push(...walkAll(full));
      else if (statSync(full).isFile()) out.push(full);
    }
    return out;
  };
  const releaseLines = walkAll(releaseRoot)
    .filter((p) => relative(releaseRoot, p) !== 'RELEASE.sha256')
    .map((p) => `${sha(readFileSync(p))}  ./${relative(releaseRoot, p)}`)
    .sort();
  writeFileSync(join(releaseRoot, 'RELEASE.sha256'), `${releaseLines.join('\n')}\n`);
  const packages = {
    'ao-mcp': computeAcceptancePackageBuild(releaseRoot, 'ao-mcp'),
    'ao-recall-decision': computeAcceptancePackageBuild(releaseRoot, 'ao-recall-decision'),
  };
  const endpoint = (rel: string) => ({ path: rel, sha256: sha(readFileSync(join(releaseRoot, rel))) });
  const release: AcceptanceReleaseBinding = {
    root: releaseRoot,
    candidate_manifest_sha256: sha(readFileSync(join(releaseRoot, 'candidate.sha256'))),
    candidate_item_count: 2,
    release_manifest_sha256: sha(readFileSync(join(releaseRoot, 'release-manifest.json'))),
    release_sha256_file_digest: sha(readFileSync(join(releaseRoot, 'RELEASE.sha256'))),
    node_version: process.version,
    packages,
    endpoints: {
      upstream: endpoint('packages/ao-mcp/dist/bin/upstream.js'),
      runtime: endpoint('packages/ao-mcp/dist/bin/runtime.js'),
      preview: endpoint('packages/ao-recall-decision/dist/bin/preview.js'),
      independent: endpoint('acceptance/independent-recompute.py'),
    },
  };
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const keyId = 'TEST-KEY-1';
  const signDoc = (schema: string, payload: unknown) => {
    const signature = cryptoSign(null, Buffer.from(canonical({ schema_version: schema, payload })), privateKey).toString('base64url');
    return { schema_version: schema, payload, signature: { alg: 'Ed25519', key_id: keyId, signature } };
  };
  const permitPayload: AcceptancePermitPayload = {
    permit_id: 'CPT-TEST-1',
    work_item: 'G03-WB-01',
    purpose: 'G03-WB-01-002-read-only-differential-acceptance',
    window_id: 'WIN-TEST-1',
    run_id: 'RUN-TEST-1',
    issued_at: new Date(now.getTime() - 10_000).toISOString(),
    valid_from: new Date(now.getTime() - 60_000).toISOString(),
    valid_to: new Date(now.getTime() + 600_000).toISOString(),
    machine_binding: computeAcceptanceMachineBinding(),
    authority: { authority_id: 'DAPM', key_id: keyId },
    revocation_required: true,
    tools: [
      'dda_get_member_snapshot_meta', 'dka_get_recall_rules', 'dda_search_stores',
      'ao_recall_origin_matrix', 'ao_recall_dormant_pool', 'ao_recall_diagnosis_report',
    ],
    evidence_root: evidenceRoot,
    preview: { port: 18911 },
    release,
    snapshot: {
      snapshot_id: 'SNAP-202611-002', snapshots_dir: '/tmp/synthetic-snapshots',
      manifest_sha256: 'a'.repeat(64), sha256sums_sha256: 'b'.repeat(64),
      contract_version: '1.2.2', processing_version: 'member-monthly-snapshot-v2',
      coverage_min_month: '2024-01', coverage_max_month: '2026-11',
      tables: {
        dim_member_profile: { file: 'dim_member_profile.parquet', bytes: 1, sha256: 'c'.repeat(64) },
        dim_shop: { file: 'dim_shop.parquet', bytes: 1, sha256: 'd'.repeat(64) },
        fact_member_monthly_active: { file: 'fact_member_monthly_active.parquet', bytes: 1, sha256: 'e'.repeat(64) },
      },
    },
    sources: {
      dda: {
        contract_path: '/tmp/synthetic-dda.json', contract_sha256: 'f'.repeat(64),
        version: '1.3.1', schema_migration: '011', published_contract_version: '1.2.2',
        published_contract_sha256: '1'.repeat(64), declared_gaps: ['coupon_redemption', 'inventory_availability'],
      },
      doa: {
        root: '/tmp/synthetic-doa', extension_version: '0.3.0-draft', base_version: '0.2.0-draft',
        files: {
          'contracts/domain-ontology-contract-v1.json': '2'.repeat(64),
          'ontology/validation/member-recall-shapes.json': '3'.repeat(64),
          'contracts/recall-monthly-v1.json': '4'.repeat(64),
          'contracts/recall-monthly-locks.json': '5'.repeat(64),
          'ontology/validation/recall-monthly-shapes.json': '6'.repeat(64),
        },
      },
      dka: {
        root: '/tmp/synthetic-dka', tag: 'member-recall-2026.12.14',
        commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
        valid_from: '2026-12-14', expires_exclusive: '2027-12-14',
        binding_path: 'bindings/dka/member-recall.yaml', binding_sha256: '7'.repeat(64),
        anchors: [
          { entry_id: '12-01-04', version: 'v0.2', file: '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md', sha256: '8'.repeat(64) },
          { entry_id: '12-01-05', version: 'v0.1', file: '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md', sha256: '9'.repeat(64) },
          { entry_id: '12-01-06', version: 'v0.1', file: '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md', sha256: 'a'.repeat(64) },
          { entry_id: '14-03', version: 'v0.2', file: '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md', sha256: 'b'.repeat(64) },
        ],
      },
      receipts: {
        dda: { path: '/tmp/dda-receipt.md', sha256: 'c'.repeat(64) },
        dka: { path: '/tmp/dka-receipt.md', sha256: 'd'.repeat(64) },
        doa: { path: '/tmp/doa-receipt.md', sha256: 'e'.repeat(64) },
      },
    },
    rules: {
      identity_gap: {
        policy_id: 'G03-WB-01-002-snapshot-analysis-candidate',
        policy_sha256: '401a8223b1eac9cc6c9ec9abaab3897d6785fe8e925a52e25cd3ff4088d4240f',
        action: 'origin_matrix', detection_start_month: '2024-01',
        all_stores_unfiltered_no_exclusions: true, store_subset_exception: false,
        require_exact_monthly_tuple_set: true, reject_active_before_first_order: true,
        preserve_original_conflicts: true, count_pending_once: true, dormant_pool_exception: false,
        triples: [
          ['2026-04', '2026-02', '2026-04'], ['2026-06', '2024-09', '2026-06'],
          ['2026-07', '2024-09', '2026-06'], ['2026-08', '2024-09', '2026-06'],
          ['2026-08', '2025-10', '2026-08'], ['2026-09', '2024-09', '2026-06'],
          ['2026-09', '2026-02', '2026-09'], ['2026-10', '2024-09', '2026-06'],
          ['2026-11', '2026-02', '2026-11'],
        ],
      },
      analysis_basis: {
        scope: 'SNAP-202611-002_snapshot_statistics_only',
        inherit_historical_exclusions: false, inherit_historical_anomaly_decisions: false,
        alter_existing_rulings: false, existing_global_exclusions_remain_effective: true,
        allow_execution_reuse: false,
        disclosure: '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。',
      },
      store_selection: {
        months: ['2026-09', '2026-10'],
        order: ['dim_shop_shop_code_ascending', 'prefer_same_store_for_202609_and_202610', 'first_with_active_data', 'no_first_order_conflict'],
        prefer_same_store: true, no_substitution: true,
      },
    },
  };
  const permitPath = join(windowDir, ACCEPTANCE_PERMIT_FILENAME);
  const revocationPath = join(windowDir, ACCEPTANCE_REVOCATION_FILENAME);
  const trustPath = join(windowDir, ACCEPTANCE_TRUST_FILENAME);
  writeFileSync(trustPath, `${JSON.stringify({
    schema_version: 'ao-recall-acceptance-authority-trust/1',
    authorities: [{
      authority_id: 'DAPM', key_id: keyId, public_key_pem: publicKeyPem,
      valid_from: new Date(now.getTime() - 3600_000).toISOString(),
      valid_to: new Date(now.getTime() + 24 * 3600_000).toISOString(),
    }],
  }, null, 2)}\n`);
  const writePermit = (payload = permitPayload) => {
    writeFileSync(permitPath, `${JSON.stringify(signDoc('ao-recall-acceptance-permit/1', payload), null, 2)}\n`);
  };
  const writeRevocation = (state: 'active' | 'revoked' | 'unknown', overrides: Record<string, unknown> = {}) => {
    const payload = {
      state,
      authority_id: 'DAPM', key_id: keyId, window_id: permitPayload.window_id, run_id: permitPayload.run_id,
      permit_sha256: sha(readFileSync(permitPath)),
      effective_at: now.toISOString(), recorded_at: now.toISOString(), reason: state === 'revoked' ? 'test' : null,
      ...overrides,
    };
    writeFileSync(revocationPath, `${JSON.stringify(signDoc('ao-recall-acceptance-revocation/1', payload), null, 2)}\n`);
  };
  writePermit();
  writeRevocation('active');
  return {
    root, windowDir, evidenceRoot, permitPath, revocationPath, release, permitPayload, privateKey, publicKeyPem,
    writePermit, writeRevocation,
    contexts(role: AcceptanceRole = 'upstream', nowDate = now) {
      const exe = join(releaseRoot, release.endpoints[role].path);
      return {
        env: { [ACCEPTANCE_WINDOW_DIR_ENV]: windowDir },
        executablePath: exe,
        role,
        now: nowDate,
      };
    },
  };
}

const cleanup: string[] = [];
afterEach(() => {
  for (const dir of cleanup.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('G03-WB-01·002 临时验收许可基础', () => {
  it('有效签名许可可加载，未知签名者/篡改/过期/超 2 小时/机器/工具/撤回均拒绝', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const base = loadAcceptanceContext(h.contexts('upstream'));
    expect(base.permit.window_id).toBe('WIN-TEST-1');
    expect(base.permitSha256).toMatch(/^[0-9a-f]{64}$/);

    const { privateKey: otherKey } = generateKeyPairSync('ed25519');
    const signedDoc = (key: typeof otherKey, keyId: string, payload: unknown) => {
      const signature = cryptoSign(null, Buffer.from(canonical({ schema_version: 'ao-recall-acceptance-permit/1', payload })), key).toString('base64url');
      return { schema_version: 'ao-recall-acceptance-permit/1', payload, signature: { alg: 'Ed25519', key_id: keyId, signature } };
    };
    // 已受信 key_id 但用另一把私钥签名：必须由验签失败拒绝，而非撤回绑定不符。
    writeFileSync(h.permitPath, `${JSON.stringify(signedDoc(otherKey, 'TEST-KEY-1', h.permitPayload), null, 2)}\n`);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_SIGNATURE_INVALID/);
    // 未知 key_id：
    writeFileSync(h.permitPath, `${JSON.stringify(signedDoc(h.privateKey, 'UNKNOWN-KEY', h.permitPayload), null, 2)}\n`);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_TRUST_INVALID/);
    // 篡改许可正文但撤回记录按篡改后字节合法签名：仍必须由许可验签拒绝。
    h.writePermit();
    const tampered = JSON.parse(readFileSync(h.permitPath, 'utf8'));
    tampered.payload.permit_id = 'CPT-TAMPERED';
    writeFileSync(h.permitPath, `${JSON.stringify(tampered, null, 2)}\n`);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_SIGNATURE_INVALID/);

    h.writePermit();
    h.writeRevocation('revoked');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_REVOKED/);

    h.writeRevocation('unknown');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_REVOCATION_INVALID/);

    rmSync(h.revocationPath);
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_REVOCATION_INVALID/);
    h.writeRevocation('active');

    const expiredPayload = { ...h.permitPayload, valid_from: '2026-12-20T00:00:00.000Z', valid_to: '2026-12-20T02:00:00.000Z' };
    h.writePermit(expiredPayload);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_PERMIT_EXPIRED/);

    const longPayload = { ...h.permitPayload, valid_from: '2026-12-21T05:00:00.000Z', valid_to: '2026-12-21T07:00:01.000Z' };
    h.writePermit(longPayload);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_TIME_INVALID/);

    const machinePayload = { ...h.permitPayload, machine_binding: `sha256:${'0'.repeat(64)}` };
    h.writePermit(machinePayload);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_MACHINE_MISMATCH/);

    const toolsPayload = { ...h.permitPayload, tools: [...h.permitPayload.tools, 'ao_recall_issue_batch'] };
    h.writePermit(toolsPayload);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_SCOPE_INVALID/);

    h.writePermit();
    h.writeRevocation('active');
    const wrongEndpoint = join(h.release.root, 'packages/ao-mcp/dist/bin/runtime.js');
    expect(() => loadAcceptanceContext({ ...h.contexts('upstream'), executablePath: wrongEndpoint })).toThrow(/ACCEPTANCE_ENDPOINT_MISMATCH/);
  });

  it('发布目录任一依赖文件内容漂移即拒绝，且不产生占用', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const depFile = join(h.release.root, 'packages/ao-mcp/node_modules/.pnpm/dep@1/node_modules/dep.js');
    writeFileSync(depFile, `${readFileSync(depFile, 'utf8')}// tampered dependency\n`);
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_BUILD_MISMATCH/);
    expect(existsSync(join(h.evidenceRoot, 'occupancy'))).toBe(false);
  });

  it('发布目录出现未列入 RELEASE.sha256 的额外文件即拒绝', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    writeFileSync(join(h.release.root, 'unexpected-extra-file.js'), 'export const injected = 1;\n');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_BUILD_MISMATCH/);
  });

  it('证据根落入快照/发布/三仓等受保护来源目录时拒绝', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const protectedSnapshots = join(h.root, 'protected-snapshots');
    const evidenceInside = join(protectedSnapshots, 'evidence-inside');
    mkdirSync(protectedSnapshots, { mode: 0o700 });
    mkdirSync(evidenceInside, { mode: 0o700 });
    chmodSync(protectedSnapshots, 0o700);
    chmodSync(evidenceInside, 0o700);
    h.writePermit({
      ...h.permitPayload,
      evidence_root: evidenceInside,
      snapshot: { ...h.permitPayload.snapshot, snapshots_dir: protectedSnapshots },
    });
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_EVIDENCE_ROOT_INVALID/);
  });

  it('independent 端点纳入发布绑定：缺失、摘要篡改与可执行身份不符均拒绝', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const okCtx = loadAcceptanceContext(h.contexts('independent'));
    expect(okCtx.role).toBe('independent');
    const wrongPayload = {
      ...h.permitPayload,
      release: JSON.parse(JSON.stringify(h.release)) as typeof h.release,
    };
    delete (wrongPayload.release.endpoints as unknown as Record<string, unknown>)['independent'];
    h.writePermit(wrongPayload);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_ENDPOINT_MISMATCH/);
    const tamperedEndpoint = {
      ...h.permitPayload,
      release: JSON.parse(JSON.stringify(h.release)) as typeof h.release,
    };
    const independentEndpoint = (tamperedEndpoint.release.endpoints as unknown as Record<string, { path: string; sha256: string }>)['independent']!;
    independentEndpoint.sha256 = '0'.repeat(64);
    h.writePermit(tamperedEndpoint);
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext(h.contexts('upstream'))).toThrow(/ACCEPTANCE_ENDPOINT_MISMATCH|ACCEPTANCE_BUILD_MISMATCH/);
    h.writePermit();
    h.writeRevocation('active');
    expect(() => loadAcceptanceContext({ ...h.contexts('independent'), executablePath: join(h.release.root, 'packages/ao-mcp/dist/bin/upstream.js') }))
      .toThrow(/ACCEPTANCE_ENDPOINT_MISMATCH/);
  });

  it('占用原子持久：同角色重复/崩溃重启拒绝且不改写记录，其他固定角色最多附着一次', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const up = loadAcceptanceContext(h.contexts('upstream'));
    claimAcceptanceRole(up, new Date('2026-12-21T06:00:00.000Z'));
    const claimPath = join(h.evidenceRoot, 'occupancy', 'RUN-TEST-1.claim.json');
    const before = readFileSync(claimPath);
    expect(() => claimAcceptanceRole(up, new Date('2026-12-21T06:00:01.000Z'))).toThrow(/ACCEPTANCE_OCCUPANCY_CONSUMED/);
    expect(readFileSync(claimPath).equals(before)).toBe(true);
    expect(JSON.parse(before.toString('utf8')).run_count).toBe(1);
    assertAcceptanceRoleOccupancy(up, 'upstream');
    expect(() => assertAcceptanceRoleOccupancy(up, 'runtime')).toThrow(/ACCEPTANCE_OCCUPANCY/);

    const runtime = loadAcceptanceContext(h.contexts('runtime'));
    claimAcceptanceRole(runtime, new Date('2026-12-21T06:00:02.000Z'));
    expect(readFileSync(claimPath).equals(before)).toBe(true);
    expect(() => claimAcceptanceRole(runtime)).toThrow(/ACCEPTANCE_OCCUPANCY_CONSUMED/);
    expect(() => claimAcceptanceRole(loadAcceptanceContext(h.contexts('upstream')))).toThrow(/ACCEPTANCE_OCCUPANCY_CONSUMED/);
  });

  it('首个角色在占用后、附着前中断也不得重启重试', () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const up = loadAcceptanceContext(h.contexts('upstream'));
    claimAcceptanceRole(up, new Date('2026-12-21T06:00:00.000Z'));
    rmSync(join(h.evidenceRoot, 'occupancy', 'RUN-TEST-1.upstream.attach.json'));
    expect(() => claimAcceptanceRole(loadAcceptanceContext(h.contexts('upstream')))).toThrow(/ACCEPTANCE_OCCUPANCY_CONSUMED/);
  });

  it('到期与撤回监视触发停止回调并保留脱敏事件', async () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const now = new Date('2026-12-21T06:00:00.000Z');
    const context = loadAcceptanceContext(h.contexts('upstream', now));
    claimAcceptanceRole(context, now);
    let fakeNow = now;
    const stopEvents: unknown[] = [];
    const watch = startAcceptanceWatch(context, (s) => { stopEvents.push(s); }, { intervalMs: 15, now: () => fakeNow });
    fakeNow = new Date(now.getTime() + 700_000);
    await new Promise((r) => setTimeout(r, 60));
    watch.stop();
    expect(stopEvents.some((e) => (e as { code: string }).code === 'PERMIT_EXPIRED')).toBe(true);
    const eventsPath = join(h.evidenceRoot, 'events/acceptance-events.jsonl');
    const text = readFileSync(eventsPath, 'utf8');
    expect(text).toContain('PERMIT_EXPIRED');
    expect(text).not.toContain(h.root);
  });

  it('撤回监视拒绝 recorded_at 回退的旧 active 记录', async () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const fixedNow = new Date('2026-12-21T06:00:00.000Z');
    const context = loadAcceptanceContext(h.contexts('upstream', fixedNow));
    claimAcceptanceRole(context, fixedNow);
    const reasons: string[] = [];
    const watch = startAcceptanceWatch(context, (s) => { reasons.push(s.code); }, { intervalMs: 15, now: () => fixedNow });
    h.writeRevocation('active', { recorded_at: '2026-12-21T05:00:00.000Z' });
    await new Promise((r) => setTimeout(r, 80));
    watch.stop();
    expect(reasons).toContain('DRIFT');
  });

  it('撤回监视识别运行中签名 revoked 记录并停止', async () => {
    const h = makeHarness();
    cleanup.push(h.root);
    const fixedNow = new Date('2026-12-21T06:00:00.000Z');
    const context = loadAcceptanceContext(h.contexts('upstream', fixedNow));
    claimAcceptanceRole(context, fixedNow);
    const reasons: string[] = [];
    const watch = startAcceptanceWatch(context, (s) => { reasons.push(s.code); }, { intervalMs: 15, now: () => fixedNow });
    h.writeRevocation('revoked');
    await new Promise((r) => setTimeout(r, 80));
    watch.stop();
    expect(reasons).toContain('PERMIT_REVOKED');
  });
});
