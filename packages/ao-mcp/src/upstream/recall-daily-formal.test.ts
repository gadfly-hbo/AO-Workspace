import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DAILY_FORMAL_ACTIONS,
  DAILY_FORMAL_TOOLS,
  PINNED_DAILY_TRUSTED_ISSUERS,
  canonicalJson,
  computeDailyConfigDigest,
  computeDailyDbPathSha256,
  computeRecallBuildDigestFromPackageRoots,
  initializeDailyRevocationState,
  isRecall002DailyBinding,
  openRecallStore,
  sha256Hex,
} from '@ao/core';
import type { DailyRecallBinding, PinnedDailyIssuerKey, StoredBatchRecord } from '@ao/core';
import { renderBatchPlanReportHtml, renderReviewOutcomeReportHtml } from '../runtime/recall-report-html.js';
import { createParquetRecallAdapter } from '../runtime/recall-parquet-adapter.js';
import { loadDailyQualificationProfile } from './recall-daily-formal.js';
import { monthlyAllowsAction, monthlyAllowsTool } from './recall-monthly.js';

const FIXTURE_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../tests/fixtures/g03-wb-01-002-fixture');
const NOW = new Date('2026-12-23T12:00:00+08:00');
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
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

describe.runIf(HAS_FIXTURE)('G03-WB-01 / 002 运营名单流程、固定公钥信任根、撤回防回退与排除枚举（v2）', () => {
  let work: string;
  let trustRoot: string;
  let env: Record<string, string>;
  let privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  let pinnedIssuers: readonly PinnedDailyIssuerKey[];
  let stateSeq = 0;
  let basePayload: Record<string, unknown>;
  let writeExclusion: (rulings: unknown[]) => string;
  let writeGrant: (
    overrides?: Record<string, unknown>,
    revocation?: Record<string, unknown>,
    signWithKey?: ReturnType<typeof generateKeyPairSync>['privateKey'],
    signatureKeyId?: string,
  ) => { qualificationPath: string; revocationPath: string };
  let summary: Record<string, any>;
  let exclusionPath: string;
  let releaseRoot: string;
  let baseExclSha: string;
  let baseDecisionsDigest: string;

  const nextStatePath = (label: string) => {
    stateSeq += 1;
    return join(work, `revocation-state-${label}-${stateSeq}.json`);
  };
  const initState = (label: string) => {
    const statePath = nextStatePath(label);
    initializeDailyRevocationState({
      trustRootDir: trustRoot,
      revocationStatePath: statePath,
      pinnedIssuers,
      now: NOW,
    });
    return statePath;
  };

  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'ao-daily-formal-unit-'));
    chmodSync(work, 0o700);
    materializeFixture(join(work, 'fixture'));
    const fixture = join(work, 'fixture');
    summary = JSON.parse(readFileSync(join(fixture, 'fixture-summary.json'), 'utf8'));
    const ddaContract = join(fixture, 'sources/dda/domain-data-contract-v1.json');
    const doaRoot = join(fixture, 'sources/doa');
    const dkaRoot = join(fixture, 'sources/dka');
    const snapshotsDir = join(fixture, 'snapshots');
    const runtimeDb = join(work, 'runtime.sqlite');
    writeFileSync(runtimeDb, '');
    trustRoot = join(work, 'trust-root');
    mkdirSync(trustRoot, { mode: 0o700 });
    chmodSync(trustRoot, 0o700);
    env = {
      DDA_CONTRACT_PATH: ddaContract,
      DKA_ROOT: dkaRoot,
      DOA_ROOT: doaRoot,
      AO_RECALL_SNAPSHOTS_DIR: snapshotsDir,
      AO_RUNTIME_DB_PATH: runtimeDb,
    };
    const { publicKey, privateKey: sk } = generateKeyPairSync('ed25519');
    privateKey = sk;
    const issueKeyId = 'daily-unit-key-01';
    const issuerId = 'DAPM-DAILY-UNIT-01';
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    pinnedIssuers = Object.freeze([{
      authority_id: 'DAPM',
      issuer_id: issuerId,
      key_id: issueKeyId,
      public_key_pem: publicKeyPem,
      public_key_sha256: sha256Hex(publicKeyPem),
      valid_from: '2026-12-01T00:00:00+08:00',
      valid_to: '2027-12-14T00:00:00+08:00',
    }]);
    exclusionPath = join(trustRoot, 'exclusion-basis.json');
    writeExclusion = (rulings) => {
      writeFileSync(exclusionPath, `${JSON.stringify({
        schema_version: 'ao-recall-exclusion-basis/1',
        source_kind: 'ao_recall_anomaly_ruling',
        source_id: 'UNIT-EXCL-01',
        authority: 'unit-excl-authority',
        responsibility: 'unit synthetic',
        status: 'active',
        snapshot_id: 'SNAP-202611-002',
        manifest_sha256: summary.manifest_sha256,
        db_path_sha256: computeDailyDbPathSha256(env),
        as_of: '2026-12-22T00:00:00+08:00',
        expires_exclusive: '2027-12-14T00:00:00+08:00',
        rulings,
      })}\n`);
      return sha(exclusionPath);
    };
    baseExclSha = writeExclusion([
      { member_key: summary.excluded, status: 'excluded', stat_month: summary.stat_month, reason: 'unit synthetic' },
    ]);
    baseDecisionsDigest = sha256Hex(canonicalJson([summary.excluded].sort()));

    const lock = JSON.parse(readFileSync(join(doaRoot, 'contracts/recall-monthly-locks.json'), 'utf8'));
    const publishedContract = lock.contracts.find((c: { version: string }) => c.version === '1.2.2');
    const selectedContract = lock.contracts.find((c: { version: string }) => c.version === '1.3.1');
    const dkaFiles = [
      ['12-01-04', 'v0.2', 'domain', '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md'],
      ['12-01-05', 'v0.1', 'domain', '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md'],
      ['12-01-06', 'v0.1', 'domain', '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md'],
      ['14-03', 'v0.2', 'acceptance', '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md'],
    ] as const;
    const anchors = dkaFiles.map(([entry_id, version, role, rel]) => ({
      entry_id, version, role, sha256: sha(join(dkaRoot, rel)),
    }));
    const mcpRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const decisionRoot = resolve(mcpRoot, '../ao-recall-decision');
    const actualBuildDigest = computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot);
    if (actualBuildDigest === null) throw new Error('missing build digest');
    releaseRoot = join(work, 'release');
    mkdirSync(releaseRoot, { mode: 0o700 });
    writeFileSync(join(releaseRoot, 'candidate.sha256'), 'unit-candidate\n');
    writeFileSync(join(releaseRoot, 'release-manifest.json'), '{"unit":true}\n');
    writeFileSync(join(releaseRoot, 'RELEASE.sha256'), 'unit-release\n');
    const candidateSha = sha(join(releaseRoot, 'candidate.sha256'));
    const manifestSha = sha(join(releaseRoot, 'release-manifest.json'));
    const releaseDigest = sha(join(releaseRoot, 'RELEASE.sha256'));
    const releaseLockPath = join(trustRoot, 'release-lock.json');
    writeFileSync(releaseLockPath, `${JSON.stringify({
      schema_version: 'ao-recall-daily-release-lock/1', document_kind: 'daily_release_lock',
      release_root: releaseRoot,
      candidate_manifest_sha256: candidateSha, release_manifest_sha256: manifestSha,
      release_sha256_file_digest: releaseDigest, build_digest: actualBuildDigest,
      config_sha256: computeDailyConfigDigest(env),
    }, null, 2)}\n`);
    basePayload = {
      binding_kind: 'daily_formal_v1',
      list_purpose: 'operational_candidate_list',
      grant_id: 'UNIT-GRANT-01',
      issuer_id: issuerId,
      key_id: issueKeyId,
      authority_ref: `${issuerId}/${issueKeyId}`,
      snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: publishedContract.sha256,
      consumption_contract_version: '1.3.1', consumption_contract_sha256: selectedContract.sha256,
      processing_version: 'member-monthly-snapshot-v2', coverage_min_month: '2024-01', coverage_max_month: '2026-11',
      dda_manifest_sha256: summary.manifest_sha256,
      dka_tag: 'member-recall-2026.12.14', dka_commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc',
      dka_anchors: anchors,
      doa_base_version: '0.2.0-draft', doa_monthly_version: '0.3.0-draft',
      doa_base_sha256: sha(join(doaRoot, 'contracts/domain-ontology-contract-v1.json')),
      doa_extension_sha256: sha(join(doaRoot, 'contracts/recall-monthly-v1.json')),
      doa_shape_sha256: sha(join(doaRoot, 'ontology/validation/recall-monthly-shapes.json')),
      doa_lock_sha256: sha(join(doaRoot, 'contracts/recall-monthly-locks.json')),
      candidate_manifest_sha256: candidateSha, release_manifest_sha256: manifestSha,
      release_sha256_file_digest: releaseDigest, release_lock_sha256: sha(releaseLockPath),
      build_digest: actualBuildDigest, config_sha256: computeDailyConfigDigest(env),
      runtime_db_path_sha256: computeDailyDbPathSha256(env),
      allowed_store_codes: [summary.store],
      allowed_actions: [...DAILY_FORMAL_ACTIONS], allowed_tools: [...DAILY_FORMAL_TOOLS],
      exclusion_source_sha256: baseExclSha,
      exclusion_decisions_digest: baseDecisionsDigest,
      valid_from: '2026-12-22T00:00:00+08:00', expires_exclusive: '2027-12-14T00:00:00+08:00',
    };
    writeGrant = (overrides = {}, revocation = {}, signWithKey = privateKey, signatureKeyId = issueKeyId) => {
      const payload = { ...basePayload, ...overrides };
      const envelope = (schema: string, docKind: string, body: Record<string, unknown>) => ({
        schema_version: schema, document_kind: docKind, payload: body,
        signature: {
          alg: 'Ed25519', key_id: signatureKeyId,
          signature: sign(null, Buffer.from(canonicalJson({ schema_version: schema, payload: body }), 'utf8'), signWithKey).toString('base64url'),
        },
      });
      const qualificationPath = join(trustRoot, 'qualification.json');
      const revocationPath = join(trustRoot, 'revocation.json');
      writeFileSync(qualificationPath, `${JSON.stringify(envelope('ao-recall-daily-qualification/1', 'daily_qualification_grant', payload))}\n`);
      writeFileSync(revocationPath, `${JSON.stringify(envelope(
        'ao-recall-daily-revocation/1', 'daily_qualification_revocation',
        {
          grant_id: payload.grant_id,
          qualification_sha256: sha(qualificationPath),
          status: 'active',
          revocation_seq: 1,
          effective_at: '2026-12-23T00:00:00+08:00',
          expires_exclusive: '2027-12-14T00:00:00+08:00',
          reason: null,
          ...revocation,
        },
      ))}\n`);
      return { qualificationPath, revocationPath };
    };
    writeGrant();
  });

  afterAll(() => {
    rmSync(work, { recursive: true, force: true });
  });

  it('无 contact-eligibility.json 正常加载正式资格并按动作/工具判定；旧载荷与 synthetic 绑定被拒', () => {
    expect(existsSync(join(trustRoot, 'contact-eligibility.json'))).toBe(false);
    const statePath = initState('happy');
    const profile = loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot,
      runtimeRootDir: releaseRoot,
      now: NOW,
      pinnedIssuers,
      revocationStatePath: statePath,
    });
    expect(profile.receipt.status).toBe('daily_formal_granted');
    expect(profile.dailyGrant?.grant_id).toBe('UNIT-GRANT-01');
    expect(profile.dailyGrant?.list_purpose).toBe('operational_candidate_list');
    expect(monthlyAllowsTool(profile, 'ao_recall_issue_batch')).toBe(true);
    expect(monthlyAllowsAction(profile, 'read', NOW)).toBe(true);
    expect(monthlyAllowsAction(profile, 'batch_preview', NOW)).toBe(true);
    expect(monthlyAllowsAction(profile, 'batch_issue', NOW)).toBe(true);

    writeGrant({ allowed_actions: ['read', 'diagnosis_report', 'batch_preview'] });
    const limited = loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot,
      runtimeRootDir: releaseRoot,
      now: NOW,
      pinnedIssuers,
      revocationStatePath: initState('limited'),
    });
    expect(monthlyAllowsAction(limited, 'batch_preview', NOW)).toBe(true);
    expect(monthlyAllowsAction(limited, 'batch_issue', NOW)).toBe(false);
    expect(monthlyAllowsAction(limited, 'batch_export', NOW)).toBe(false);

    // 旧带 contact_eligibility_source_sha256 字段的载荷被拒
    writeGrant({ contact_eligibility_source_sha256: 'a'.repeat(64) });
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot,
      runtimeRootDir: releaseRoot,
      now: NOW,
      pinnedIssuers,
      revocationStatePath: nextStatePath('old-contact-field'),
    })).toThrow(/名单用途|日常资格/);

    writeGrant();
    const synthetic = {
      synthetic_only: true, synthetic_run_id: 'SYN-UNIT', fixture_manifest_sha256: summary.manifest_sha256,
      snapshot_id: 'SNAP-202611-002', snapshot_contract_version: '1.2.2',
      snapshot_contract_sha256: 'a'.repeat(64), consumption_contract_version: '1.3.1',
      consumption_contract_sha256: 'b'.repeat(64), processing_version: 'member-monthly-snapshot-v2',
      dka_tag: 'member-recall-2026.12.14', dka_commit: 'unit',
      dka_anchors: [], doa_base_version: '0.2.0-draft', doa_monthly_version: '0.3.0-draft',
      doa_extension_sha256: 'c'.repeat(64), build_digest: 'd'.repeat(64),
      exclusion_policy_sha256: 'e'.repeat(64), decisions_digest: 'f'.repeat(64),
      allowed_actions: [...DAILY_FORMAL_ACTIONS], expires_at: '2099-01-01T00:00:00.000Z',
      revocation_state: 'active',
    };
    expect(isRecall002DailyBinding(synthetic, { snapshotId: 'SNAP-202611-002', now: NOW })).toBe(false);
  });

  it('A1：固定公钥表仅含 DAPM 日常公钥且拒绝待验证材料自指定 trusted-issuer.json 或非固定私钥', () => {
    expect(PINNED_DAILY_TRUSTED_ISSUERS).toHaveLength(1);
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.issuer_id).toBe('dapm-g03-wb-01-002-daily');
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.key_id).toBe('daily-002-e4b1e1edfff30f00');
    expect(PINNED_DAILY_TRUSTED_ISSUERS[0]!.public_key_sha256).toBe(
      'e4b1e1edfff30f00471688b8117db3960ff2be9ffc1be5e46049a7fac480a5b9',
    );
    expect(sha256Hex(PINNED_DAILY_TRUSTED_ISSUERS[0]!.public_key_pem)).toBe(
      PINNED_DAILY_TRUSTED_ISSUERS[0]!.public_key_sha256,
    );
    const { publicKey: roguePub, privateKey: roguePriv } = generateKeyPairSync('ed25519');
    writeFileSync(join(trustRoot, 'trusted-issuer.json'), `${JSON.stringify({
      schema_version: 'ao-recall-daily-trust/1',
      status: 'active',
      authority_id: 'DAPM',
      issuer_id: 'DAPM-DAILY-UNIT-01',
      key_id: 'daily-unit-key-01',
      public_key_pem: roguePub.export({ type: 'spki', format: 'pem' }).toString(),
      valid_from: '2026-12-01T00:00:00+08:00',
      valid_to: '2027-12-14T00:00:00+08:00',
    })}\n`);

    // 生产默认（不传 pinnedIssuers）必拒
    writeGrant();
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW,
    })).toThrow(/固定可信信任根清单/);

    // 未知 issuer_id / key_id 必拒
    writeGrant({ issuer_id: 'UNKNOWN-ISSUER' });
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: nextStatePath('unknown-issuer'),
    })).toThrow(/固定可信信任根清单/);

    // 同 ID 但用待验证目录内 rogue 私钥重签必拒
    writeGrant({}, {}, roguePriv, 'daily-unit-key-01');
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: nextStatePath('rogue-key'),
    })).toThrow(/签名校验未通过/);

    unlinkSync(join(trustRoot, 'trusted-issuer.json'));
    writeGrant();
  });

  it('A2：受控初始化、撤回防回退、账本/本条记录丢失拒绝且不自动重建/补登（含重启）', () => {
    const grantId = 'UNIT-GRANT-AR-01';
    const { revocationPath } = writeGrant({ grant_id: grantId }, { revocation_seq: 2, status: 'active' });
    const oldActiveBytes = readFileSync(revocationPath);

    // 未初始化（账本文件缺失）时日常加载拒绝且不创建账本文件
    const missingStatePath = nextStatePath('never-init');
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: missingStatePath,
    })).toThrow(/账本缺失/);
    expect(existsSync(missingStatePath)).toBe(false);

    // 受控首次初始化
    const statePath = nextStatePath('anti-rollback');
    initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: statePath, pinnedIssuers, now: NOW,
    });

    // 重复初始化拒绝
    expect(() => initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: statePath, pinnedIssuers, now: NOW,
    })).toThrow(/禁止重复初始化/);

    // 初始 seq=2 active 通过
    loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    });

    // seq=1 回退必拒
    writeGrant({ grant_id: grantId }, { revocation_seq: 1, status: 'active' });
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    })).toThrow(/回退/);

    // 签名撤回 seq=3 -> 立即拒绝并持久化墓碑
    writeGrant({ grant_id: grantId }, { revocation_seq: 3, status: 'revoked', reason: 'unit revoke' });
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    })).toThrow(/已撤回/);

    // 覆回旧 active 文件 -> 同进程必拒
    writeFileSync(revocationPath, oldActiveBytes);
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    })).toThrow(/曾被撤回/);

    const formalDist = pathToFileURL(resolve(REPO_ROOT, 'packages/ao-mcp/dist/upstream/recall-daily-formal.js')).href;
    const runChildLoad = (targetStatePath: string) => execFileSync(process.execPath, [
      '--input-type=module', '-e', `
      import { loadDailyQualificationProfile } from ${JSON.stringify(formalDist)};
      const input = JSON.parse(process.argv[1]);
      try {
        loadDailyQualificationProfile(input.env, {
          trustRootDir: input.trustRoot,
          runtimeRootDir: input.releaseRoot,
          now: new Date(input.now),
          pinnedIssuers: input.pinnedIssuers,
          revocationStatePath: input.statePath,
        });
        console.log('ALLOWED');
        process.exit(2);
      } catch (e) {
        console.log(String(e.message));
        process.exit(0);
      }`,
      JSON.stringify({ env, trustRoot, releaseRoot, now: NOW.toISOString(), pinnedIssuers, statePath: targetStatePath }),
    ], { encoding: 'utf8' });

    // 重启新 Node 子进程加载同一完整账本 -> 仍必拒
    expect(runChildLoad(statePath)).toMatch(/曾被撤回/);

    // 撤回后删除整份账本文件 + 覆回旧 active -> 同进程与重启均拒绝且不重建文件
    unlinkSync(statePath);
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    })).toThrow(/账本缺失/);
    expect(existsSync(statePath)).toBe(false);
    expect(runChildLoad(statePath)).toMatch(/账本缺失/);
    expect(existsSync(statePath)).toBe(false);

    // 账本存在但缺少本授权记录 + 覆回旧 active -> 同进程与重启均拒绝且不自动补登
    const otherGrantLedger = `${JSON.stringify({
      schema_version: 'ao-recall-daily-revocation-state/1',
      grants: {
        'OTHER-GRANT-01': {
          revoked: false,
          max_seq: 1,
          max_effective_at_ms: Date.parse('2026-12-23T00:00:00+08:00'),
          qualification_sha256: 'a'.repeat(64),
        },
      },
    })}\n`;
    writeFileSync(statePath, otherGrantLedger, { mode: 0o600 });
    chmodSync(statePath, 0o600);
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: statePath,
    })).toThrow(/缺少本授权记录/);
    expect(readFileSync(statePath, 'utf8')).toBe(otherGrantLedger);
    expect(runChildLoad(statePath)).toMatch(/缺少本授权记录/);
    expect(JSON.parse(readFileSync(statePath, 'utf8')).grants[grantId]).toBeUndefined();

    // 过期撤回文档拒绝（即使用于受控初始化）
    writeGrant({ grant_id: 'UNIT-GRANT-EXP-REV' }, {
      status: 'active',
      effective_at: '2026-12-01T00:00:00+08:00',
      expires_exclusive: '2026-12-23T00:00:00+08:00',
    });
    expect(() => initializeDailyRevocationState({
      trustRootDir: trustRoot, revocationStatePath: nextStatePath('expired-init'), pinnedIssuers, now: NOW,
    })).toThrow(/未生效或已过期/);

    // 损坏状态账本拒绝
    const badStatePath = join(work, 'corrupt-state.json');
    writeFileSync(badStatePath, '{corrupt', { mode: 0o600 });
    chmodSync(badStatePath, 0o600);
    writeGrant();
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: badStatePath,
    })).toThrow(/合法 JSON|结构无效/);
  });

  it('C：严格字符串枚举拒绝错型状态；按最新有效裁定撤销剔除；store 读出非法状态拒放行', () => {
    for (const badStatus of [['excluded'], true, 123, 'candidate', 'EXCLUDED', null]) {
      const exclSha = writeExclusion([
        { member_key: summary.excluded, status: badStatus, stat_month: summary.stat_month },
      ]);
      writeGrant({
        exclusion_source_sha256: exclSha,
        exclusion_decisions_digest: sha256Hex(canonicalJson([])),
      });
      expect(() => loadDailyQualificationProfile(env, {
        trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
        revocationStatePath: initState('bad-status'),
      })).toThrow(/严格字符串枚举/);
    }

    // excluded -> revoked 与 excluded -> kept 取最新有效状态（不永久剔除），kept -> excluded 剔除
    const orderedSha = writeExclusion([
      { member_key: 'SYN002-Q10', status: 'excluded', stat_month: '2026-09' },
      { member_key: 'SYN002-Q10', status: 'revoked', stat_month: '2026-10' },
      { member_key: 'SYN002-Q09', status: 'excluded', stat_month: '2026-09' },
      { member_key: 'SYN002-Q09', status: 'kept', stat_month: '2026-10' },
      { member_key: 'SYN002-EXCL', status: 'kept', stat_month: '2026-09' },
      { member_key: 'SYN002-EXCL', status: 'excluded', stat_month: '2026-10' },
    ]);
    const expectedDigest = sha256Hex(canonicalJson(['SYN002-EXCL']));
    writeGrant({
      exclusion_source_sha256: orderedSha,
      exclusion_decisions_digest: expectedDigest,
    });
    const loaded = loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: initState('ordered-rulings'),
    });
    expect(loaded.dailyGrant?.exclusion_decisions_digest).toBe(expectedDigest);

    // 缺排除依据拒绝（使用已初始化账本确保命中的是排除依据缺失而非账本缺失）
    const missingExclState = initState('missing-excl');
    const keepExcl = readFileSync(exclusionPath);
    unlinkSync(exclusionPath);
    expect(() => loadDailyQualificationProfile(env, {
      trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers,
      revocationStatePath: missingExclState,
    })).toThrow(/有效排除来源缺失/);
    writeFileSync(exclusionPath, keepExcl);

    // store 层面：合法顺序取最新 + 非法状态拒绝
    const storeDbPath = join(work, 'ruling-store-test.sqlite');
    const store = openRecallStore(storeDbPath);
    try {
      store.appendAnomalyRuling({
        member_key: 'SYN002-Q10', status: 'excluded', actor: 'unit', reason: 'r1',
        stat_month: '2026-09', dka_default_threshold: 11, actual_threshold: 11, ruled_at: '2026-09-01T00:00:00Z',
      });
      store.appendAnomalyRuling({
        member_key: 'SYN002-Q10', status: 'revoked', actor: 'unit', reason: 'r2',
        stat_month: '2026-10', dka_default_threshold: 11, actual_threshold: 11, ruled_at: '2026-10-01T00:00:00Z',
      });
      expect(store.getExcludedMemberKeys().has('SYN002-Q10')).toBe(false);
      expect(store.getEffectiveAnomalyStatusMap().get('SYN002-Q10')).toBe('revoked');

      expect(() => store.appendAnomalyRuling({
        member_key: 'SYN002-BAD', status: ['excluded'] as unknown as 'excluded', actor: 'unit', reason: 'bad',
        stat_month: '2026-10', dka_default_threshold: 11, actual_threshold: 11, ruled_at: '2026-10-01T00:00:00Z',
      })).toThrow(/枚举无效/);
    } finally {
      store.close();
    }
    const rawDb = new DatabaseSync(storeDbPath);
    try {
      rawDb.prepare(
        `INSERT INTO ao_recall_anomaly_ruling
         (ruling_id, member_key, status, actor, reason, stat_month, dka_default_threshold, actual_threshold, ruled_at)
         VALUES ('RUL-BAD', 'SYN002-BAD', '["excluded"]', 'unit', 'bad', '2026-10', 11, 11, '2026-10-01T00:00:00Z')`,
      ).run();
    } finally {
      rawDb.close();
    }
    const reopened = openRecallStore(storeDbPath);
    try {
      expect(() => reopened.getEffectiveAnomalyStatusMap()).toThrow(/非法或非字符串枚举/);
    } finally {
      reopened.close();
    }

    // 恢复基线排除文件与授权
    writeExclusion([
      { member_key: summary.excluded, status: 'excluded', stat_month: summary.stat_month, reason: 'unit synthetic' },
    ]);
    writeGrant();
  });

  it('S5：未激活 MCP 模板仅保留上游与运行端；终审独立为非 18799 回环 HTTP 服务', () => {
    const configDir = resolve(REPO_ROOT, 'openspec/changes/g03-wb-01-002-daily-full-entry/config');
    const mcpTpl = JSON.parse(readFileSync(join(configDir, 'daily-full-mcp.template.json'), 'utf8'));
    const decisionTpl = JSON.parse(readFileSync(join(configDir, 'daily-full-decision-http.template.json'), 'utf8'));
    const trustTpl = JSON.parse(readFileSync(join(configDir, 'daily-full-trust-root.template.json'), 'utf8'));
    const qualTpl = JSON.parse(readFileSync(join(configDir, 'daily-full-qualification.template.json'), 'utf8'));

    expect(mcpTpl.activated).toBe(false);
    expect(Object.keys(mcpTpl.mcp_servers).sort()).toEqual(['ao-runtime', 'ao-upstream-readonly']);
    expect(mcpTpl.mcp_servers['ao-recall-decision']).toBeUndefined();
    expect(decisionTpl.activated).toBe(false);
    expect(decisionTpl.is_mcp_server).toBe(false);
    expect(decisionTpl.transport).toBe('http_loopback_only');
    expect(decisionTpl.host).toBe('127.0.0.1');
    expect(decisionTpl.forbid_formal_port).toBe(18799);
    expect(decisionTpl.env.AO_RUNTIME_DB_PATH).toBe(mcpTpl.mcp_servers['ao-runtime'].env.AO_RUNTIME_DB_PATH);
    expect(decisionTpl.env.DDA_CONTRACT_PATH).toBe(mcpTpl.mcp_servers['ao-runtime'].env.DDA_CONTRACT_PATH);
    expect(decisionTpl.env.AO_RECALL_DECISION_PORT).toBe('<EXPLICIT_NON_18799_LOOPBACK_PORT>');
    expect(trustTpl.status).not.toBe('active');
    expect(qualTpl.payload.list_purpose).toBe('operational_candidate_list');
    expect(qualTpl.payload.contact_eligibility_source_sha256).toBeUndefined();
  });

  it('ADV-1：002 运营名单 HTML 报告去除触达归因与停投建议，旧 1.1.0 批次保持原文案', () => {
    const dailyBinding = { ...basePayload, revocation_state: 'active' } as unknown as DailyRecallBinding;
    const dailyBatch: StoredBatchRecord = {
      batch_id: 'BATCH-COPY-002',
      run_id: 'RUN-COPY-002',
      snapshot_id: 'SNAP-202611-002',
      stat_month: '2026-10',
      seed: 'seed',
      holdout_ratio: 0.2,
      params_digest: 'a'.repeat(64),
      summary_digest: 'b'.repeat(64),
      status: 'reviewed',
      approval_ticket: 'TKT-COPY-002',
      strata: [
        { store_code: 'S1', bucket: 'B2', eligible_count: 100, treatment_count: 80, control_count: 20, no_lift: false },
        { store_code: 'S2', bucket: 'B2', eligible_count: 100, treatment_count: 80, control_count: 20, no_lift: false },
      ],
      work_orders: [
        { code: 'RC-2610-00001', store_code: 'S1', status: 'reviewed', treatment_count: 80 },
        { code: 'RC-2610-00002', store_code: 'S2', status: 'reviewed', treatment_count: 80 },
      ],
      treatment_by_store: {},
      treatment_member_keys: [],
      control_member_keys: [],
      upstream_ref: null,
      traceability: {
        dda_contract_version: '1.3.1',
        dda_snapshot_id: 'SNAP-202611-002',
        doa_contract_version: '0.3.0-draft',
        ao_rule_version: '1.0.0',
        external_model_version: 'N/A',
        ao_code_version: '0.1.0',
        executed_at: NOW.toISOString(),
        daily_binding: dailyBinding,
      },
      created_at: NOW.toISOString(),
    };
    const reviewData = {
      batch_id: dailyBatch.batch_id,
      issue_snapshot_id: 'SNAP-202611-002',
      review_snapshot_id: 'SNAP-202611-002',
      observation_month: '2026-11',
      locked: true as const,
      dda_contract_version: '1.3.1',
      declared_gaps: ['coupon_redemption', 'inventory_availability'],
      strata: [
        {
          store_code: 'S1', bucket: 'B2' as const, treatment_count: 80, control_count: 20,
          treatment_returned: 40, control_returned: 4, treatment_rate: 0.5, control_rate: 0.2,
          lift_pp: 30, p_value: 0.01, statistically_significant: true,
          required_treatment: 50, required_control: 13, sample_tier: 'decision_grade' as const, disclosure: '样本充足',
        },
        {
          store_code: 'S2', bucket: 'B2' as const, treatment_count: 80, control_count: 20,
          treatment_returned: 10, control_returned: 10, treatment_rate: 0.125, control_rate: 0.5,
          lift_pp: -37.5, p_value: 0.001, statistically_significant: true,
          required_treatment: 50, required_control: 13, sample_tier: 'decision_grade' as const, disclosure: '样本充足',
        },
        {
          store_code: 'S3', bucket: 'B2' as const, treatment_count: 8, control_count: 3,
          treatment_returned: 2, control_returned: 1, treatment_rate: 0.25, control_rate: 1 / 3,
          lift_pp: -8.33, p_value: 0.8, statistically_significant: false,
          required_treatment: null, required_control: null, sample_tier: 'exploratory' as const, disclosure: '小样本',
        },
      ],
    };

    const planHtml = renderBatchPlanReportHtml({
      batch: dailyBatch, approver_id: 'synthetic', decided_at: NOW.toISOString(),
      upstream_label: '独立发单', dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft',
      doa_shacl_validated: true, doa_shacl_source: 'real', export_requests: [],
    });
    const reviewHtml = renderReviewOutcomeReportHtml({
      batch: dailyBatch, reviewData,
      dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft',
      doa_shacl_validated: true, doa_shacl_source: 'real',
    });
    expect(planHtml).toContain('实验组与对照组次月回流率差异');
    expect(planHtml).toContain('对照组（不导出）');
    expect(planHtml).not.toContain('有触达 vs 无触达');
    expect(planHtml).not.toContain('对比观察组（不触达）');

    expect(reviewHtml).toContain('实验组与对照组次月回流率差异');
    expect(reviewHtml).toContain('缺少实际触达记录');
    expect(reviewHtml).toContain('不归因为触达效果');
    expect(reviewHtml).toContain('不据此建议停投');
    for (const forbidden of ['计划触达组', '触达组回流', '触达低于观察组，建议停投', '复查触达文案与发券门槛后停投', '扩大投放', '投放月']) {
      expect(reviewHtml).not.toContain(forbidden);
    }

    const legacyBatch: StoredBatchRecord = {
      ...dailyBatch,
      batch_id: 'BATCH-LEGACY-110',
      snapshot_id: 'SNAP-202612-001',
      traceability: {
        dda_contract_version: '1.1.0',
        dda_snapshot_id: 'SNAP-202612-001',
        doa_contract_version: '0.2.0-draft',
        ao_rule_version: '1.0.0',
        external_model_version: 'N/A',
        ao_code_version: '0.1.0',
        executed_at: NOW.toISOString(),
      },
    };
    const legacyPlanHtml = renderBatchPlanReportHtml({
      batch: legacyBatch, approver_id: 'synthetic', decided_at: NOW.toISOString(),
      upstream_label: '独立发单', dda_contract_version: '1.1.0', doa_contract_version: '0.2.0-draft',
      doa_shacl_validated: true, doa_shacl_source: 'synthetic', export_requests: [],
    });
    expect(legacyPlanHtml).toContain('有触达 vs 无触达');
    expect(legacyPlanHtml).toContain('对比观察组（不触达）');
  });

  it('实际加载构建摘要覆盖全 dist（含门禁/处理器文件）与 decision dist', () => {
    const packageRoot = join(work, 'digest-package');
    const mcpRoot = join(packageRoot, 'ao-mcp');
    const decisionRoot = join(packageRoot, 'ao-recall-decision');
    for (const root of [mcpRoot, decisionRoot]) {
      mkdirSync(join(root, 'dist/runtime'), { recursive: true });
      mkdirSync(join(root, 'node_modules/@ao/core/dist'), { recursive: true });
      writeFileSync(join(root, 'package.json'), '{"name":"unit"}\n');
      writeFileSync(join(root, 'dist/index.js'), 'export {};\n');
      writeFileSync(join(root, 'node_modules/@ao/core/package.json'), '{"name":"core"}\n');
      writeFileSync(join(root, 'node_modules/@ao/core/dist/index.js'), 'export const core = true;\n');
    }
    writeFileSync(join(mcpRoot, 'dist/runtime/recall-tools.js'), '// gate\n');
    writeFileSync(join(decisionRoot, 'dist/server.js'), '// server\n');
    const first = computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    writeFileSync(join(mcpRoot, 'dist/runtime/recall-tools.js'), '// gate tampered\n');
    expect(computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)).not.toBe(first);
    writeFileSync(join(mcpRoot, 'dist/runtime/recall-tools.js'), '// gate\n');
    writeFileSync(join(decisionRoot, 'dist/server.js'), '// server tampered\n');
    expect(computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)).not.toBe(first);
    writeFileSync(join(decisionRoot, 'dist/server.js'), '// server\n');
    writeFileSync(join(mcpRoot, 'node_modules/@ao/core/dist/index.js'), 'export const core = false;\n');
    expect(computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)).not.toBe(first);
    writeFileSync(join(mcpRoot, 'node_modules/@ao/core/dist/index.js'), 'export const core = true;\n');
    writeFileSync(join(decisionRoot, 'node_modules/@ao/core/dist/index.js'), 'export const core = false;\n');
    expect(computeRecallBuildDigestFromPackageRoots(mcpRoot, decisionRoot)).not.toBe(first);
  });

  it('002 日常复盘历史对照基线返回 null（不受非本批会员观察月换店影响）', () => {
    const pairWork = join(work, 'review-p0-pair');
    mkdirSync(pairWork, { recursive: true, mode: 0o700 });
    const runSide = (label: string, fNovStore: string) => {
      const snapsRoot = join(pairWork, label);
      const snapDir = join(snapsRoot, 'SNAP-202611-002');
      mkdirSync(snapDir, { recursive: true });
      const factRows = [
        ['a', '2026-01', 'A'], ['b', '2026-01', 'A'], ['c', '2026-01', 'A'],
        ['d', '2026-01', 'A'], ['e', '2026-01', 'A'], ['f', '2026-01', 'A'], ['g', '2026-01', 'A'],
        ['f', '2026-10', 'A'], ['g', '2026-10', 'A'], ['a', '2026-11', 'A'], ['f', '2026-11', fNovStore],
      ];
      const latestMap = new Map<string, { ym: string; sc: string }>();
      for (const [m, ym, sc] of factRows) {
        const prev = latestMap.get(m!);
        if (!prev || ym! >= prev.ym) latestMap.set(m!, { ym: ym!, sc: sc! });
      }
      const dimRows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((m) => [m, '2026-01-01', latestMap.get(m)!.sc]);
      const shopRows = [['A', 'Store A', '已开业', '已开业'], ['B', 'Store B', '已开业', '已开业']];
      execFileSync(process.env.AO_DUCKDB_PYTHON ?? '/usr/bin/python3', ['-c', `
import duckdb, json, sys
p = json.loads(sys.stdin.read())
con = duckdb.connect()
con.execute("CREATE TABLE fact (member_key VARCHAR, stat_month VARCHAR, service_store_code VARCHAR)")
con.executemany("INSERT INTO fact VALUES (?, ?, ?)", p["fact"])
con.execute("COPY fact TO ? (FORMAT PARQUET)", [p["fp"]])
con.execute("CREATE TABLE dim (member_key VARCHAR, first_order_date DATE, latest_service_store_code VARCHAR)")
con.executemany("INSERT INTO dim VALUES (?, CAST(? AS DATE), ?)", p["dim"])
con.execute("COPY dim TO ? (FORMAT PARQUET)", [p["dp"]])
con.execute("CREATE TABLE shop (shop_code VARCHAR, shop_name VARCHAR, store_status VARCHAR, business_status VARCHAR)")
con.executemany("INSERT INTO shop VALUES (?, ?, ?, ?)", p["shop"])
con.execute("COPY shop TO ? (FORMAT PARQUET)", [p["sp"]])
`], {
        input: JSON.stringify({
          fact: factRows, dim: dimRows, shop: shopRows,
          fp: join(snapDir, 'fact_member_monthly_active_001.parquet'),
          dp: join(snapDir, 'dim_member_profile_001.parquet'),
          sp: join(snapDir, 'dim_shop_002.parquet'),
        }),
      });
      const entry = (file: string, rowCount: number) => ({
        file, sha256: sha(join(snapDir, file)), bytes: readFileSync(join(snapDir, file)).byteLength, row_count: rowCount,
      });
      const manifestObj = {
        snapshot_id: 'SNAP-202611-002', contract_version: '1.2.2',
        coverage_min_month: '2024-01', coverage_max_month: '2026-11',
        source_batch_ids: ['B1', 'B2'], processing_version: 'member-monthly-snapshot-v2',
        quality_result: { gate: { passed: true, baseline_rate: 0.001 }, reconciliation: { status: 'PASS' }, totals: { anomaly_rate: 0.001, dim_rows: 7, fact_rows: factRows.length } },
        tables: {
          fact_member_monthly_active: entry('fact_member_monthly_active_001.parquet', factRows.length),
          dim_member_profile: entry('dim_member_profile_001.parquet', 7),
          dim_shop: entry('dim_shop_002.parquet', 2),
        },
        dim_shop_coverage: { matched_distinct_store_codes: 2, unmatched_distinct_store_codes: 0 },
      };
      writeFileSync(join(snapDir, 'manifest.json'), JSON.stringify(manifestObj) + '\n');
      const mSha = sha(join(snapDir, 'manifest.json'));
      const sums = [
        `${manifestObj.tables.fact_member_monthly_active.sha256}  fact_member_monthly_active_001.parquet`,
        `${manifestObj.tables.dim_member_profile.sha256}  dim_member_profile_001.parquet`,
        `${manifestObj.tables.dim_shop.sha256}  dim_shop_002.parquet`,
        `${mSha}  manifest.json`,
      ].sort().join('\n') + '\n';
      writeFileSync(join(snapDir, 'SHA256SUMS'), sums);

      const sideEnv = { ...env, AO_RECALL_SNAPSHOTS_DIR: snapsRoot };
      const exclPath = join(trustRoot, 'exclusion-basis.json');
      const prevExcl = readFileSync(exclPath);
      const sideDbPath = join(pairWork, `${label}.sqlite`);
      writeFileSync(sideDbPath, '');
      const fullEnv = { ...sideEnv, AO_RUNTIME_DB_PATH: sideDbPath };
      writeFileSync(exclPath, JSON.stringify({
        schema_version: 'ao-recall-exclusion-basis/1', source_kind: 'ao_recall_anomaly_ruling',
        source_id: `PAIR-${label}`, authority: 'unit', responsibility: 'unit', status: 'active',
        snapshot_id: 'SNAP-202611-002', manifest_sha256: mSha, db_path_sha256: computeDailyDbPathSha256(fullEnv),
        as_of: '2026-12-22T00:00:00+08:00', expires_exclusive: '2027-12-14T00:00:00+08:00', rulings: [],
      }) + '\n');
      const lockPath = join(trustRoot, 'release-lock.json');
      const prevLock = readFileSync(lockPath);
      const lockObj = JSON.parse(prevLock.toString('utf8'));
      lockObj.config_sha256 = computeDailyConfigDigest(fullEnv);
      writeFileSync(lockPath, JSON.stringify(lockObj, null, 2) + '\n');
      writeGrant({
        grant_id: `UNIT-PAIR-${label}`,
        dda_manifest_sha256: mSha,
        allowed_store_codes: ['A', 'B'],
        config_sha256: computeDailyConfigDigest(fullEnv),
        runtime_db_path_sha256: computeDailyDbPathSha256(fullEnv),
        release_lock_sha256: sha(lockPath),
        exclusion_source_sha256: sha(exclPath),
        exclusion_decisions_digest: sha256Hex('[]'),
      });
      const stPath = initState(`pair-${label}`);
      try {
        const adapter = createParquetRecallAdapter({
          snapshotsDir: snapsRoot,
          env: fullEnv,
          now: () => NOW,
          profileLoader: (e) => loadDailyQualificationProfile(e, {
            trustRootDir: trustRoot, runtimeRootDir: releaseRoot, now: NOW, pinnedIssuers, revocationStatePath: stPath,
          }),
        });
        return adapter.queryReviewStrataOutcomes({
          reviewSnapshotId: 'SNAP-202611-002',
          issueSnapshotId: 'SNAP-202611-002',
          statMonth: '2026-10',
          observationMonth: '2026-11',
          strata: [{ store_code: 'A', bucket: 'B2', eligible_count: 5, treatment_count: 3, control_count: 2, no_lift: false }],
          treatmentMemberKeys: ['a', 'b', 'c'],
          controlMemberKeys: ['d', 'e'],
          treatmentByStore: { A: ['a', 'b', 'c'] },
        })[0]!;
      } finally {
        writeFileSync(exclPath, prevExcl);
        writeFileSync(lockPath, prevLock);
        writeGrant();
      }
    };
    const same = runSide('same', 'A');
    const switched = runSide('switched', 'B');
    expect(same.historical_p0).toBeNull();
    expect(switched.historical_p0).toBeNull();
    expect(same).toEqual(switched);
  });

  it('v11：40/80 vs 4/20 探索性显著不得写成样本充足或已证明增量，正常 decision_grade 保留不变', () => {
    const dailyBinding = { ...basePayload, revocation_state: 'active' } as unknown as DailyRecallBinding;
    const dailyBatch: StoredBatchRecord = {
      batch_id: 'BATCH-EXP-SIG-002',
      run_id: 'RUN-EXP-SIG-002',
      snapshot_id: 'SNAP-202611-002',
      stat_month: '2026-10',
      seed: 'seed',
      holdout_ratio: 0.2,
      params_digest: 'a'.repeat(64),
      summary_digest: 'b'.repeat(64),
      status: 'reviewed',
      approval_ticket: 'TKT-EXP-SIG-002',
      strata: [],
      work_orders: [],
      treatment_by_store: {},
      treatment_member_keys: [],
      control_member_keys: [],
      upstream_ref: null,
      traceability: {
        dda_contract_version: '1.3.1',
        dda_snapshot_id: 'SNAP-202611-002',
        doa_contract_version: '0.3.0-draft',
        ao_rule_version: '1.0.0',
        external_model_version: 'N/A',
        ao_code_version: '0.1.0',
        executed_at: NOW.toISOString(),
        daily_binding: dailyBinding,
      },
      created_at: NOW.toISOString(),
    };
    const expHtml = renderReviewOutcomeReportHtml({
      batch: dailyBatch,
      reviewData: {
        batch_id: dailyBatch.batch_id,
        issue_snapshot_id: 'SNAP-202611-002',
        review_snapshot_id: 'SNAP-202611-002',
        observation_month: '2026-11',
        locked: true,
        dda_contract_version: '1.3.1',
        declared_gaps: ['coupon_redemption'],
        strata: [{
          store_code: 'SYN', bucket: 'B2',
          treatment_count: 80, control_count: 20,
          treatment_returned: 40, control_returned: 4,
          treatment_rate: 0.5, control_rate: 0.2,
          lift_pp: 30, p_value: 0.01562886406623598, statistically_significant: true,
          required_treatment: null, required_control: null,
          sample_tier: 'exploratory', disclosure: '小样本，仅供观察（无可靠历史对照基线）',
        }],
      },
      dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft',
      doa_shacl_validated: true, doa_shacl_source: 'SYN',
    });
    expect(expHtml).not.toContain('样本充足');
    expect(expHtml).not.toContain('已证明增量');
    expect(expHtml).not.toContain('效果明确');
    expect(expHtml).not.toContain('class="card call-card-ok"');
    expect(expHtml).not.toContain('样本充足 · 实验组回流率高于对照组');
    expect(expHtml).toContain('探索性观察（无可靠事前基准或样本偏少，未确认增量）');
    expect(expHtml).toContain('探索观察 · 实验组高于对照组（无事前基准，未确认增量）');
    expect(expHtml).toContain('+30.0%');
    expect(expHtml).toContain('高出 30.0 个百分点·探索观察');

    const decHtml = renderReviewOutcomeReportHtml({
      batch: dailyBatch,
      reviewData: {
        batch_id: dailyBatch.batch_id,
        issue_snapshot_id: 'SNAP-202611-002',
        review_snapshot_id: 'SNAP-202611-002',
        observation_month: '2026-11',
        locked: true,
        dda_contract_version: '1.3.1',
        declared_gaps: ['coupon_redemption'],
        strata: [{
          store_code: 'SYN', bucket: 'B2',
          treatment_count: 80, control_count: 20,
          treatment_returned: 40, control_returned: 4,
          treatment_rate: 0.5, control_rate: 0.2,
          lift_pp: 30, p_value: 0.01562886406623598, statistically_significant: true,
          required_treatment: 50, required_control: 13,
          sample_tier: 'decision_grade', disclosure: '满足事前决策级样本设计要求；事后双比例检验显著（p < 0.05）',
        }],
      },
      dda_contract_version: '1.3.1', doa_contract_version: '0.3.0-draft',
      doa_shacl_validated: true, doa_shacl_source: 'SYN',
    });
    expect(decHtml).toContain('样本充足 · 实验组回流率高于对照组');
  });
});
