/**
 * G03-WB-01·002 临时验收许可基础（A 阶段，仅合成验证）。
 *
 * 本模块只提供「验证/占用/监视」能力，不包含许可签发或签名能力：
 * 执行端只能验证由外部权威签发的许可与撤回记录，不能自行批准。
 */
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { hostname, platform, arch, userInfo } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

export const ACCEPTANCE_WINDOW_DIR_ENV = 'AO_RECALL_ACCEPTANCE_WINDOW_DIR';
export const ACCEPTANCE_PERMIT_FILENAME = 'acceptance-permit.json';
export const ACCEPTANCE_REVOCATION_FILENAME = 'acceptance-revocation.json';
export const ACCEPTANCE_TRUST_FILENAME = 'authority-trust.json';
export const ACCEPTANCE_WORK_ITEM = 'G03-WB-01';
export const ACCEPTANCE_PURPOSE = 'G03-WB-01-002-read-only-differential-acceptance';
export const ACCEPTANCE_MAX_DURATION_MS = 2 * 60 * 60 * 1000;
export const ACCEPTANCE_ROLES = Object.freeze(['upstream', 'runtime', 'preview', 'independent'] as const);
export type AcceptanceRole = (typeof ACCEPTANCE_ROLES)[number];

export const ACCEPTANCE_TOOLS = Object.freeze([
  'dda_get_member_snapshot_meta',
  'dka_get_recall_rules',
  'dda_search_stores',
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_diagnosis_report',
] as const);

export const ACCEPTANCE_EXPECTED_TABLES = Object.freeze([
  'dim_member_profile',
  'dim_shop',
  'fact_member_monthly_active',
] as const);

const FIXED_DISCLOSURE =
  '仅为 002 快照统计，未叠加历史排除名单及异常裁决。原有排除与裁决继续有效。不得作为历史裁决后净数、可触达人数或执行依据。';
const FIXED_TRIPLES: readonly (readonly [string, string, string])[] = Object.freeze([
  Object.freeze(['2026-04', '2026-02', '2026-04'] as const),
  Object.freeze(['2026-06', '2024-09', '2026-06'] as const),
  Object.freeze(['2026-07', '2024-09', '2026-06'] as const),
  Object.freeze(['2026-08', '2024-09', '2026-06'] as const),
  Object.freeze(['2026-08', '2025-10', '2026-08'] as const),
  Object.freeze(['2026-09', '2024-09', '2026-06'] as const),
  Object.freeze(['2026-09', '2026-02', '2026-09'] as const),
  Object.freeze(['2026-10', '2024-09', '2026-06'] as const),
  Object.freeze(['2026-11', '2026-02', '2026-11'] as const),
]);
const EXPECTED_DOA_FILES = Object.freeze([
  'contracts/domain-ontology-contract-v1.json',
  'ontology/validation/member-recall-shapes.json',
  'contracts/recall-monthly-v1.json',
  'contracts/recall-monthly-locks.json',
  'ontology/validation/recall-monthly-shapes.json',
]);
const EXPECTED_DKA_ANCHORS = Object.freeze([
  Object.freeze({ entry_id: '12-01-04', version: 'v0.2', file: '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md' }),
  Object.freeze({ entry_id: '12-01-05', version: 'v0.1', file: '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md' }),
  Object.freeze({ entry_id: '12-01-06', version: 'v0.1', file: '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md' }),
  Object.freeze({ entry_id: '14-03', version: 'v0.2', file: '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md' }),
]);
const EXPECTED_STORE_ORDER = Object.freeze([
  'dim_shop_shop_code_ascending',
  'prefer_same_store_for_202609_and_202610',
  'first_with_active_data',
  'no_first_order_conflict',
]);

export type AcceptanceErrorCode =
  | 'ACCEPTANCE_PERMIT_MISSING'
  | 'ACCEPTANCE_TRUST_INVALID'
  | 'ACCEPTANCE_PERMIT_INVALID'
  | 'ACCEPTANCE_SIGNATURE_INVALID'
  | 'ACCEPTANCE_SCOPE_INVALID'
  | 'ACCEPTANCE_MACHINE_MISMATCH'
  | 'ACCEPTANCE_TIME_INVALID'
  | 'ACCEPTANCE_PERMIT_EXPIRED'
  | 'ACCEPTANCE_REVOCATION_INVALID'
  | 'ACCEPTANCE_REVOKED'
  | 'ACCEPTANCE_BUILD_MISMATCH'
  | 'ACCEPTANCE_ENDPOINT_MISMATCH'
  | 'ACCEPTANCE_EVIDENCE_ROOT_INVALID'
  | 'ACCEPTANCE_OCCUPANCY_MISSING'
  | 'ACCEPTANCE_OCCUPANCY_INVALID'
  | 'ACCEPTANCE_OCCUPANCY_CONSUMED'
  | 'ACCEPTANCE_DRIFT';

export class AcceptanceGuardError extends Error {
  readonly code: AcceptanceErrorCode;

  constructor(code: AcceptanceErrorCode, message: string) {
    super(`[${code}] ${message}`);
    this.name = 'AcceptanceGuardError';
    this.code = code;
  }
}

function fail(code: AcceptanceErrorCode, message: string): never {
  throw new AcceptanceGuardError(code, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sha256Bytes(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function sha256AcceptanceFile(path: string): string {
  return sha256Bytes(readFileSync(path));
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalize(value[key]);
    return out;
  }
  return value;
}

export function canonicalAcceptanceJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() === '') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && /^\d{4}-\d{2}-\d{2}T/.test(value);
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(value) &&
    !value.includes('..');
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function assertPrivateDir(path: string, code: AcceptanceErrorCode, label: string): string {
  if (typeof path !== 'string' || path.trim() === '' || !isAbsolute(path)) {
    fail(code, `${label} 必须是绝对路径`);
  }
  let st;
  try {
    st = lstatSync(path);
  } catch {
    fail(code, `${label} 不存在`);
  }
  if (!st.isDirectory() || st.isSymbolicLink()) fail(code, `${label} 必须是真实目录`);
  if ((st.mode & 0o077) !== 0) fail(code, `${label} 必须为仅当前用户可访问的私有目录（0700）`);
  return realpathSync.native(path);
}

function assertDirectory(path: string, code: AcceptanceErrorCode, label: string): string {
  if (typeof path !== 'string' || path.trim() === '' || !isAbsolute(path)) {
    fail(code, `${label} 必须是绝对路径`);
  }
  let st;
  try {
    st = lstatSync(path);
  } catch {
    fail(code, `${label} 不存在`);
  }
  if (!st.isDirectory() || st.isSymbolicLink()) fail(code, `${label} 必须是真实目录`);
  return realpathSync.native(path);
}

function assertRegularFile(path: string, code: AcceptanceErrorCode, label: string): void {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    fail(code, `${label} 不存在`);
  }
  if (!st.isFile() || st.isSymbolicLink()) fail(code, `${label} 必须是普通文件`);
}

export function computeAcceptanceMachineBinding(): string {
  let username = '';
  try {
    username = userInfo().username;
  } catch {
    username = '';
  }
  return `sha256:${sha256Bytes(
    [`hostname=${hostname()}`, `platform=${platform()}`, `arch=${arch()}`, `user=${username}`].join('\n'),
  )}`;
}

function walkFilesSorted(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walkFilesSorted(p));
    else if (st.isFile()) out.push(p);
  }
  return out;
}

export interface AcceptanceFingerprint {
  readonly fileCount: number;
  readonly sha256: string;
}

/** 对目录内普通文件按相对路径排序后逐文件哈希；相对基准为 baseDir。 */
export function computeAcceptanceDistFingerprint(
  distDir: string,
  baseDir: string = distDir,
): AcceptanceFingerprint {
  if (!existsSync(distDir)) fail('ACCEPTANCE_BUILD_MISMATCH', '构建目录缺失');
  const files = walkFilesSorted(distDir);
  const lines = files.map((file) => `${sha256AcceptanceFile(file)}  ${relative(baseDir, file)}`).sort();
  return Object.freeze({ fileCount: files.length, sha256: sha256Bytes(lines.join('\n')) });
}

export interface AcceptanceDependencyFingerprint {
  readonly entryCount: number;
  readonly sha256: string;
}

export function computeAcceptanceDependencyFingerprint(
  nodeModulesDir: string,
): AcceptanceDependencyFingerprint {
  const pnpmDir = join(nodeModulesDir, '.pnpm');
  if (!existsSync(pnpmDir)) fail('ACCEPTANCE_BUILD_MISMATCH', '依赖目录缺失');
  const entries = readdirSync(pnpmDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'node_modules')
    .map((d) => d.name)
    .sort();
  return Object.freeze({ entryCount: entries.length, sha256: sha256Bytes(entries.join('\n')) });
}

export interface AcceptancePackageBuild {
  readonly dist_file_count: number;
  readonly dist_fingerprint_sha256: string;
  readonly core_dist_file_count: number;
  readonly core_dist_fingerprint_sha256: string;
  readonly dependency_pnpm_entry_count: number;
  readonly dependency_fingerprint_sha256: string;
  readonly package_json_sha256: string;
  readonly deploy_lockfile_sha256: string;
}

export function computeAcceptancePackageBuild(
  releaseRoot: string,
  packageName: 'ao-mcp' | 'ao-recall-decision',
): AcceptancePackageBuild {
  const pkgDir = join(releaseRoot, 'packages', packageName);
  const dist = computeAcceptanceDistFingerprint(join(pkgDir, 'dist'), releaseRoot);
  const deps = computeAcceptanceDependencyFingerprint(join(pkgDir, 'node_modules'));
  const coreLink = join(pkgDir, 'node_modules', '@ao', 'core');
  if (!existsSync(coreLink)) fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 缺少共享核心依赖`);
  const coreDir = realpathSync.native(coreLink);
  const coreDist = computeAcceptanceDistFingerprint(join(coreDir, 'dist'), coreDir);
  const packageJson = join(pkgDir, 'package.json');
  const lockfile = join(pkgDir, 'pnpm-lock.yaml');
  assertRegularFile(packageJson, 'ACCEPTANCE_BUILD_MISMATCH', 'package.json');
  assertRegularFile(lockfile, 'ACCEPTANCE_BUILD_MISMATCH', 'pnpm-lock.yaml');
  return Object.freeze({
    dist_file_count: dist.fileCount,
    dist_fingerprint_sha256: dist.sha256,
    core_dist_file_count: coreDist.fileCount,
    core_dist_fingerprint_sha256: coreDist.sha256,
    dependency_pnpm_entry_count: deps.entryCount,
    dependency_fingerprint_sha256: deps.sha256,
    package_json_sha256: sha256AcceptanceFile(packageJson),
    deploy_lockfile_sha256: sha256AcceptanceFile(lockfile),
  });
}

export type AcceptancePackageBuildBinding = AcceptancePackageBuild;

export interface AcceptanceEndpointBinding {
  readonly path: string;
  readonly sha256: string;
}

export interface AcceptanceReleaseBinding {
  readonly root: string;
  readonly candidate_manifest_sha256: string;
  readonly candidate_item_count: number;
  readonly release_manifest_sha256: string;
  readonly release_sha256_file_digest: string;
  readonly node_version: string;
  readonly packages: {
    readonly 'ao-mcp': AcceptancePackageBuildBinding;
    readonly 'ao-recall-decision': AcceptancePackageBuildBinding;
  };
  readonly endpoints: {
    readonly upstream: AcceptanceEndpointBinding;
    readonly runtime: AcceptanceEndpointBinding;
    readonly preview: AcceptanceEndpointBinding;
    readonly independent: AcceptanceEndpointBinding;
  };
}

export interface AcceptanceTableBinding {
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
}

export interface AcceptanceSnapshotBinding {
  readonly snapshot_id: 'SNAP-202611-002';
  readonly snapshots_dir: string;
  readonly manifest_sha256: string;
  readonly sha256sums_sha256: string;
  readonly contract_version: '1.2.2';
  readonly processing_version: 'member-monthly-snapshot-v2';
  readonly coverage_min_month: '2024-01';
  readonly coverage_max_month: '2026-11';
  readonly tables: Readonly<Record<'dim_member_profile' | 'dim_shop' | 'fact_member_monthly_active', AcceptanceTableBinding>>;
}

export interface AcceptanceDdaBinding {
  readonly contract_path: string;
  readonly contract_sha256: string;
  readonly version: '1.3.1';
  readonly schema_migration: '011';
  readonly published_contract_version: '1.2.2';
  readonly published_contract_sha256: string;
  readonly declared_gaps: readonly ['coupon_redemption', 'inventory_availability'];
}

export interface AcceptanceDoaBinding {
  readonly root: string;
  readonly extension_version: '0.3.0-draft';
  readonly base_version: '0.2.0-draft';
  readonly files: Readonly<Record<string, string>>;
}

export interface AcceptanceDkaAnchorBinding {
  readonly entry_id: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

export interface AcceptanceDkaBinding {
  readonly root: string;
  readonly tag: 'member-recall-2026.12.14';
  readonly commit: 'e67960461e39c32a46ec37e7266a20c35f7d97cc';
  readonly valid_from: '2026-12-14';
  readonly expires_exclusive: '2027-12-14';
  readonly binding_path: 'bindings/dka/member-recall.yaml';
  readonly binding_sha256: string;
  readonly anchors: readonly AcceptanceDkaAnchorBinding[];
}

export interface AcceptanceReceiptBinding {
  readonly path: string;
  readonly sha256: string;
}

export interface AcceptanceIdentityGapBinding {
  readonly policy_id: 'G03-WB-01-002-snapshot-analysis-candidate';
  readonly policy_sha256: '401a8223b1eac9cc6c9ec9abaab3897d6785fe8e925a52e25cd3ff4088d4240f';
  readonly action: 'origin_matrix';
  readonly detection_start_month: '2024-01';
  readonly all_stores_unfiltered_no_exclusions: true;
  readonly store_subset_exception: false;
  readonly require_exact_monthly_tuple_set: true;
  readonly reject_active_before_first_order: true;
  readonly preserve_original_conflicts: true;
  readonly count_pending_once: true;
  readonly dormant_pool_exception: false;
  readonly triples: readonly (readonly [string, string, string])[];
}

export interface AcceptanceAnalysisBasisBinding {
  readonly scope: 'SNAP-202611-002_snapshot_statistics_only';
  readonly inherit_historical_exclusions: false;
  readonly inherit_historical_anomaly_decisions: false;
  readonly alter_existing_rulings: false;
  readonly existing_global_exclusions_remain_effective: true;
  readonly allow_execution_reuse: false;
  readonly disclosure: typeof FIXED_DISCLOSURE;
}

export interface AcceptanceStoreSelectionBinding {
  readonly months: readonly ['2026-09', '2026-10'];
  readonly order: readonly string[];
  readonly prefer_same_store: true;
  readonly no_substitution: true;
}

export interface AcceptancePermitPayload {
  readonly permit_id: string;
  readonly work_item: 'G03-WB-01';
  readonly purpose: 'G03-WB-01-002-read-only-differential-acceptance';
  readonly window_id: string;
  readonly run_id: string;
  readonly issued_at: string;
  readonly valid_from: string;
  readonly valid_to: string;
  readonly machine_binding: string;
  readonly authority: {
    readonly authority_id: 'DAPM';
    readonly key_id: string;
  };
  readonly revocation_required: true;
  readonly tools: readonly string[];
  readonly evidence_root: string;
  readonly preview: { readonly port: number };
  readonly release: AcceptanceReleaseBinding;
  readonly snapshot: AcceptanceSnapshotBinding;
  readonly sources: {
    readonly dda: AcceptanceDdaBinding;
    readonly doa: AcceptanceDoaBinding;
    readonly dka: AcceptanceDkaBinding;
    readonly receipts: {
      readonly dda: AcceptanceReceiptBinding;
      readonly dka: AcceptanceReceiptBinding;
      readonly doa: AcceptanceReceiptBinding;
    };
  };
  readonly rules: {
    readonly identity_gap: AcceptanceIdentityGapBinding;
    readonly analysis_basis: AcceptanceAnalysisBasisBinding;
    readonly store_selection: AcceptanceStoreSelectionBinding;
  };
}

export interface AcceptanceSignedDocument<T> {
  readonly schema_version: string;
  readonly payload: T;
  readonly signature: {
    readonly alg: 'Ed25519';
    readonly key_id: string;
    readonly signature: string;
  };
}

export interface AcceptanceTrustEntry {
  readonly authority_id: string;
  readonly key_id: string;
  readonly public_key_pem: string;
  readonly valid_from: string;
  readonly valid_to: string;
}

export interface AcceptanceAuthorityTrust {
  readonly schema_version: 'ao-recall-acceptance-authority-trust/1';
  readonly authorities: readonly AcceptanceTrustEntry[];
}

export interface AcceptanceRevocationPayload {
  readonly state: 'active' | 'revoked' | string;
  readonly authority_id: string;
  readonly key_id: string;
  readonly window_id: string;
  readonly run_id: string;
  readonly permit_sha256: string;
  readonly effective_at: string;
  readonly recorded_at: string;
  readonly reason: string | null;
}

export interface AcceptanceContext {
  readonly permit: AcceptancePermitPayload;
  readonly permitSha256: string;
  readonly trustSha256: string;
  readonly revocationSha256: string;
  readonly revocation: AcceptanceRevocationPayload;
  readonly windowDir: string;
  readonly permitPath: string;
  readonly trustPath: string;
  readonly revocationPath: string;
  readonly role: AcceptanceRole;
  readonly authority: AcceptanceTrustEntry;
  readonly executablePath: string;
}

export interface AcceptanceEnvironment {
  readonly [key: string]: string | undefined;
}

export interface LoadAcceptanceContextOptions {
  readonly env: AcceptanceEnvironment;
  readonly role: AcceptanceRole;
  readonly executablePath: string;
  readonly now?: Date;
  /** 启动/首轮默认逐条复核 RELEASE.sha256；逐次调用可复用已核内容并用指纹复核。 */
  readonly fullRelease?: boolean;
}

function assertEqualList(actual: unknown, expected: readonly string[]): void {
  if (!Array.isArray(actual) || actual.length !== expected.length ||
      !expected.every((value, index) => actual[index] === value)) {
    fail('ACCEPTANCE_SCOPE_INVALID', '许可工具范围与固定六项不一致');
  }
}

function assertExactString(value: unknown, expected: string, label: string): void {
  if (value !== expected) fail('ACCEPTANCE_SCOPE_INVALID', `${label} 与固定范围不一致`);
}

function assertSafeRelativePath(value: unknown, label: string): string {
  if (typeof value !== 'string' || value === '' || isAbsolute(value) ||
      value.split('/').includes('..')) {
    fail('ACCEPTANCE_SCOPE_INVALID', `${label} 必须为安全相对路径`);
  }
  return value;
}

function assertAbsPath(value: unknown, label: string, code: AcceptanceErrorCode = 'ACCEPTANCE_SCOPE_INVALID'): string {
  if (typeof value !== 'string' || value.trim() === '' || !isAbsolute(value)) {
    fail(code, `${label} 必须是绝对路径`);
  }
  return value;
}

function parseSignedWrapper<T>(
  bytes: Buffer,
  schemaVersion: string,
  code: AcceptanceErrorCode,
): { wrapper: AcceptanceSignedDocument<T>; signatureValid: boolean } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    fail(code, '签名文档不是合法 JSON');
  }
  if (!isRecord(parsed) || !isRecord(parsed['payload']) || !isRecord(parsed['signature'])) {
    fail(code, '签名文档结构无效');
  }
  if (parsed['schema_version'] !== schemaVersion) fail(code, '签名文档版本不符');
  const signature = parsed['signature'];
  if (signature['alg'] !== 'Ed25519' || typeof signature['key_id'] !== 'string' ||
      typeof signature['signature'] !== 'string') {
    fail(code, '签名算法或字段无效');
  }
  const wrapper = parsed as unknown as AcceptanceSignedDocument<T>;
  return { wrapper, signatureValid: false };
}

function verifySignedEnvelope<T>(
  bytes: Buffer,
  schemaVersion: string,
  code: AcceptanceErrorCode,
  resolvePublicKey: (keyId: string) => string,
): { wrapper: AcceptanceSignedDocument<T>; payload: T } {
  const { wrapper } = parseSignedWrapper<T>(bytes, schemaVersion, code);
  const keyId = wrapper.signature.key_id;
  const pem = resolvePublicKey(keyId);
  let signatureBytes: Buffer;
  try {
    signatureBytes = Buffer.from(wrapper.signature.signature, 'base64url');
  } catch {
    fail(code, '签名编码无效');
  }
  if (signatureBytes.length !== 64) fail('ACCEPTANCE_SIGNATURE_INVALID', '签名长度无效');
  const message = Buffer.from(
    canonicalAcceptanceJson({ schema_version: wrapper.schema_version, payload: wrapper.payload }),
    'utf8',
  );
  let valid = false;
  try {
    valid = verify(null, message, createPublicKey(pem), signatureBytes);
  } catch {
    fail(code, '信任公钥无法解析');
  }
  if (!valid) fail('ACCEPTANCE_SIGNATURE_INVALID', 'Ed25519 签名校验未通过');
  return { wrapper, payload: wrapper.payload };
}

function validateTrust(bytes: Buffer): AcceptanceAuthorityTrust {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    fail('ACCEPTANCE_TRUST_INVALID', '信任锚不是合法 JSON');
  }
  if (!isRecord(parsed) || parsed['schema_version'] !== 'ao-recall-acceptance-authority-trust/1' ||
      !Array.isArray(parsed['authorities'])) {
    fail('ACCEPTANCE_TRUST_INVALID', '信任锚结构无效');
  }
  const authorities: AcceptanceTrustEntry[] = [];
  for (const raw of parsed['authorities']) {
    if (!isRecord(raw) || typeof raw['authority_id'] !== 'string' || raw['authority_id'] === '' ||
        typeof raw['key_id'] !== 'string' || raw['key_id'] === '' ||
        typeof raw['public_key_pem'] !== 'string' || !raw['public_key_pem'].includes('BEGIN PUBLIC KEY') ||
        !isIsoTimestamp(raw['valid_from']) || !isIsoTimestamp(raw['valid_to'])) {
      fail('ACCEPTANCE_TRUST_INVALID', '信任锚条目无效');
    }
    authorities.push({
      authority_id: raw['authority_id'],
      key_id: raw['key_id'],
      public_key_pem: raw['public_key_pem'],
      valid_from: raw['valid_from'],
      valid_to: raw['valid_to'],
    });
  }
  if (authorities.length === 0) fail('ACCEPTANCE_TRUST_INVALID', '信任锚为空');
  return Object.freeze({
    schema_version: 'ao-recall-acceptance-authority-trust/1',
    authorities: Object.freeze(authorities),
  });
}

function selectTrustEntry(
  trust: AcceptanceAuthorityTrust,
  authorityId: string,
  keyId: string,
  now: Date,
): AcceptanceTrustEntry {
  const entry = trust.authorities.find(
    (item) => item.authority_id === authorityId && item.key_id === keyId,
  );
  if (entry === undefined) fail('ACCEPTANCE_TRUST_INVALID', '许可签发者不在受信来源中');
  if (now.getTime() < Date.parse(entry.valid_from) || now.getTime() >= Date.parse(entry.valid_to)) {
    fail('ACCEPTANCE_TRUST_INVALID', '受信公钥不在有效期内');
  }
  return entry;
}

function validatePackageBuild(value: unknown, packageName: string): AcceptancePackageBuild {
  const keys = [
    'dist_file_count', 'dist_fingerprint_sha256', 'core_dist_file_count',
    'core_dist_fingerprint_sha256', 'dependency_pnpm_entry_count',
    'dependency_fingerprint_sha256', 'package_json_sha256', 'deploy_lockfile_sha256',
  ];
  if (!isRecord(value)) fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 构建绑定缺失`);
  for (const key of keys) {
    if (!(key in value)) fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 构建绑定缺字段`);
  }
  if (!Number.isInteger(value['dist_file_count']) || !Number.isInteger(value['core_dist_file_count']) ||
      !Number.isInteger(value['dependency_pnpm_entry_count'])) {
    fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 构建计数无效`);
  }
  for (const key of ['dist_fingerprint_sha256', 'core_dist_fingerprint_sha256',
    'dependency_fingerprint_sha256', 'package_json_sha256', 'deploy_lockfile_sha256']) {
    if (typeof value[key] !== 'string' || !/^[0-9a-f]{64}$/.test(value[key] as string)) {
      fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 构建摘要无效`);
    }
  }
  return value as unknown as AcceptancePackageBuild;
}

function validateReleaseBinding(value: unknown): AcceptanceReleaseBinding {
  if (!isRecord(value)) fail('ACCEPTANCE_BUILD_MISMATCH', '发布绑定缺失');
  assertAbsPath(value['root'], 'release.root', 'ACCEPTANCE_BUILD_MISMATCH');
  if (typeof value['candidate_manifest_sha256'] !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value['candidate_manifest_sha256']) ||
      typeof value['release_manifest_sha256'] !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value['release_manifest_sha256']) ||
      typeof value['release_sha256_file_digest'] !== 'string' ||
      !/^[0-9a-f]{64}$/.test(value['release_sha256_file_digest']) ||
      !Number.isInteger(value['candidate_item_count']) ||
      (value['candidate_item_count'] as number) < 1 ||
      typeof value['node_version'] !== 'string' || value['node_version'] === '') {
    fail('ACCEPTANCE_BUILD_MISMATCH', '发布摘要或计数无效');
  }
  if (!isRecord(value['packages']) || !isRecord(value['endpoints'])) {
    fail('ACCEPTANCE_BUILD_MISMATCH', '发布包或端点绑定缺失');
  }
  const pkgKeys = ['ao-mcp', 'ao-recall-decision'] as const;
  for (const key of pkgKeys) {
    if (!(key in value['packages'])) fail('ACCEPTANCE_BUILD_MISMATCH', `缺少 ${key} 构建绑定`);
  }
  validatePackageBuild(value['packages']['ao-mcp'], 'ao-mcp');
  validatePackageBuild(value['packages']['ao-recall-decision'], 'ao-recall-decision');
  const roles = ['upstream', 'runtime', 'preview', 'independent'] as const;
  for (const role of roles) {
    const ep = value['endpoints'][role];
    if (!isRecord(ep) || typeof ep['sha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(ep['sha256'])) {
      fail('ACCEPTANCE_ENDPOINT_MISMATCH', `${role} 端点绑定无效`);
    }
    assertSafeRelativePath(ep['path'], `${role}.path`);
  }
  return value as unknown as AcceptanceReleaseBinding;
}

function validateSnapshotBinding(value: unknown): AcceptanceSnapshotBinding {
  if (!isRecord(value)) fail('ACCEPTANCE_SCOPE_INVALID', '快照绑定缺失');
  assertAbsPath(value['snapshots_dir'], 'snapshot.snapshots_dir');
  assertExactString(value['snapshot_id'], 'SNAP-202611-002', 'snapshot_id');
  assertExactString(value['contract_version'], '1.2.2', 'snapshot.contract_version');
  assertExactString(value['processing_version'], 'member-monthly-snapshot-v2', 'snapshot.processing_version');
  assertExactString(value['coverage_min_month'], '2024-01', 'snapshot.coverage_min_month');
  assertExactString(value['coverage_max_month'], '2026-11', 'snapshot.coverage_max_month');
  for (const key of ['manifest_sha256', 'sha256sums_sha256']) {
    if (typeof value[key] !== 'string' || !/^[0-9a-f]{64}$/.test(value[key] as string)) {
      fail('ACCEPTANCE_SCOPE_INVALID', `快照摘要字段无效：${key}`);
    }
  }
  if (!isRecord(value['tables'])) fail('ACCEPTANCE_SCOPE_INVALID', '快照三表绑定缺失');
  for (const table of ACCEPTANCE_EXPECTED_TABLES) {
    const item = value['tables'][table];
    if (!isRecord(item) || item['file'] !== `${table}.parquet` ||
        !Number.isInteger(item['bytes']) || (item['bytes'] as number) <= 0 ||
        typeof item['sha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(item['sha256'])) {
      fail('ACCEPTANCE_SCOPE_INVALID', `快照表绑定无效：${table}`);
    }
  }
  return value as unknown as AcceptanceSnapshotBinding;
}

function validatePermitPayload(payload: AcceptancePermitPayload): void {
  if (!isSafeId(payload.permit_id)) fail('ACCEPTANCE_PERMIT_INVALID', 'permit_id 无效');
  assertExactString(payload.work_item, ACCEPTANCE_WORK_ITEM, 'work_item');
  assertExactString(payload.purpose, ACCEPTANCE_PURPOSE, 'purpose');
  if (!isSafeId(payload.window_id) || !isSafeId(payload.run_id)) {
    fail('ACCEPTANCE_PERMIT_INVALID', 'window_id 或 run_id 无效');
  }
  if (!isIsoTimestamp(payload.issued_at) || !isIsoTimestamp(payload.valid_from) ||
      !isIsoTimestamp(payload.valid_to)) {
    fail('ACCEPTANCE_TIME_INVALID', '许可时间字段无效');
  }
  const from = Date.parse(payload.valid_from);
  const to = Date.parse(payload.valid_to);
  if (!(to > from) || to - from > ACCEPTANCE_MAX_DURATION_MS) {
    fail('ACCEPTANCE_TIME_INVALID', '许可有效期必须大于 0 且不超过 2 小时');
  }
  if (payload.authority.authority_id !== 'DAPM' || payload.authority.key_id.trim() === '') {
    fail('ACCEPTANCE_SCOPE_INVALID', '许可权威来源必须是 DAPM');
  }
  if (payload.revocation_required !== true) fail('ACCEPTANCE_SCOPE_INVALID', '许可必须要求权威撤回记录');
  assertEqualList(payload.tools, ACCEPTANCE_TOOLS);
  assertPrivateDir(payload.evidence_root, 'ACCEPTANCE_EVIDENCE_ROOT_INVALID', 'evidence_root');

  validateReleaseBinding(payload.release);
  const evidencePath = resolve(payload.evidence_root);
  const protectedRoots = [
    ['发布目录', payload.release.root],
    ['002 快照目录', payload.snapshot?.snapshots_dir],
    ['DDA 契约目录', typeof (payload.sources?.dda as { contract_path?: unknown } | undefined)?.contract_path === 'string' ? dirname((payload.sources.dda as { contract_path: string }).contract_path) : undefined],
    ['DOA 根', payload.sources?.doa?.root],
    ['DKA 根', payload.sources?.dka?.root],
  ] as const;
  for (const [label, root] of protectedRoots) {
    if (typeof root !== 'string' || root.trim() === '') continue;
    if (resolve(root) === evidencePath || isInside(root, evidencePath)) {
      fail('ACCEPTANCE_EVIDENCE_ROOT_INVALID', `证据根不得位于受保护来源目录内：${label}`);
    }
  }

  if (!isRecord(payload.preview) || !Number.isInteger(payload.preview.port) ||
      payload.preview.port < 1024 || payload.preview.port > 65535 || payload.preview.port === 18799) {
    fail('ACCEPTANCE_SCOPE_INVALID', '预览端口必须为 1024–65535 的非正式回环端口');
  }

  validateSnapshotBinding(payload.snapshot);

  const sources = payload.sources;
  if (!isRecord(sources) || !isRecord(sources.dda) || !isRecord(sources.doa) ||
      !isRecord(sources.dka) || !isRecord(sources.receipts)) {
    fail('ACCEPTANCE_SCOPE_INVALID', '三仓来源绑定缺失');
  }
  const dda = sources.dda;
  assertAbsPath(dda.contract_path, 'sources.dda.contract_path');
  if (!/^[0-9a-f]{64}$/.test(dda.contract_sha256) ||
      !/^[0-9a-f]{64}$/.test(dda.published_contract_sha256)) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DDA 摘要绑定无效');
  }
  assertExactString(dda.version, '1.3.1', 'DDA 消费契约版本');
  assertExactString(dda.schema_migration, '011', 'DDA schema_migration');
  assertExactString(dda.published_contract_version, '1.2.2', 'DDA 发布契约版本');
  assertEqualList(dda.declared_gaps, ['coupon_redemption', 'inventory_availability']);
  const doa = sources.doa;
  assertAbsPath(doa.root, 'sources.doa.root');
  assertExactString(doa.extension_version, '0.3.0-draft', 'DOA 扩展版本');
  assertExactString(doa.base_version, '0.2.0-draft', 'DOA 基础版本');
  if (!isRecord(doa.files) || Object.keys(doa.files).length !== EXPECTED_DOA_FILES.length ||
      !EXPECTED_DOA_FILES.every((rel) => typeof doa.files[rel] === 'string' &&
        /^[0-9a-f]{64}$/.test(doa.files[rel] as string))) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DOA 文件摘要绑定不完整');
  }
  const dka = sources.dka;
  assertAbsPath(dka.root, 'sources.dka.root');
  assertExactString(dka.tag, 'member-recall-2026.12.14', 'DKA 标签');
  assertExactString(dka.commit, 'e67960461e39c32a46ec37e7266a20c35f7d97cc', 'DKA 提交');
  assertExactString(dka.valid_from, '2026-12-14', 'DKA 生效日');
  assertExactString(dka.expires_exclusive, '2027-12-14', 'DKA 截止日');
  assertExactString(dka.binding_path, 'bindings/dka/member-recall.yaml', 'DKA 绑定路径');
  if (!/^[0-9a-f]{64}$/.test(dka.binding_sha256) || !Array.isArray(dka.anchors) ||
      dka.anchors.length !== EXPECTED_DKA_ANCHORS.length) {
    fail('ACCEPTANCE_SCOPE_INVALID', 'DKA 锚点绑定无效');
  }
  for (const expected of EXPECTED_DKA_ANCHORS) {
    const anchor = dka.anchors.find(
      (item) => isRecord(item) && item.entry_id === expected.entry_id && item.version === expected.version,
    );
    if (!isRecord(anchor) || anchor.file !== expected.file ||
        typeof anchor.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(anchor.sha256)) {
      fail('ACCEPTANCE_SCOPE_INVALID', `DKA 锚点绑定无效：${expected.entry_id}`);
    }
  }
  for (const key of ['dda', 'dka', 'doa'] as const) {
    const receipt = sources.receipts[key];
    if (!isRecord(receipt) || typeof receipt.path !== 'string' || !isAbsolute(receipt.path) ||
        typeof receipt.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(receipt.sha256)) {
      fail('ACCEPTANCE_SCOPE_INVALID', `${key} 三仓回执绑定无效`);
    }
  }

  const rules = payload.rules;
  if (!isRecord(rules) || !isRecord(rules.identity_gap) ||
      !isRecord(rules.analysis_basis) || !isRecord(rules.store_selection)) {
    fail('ACCEPTANCE_SCOPE_INVALID', '规则绑定缺失');
  }
  const gap = rules.identity_gap;
  assertExactString(gap.policy_id, 'G03-WB-01-002-snapshot-analysis-candidate', '断档策略 ID');
  assertExactString(gap.policy_sha256, '401a8223b1eac9cc6c9ec9abaab3897d6785fe8e925a52e25cd3ff4088d4240f', '断档策略摘要');
  assertExactString(gap.action, 'origin_matrix', '断档策略动作');
  assertExactString(gap.detection_start_month, '2024-01', '断档检测起点');
  if (gap.all_stores_unfiltered_no_exclusions !== true || gap.store_subset_exception !== false ||
      gap.require_exact_monthly_tuple_set !== true || gap.reject_active_before_first_order !== true ||
      gap.preserve_original_conflicts !== true || gap.count_pending_once !== true ||
      gap.dormant_pool_exception !== false) {
    fail('ACCEPTANCE_SCOPE_INVALID', '断档策略范围与固定规则不一致');
  }
  if (!Array.isArray(gap.triples) || gap.triples.length !== FIXED_TRIPLES.length ||
      !FIXED_TRIPLES.every((triple, index) => {
        const actual = gap.triples[index];
        return Array.isArray(actual) && actual.length === 3 &&
          triple.every((v, i) => actual[i] === v);
      })) {
    fail('ACCEPTANCE_SCOPE_INVALID', '断档九组三元组与固定规则不一致');
  }
  const basis = rules.analysis_basis;
  assertExactString(basis.scope, 'SNAP-202611-002_snapshot_statistics_only', '统计口径范围');
  if (basis.inherit_historical_exclusions !== false ||
      basis.inherit_historical_anomaly_decisions !== false || basis.alter_existing_rulings !== false ||
      basis.existing_global_exclusions_remain_effective !== true ||
      basis.allow_execution_reuse !== false || basis.disclosure !== FIXED_DISCLOSURE) {
    fail('ACCEPTANCE_SCOPE_INVALID', '统计口径披露与固定规则不一致');
  }
  const selection = rules.store_selection;
  if (!Array.isArray(selection.months) || selection.months.length !== 2 ||
      selection.months[0] !== '2026-09' || selection.months[1] !== '2026-10' ||
      selection.prefer_same_store !== true || selection.no_substitution !== true ||
      !Array.isArray(selection.order) || selection.order.length !== EXPECTED_STORE_ORDER.length ||
      !EXPECTED_STORE_ORDER.every((v, i) => selection.order[i] === v)) {
    fail('ACCEPTANCE_SCOPE_INVALID', '选店固定顺序与范围不一致');
  }
}

function verifyReleaseEntries(releaseRoot: string): void {
  const releaseShaPath = join(releaseRoot, 'RELEASE.sha256');
  const lines = readFileSync(releaseShaPath, 'utf8').split(/\r?\n/).filter((line) => line.trim() !== '');
  const listed = new Map<string, string>();
  for (const line of lines) {
    const match = /^([0-9a-f]{64})  (?:\.\/)?(.+)$/.exec(line);
    if (match === null) fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 行格式无效');
    const hash = match[1] as string;
    const rel = match[2] as string;
    if (rel === '' || isAbsolute(rel) || rel.split('/').includes('..') || rel === 'RELEASE.sha256') {
      fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 包含不安全路径');
    }
    if (listed.has(rel)) fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 包含重复条目');
    listed.set(rel, hash);
  }
  const actualFiles = walkFilesSorted(releaseRoot)
    .map((file) => relative(releaseRoot, file))
    .filter((rel) => rel !== 'RELEASE.sha256')
    .sort();
  const expectedFiles = [...listed.keys()].sort();
  if (actualFiles.length !== expectedFiles.length ||
      expectedFiles.some((rel, index) => rel !== actualFiles[index])) {
    fail('ACCEPTANCE_BUILD_MISMATCH', '发布目录文件集合与 RELEASE.sha256 不一致');
  }
  const rootReal = realpathSync.native(releaseRoot);
  for (const rel of expectedFiles) {
    const full = resolve(rootReal, rel);
    let real: string;
    try {
      real = realpathSync.native(full);
    } catch {
      fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 条目缺失');
    }
    if (!isInside(rootReal, real)) fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 条目越出发布目录');
    let st;
    try {
      st = lstatSync(full);
    } catch {
      fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 条目不可读');
    }
    if (!st.isFile()) fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 条目不是普通文件');
    if (sha256AcceptanceFile(full) !== listed.get(rel)) {
      fail('ACCEPTANCE_BUILD_MISMATCH', `发布文件内容漂移：${rel}`);
    }
  }
}

export function verifyAcceptanceRelease(
  release: AcceptanceReleaseBinding,
  options: { readonly fullRelease?: boolean } = {},
): void {
  const realRelease = assertDirectory(release.root, 'ACCEPTANCE_BUILD_MISMATCH', '发布目录');
  const releaseManifest = join(realRelease, 'release-manifest.json');
  const releaseShaFile = join(realRelease, 'RELEASE.sha256');
  const candidateManifest = join(realRelease, 'candidate.sha256');
  if (sha256AcceptanceFile(releaseManifest) !== release.release_manifest_sha256) {
    fail('ACCEPTANCE_BUILD_MISMATCH', 'release-manifest.json 摘要变化');
  }
  if (sha256AcceptanceFile(releaseShaFile) !== release.release_sha256_file_digest) {
    fail('ACCEPTANCE_BUILD_MISMATCH', 'RELEASE.sha256 摘要变化');
  }
  if (sha256AcceptanceFile(candidateManifest) !== release.candidate_manifest_sha256) {
    fail('ACCEPTANCE_BUILD_MISMATCH', 'candidate.sha256 摘要变化');
  }
  const items = readFileSync(candidateManifest, 'utf8').split('\n').filter((line) => line.trim() !== '');
  if (items.length !== release.candidate_item_count) {
    fail('ACCEPTANCE_BUILD_MISMATCH', '候选清单条目数不符');
  }
  if (process.version !== release.node_version) {
    fail('ACCEPTANCE_BUILD_MISMATCH', 'Node 版本与许可固定构建不符');
  }
  if (options.fullRelease !== false) verifyReleaseEntries(realRelease);
  for (const packageName of ['ao-mcp', 'ao-recall-decision'] as const) {
    const expected = release.packages[packageName];
    const actual = computeAcceptancePackageBuild(realRelease, packageName);
    if (canonicalAcceptanceJson(actual) !== canonicalAcceptanceJson(expected)) {
      fail('ACCEPTANCE_BUILD_MISMATCH', `${packageName} 构建或依赖指纹与许可不符`);
    }
  }
  for (const role of ACCEPTANCE_ROLES) {
    const endpoint = release.endpoints[role];
    const endpointPath = resolve(realRelease, assertSafeRelativePath(endpoint.path, `${role}.path`));
    if (!isInside(realRelease, endpointPath)) fail('ACCEPTANCE_ENDPOINT_MISMATCH', `${role} 端点路径越界`);
    assertRegularFile(endpointPath, 'ACCEPTANCE_ENDPOINT_MISMATCH', `${role} 端点`);
    if (sha256AcceptanceFile(endpointPath) !== endpoint.sha256) {
      fail('ACCEPTANCE_ENDPOINT_MISMATCH', `${role} 端点摘要与许可不符`);
    }
  }
}

function validateRevocationPayload(payload: AcceptanceRevocationPayload): void {
  if (payload.state !== 'active' && payload.state !== 'revoked') {
    fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录状态未知');
  }
  if (typeof payload.authority_id !== 'string' || typeof payload.key_id !== 'string' ||
      typeof payload.window_id !== 'string' || typeof payload.run_id !== 'string' ||
      typeof payload.permit_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(payload.permit_sha256) ||
      !isIsoTimestamp(payload.effective_at) || !isIsoTimestamp(payload.recorded_at) ||
      (payload.reason !== null && typeof payload.reason !== 'string')) {
    fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录字段无效');
  }
}

export function loadAcceptanceContext(options: LoadAcceptanceContextOptions): AcceptanceContext {
  const now = options.now ?? new Date();
  const env = options.env;
  const windowDirRaw = (env[ACCEPTANCE_WINDOW_DIR_ENV] ?? '').trim();
  if (windowDirRaw === '') fail('ACCEPTANCE_PERMIT_MISSING', '未提供临时验收许可窗口目录');
  const windowDir = assertPrivateDir(windowDirRaw, 'ACCEPTANCE_PERMIT_MISSING', '许可窗口目录');
  const permitPath = join(windowDir, ACCEPTANCE_PERMIT_FILENAME);
  const trustPath = join(windowDir, ACCEPTANCE_TRUST_FILENAME);
  const revocationPath = join(windowDir, ACCEPTANCE_REVOCATION_FILENAME);
  assertRegularFile(permitPath, 'ACCEPTANCE_PERMIT_MISSING', '许可文件');
  assertRegularFile(trustPath, 'ACCEPTANCE_TRUST_INVALID', '信任锚文件');
  assertRegularFile(revocationPath, 'ACCEPTANCE_REVOCATION_INVALID', '撤回记录');

  const trustBytes = readFileSync(trustPath);
  const trust = validateTrust(trustBytes);
  const permitBytes = readFileSync(permitPath);
  const permitSha256 = sha256Bytes(permitBytes);
  const { payload: permit } = verifySignedEnvelope<AcceptancePermitPayload>(
    permitBytes,
    'ao-recall-acceptance-permit/1',
    'ACCEPTANCE_PERMIT_INVALID',
    (keyId) => {
      const entry = trust.authorities.find((item) => item.key_id === keyId);
      if (entry === undefined) fail('ACCEPTANCE_TRUST_INVALID', '许可密钥不在受信来源中');
      return entry.public_key_pem;
    },
  );
  if (!isRecord(permit) || !isRecord(permit['authority'])) {
    fail('ACCEPTANCE_PERMIT_INVALID', '许可主体结构无效');
  }
  if (permit.authority.authority_id !== 'DAPM') {
    fail('ACCEPTANCE_SCOPE_INVALID', '许可权威来源必须是 DAPM');
  }
  const authority = selectTrustEntry(
    trust,
    permit.authority.authority_id,
    permit.authority.key_id,
    now,
  );
  // 签名校验必须使用许可指定的 same key_id。
  const rawSignature = (JSON.parse(permitBytes.toString('utf8')) as { signature?: { key_id?: unknown } }).signature?.key_id;
  if (typeof rawSignature !== 'string' || rawSignature !== permit.authority.key_id) {
    fail('ACCEPTANCE_SIGNATURE_INVALID', '许可签名密钥与正文声明不一致');
  }
  const verifiedAgain = verifySignedEnvelope<AcceptancePermitPayload>(
    permitBytes,
    'ao-recall-acceptance-permit/1',
    'ACCEPTANCE_PERMIT_INVALID',
    () => authority.public_key_pem,
  );
  if (canonicalAcceptanceJson(verifiedAgain.payload) !== canonicalAcceptanceJson(permit)) {
    fail('ACCEPTANCE_PERMIT_INVALID', '许可正文解析不一致');
  }

  validatePermitPayload(permit);
  if (permit.machine_binding !== computeAcceptanceMachineBinding()) {
    fail('ACCEPTANCE_MACHINE_MISMATCH', '许可未绑定当前本机');
  }
  const nowMs = now.getTime();
  if (nowMs < Date.parse(permit.valid_from) || nowMs >= Date.parse(permit.valid_to)) {
    fail('ACCEPTANCE_PERMIT_EXPIRED', '许可尚未生效或已过期');
  }

  verifyAcceptanceRelease(permit.release, { fullRelease: options.fullRelease !== false });

  const realRelease = realpathSync.native(permit.release.root);
  const expectedEndpoint = resolve(realRelease, assertSafeRelativePath(
    permit.release.endpoints[options.role].path,
    `${options.role}.path`,
  ));
  let realExecutable: string;
  try {
    realExecutable = realpathSync.native(options.executablePath);
  } catch {
    fail('ACCEPTANCE_ENDPOINT_MISMATCH', '当前执行入口不存在');
  }
  if (realExecutable !== realpathSync.native(expectedEndpoint)) {
    fail('ACCEPTANCE_ENDPOINT_MISMATCH', '当前执行入口与许可端身份不符');
  }
  if (sha256AcceptanceFile(realExecutable) !== permit.release.endpoints[options.role].sha256) {
    fail('ACCEPTANCE_ENDPOINT_MISMATCH', '当前执行入口摘要与许可不符');
  }

  const revocationBytes = readFileSync(revocationPath);
  const revocationSha256 = sha256Bytes(revocationBytes);
  const { payload: revocation } = verifySignedEnvelope<AcceptanceRevocationPayload>(
    revocationBytes,
    'ao-recall-acceptance-revocation/1',
    'ACCEPTANCE_REVOCATION_INVALID',
    (keyId) => {
      if (keyId !== authority.key_id) fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录签名密钥不符');
      return authority.public_key_pem;
    },
  );
  if (!isRecord(revocation)) fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录结构无效');
  validateRevocationPayload(revocation);
  if (revocation.authority_id !== authority.authority_id ||
      revocation.key_id !== authority.key_id) {
    fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录权威来源不符');
  }
  if (revocation.permit_sha256 !== permitSha256 ||
      revocation.window_id !== permit.window_id || revocation.run_id !== permit.run_id) {
    fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录未绑定本次许可');
  }
  if (revocation.state !== 'active') {
    fail('ACCEPTANCE_REVOKED', '许可已撤回，停止受影响用途');
  }

  return Object.freeze({
    permit,
    permitSha256,
    trustSha256: sha256Bytes(trustBytes),
    revocationSha256,
    revocation,
    windowDir,
    permitPath,
    trustPath,
    revocationPath,
    role: options.role,
    authority,
    executablePath: realExecutable,
  });
}

function occupancyDir(context: AcceptanceContext): string {
  const evidenceRoot = assertPrivateDir(
    context.permit.evidence_root,
    'ACCEPTANCE_EVIDENCE_ROOT_INVALID',
    '证据根',
  );
  const dir = join(evidenceRoot, 'occupancy');
  if (!existsSync(dir)) {
    mkdirSync(dir, { mode: 0o700 });
  }
  const realDir = assertPrivateDir(dir, 'ACCEPTANCE_OCCUPANCY_INVALID', '占用目录');
  return realDir;
}

export function acceptanceClaimPath(context: AcceptanceContext): string {
  return join(occupancyDir(context), `${context.permit.run_id}.claim.json`);
}

export function acceptanceAttachPath(context: AcceptanceContext, role: AcceptanceRole = context.role): string {
  return join(occupancyDir(context), `${context.permit.run_id}.${role}.attach.json`);
}

function writeFileSyncFsync(fd: number, text: string): void {
  writeSync(fd, text, 0, 'utf8');
  fsyncSync(fd);
}

function fsyncDirBestEffort(dir: string): void {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // 某些文件系统不支持目录 fsync；文件本身已 fsync，保持可用。
  }
}

function atomicCreateExclusive(path: string, text: string): boolean {
  const tmp = `${path}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`;
  let fd: number | null = null;
  try {
    fd = openSync(tmp, 'wx', 0o600);
    writeFileSyncFsync(fd, text);
    closeSync(fd);
    fd = null;
    try {
      linkSync(tmp, path);
      fsyncDirBestEffort(dirname(path));
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') return false;
      throw error;
    }
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    if (existsSync(tmp)) {
      try { unlinkSync(tmp); } catch { /* ignore */ }
    }
  }
}

function parseJsonFile(path: string, label: string, code: AcceptanceErrorCode): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    fail(code, `${label} 不可读或不是合法 JSON`);
  }
  if (!isRecord(parsed)) fail(code, `${label} 结构无效`);
  return parsed;
}

function validateClaimRecord(value: Record<string, unknown>, context: AcceptanceContext): void {
  if (value['schema_version'] !== 'ao-recall-acceptance-occupancy/1' ||
      value['work_item'] !== ACCEPTANCE_WORK_ITEM ||
      value['window_id'] !== context.permit.window_id ||
      value['run_id'] !== context.permit.run_id ||
      value['permit_sha256'] !== context.permitSha256 ||
      value['machine_binding'] !== context.permit.machine_binding ||
      value['evidence_root'] !== resolve(context.permit.evidence_root) ||
      value['run_count'] !== 1 ||
      !isIsoTimestamp(value['claimed_at']) ||
      typeof value['first_role'] !== 'string' ||
      !ACCEPTANCE_ROLES.includes(value['first_role'] as AcceptanceRole)) {
    fail('ACCEPTANCE_OCCUPANCY_INVALID', '占用记录与本次许可不匹配');
  }
}

function validateAttachRecord(
  value: Record<string, unknown>,
  context: AcceptanceContext,
  role: AcceptanceRole,
): void {
  if (value['schema_version'] !== 'ao-recall-acceptance-occupancy-attach/1' ||
      value['window_id'] !== context.permit.window_id ||
      value['run_id'] !== context.permit.run_id ||
      value['permit_sha256'] !== context.permitSha256 ||
      value['role'] !== role || value['run_count'] !== 1 ||
      !isIsoTimestamp(value['attached_at'])) {
    fail('ACCEPTANCE_OCCUPANCY_INVALID', '执行端占用附着记录不匹配');
  }
}

/**
 * 跨进程原子且持久地占用唯一运行，并允许三个固定端各附着一次。
 * 同一运行重复占用、同端并发或崩溃重启时直接拒绝且不改写原记录。
 */
export function claimAcceptanceRole(context: AcceptanceContext, now: Date = new Date()): void {
  const claimPath = acceptanceClaimPath(context);
  const claimRecord = {
    schema_version: 'ao-recall-acceptance-occupancy/1',
    work_item: ACCEPTANCE_WORK_ITEM,
    window_id: context.permit.window_id,
    run_id: context.permit.run_id,
    permit_sha256: context.permitSha256,
    machine_binding: context.permit.machine_binding,
    evidence_root: resolve(context.permit.evidence_root),
    claimed_at: now.toISOString(),
    first_role: context.role,
    run_count: 1,
  };
  const claimText = `${JSON.stringify(claimRecord, null, 2)}\n`;
  const created = atomicCreateExclusive(claimPath, claimText);
  if (!created) {
    const existing = parseJsonFile(claimPath, '占用记录', 'ACCEPTANCE_OCCUPANCY_INVALID');
    validateClaimRecord(existing, context);
    // 首个角色在占用与附着之间崩溃时也不得重启重试：视为该角色已消耗。
    if (existing['first_role'] === context.role && !existsSync(acceptanceAttachPath(context))) {
      fail('ACCEPTANCE_OCCUPANCY_CONSUMED', '本次唯一运行的首个角色已占用，禁止崩溃重启重试');
    }
  }
  const attachPath = acceptanceAttachPath(context);
  const attachRecord = {
    schema_version: 'ao-recall-acceptance-occupancy-attach/1',
    window_id: context.permit.window_id,
    run_id: context.permit.run_id,
    permit_sha256: context.permitSha256,
    role: context.role,
    attached_at: now.toISOString(),
    run_count: 1,
  };
  const attached = atomicCreateExclusive(attachPath, `${JSON.stringify(attachRecord, null, 2)}\n`);
  if (!attached) {
    const existingAttach = parseJsonFile(attachPath, '执行端附着记录', 'ACCEPTANCE_OCCUPANCY_INVALID');
    validateAttachRecord(existingAttach, context, context.role);
    fail(
      'ACCEPTANCE_OCCUPANCY_CONSUMED',
      '本次唯一运行已被占用；禁止重复收件、并发启动或崩溃后自行重试整次运行',
    );
  }
  appendAcceptanceEvent(context, 'role_attached');
}

export function assertAcceptanceRoleOccupancy(
  context: AcceptanceContext,
  role: AcceptanceRole = context.role,
): void {
  const claimPath = acceptanceClaimPath(context);
  const attachPath = acceptanceAttachPath(context, role);
  if (!existsSync(claimPath) || !existsSync(attachPath)) {
    fail('ACCEPTANCE_OCCUPANCY_MISSING', '本次唯一运行尚未占用或执行端未附着');
  }
  validateClaimRecord(parseJsonFile(claimPath, '占用记录', 'ACCEPTANCE_OCCUPANCY_INVALID'), context);
  validateAttachRecord(parseJsonFile(attachPath, '执行端附着记录', 'ACCEPTANCE_OCCUPANCY_INVALID'), context, role);
}

export interface AcceptanceWatchFileHashes {
  readonly permitSha256: string;
  readonly trustSha256: string;
  readonly revocationSha256: string;
  readonly claimSha256: string;
  readonly attachSha256: string;
}

export function readAcceptanceWatchFileHashes(context: AcceptanceContext): AcceptanceWatchFileHashes {
  const claimPath = acceptanceClaimPath(context);
  const attachPath = acceptanceAttachPath(context);
  if (!existsSync(claimPath) || !existsSync(attachPath)) {
    fail('ACCEPTANCE_OCCUPANCY_MISSING', '本次唯一运行尚未占用或执行端未附着');
  }
  return Object.freeze({
    permitSha256: sha256AcceptanceFile(context.permitPath),
    trustSha256: sha256AcceptanceFile(context.trustPath),
    revocationSha256: sha256AcceptanceFile(context.revocationPath),
    claimSha256: sha256AcceptanceFile(claimPath),
    attachSha256: sha256AcceptanceFile(attachPath),
  });
}

/**
 * 同步/子进程读取时使用的轻量窗口复核：不依赖事件循环定时器。
 * 许可、信任锚、撤回、占用或时间任一变化均抛出，供哈希分块/子进程守卫即时中止。
 */
export function assertAcceptanceLiveState(context: AcceptanceContext, now: Date = new Date()): void {
  const nowMs = now.getTime();
  if (nowMs < Date.parse(context.permit.valid_from) || nowMs >= Date.parse(context.permit.valid_to)) {
    fail('ACCEPTANCE_PERMIT_EXPIRED', '许可尚未生效或已过期');
  }
  if (sha256AcceptanceFile(context.permitPath) !== context.permitSha256 ||
      sha256AcceptanceFile(context.trustPath) !== context.trustSha256) {
    fail('ACCEPTANCE_DRIFT', '许可或信任锚发生漂移');
  }
  assertAcceptanceRoleOccupancy(context);
  const revocationBytes = readFileSync(context.revocationPath);
  if (sha256Bytes(revocationBytes) !== context.revocationSha256) {
    let parsed: AcceptanceRevocationPayload | null = null;
    try {
      const verified = verifySignedEnvelope<AcceptanceRevocationPayload>(
        revocationBytes,
        'ao-recall-acceptance-revocation/1',
        'ACCEPTANCE_REVOCATION_INVALID',
        (keyId) => {
          if (keyId !== context.authority.key_id) {
            fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录签名密钥不符');
          }
          return context.authority.public_key_pem;
        },
      );
      parsed = verified.payload;
      validateRevocationPayload(parsed);
    } catch {
      fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录变化且校验失败');
    }
    if (parsed.state !== 'active') {
      fail('ACCEPTANCE_REVOKED', '许可已被权威撤回');
    }
    fail('ACCEPTANCE_DRIFT', '撤回记录发生变化，停止当前同步读取');
  }
}

/** 构造 Python 子进程/独立复算共用的窗口守卫 JSON（文件摘要 + 到期毫秒）。 */
export function buildAcceptancePythonGuard(
  context: AcceptanceContext,
  extraFiles: Readonly<Record<string, string>> = {},
): string {
  const hashes = readAcceptanceWatchFileHashes(context);
  const files: Record<string, string> = {
    [context.permitPath]: hashes.permitSha256,
    [context.trustPath]: hashes.trustSha256,
    [context.revocationPath]: hashes.revocationSha256,
    [acceptanceClaimPath(context)]: hashes.claimSha256,
    [acceptanceAttachPath(context)]: hashes.attachSha256,
    ...extraFiles,
  };
  return JSON.stringify({
    expires_at_ms: Date.parse(context.permit.valid_to),
    parent_pid: process.pid,
    files,
  });
}

export function appendAcceptanceEvent(
  context: AcceptanceContext,
  event: string,
  reasonCode?: string,
): void {
  try {
    const evidenceRoot = assertPrivateDir(
      context.permit.evidence_root,
      'ACCEPTANCE_EVIDENCE_ROOT_INVALID',
      '证据根',
    );
    const eventsDir = join(evidenceRoot, 'events');
    if (!existsSync(eventsDir)) mkdirSync(eventsDir, { mode: 0o700 });
    const realEventsDir = assertPrivateDir(eventsDir, 'ACCEPTANCE_EVIDENCE_ROOT_INVALID', '事件目录');
    const record: Record<string, unknown> = {
      schema_version: 'ao-recall-acceptance-event/1',
      timestamp: new Date().toISOString(),
      event,
      role: context.role,
      window_id: context.permit.window_id,
      run_id: context.permit.run_id,
      permit_sha256: context.permitSha256,
      ...(reasonCode === undefined ? {} : { reason_code: reasonCode }),
    };
    appendFileSync(join(realEventsDir, 'acceptance-events.jsonl'), `${JSON.stringify(record)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // 事件记录失败不覆盖主要停止原因。
  }
}

export interface AcceptanceWatchStop {
  readonly code: 'PERMIT_EXPIRED' | 'PERMIT_REVOKED' | 'REVOCATION_INVALID' | 'DRIFT';
  readonly message: string;
}

export interface AcceptanceWatchHandle {
  readonly stop: () => void;
}

export function startAcceptanceWatch(
  context: AcceptanceContext,
  onStop: (stop: AcceptanceWatchStop) => void | Promise<void>,
  options: { readonly intervalMs?: number; readonly now?: () => Date; readonly onTick?: () => void } = {},
): AcceptanceWatchHandle {
  const intervalMs = options.intervalMs ?? 200;
  const nowFn = options.now ?? (() => new Date());
  const initial = readAcceptanceWatchFileHashes(context);
  let currentRevocationSha = initial.revocationSha256;
  let lastRecordedAtMs = Date.parse(context.revocation.recorded_at);
  let fired = false;
  let interval: NodeJS.Timeout | undefined;
  let expiryTimer: NodeJS.Timeout | undefined;

  const stop = (): void => {
    if (interval !== undefined) clearInterval(interval);
    if (expiryTimer !== undefined) clearTimeout(expiryTimer);
  };

  const fire = (result: AcceptanceWatchStop): void => {
    if (fired) return;
    fired = true;
    stop();
    appendAcceptanceEvent(context, 'guard_stop', result.code);
    void Promise.resolve(onStop(result)).catch(() => { /* 停止回调失败也保持进程退出由调用方处理 */ });
  };

  const check = (): void => {
    if (fired) return;
    try {
      options.onTick?.();
    } catch {
      fire({ code: 'DRIFT', message: '快照表身份或读取状态发生变化' });
      return;
    }
    const nowMs = nowFn().getTime();
    if (nowMs < Date.parse(context.permit.valid_from) || nowMs >= Date.parse(context.permit.valid_to)) {
      fire({ code: 'PERMIT_EXPIRED', message: '临时验收许可已到期或时间无效' });
      return;
    }
    try {
      if (sha256AcceptanceFile(context.permitPath) !== initial.permitSha256 ||
          sha256AcceptanceFile(context.trustPath) !== initial.trustSha256 ||
          sha256AcceptanceFile(acceptanceClaimPath(context)) !== initial.claimSha256 ||
          sha256AcceptanceFile(acceptanceAttachPath(context)) !== initial.attachSha256) {
        fire({ code: 'DRIFT', message: '许可、信任锚或占用记录发生漂移' });
        return;
      }
      const revocationBytes = readFileSync(context.revocationPath);
      const sha = sha256Bytes(revocationBytes);
      if (sha !== currentRevocationSha) {
        let parsed: AcceptanceRevocationPayload;
        try {
          const verified = verifySignedEnvelope<AcceptanceRevocationPayload>(
            revocationBytes,
            'ao-recall-acceptance-revocation/1',
            'ACCEPTANCE_REVOCATION_INVALID',
            (keyId) => {
              if (keyId !== context.authority.key_id) {
                fail('ACCEPTANCE_REVOCATION_INVALID', '撤回记录签名密钥不符');
              }
              return context.authority.public_key_pem;
            },
          );
          parsed = verified.payload;
          validateRevocationPayload(parsed);
        } catch {
          fire({ code: 'REVOCATION_INVALID', message: '撤回记录变化且校验失败' });
          return;
        }
        if (parsed.authority_id !== context.authority.authority_id ||
            parsed.key_id !== context.authority.key_id ||
            parsed.permit_sha256 !== context.permitSha256 ||
            parsed.window_id !== context.permit.window_id ||
            parsed.run_id !== context.permit.run_id) {
          fire({ code: 'DRIFT', message: '撤回记录与本次许可不匹配' });
          return;
        }
        const recordedAtMs = Date.parse(parsed.recorded_at);
        if (recordedAtMs < lastRecordedAtMs) {
          fire({ code: 'DRIFT', message: '撤回记录时间回退，拒绝旧记录覆盖' });
          return;
        }
        currentRevocationSha = sha;
        lastRecordedAtMs = recordedAtMs;
        if (parsed.state !== 'active') {
          fire({ code: 'PERMIT_REVOKED', message: '许可已被权威撤回' });
          return;
        }
      }
    } catch (error) {
      if (error instanceof AcceptanceGuardError && error.code === 'ACCEPTANCE_REVOCATION_INVALID') {
        fire({ code: 'REVOCATION_INVALID', message: '撤回记录校验失败' });
      } else {
        fire({ code: 'DRIFT', message: '验收监视读取失败或文件漂移' });
      }
    }
  };

  const expiryDelay = Math.max(0, Date.parse(context.permit.valid_to) - nowFn().getTime());
  expiryTimer = setTimeout(check, Math.min(expiryDelay + 5, 2_147_000_000));
  expiryTimer.unref?.();
  interval = setInterval(check, intervalMs);
  interval.unref?.();
  return Object.freeze({
    stop() {
      fired = true;
      stop();
    },
  });
}

