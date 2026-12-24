/**
 * G03-WB-01·002 A 阶段临时验收入口：许可画像、来源/快照绑定与逐次复核。
 * 仅由专用 acceptance bin 导入，不改变日常候选/通用入口的放行语义。
 */
import { createHash } from 'node:crypto';
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import {
  ACCEPTANCE_TOOLS,
  AcceptanceGuardError,
  assertAcceptanceRoleOccupancy,
  loadAcceptanceContext,
} from '@ao/core';
import type {
  AcceptanceContext,
  AcceptancePermitPayload,
  AcceptanceRole,
  AcceptanceEnvironment,
} from '@ao/core';
import { parseDdaContract } from '../upstream/contract.js';
import { loadDkaRecallRules } from '../upstream/dka-recall-loader.js';
import { PROPOSED_READ_ONLY_TOOLS } from '../upstream/recall-monthly.js';
import type { AcceptanceProfileBinding, MonthlyProfile, QualificationProfileLoader } from '../upstream/recall-monthly.js';
import { deepFreeze } from '../schemas/upstream.js';

const EXPECTED_MONTHLY_UNSUPPORTED = ['transaction_amount', 'refund', 'coupon_redemption', 'roi'] as const;
const EXPECTED_METRIC_IDS = [
  'member_count', 'recall_rate', 'incremental_recall_rate', 'returned_member_count', 'prior_pool_count',
] as const;
const FIXED_DISCLOSURE =
  '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。';
const EXPECTED_DOA_FILES = [
  'contracts/domain-ontology-contract-v1.json',
  'ontology/validation/member-recall-shapes.json',
  'contracts/recall-monthly-v1.json',
  'contracts/recall-monthly-locks.json',
  'ontology/validation/recall-monthly-shapes.json',
] as const;

function fail(code: ConstructorParameters<typeof AcceptanceGuardError>[0], message: string): never {
  throw new AcceptanceGuardError(code, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function equalList(actual: unknown, expected: readonly string[]): boolean {
  return Array.isArray(actual) && actual.length === expected.length &&
    expected.every((v, i) => actual[i] === v);
}

function sha256Stream(path: string, check?: () => void): string {
  const hash = createHash('sha256');
  const fd = openSync(path, 'r');
  const chunk = Buffer.alloc(1024 * 1024);
  let blocks = 0;
  try {
    for (;;) {
      if (blocks % 16 === 0) check?.();
      const n = readSync(fd, chunk, 0, chunk.length, null);
      if (n <= 0) break;
      hash.update(chunk.subarray(0, n));
      blocks += 1;
    }
    check?.();
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

export type SnapshotTableIdentity = Readonly<Record<string, string>>;
export type SnapshotIdentityMap = Readonly<Record<'dim_member_profile' | 'dim_shop' | 'fact_member_monthly_active', SnapshotTableIdentity>>;

export function snapshotFileIdentity(path: string): SnapshotTableIdentity {
  const st = statSync(path, { bigint: true });
  return Object.freeze({
    dev: String(st.dev), ino: String(st.ino), size: String(st.size),
    mtime_ns: String(st.mtimeNs), ctime_ns: String(st.ctimeNs),
  });
}

export function assertSnapshotIdentities(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
  expected: SnapshotIdentityMap,
): void {
  const { snapshotsDir } = assertAcceptanceSourceEnvPaths(permit, env);
  const snapshotDir = join(snapshotsDir, permit.snapshot.snapshot_id);
  for (const table of ['dim_member_profile', 'dim_shop', 'fact_member_monthly_active'] as const) {
    const tablePath = join(snapshotDir, permit.snapshot.tables[table].file);
    let actual: SnapshotTableIdentity;
    try {
      actual = snapshotFileIdentity(tablePath);
    } catch {
      fail('ACCEPTANCE_DRIFT', `快照表不可读或身份变化：${table}`);
    }
    if (JSON.stringify(actual) !== JSON.stringify(expected[table])) {
      fail('ACCEPTANCE_DRIFT', `快照表身份变化：${table}`);
    }
  }
}

function assertRealPathEnv(
  env: AcceptanceEnvironment,
  key: string,
  expected: string,
  label: string,
): string {
  const raw = (env[key] ?? '').trim();
  if (raw === '') fail('ACCEPTANCE_SCOPE_INVALID', `${key} 未配置（${label}）`);
  if (!isAbsolute(raw)) fail('ACCEPTANCE_SCOPE_INVALID', `${key} 必须是绝对路径`);
  if (!existsSync(raw)) fail('ACCEPTANCE_SCOPE_INVALID', `${key} 指向的路径不存在`);
  let actual: string;
  let expectedReal: string;
  try {
    actual = realpathSync.native(raw);
    expectedReal = realpathSync.native(expected);
  } catch {
    fail('ACCEPTANCE_SCOPE_INVALID', `${label} 路径无法解析`);
  }
  if (actual !== expectedReal) {
    fail('ACCEPTANCE_SCOPE_INVALID', `${key} 与许可绑定的 ${label} 不一致`);
  }
  return actual;
}

export function assertAcceptanceSourceEnvPaths(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): {
  readonly ddaPath: string;
  readonly doaRoot: string;
  readonly dkaRoot: string;
  readonly snapshotsDir: string;
} {
  const ddaPath = assertRealPathEnv(env, 'DDA_CONTRACT_PATH', permit.sources.dda.contract_path, 'DDA 契约');
  const doaRoot = assertRealPathEnv(env, 'DOA_ROOT', permit.sources.doa.root, 'DOA 根');
  const dkaRoot = assertRealPathEnv(env, 'DKA_ROOT', permit.sources.dka.root, 'DKA 根');
  const snapshotsDir = assertRealPathEnv(
    env,
    'AO_RECALL_SNAPSHOTS_DIR',
    permit.snapshot.snapshots_dir,
    '002 快照父目录',
  );
  return { ddaPath, doaRoot, dkaRoot, snapshotsDir };
}

function pinnedFile(path: string, expectedSha: string, label: string, code: 'ACCEPTANCE_SCOPE_INVALID' | 'ACCEPTANCE_BUILD_MISMATCH' = 'ACCEPTANCE_SCOPE_INVALID'): Buffer {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    fail(code, `${label} 不存在`);
  }
  if (!st.isFile() || st.isSymbolicLink()) fail(code, `${label} 必须为普通文件`);
  const bytes = readFileSync(path);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expectedSha) fail(code, `${label} 摘要与许可不符`);
  return bytes;
}

export function verifyAcceptanceSources(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): void {
  const roots = assertAcceptanceSourceEnvPaths(permit, env);
  const ddaBytes = pinnedFile(roots.ddaPath, permit.sources.dda.contract_sha256, 'DDA 消费契约');
  const ddaText = ddaBytes.toString('utf8');
  let ddaRaw: Record<string, unknown>;
  try {
    ddaRaw = JSON.parse(ddaText) as Record<string, unknown>;
  } catch {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DDA 契约不是合法 JSON');
  }
  const contract = parseDdaContract(ddaText);
  if (contract.version !== permit.sources.dda.version ||
      contract.contract_id !== 'domain-data-contract' ||
      ddaRaw['schema_migration'] !== permit.sources.dda.schema_migration ||
      !equalList(contract.declared_gaps, [...permit.sources.dda.declared_gaps])) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DDA 契约版本、迁移或缺口与许可不符');
  }

  for (const rel of EXPECTED_DOA_FILES) {
    const expected = permit.sources.doa.files[rel];
    if (expected === undefined) fail('ACCEPTANCE_SCOPE_INVALID', `DOA 文件绑定缺失：${rel}`);
    pinnedFile(join(roots.doaRoot, rel), expected, `DOA 文件 ${rel}`);
  }
  const extensionBytes = pinnedFile(
    join(roots.doaRoot, 'contracts/recall-monthly-v1.json'),
    permit.sources.doa.files['contracts/recall-monthly-v1.json'] ?? '',
    'DOA 月度扩展',
  );
  const extension = JSON.parse(extensionBytes.toString('utf8')) as {
    contract_id?: string; version?: string; base_contract_version?: string;
    shape?: { path?: string; sha256?: string };
    locks?: { path?: string; sha256?: string };
  };
  if (extension.contract_id !== 'recall-monthly' ||
      extension.version !== permit.sources.doa.extension_version ||
      extension.base_contract_version !== permit.sources.doa.base_version ||
      extension.shape?.path !== 'ontology/validation/recall-monthly-shapes.json' ||
      extension.shape?.sha256 !== permit.sources.doa.files['ontology/validation/recall-monthly-shapes.json'] ||
      extension.locks?.path !== 'contracts/recall-monthly-locks.json' ||
      extension.locks?.sha256 !== permit.sources.doa.files['contracts/recall-monthly-locks.json']) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DOA 月度扩展版本或引用摘要不符');
  }
  const lockBytes = pinnedFile(
    join(roots.doaRoot, 'contracts/recall-monthly-locks.json'),
    permit.sources.doa.files['contracts/recall-monthly-locks.json'] ?? '',
    'DOA 月度锁',
  );
  const lock = JSON.parse(lockBytes.toString('utf8')) as {
    version?: string; scope?: string; status?: string;
    snapshot?: Record<string, string>;
    contracts?: { version?: string; sha256?: string; declared_gaps?: string[]; schema_migration?: string }[];
    knowledge?: Record<string, unknown>;
  };
  const selectedContract = lock.contracts?.find((item) => item.version === permit.sources.dda.version);
  const publishedContract = lock.contracts?.find((item) => item.version === permit.sources.dda.published_contract_version);
  if (lock.version !== permit.sources.doa.extension_version ||
      lock.scope !== 'member_monthly_only' || lock.status !== 'verification_only' ||
      lock.snapshot?.['snapshot_id'] !== permit.snapshot.snapshot_id ||
      lock.snapshot?.['contract_version'] !== permit.snapshot.contract_version ||
      lock.snapshot?.['processing_version'] !== permit.snapshot.processing_version ||
      lock.snapshot?.['manifest_sha256'] !== permit.snapshot.manifest_sha256 ||
      lock.snapshot?.['coverage_min_month'] !== permit.snapshot.coverage_min_month ||
      lock.snapshot?.['coverage_max_month'] !== permit.snapshot.coverage_max_month ||
      lock.knowledge?.['release_tag'] !== permit.sources.dka.tag ||
      lock.knowledge?.['commit'] !== permit.sources.dka.commit ||
      lock.knowledge?.['valid_from'] !== permit.sources.dka.valid_from ||
      lock.knowledge?.['expires_exclusive'] !== permit.sources.dka.expires_exclusive ||
      lock.knowledge?.['binding_sha256'] !== permit.sources.dka.binding_sha256 ||
      selectedContract?.sha256 !== permit.sources.dda.contract_sha256 ||
      selectedContract?.schema_migration !== permit.sources.dda.schema_migration ||
      !equalList(selectedContract?.declared_gaps, [...permit.sources.dda.declared_gaps]) ||
      publishedContract?.sha256 !== permit.sources.dda.published_contract_sha256 ||
      publishedContract?.schema_migration !== '009') {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DOA 月度锁与许可绑定不符');
  }

  pinnedFile(
    join(roots.doaRoot, permit.sources.dka.binding_path),
    permit.sources.dka.binding_sha256,
    'DKA 绑定文件',
  );
  const cardHashes = new Map<string, string>();
  const rules = loadDkaRecallRules({
    dkaRoot: roots.dkaRoot,
    fs: {
      readFileSync(path: string) {
        const bytes = readFileSync(path);
        cardHashes.set(path, createHash('sha256').update(bytes).digest('hex'));
        return bytes.toString('utf8');
      },
    },
  });
  if (rules.source !== 'real' || rules.dka_tag !== permit.sources.dka.tag ||
      rules.anchors.length !== permit.sources.dka.anchors.length) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DKA 规则来源或锚点数量不符');
  }
  for (const anchor of permit.sources.dka.anchors) {
    const actual = rules.anchors.find(
      (item) => item.entry_id === anchor.entry_id && item.version === anchor.version,
    );
    if (actual === undefined || actual.file !== anchor.file ||
        cardHashes.get(join(roots.dkaRoot, actual.file)) !== anchor.sha256) {
      fail('ACCEPTANCE_SCOPE_INVALID', `DKA 锚点文件与许可不符：${anchor.entry_id}`);
    }
  }

  for (const key of ['dda', 'dka', 'doa'] as const) {
    const receipt = permit.sources.receipts[key];
    pinnedFile(receipt.path, receipt.sha256, `${key.toUpperCase()} 三仓回执`);
  }
}

export function verifyAcceptanceSnapshot(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
  options: {
    readonly fullTables?: boolean;
    readonly check?: () => void;
    readonly expectedIdentities?: SnapshotIdentityMap;
  } = {},
): { readonly snapshotDir: string; readonly identities: SnapshotIdentityMap } {
  const { snapshotsDir } = assertAcceptanceSourceEnvPaths(permit, env);
  const snapshotDir = join(snapshotsDir, permit.snapshot.snapshot_id);
  let snapStat;
  try {
    snapStat = lstatSync(snapshotDir);
  } catch {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 快照目录不存在');
  }
  if (!snapStat.isDirectory() || snapStat.isSymbolicLink()) {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 快照目录必须为真实目录');
  }
  const manifestPath = join(snapshotDir, 'manifest.json');
  const manifestBytes = pinnedFile(manifestPath, permit.snapshot.manifest_sha256, '002 manifest');
  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8')) as Record<string, unknown>;
  } catch {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 manifest 不是合法 JSON');
  }
  if (manifest['snapshot_id'] !== permit.snapshot.snapshot_id ||
      manifest['contract_version'] !== permit.snapshot.contract_version ||
      manifest['processing_version'] !== permit.snapshot.processing_version ||
      manifest['coverage_min_month'] !== permit.snapshot.coverage_min_month ||
      manifest['coverage_max_month'] !== permit.snapshot.coverage_max_month ||
      manifest['revoked'] === true || manifest['withdrawn'] === true ||
      (manifest['status'] !== undefined && manifest['status'] !== 'published') ||
      (manifest['published'] !== undefined && manifest['published'] !== true)) {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 manifest 版本、覆盖或发布状态不符');
  }
  const quality = manifest['quality_result'];
  if (!isRecord(quality) || !isRecord(quality['gate']) || quality['gate']['passed'] !== true ||
      !isRecord(quality['reconciliation']) || quality['reconciliation']['status'] !== 'PASS') {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 manifest 质量门未通过');
  }
  const dimShopCoverage = manifest['dim_shop_coverage'];
  if (!isRecord(dimShopCoverage) ||
      !Number.isInteger(dimShopCoverage['unmatched_distinct_store_codes']) ||
      (dimShopCoverage['unmatched_distinct_store_codes'] as number) < 0) {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 manifest 缺少门店缺口披露');
  }
  const tables = manifest['tables'];
  if (!isRecord(tables)) fail('ACCEPTANCE_SCOPE_INVALID', '002 manifest 缺少三表清单');
  for (const table of ['dim_member_profile', 'dim_shop', 'fact_member_monthly_active'] as const) {
    const expected = permit.snapshot.tables[table];
    const actual = tables[table];
    if (!isRecord(actual) || actual['file'] !== expected.file ||
        actual['bytes'] !== expected.bytes || actual['sha256'] !== expected.sha256) {
      fail('ACCEPTANCE_SCOPE_INVALID', `002 manifest 表绑定不符：${table}`);
    }
  }

  const sumsPath = join(snapshotDir, 'SHA256SUMS');
  const sumsBytes = pinnedFile(sumsPath, permit.snapshot.sha256sums_sha256, '002 SHA256SUMS');
  const sums = new Map<string, string>();
  for (const rawLine of sumsBytes.toString('utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '') continue;
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
    if (match === null) fail('ACCEPTANCE_SCOPE_INVALID', '002 SHA256SUMS 行格式无效');
    const name = (match[2] as string).replace(/^\.\//, '').trim();
    if (sums.has(name)) fail('ACCEPTANCE_SCOPE_INVALID', `002 SHA256SUMS 重复条目：${name}`);
    sums.set(name, match[1] as string);
  }
  if (sums.get('manifest.json') !== permit.snapshot.manifest_sha256) {
    fail('ACCEPTANCE_SCOPE_INVALID', '002 SHA256SUMS 与 manifest 摘要不符');
  }
  const identities: Partial<Record<'dim_member_profile' | 'dim_shop' | 'fact_member_monthly_active', SnapshotTableIdentity>> = {};
  for (const table of ['dim_member_profile', 'dim_shop', 'fact_member_monthly_active'] as const) {
    options.check?.();
    const expected = permit.snapshot.tables[table];
    if (sums.get(expected.file) !== expected.sha256) {
      fail('ACCEPTANCE_SCOPE_INVALID', `002 SHA256SUMS 与三表摘要不符：${table}`);
    }
    const tablePath = join(snapshotDir, expected.file);
    let st;
    try {
      st = lstatSync(tablePath);
    } catch {
      fail('ACCEPTANCE_SCOPE_INVALID', `002 表文件缺失：${expected.file}`);
    }
    if (!st.isFile() || st.isSymbolicLink()) {
      fail('ACCEPTANCE_SCOPE_INVALID', `002 表文件必须为普通文件：${expected.file}`);
    }
    if (st.size !== expected.bytes) {
      fail('ACCEPTANCE_SCOPE_INVALID', `002 表文件字节数不符：${expected.file}`);
    }
    const identity = snapshotFileIdentity(tablePath);
    if (options.expectedIdentities !== undefined &&
        JSON.stringify(identity) !== JSON.stringify(options.expectedIdentities[table])) {
      fail('ACCEPTANCE_DRIFT', `002 表文件身份变化：${table}`);
    }
    identities[table] = identity;
    if (options.fullTables === true) {
      const actualHash = sha256Stream(tablePath, options.check);
      if (actualHash !== expected.sha256) {
        fail('ACCEPTANCE_SCOPE_INVALID', `002 表文件摘要不符：${expected.file}`);
      }
    }
  }
  return { snapshotDir, identities: identities as SnapshotIdentityMap };
}

export function verifyAcceptanceSnapshotQuick(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): void {
  verifyAcceptanceSnapshot(permit, env, { fullTables: false });
}

export function buildAcceptanceProfile(context: AcceptanceContext): MonthlyProfile {
  const permit = context.permit;
  const acceptance: AcceptanceProfileBinding = Object.freeze({
    permit_sha256: context.permitSha256,
    window_id: permit.window_id,
    run_id: permit.run_id,
    purpose: permit.purpose,
    authority_id: permit.authority.authority_id,
    evidence_root: permit.evidence_root,
    valid_from: permit.valid_from,
    valid_to: permit.valid_to,
  });
  const receipt = {
    status: 'temporary_acceptance_only' as const,
    daily_use: false as const,
    business_writes: false as const,
    qualification_version: 'acceptance-temporary-v1',
    qualification_sha256: context.permitSha256,
    package_id: permit.snapshot.snapshot_id,
    snapshot_contract_version: permit.snapshot.contract_version,
    snapshot_contract_sha256: permit.sources.dda.published_contract_sha256,
    processing_version: permit.snapshot.processing_version,
    manifest_sha256: permit.snapshot.manifest_sha256,
    dda_contract_version: permit.sources.dda.version,
    schema_migration: permit.sources.dda.schema_migration,
    contract_sha256: permit.sources.dda.contract_sha256,
    declared_gaps: Object.freeze([...permit.sources.dda.declared_gaps]),
    monthly_unsupported: Object.freeze([...EXPECTED_MONTHLY_UNSUPPORTED]),
    doa_contract_version: permit.sources.doa.extension_version,
    base_contract_version: permit.sources.doa.base_version,
    extension_sha256: permit.sources.doa.files['contracts/recall-monthly-v1.json'] ?? '',
    shape_sha256: permit.sources.doa.files['ontology/validation/recall-monthly-shapes.json'] ?? '',
    dka_tag: permit.sources.dka.tag,
    dka_commit: permit.sources.dka.commit,
    candidate_use: 'temporary_acceptance_only' as const,
    effective_tools: Object.freeze([...ACCEPTANCE_TOOLS]),
    proposed_read_only: PROPOSED_READ_ONLY_TOOLS,
    activated: false as const,
    real_data_access: false as const,
    valid_from: permit.valid_from,
    expires_exclusive: permit.valid_to,
  };
  const snapshot = Object.freeze({
    snapshot_id: permit.snapshot.snapshot_id,
    contract_version: permit.snapshot.contract_version,
    processing_version: permit.snapshot.processing_version,
    coverage_min_month: permit.snapshot.coverage_min_month,
    coverage_max_month: permit.snapshot.coverage_max_month,
    manifest_sha256: permit.snapshot.manifest_sha256,
  });
  const identityGap = Object.freeze({
    id: permit.rules.identity_gap.policy_id,
    sha256: permit.rules.identity_gap.policy_sha256,
    triples: Object.freeze(permit.rules.identity_gap.triples.map(
      (triple) => Object.freeze([triple[0], triple[1], triple[2]] as [string, string, string]),
    )),
  });
  const analysisBasis = Object.freeze({
    scope: permit.rules.analysis_basis.scope,
    disclosure: FIXED_DISCLOSURE,
    inherit_historical_exclusions: permit.rules.analysis_basis.inherit_historical_exclusions,
    inherit_historical_anomaly_decisions: permit.rules.analysis_basis.inherit_historical_anomaly_decisions,
    alter_existing_rulings: permit.rules.analysis_basis.alter_existing_rulings,
    existing_global_exclusions_remain_effective: permit.rules.analysis_basis.existing_global_exclusions_remain_effective,
    allow_execution_reuse: permit.rules.analysis_basis.allow_execution_reuse,
  });
  return deepFreeze({
    receipt,
    acceptance,
    snapshot,
    metricIds: Object.freeze([...EXPECTED_METRIC_IDS]),
    identityGap,
    allowedTools: Object.freeze([...ACCEPTANCE_TOOLS]),
    proposedTools: PROPOSED_READ_ONLY_TOOLS,
    analysisBasis,
    readOnlyLimits: Object.freeze({ store_search_max: 10 }),
  }) as MonthlyProfile;
}

export interface AcceptanceProfileLoaderOptions {
  readonly env: AcceptanceEnvironment;
  readonly role: AcceptanceRole;
  readonly executablePath: string;
  readonly now?: () => Date;
  readonly sourcesRecheck?: boolean;
  readonly snapshotIdentities?: SnapshotIdentityMap;
}

export function createAcceptanceProfileLoader(
  options: AcceptanceProfileLoaderOptions,
): QualificationProfileLoader {
  const nowFn = options.now ?? (() => new Date());
  return (callEnv) => {
    const env = (callEnv ?? options.env) as AcceptanceEnvironment;
    const context = loadAcceptanceContext({
      env,
      role: options.role,
      executablePath: options.executablePath,
      now: nowFn(),
      fullRelease: false,
    });
    assertAcceptanceRoleOccupancy(context, options.role);
    verifyAcceptanceSources(context.permit, env);
    verifyAcceptanceSnapshot(context.permit, env, {
      fullTables: false,
      ...(options.snapshotIdentities === undefined ? {} : { expectedIdentities: options.snapshotIdentities }),
    });
    return buildAcceptanceProfile(context);
  };
}

export function assertRuntimeDeliveryEnv(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): { readonly evidenceRoot: string; readonly deliveryDir: string } {
  const evidenceRoot = realpathSync.native(permit.evidence_root);
  const raw = (env['AO_RECALL_DELIVERY_DIR'] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) fail('ACCEPTANCE_SCOPE_INVALID', 'AO_RECALL_DELIVERY_DIR 必须显式配置为私有绝对目录');
  if (!existsSync(raw)) fail('ACCEPTANCE_SCOPE_INVALID', 'AO_RECALL_DELIVERY_DIR 不存在');
  const st = lstatSync(raw);
  if (!st.isDirectory() || st.isSymbolicLink()) fail('ACCEPTANCE_SCOPE_INVALID', 'AO_RECALL_DELIVERY_DIR 必须为真实目录');
  const deliveryDir = realpathSync.native(raw);
  if (!isInside(evidenceRoot, deliveryDir)) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'AO_RECALL_DELIVERY_DIR 必须位于许可绑定的证据根内');
  }
  return { evidenceRoot, deliveryDir };
}

export function assertAcceptancePreviewPortEnv(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): { readonly port: number; readonly baseUrl: string } {
  const rawBase = (env['AO_RECALL_DECISION_BASE_URL'] ?? '').trim();
  const expectedBase = `http://127.0.0.1:${String(permit.preview.port)}`;
  if (rawBase === '' || rawBase !== expectedBase) {
    fail('ACCEPTANCE_SCOPE_INVALID', '预览地址必须严格等于许可绑定的本机回环非正式端口');
  }
  return { port: permit.preview.port, baseUrl: expectedBase };
}

export function assertPreviewEnv(
  permit: AcceptancePermitPayload,
  env: AcceptanceEnvironment,
): { readonly port: number; readonly evidenceRoot: string; readonly deliveryDir: string } {
  const { evidenceRoot, deliveryDir } = assertRuntimeDeliveryEnv(permit, env);
  const rawPort = (env['AO_RECALL_DECISION_PORT'] ?? '').trim();
  if (!/^\d+$/.test(rawPort) || Number(rawPort) !== permit.preview.port ||
      permit.preview.port === 18799) {
    fail('ACCEPTANCE_SCOPE_INVALID', '预览进程端口必须严格等于许可绑定的非正式端口');
  }
  return { port: permit.preview.port, evidenceRoot, deliveryDir };
}

export function assertNoFormalExportEnv(env: AcceptanceEnvironment): void {
  if ((env['AO_RECALL_EXPORT_DIR'] ?? '').trim() !== '' ||
      (env['AO_RECALL_HMAC_KEY_PATH'] ?? '').trim() !== '') {
    fail('ACCEPTANCE_SCOPE_INVALID', '临时验收入口不得注入导出目录或正式 HMAC 密钥路径');
  }
}
