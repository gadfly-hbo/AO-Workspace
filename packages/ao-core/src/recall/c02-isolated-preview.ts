import { createPublicKey, randomBytes, verify } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { RecallKernelError } from './errors.js';
import { canonicalJson, sha256Hex } from './guards.js';
import {
  DAILY_002_DECLARED_GAPS,
  DAILY_FORMAL_STATE_ROOT,
  DAILY_FORMAL_TRUST_ROOT,
} from './daily-qualification.js';
import type { BatchSegmentSpec, C02IsolatedPreviewBinding } from './types.js';

function stableHomeDirectory(): string {
  try {
    const home = userInfo().homedir;
    if (home !== '') return home;
  } catch {
    // 仅当系统账户目录不可读时退回 os.homedir()
  }
  return homedir();
}

export const C02_WORK_ORDER_ID = 'G03-WB-01/002-C02' as const;
export const C02_PURPOSE = 'single_isolated_real_operational_candidate_preview' as const;
export const C02_RUNTIME_DB_PATH_ENV = 'AO_C02_RUNTIME_DB_PATH' as const;
export const C02_TRUST_ROOT_DEFAULT = join(
  stableHomeDirectory(), '.ao', 'qualifications', 'g03-wb-01', 'c02-isolated-preview',
);
export const C02_STATE_ROOT_DEFAULT = join(
  stableHomeDirectory(), '.ao', 'state', 'g03-wb-01', 'c02-isolated-preview',
);
export const C02_C01_SUMMARY_SHA256 =
  '7cc32f5a9bae70f6d1bdeffa6eff1cc67c96782e530c0ea97224ca7a17829ffa' as const;
export const C02_C01_AS_OF = '2026-12-23T21:42:33+08:00' as const;
export const C02_DOA_PURPOSE_SCOPE_SHA256 =
  '18316f7fb07c9005fb3ca7481ddf5e6edd0261927245bf265e2e4ed1af42ca37' as const;
export const C02_EMPTY_EXCLUSION_DECISIONS_DIGEST = sha256Hex(canonicalJson([]));

export const C02_QUALIFICATION_FILENAME = 'c02-qualification.json' as const;
export const C02_REVOCATION_FILENAME = 'c02-revocation.json' as const;
export const C02_RELEASE_LOCK_FILENAME = 'c02-release-lock.json' as const;
export const C02_EXCLUSION_FILENAME = 'c02-exclusion-basis.json' as const;
export const C02_REVOCATION_STATE_FILENAME = 'c02-revocation-state.json' as const;
export const C02_CONSUMPTION_STATE_FILENAME = 'c02-consumption-state.json' as const;

export const C02_QUALIFICATION_SCHEMA = 'ao-recall-c02-isolated-preview-qualification/1' as const;
export const C02_REVOCATION_SCHEMA = 'ao-recall-c02-isolated-preview-revocation/1' as const;
export const C02_RELEASE_LOCK_SCHEMA = 'ao-recall-c02-isolated-preview-release-lock/1' as const;
export const C02_EXCLUSION_SCHEMA = 'ao-recall-c02-exclusion-basis/1' as const;
export const C02_REVOCATION_STATE_SCHEMA = 'ao-recall-c02-revocation-state/1' as const;
export const C02_CONSUMPTION_STATE_SCHEMA = 'ao-recall-c02-consumption-state/1' as const;

export const C02_ALLOWED_ACTIONS = Object.freeze(['read', 'batch_preview'] as const);
export const C02_ALLOWED_TOOLS = Object.freeze([
  'dda_get_member_snapshot_meta',
  'dka_get_recall_rules',
  'ao_recall_issue_batch',
] as const);

export interface PinnedC02IssuerKey {
  readonly authority_id: 'DAPM';
  readonly issuer_id: string;
  readonly key_id: string;
  readonly alg: 'Ed25519';
  readonly work_order_id: 'G03-WB-01/002-C02';
  readonly purpose: 'isolated_real_preview_only';
  readonly daily_use: false;
  readonly public_key_pem: string;
  readonly public_key_sha256: string;
}

/**
 * C02 方案 A 专用固定公开验签表（仅固定 DAPM C02-issuer.public.json）。
 * 私钥由 DAPM 保管，AO 不自签、不读取私钥，绝不包含任何测试密钥，也不得用于日常根。
 */
export const PINNED_C02_TRUSTED_ISSUERS: readonly PinnedC02IssuerKey[] = Object.freeze([
  Object.freeze({
    authority_id: 'DAPM',
    issuer_id: 'dapm-g03-wb-01-002-c02',
    key_id: 'c02-fa4d9cf72718f3ad',
    alg: 'Ed25519',
    work_order_id: 'G03-WB-01/002-C02',
    purpose: 'isolated_real_preview_only',
    daily_use: false,
    public_key_pem:
      '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEADISECtcDhejwM01jVfO6Lh9Slibpd0txSywerwpKe+I=\n-----END PUBLIC KEY-----\n',
    public_key_sha256: 'fa4d9cf72718f3ad441c126b6fb7405ca8cec513e83fc8171d849f58ab0cdf14',
  }),
]);

const DKA_CARDS = Object.freeze([
  {
    entry_id: '12-01-04', version: 'v0.2', role: 'domain',
    file: '10-领域知识产线/12-通用领域包/12-01-04 老会员来源全周期分段口径.md',
  },
  {
    entry_id: '12-01-05', version: 'v0.1', role: 'domain',
    file: '10-领域知识产线/12-通用领域包/12-01-05 沉睡存量池与高频治理规则.md',
  },
  {
    entry_id: '12-01-06', version: 'v0.1', role: 'domain',
    file: '10-领域知识产线/12-通用领域包/12-01-06 召回效果评估口径.md',
  },
  {
    entry_id: '14-03', version: 'v0.2', role: 'acceptance',
    file: '10-领域知识产线/14-诊断探针与验收用例/14-03 老客复购召回验收用例库.md',
  },
] as const);

const C02_TOOL_SET = new Set<string>(C02_ALLOWED_TOOLS);
const HEX64 = /^[0-9a-f]{64}$/;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{2,95}$/;
const VALID_REVOCATION_STATUSES = new Set<string>(['active', 'revoked']);

function fail(message: string): never {
  throw new RecallKernelError('RECALL_INPUT_INVALID', message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHex64(value: unknown): value is string {
  return typeof value === 'string' && HEX64.test(value);
}

function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID.test(value) && !value.includes('..');
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value));
}

function sha256File(path: string): string {
  return sha256Hex(readFileSync(path));
}

function regularFile(path: string): boolean {
  try {
    const st = lstatSync(path);
    return st.isFile() && !st.isSymbolicLink();
  } catch {
    return false;
  }
}

function readJsonFile(path: string, label: string): Record<string, unknown> {
  if (!regularFile(path)) fail(`${label}缺失或不是普通文件`);
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    if (!isRecord(parsed)) fail(`${label}必须是 JSON 对象`);
    return parsed;
  } catch (error) {
    if (error instanceof RecallKernelError) throw error;
    fail(`${label}不是合法 JSON`);
  }
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function safeRelativePath(value: unknown): string {
  if (typeof value !== 'string' || value === '' || isAbsolute(value) ||
      value.split(/[\\/]/).includes('..')) fail('来源路径必须是受控相对路径');
  return value;
}

function normalizeEnvPath(value: string | undefined): string {
  const raw = (value ?? '').trim();
  return raw === '' ? '' : resolve(raw);
}

function realOrResolve(path: string): string {
  try {
    return resolve(realpathSync.native(path));
  } catch {
    return resolve(path);
  }
}

function requireEnvAbs(
  env: Readonly<Record<string, string | undefined>>,
  key: string,
): string {
  const raw = (env[key] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) fail(`${key} 必须是绝对路径`);
  return resolve(raw);
}

export function assertC02IsolatedRoots(trustRootDir: string, stateRootDir: string): void {
  const trustReal = realOrResolve(trustRootDir);
  const stateReal = realOrResolve(stateRootDir);
  const forbiddenRoots = [
    realOrResolve(DAILY_FORMAL_TRUST_ROOT),
    realOrResolve(DAILY_FORMAL_STATE_ROOT),
    realOrResolve(join(stableHomeDirectory(), '.ao', 'r5-pilot')),
  ];
  for (const labelAndPath of [
    ['trustRoot', trustReal] as const,
    ['stateRoot', stateReal] as const,
  ]) {
    const [label, target] = labelAndPath;
    for (const forbidden of forbiddenRoots) {
      if (target === forbidden || isInside(forbidden, target) || isInside(target, forbidden)) {
        fail(`C02 隔离 ${label} 不得指向或嵌套正式日常根或历史运行库目录`);
      }
    }
  }
  try {
    const st = lstatSync(trustRootDir);
    if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o077) !== 0) {
      fail('C02 信任根必须是私有真实目录（0700）');
    }
  } catch (error) {
    if (error instanceof RecallKernelError) throw error;
    fail('C02 信任根不存在');
  }
  try {
    const st = lstatSync(stateRootDir);
    if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o077) !== 0) {
      fail('C02 隔离状态根必须是私有真实目录（0700）');
    }
  } catch (error) {
    if (error instanceof RecallKernelError) throw error;
    fail('C02 隔离状态根不存在');
  }
}

export function computeC02ConfigDigest(
  env: Readonly<Record<string, string | undefined>>,
): string {
  return sha256Hex(canonicalJson({
    dda_contract_path: normalizeEnvPath(env['DDA_CONTRACT_PATH']),
    dka_root: normalizeEnvPath(env['DKA_ROOT']),
    doa_root: normalizeEnvPath(env['DOA_ROOT']),
    snapshots_dir: normalizeEnvPath(env['AO_RECALL_SNAPSHOTS_DIR']),
  }));
}

export function computeC02DbPathSha256(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const raw = (env[C02_RUNTIME_DB_PATH_ENV] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) {
    fail(`${C02_RUNTIME_DB_PATH_ENV} 必须是绝对路径`);
  }
  if (existsSync(raw)) {
    const lst = lstatSync(raw);
    if (lst.isSymbolicLink() || !lst.isFile()) {
      fail('C02 隔离运行库必须是普通文件，禁止符号链接');
    }
  }
  const normalized = realOrResolve(raw);
  const r5Pilot = realOrResolve(join(stableHomeDirectory(), '.ao', 'r5-pilot'));
  if (normalized === r5Pilot || isInside(r5Pilot, normalized)) {
    fail('C02 隔离运行库禁止指向或位于 ~/.ao/r5-pilot 历史运行目录');
  }
  const genericRaw = (env['AO_RUNTIME_DB_PATH'] ?? '').trim();
  if (genericRaw !== '' && realOrResolve(genericRaw) === normalized) {
    fail('C02 隔离运行库不得与通用 AO_RUNTIME_DB_PATH 指向同一文件');
  }
  return sha256Hex(normalized);
}

/**
 * C02 专用 Ed25519 验签封装：
 * 签名原文为 UTF-8 canonicalJson({ schema_version, document_kind, payload })。
 */
function verifyC02Envelope(
  bytes: Buffer,
  schemaVersion: string,
  documentKind: string,
  expectedKeyId: string,
  publicKeyPem: string,
  label: string,
): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    fail(`${label}不是合法 JSON`);
  }
  if (!isRecord(parsed) || parsed['schema_version'] !== schemaVersion ||
      parsed['document_kind'] !== documentKind ||
      !isRecord(parsed['payload']) || !isRecord(parsed['signature'])) {
    fail(`${label}结构或类型不符`);
  }
  const signature = parsed['signature'];
  if (signature['alg'] !== 'Ed25519' || signature['key_id'] !== expectedKeyId ||
      typeof signature['signature'] !== 'string') {
    fail(`${label}签名元数据不符`);
  }
  let signatureBytes: Buffer;
  try {
    signatureBytes = Buffer.from(signature['signature'], 'base64url');
  } catch {
    fail(`${label}签名编码无效`);
  }
  if (signatureBytes.length !== 64) fail(`${label}签名长度无效`);
  let valid = false;
  try {
    valid = verify(
      null,
      Buffer.from(canonicalJson({
        schema_version: parsed['schema_version'],
        document_kind: parsed['document_kind'],
        payload: parsed['payload'],
      }), 'utf8'),
      createPublicKey(publicKeyPem),
      signatureBytes,
    );
  } catch {
    fail(`${label}信任公钥无法解析`);
  }
  if (!valid) fail(`${label} Ed25519 签名校验未通过`);
  return parsed['payload'];
}

function resolvePinnedC02Issuer(
  qualificationBytes: Buffer,
  issuers: readonly PinnedC02IssuerKey[],
): PinnedC02IssuerKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(qualificationBytes.toString('utf8'));
  } catch {
    fail('C02 专用资格不是合法 JSON');
  }
  if (!isRecord(parsed) || !isRecord(parsed['payload']) || !isRecord(parsed['signature'])) {
    fail('C02 专用资格结构或类型不符');
  }
  const hintIssuerId = parsed['payload']['issuer_id'];
  const hintKeyId = parsed['signature']['key_id'];
  if (!isSafeId(hintIssuerId) || !isSafeId(hintKeyId)) {
    fail('C02 专用资格签发方或密钥标识无效');
  }
  const matched = issuers.find(
    (entry) =>
      entry.authority_id === 'DAPM' &&
      entry.issuer_id === hintIssuerId &&
      entry.key_id === hintKeyId &&
      entry.alg === 'Ed25519' &&
      entry.work_order_id === C02_WORK_ORDER_ID &&
      entry.purpose === 'isolated_real_preview_only' &&
      entry.daily_use === false,
  );
  if (matched === undefined) {
    fail('C02 专用资格签发方或公钥不在固定 C02 验签表中');
  }
  if (typeof matched.public_key_pem !== 'string' ||
      !matched.public_key_pem.includes('BEGIN PUBLIC KEY') ||
      !isHex64(matched.public_key_sha256) ||
      sha256Hex(matched.public_key_pem) !== matched.public_key_sha256) {
    fail('C02 固定验签公钥条目无效');
  }
  return matched;
}

interface C02RevocationStateEntry {
  readonly revoked: boolean;
  readonly max_seq: number;
  readonly max_effective_at_ms: number;
  readonly qualification_sha256: string;
  readonly revoked_at?: string;
  readonly reason?: string | null;
}

interface C02RevocationStateFile {
  readonly schema_version: typeof C02_REVOCATION_STATE_SCHEMA;
  readonly grants: Record<string, C02RevocationStateEntry>;
}

function readC02RevocationState(statePath: string, allowMissing = false): C02RevocationStateFile {
  if (!existsSync(statePath)) {
    if (allowMissing) {
      return { schema_version: C02_REVOCATION_STATE_SCHEMA, grants: {} };
    }
    fail('C02 隔离撤回状态账本缺失，拒绝当作首次使用自动补建');
  }
  const st = lstatSync(statePath);
  if (!st.isFile() || st.isSymbolicLink()) {
    fail('C02 隔离撤回状态账本必须是普通文件（禁止符号链接）');
  }
  if ((st.mode & 0o077) !== 0) {
    fail('C02 隔离撤回状态账本权限必须为 0600');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    fail('C02 隔离撤回状态账本不是合法 JSON');
  }
  if (!isRecord(parsed) ||
      parsed['schema_version'] !== C02_REVOCATION_STATE_SCHEMA ||
      !isRecord(parsed['grants'])) {
    fail('C02 隔离撤回状态账本结构无效');
  }
  const grants: Record<string, C02RevocationStateEntry> = {};
  for (const [grantId, raw] of Object.entries(parsed['grants'])) {
    if (!isSafeId(grantId) || !isRecord(raw) ||
        typeof raw['revoked'] !== 'boolean' ||
        typeof raw['max_seq'] !== 'number' || !Number.isSafeInteger(raw['max_seq']) || raw['max_seq'] < 1 ||
        typeof raw['max_effective_at_ms'] !== 'number' || !Number.isFinite(raw['max_effective_at_ms']) ||
        !isHex64(raw['qualification_sha256'])) {
      fail('C02 隔离撤回状态账本条目无效');
    }
    grants[grantId] = {
      revoked: raw['revoked'],
      max_seq: raw['max_seq'],
      max_effective_at_ms: raw['max_effective_at_ms'],
      qualification_sha256: raw['qualification_sha256'],
      ...(typeof raw['revoked_at'] === 'string' ? { revoked_at: raw['revoked_at'] } : {}),
      ...(raw['reason'] === null || typeof raw['reason'] === 'string' ? { reason: raw['reason'] } : {}),
    };
  }
  return { schema_version: C02_REVOCATION_STATE_SCHEMA, grants };
}

function writeJson0600Atomic(path: string, value: unknown): void {
  const dir = dirname(path);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const dirStat = lstatSync(dir);
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) {
    fail('C02 状态目录必须是真实目录');
  }
  const tmpPath = `${path}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`;
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  let fd: number | null = null;
  try {
    fd = openSync(tmpPath, 'wx', 0o600);
    writeSync(fd, serialized, 0, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(tmpPath, path);
    try {
      const dirFd = openSync(dir, 'r');
      try { fsyncSync(dirFd); } finally { closeSync(dirFd); }
    } catch {
      // 文件本身已 fsync
    }
  } catch (error) {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    if (existsSync(tmpPath)) {
      try { unlinkSync(tmpPath); } catch { /* ignore */ }
    }
    if (error instanceof RecallKernelError) throw error;
    fail('C02 状态文件持久化失败');
  }
}

function validateC02BindingPayload(
  payload: Record<string, unknown>,
  check: { readonly now: Date; readonly requiredActions?: readonly string[] },
): Omit<C02IsolatedPreviewBinding, 'revocation_state'> {
  const anchors = payload['dka_anchors'];
  const actions = payload['allowed_actions'];
  const tools = payload['allowed_tools'];
  const nowMs = check.now.getTime();
  if (payload['binding_kind'] !== 'c02_isolated_preview_v1' ||
      payload['work_order_id'] !== C02_WORK_ORDER_ID ||
      payload['purpose'] !== C02_PURPOSE ||
      payload['daily_use'] !== false ||
      payload['reusable'] !== false ||
      !isSafeId(payload['grant_id']) || !isSafeId(payload['run_id']) ||
      !isSafeId(payload['issuer_id']) || !isSafeId(payload['key_id']) ||
      typeof payload['authority_ref'] !== 'string' || payload['authority_ref'].trim() === '' ||
      payload['snapshot_id'] !== 'SNAP-202611-002' ||
      payload['snapshot_contract_version'] !== '1.2.2' ||
      payload['consumption_contract_version'] !== '1.3.1' ||
      payload['processing_version'] !== 'member-monthly-snapshot-v2' ||
      payload['coverage_min_month'] !== '2024-01' ||
      payload['coverage_max_month'] !== '2026-11' ||
      payload['doa_base_version'] !== '0.2.0-draft' ||
      payload['doa_monthly_version'] !== '0.3.0-draft' ||
      payload['doa_purpose_scope_sha256'] !== C02_DOA_PURPOSE_SCOPE_SHA256 ||
      payload['stat_month'] !== '2026-10' ||
      payload['max_observation_month'] !== '2026-10' ||
      payload['bucket'] !== 'B2' ||
      payload['activity_tier'] !== 'all' ||
      payload['holdout_ratio'] !== 0.2 ||
      payload['max_runs'] !== 1 ||
      payload['max_previews'] !== 1 ||
      payload['max_token_writes'] !== 1 ||
      payload['list_purpose'] !== 'operational_candidate_list' ||
      payload['c01_summary_sha256'] !== C02_C01_SUMMARY_SHA256 ||
      payload['exclusion_decisions_digest'] !== C02_EMPTY_EXCLUSION_DECISIONS_DIGEST ||
      payload['contact_eligibility_source_sha256'] !== undefined) {
    fail('C02 专用资格用途、参数锁定或版本身份不符');
  }
  for (const key of [
    'snapshot_contract_sha256', 'consumption_contract_sha256', 'dda_manifest_sha256',
    'doa_base_sha256', 'doa_extension_sha256', 'doa_shape_sha256', 'doa_lock_sha256',
    'doa_purpose_scope_sha256', 'candidate_manifest_sha256', 'release_manifest_sha256',
    'release_sha256_file_digest', 'release_lock_sha256', 'build_digest', 'config_sha256',
    'runtime_db_path_sha256', 'allowed_store_code_sha256', 'c01_summary_sha256',
    'exclusion_source_sha256', 'exclusion_decisions_digest',
  ]) {
    if (!isHex64(payload[key])) fail(`C02 专用资格摘要字段无效：${key}`);
  }
  if (typeof payload['dka_tag'] !== 'string' || payload['dka_tag'].trim() === '' ||
      typeof payload['dka_commit'] !== 'string' || payload['dka_commit'].trim() === '') {
    fail('C02 专用资格知识版本无效');
  }
  if (!Array.isArray(anchors) || anchors.length !== 4 ||
      anchors.some((anchor) => !isRecord(anchor) ||
        typeof anchor['entry_id'] !== 'string' || typeof anchor['version'] !== 'string' ||
        typeof anchor['role'] !== 'string' || !isHex64(anchor['sha256']))) {
    fail('C02 专用资格知识锚点无效');
  }
  if (!Array.isArray(actions) || actions.length !== 2 ||
      actions[0] !== 'read' || actions[1] !== 'batch_preview') {
    fail('C02 专用资格 allowed_actions 必须严格为 ["read","batch_preview"]');
  }
  if (!Array.isArray(tools) || tools.length !== C02_ALLOWED_TOOLS.length ||
      tools.some((item) => typeof item !== 'string' || !C02_TOOL_SET.has(item)) ||
      new Set(tools).size !== C02_ALLOWED_TOOLS.length) {
    fail('C02 专用资格 allowed_tools 必须严格限于 C02 三项专用工具');
  }
  if (!isIsoTimestamp(payload['valid_from']) || !isIsoTimestamp(payload['expires_exclusive']) ||
      Date.parse(payload['valid_from']) >= Date.parse(payload['expires_exclusive']) ||
      nowMs < Date.parse(payload['valid_from']) || nowMs >= Date.parse(payload['expires_exclusive'])) {
    fail('C02 专用资格未生效或已过期');
  }
  if (check.requiredActions !== undefined &&
      !check.requiredActions.every((action) => (actions as string[]).includes(action))) {
    fail('C02 专用资格未授权所需动作');
  }
  return payload as unknown as Omit<C02IsolatedPreviewBinding, 'revocation_state'>;
}

export function isRecall002C02PreviewBinding(
  binding: unknown,
  check: { readonly snapshotId?: string; readonly now?: Date; readonly requiredActions?: readonly string[] } = {},
): binding is C02IsolatedPreviewBinding {
  if (!isRecord(binding)) return false;
  if (check.snapshotId !== undefined && check.snapshotId !== 'SNAP-202611-002') return false;
  try {
    validateC02BindingPayload(binding, {
      now: check.now ?? new Date(),
      ...(check.requiredActions === undefined ? {} : { requiredActions: check.requiredActions }),
    });
  } catch {
    return false;
  }
  return binding['revocation_state'] === 'active';
}

export function assertRecall002C02PreviewBinding(
  binding: unknown,
  check: { readonly snapshotId?: string; readonly now?: Date; readonly requiredActions?: readonly string[] } = {},
): C02IsolatedPreviewBinding {
  if (!isRecall002C02PreviewBinding(binding, check)) {
    fail('C02 专用隔离预览资格缺失、失效、撤回或动作越界');
  }
  return binding;
}

export function assertC02PreviewParams(
  binding: C02IsolatedPreviewBinding,
  statMonth: string,
  holdoutRatio: number,
  segments: readonly BatchSegmentSpec[],
): void {
  if (statMonth !== '2026-10' || statMonth !== binding.stat_month) {
    fail('C02 隔离预览统计月必须严格锁定为 2026-10');
  }
  if (Math.abs(holdoutRatio - 0.2) > 1e-12) {
    fail('C02 隔离预览 holdout_ratio 必须严格锁定为 0.20');
  }
  if (segments.length !== 1) {
    fail('C02 隔离预览必须且只能包含一个 B2 分段');
  }
  const seg = segments[0]!;
  if (seg.bucket !== 'B2' || seg.activity_tier !== 'all') {
    fail('C02 隔离预览分段必须严格锁定为 bucket=B2 且 activity_tier=all');
  }
  if (typeof seg.store_code !== 'string' || seg.store_code.trim() === '' ||
      seg.store_code !== seg.store_code.trim()) {
    fail('C02 隔离预览门店编码无效');
  }
  if (sha256Hex(seg.store_code) !== binding.allowed_store_code_sha256) {
    fail('C02 隔离预览门店编码与资格绑定的唯一匿名原店不符');
  }
}

function verifyAndRecordC02Revocation(params: {
  readonly root: string;
  readonly statePath: string;
  readonly trust: PinnedC02IssuerKey;
  readonly grantId: string;
  readonly runId: string;
  readonly qualificationSha256: string;
  readonly now: Date;
}): void {
  const revocationPath = join(params.root, C02_REVOCATION_FILENAME);
  if (!regularFile(revocationPath)) fail('缺少 C02 隔离撤回记录');
  const revocationBytes = readFileSync(revocationPath);
  const revocation = verifyC02Envelope(
    revocationBytes, C02_REVOCATION_SCHEMA, 'c02_isolated_preview_revocation',
    params.trust.key_id, params.trust.public_key_pem, 'C02 隔离撤回记录',
  );
  const status = revocation['status'];
  const seq = revocation['revocation_seq'];
  const effectiveAt = revocation['effective_at'];
  const expiresExclusive = revocation['expires_exclusive'];
  const reason = revocation['reason'];
  if (revocation['work_order_id'] !== C02_WORK_ORDER_ID ||
      revocation['grant_id'] !== params.grantId ||
      revocation['run_id'] !== params.runId ||
      revocation['qualification_sha256'] !== params.qualificationSha256 ||
      typeof status !== 'string' || !VALID_REVOCATION_STATUSES.has(status) ||
      typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1 ||
      !isIsoTimestamp(effectiveAt) || !isIsoTimestamp(expiresExclusive) ||
      (reason !== null && typeof reason !== 'string')) {
    fail('C02 隔离撤回记录无效');
  }
  const effectiveMs = Date.parse(effectiveAt);
  const expiresMs = Date.parse(expiresExclusive);
  if (effectiveMs >= expiresMs) fail('C02 隔离撤回记录有效期无效');

  if (status === 'revoked') {
    if (existsSync(params.statePath)) {
      const state = readC02RevocationState(params.statePath);
      const prev = state.grants[params.grantId];
      state.grants[params.grantId] = {
        revoked: true,
        max_seq: Math.max(prev?.max_seq ?? 0, seq),
        max_effective_at_ms: Math.max(prev?.max_effective_at_ms ?? 0, effectiveMs),
        qualification_sha256: params.qualificationSha256,
        revoked_at: effectiveAt,
        reason: reason ?? null,
      };
      writeJson0600Atomic(params.statePath, state);
      fail('C02 专用资格已撤回');
    }
    fail('C02 专用资格已撤回（且本地撤回状态账本缺失）');
  }

  const state = readC02RevocationState(params.statePath, false);
  const prev = state.grants[params.grantId];
  if (prev === undefined) {
    fail('C02 隔离撤回账本缺少本授权记录，拒绝当作首次使用自动登记');
  }
  if (prev.revoked === true) {
    fail('C02 专用资格曾被撤回，旧有效状态不可恢复权限');
  }
  if (prev.qualification_sha256 !== params.qualificationSha256) {
    fail('C02 隔离撤回账本记录的资格摘要与当前文件不符');
  }
  const nowMs = params.now.getTime();
  if (nowMs < effectiveMs || nowMs >= expiresMs) {
    fail('C02 隔离撤回状态未生效或已过期');
  }
  if (seq < prev.max_seq || effectiveMs < prev.max_effective_at_ms) {
    fail('检测到 C02 撤回状态序号或生效时间回退');
  }
  if (seq > prev.max_seq || effectiveMs > prev.max_effective_at_ms) {
    state.grants[params.grantId] = {
      revoked: false,
      max_seq: seq,
      max_effective_at_ms: effectiveMs,
      qualification_sha256: params.qualificationSha256,
    };
    writeJson0600Atomic(params.statePath, state);
  }
}

export interface InitializeC02RevocationStateOptions {
  readonly trustRootDir?: string;
  readonly stateRootDir?: string;
  readonly pinnedIssuers?: readonly PinnedC02IssuerKey[];
  readonly now?: Date;
}

export interface InitializedC02RevocationState {
  readonly grant_id: string;
  readonly run_id: string;
  readonly qualification_sha256: string;
  readonly revocation_seq: number;
  readonly state_path: string;
}

/**
 * DAPM 签发后受控首次初始化 C02 隔离撤回状态账本。
 * 正常加载入口绝不调用本函数；已存在本授权记录时拒绝重复初始化或覆盖。
 */
export function initializeC02RevocationState(
  options: InitializeC02RevocationStateOptions = {},
): InitializedC02RevocationState {
  const now = options.now ?? new Date();
  const root = resolve(options.trustRootDir ?? C02_TRUST_ROOT_DEFAULT);
  const stateRoot = resolve(options.stateRootDir ?? C02_STATE_ROOT_DEFAULT);
  assertC02IsolatedRoots(root, stateRoot);

  const qualificationPath = join(root, C02_QUALIFICATION_FILENAME);
  if (!regularFile(qualificationPath)) fail('缺少 C02 专用资格文件');
  const qualificationBytes = readFileSync(qualificationPath);
  const qualificationSha256 = sha256Hex(qualificationBytes);
  const trust = resolvePinnedC02Issuer(
    qualificationBytes,
    options.pinnedIssuers ?? PINNED_C02_TRUSTED_ISSUERS,
  );
  const payload = verifyC02Envelope(
    qualificationBytes, C02_QUALIFICATION_SCHEMA, 'c02_isolated_preview_grant',
    trust.key_id, trust.public_key_pem, 'C02 专用资格',
  );
  if (payload['issuer_id'] !== trust.issuer_id || payload['key_id'] !== trust.key_id) {
    fail('C02 专用资格签发方与固定公钥不符');
  }
  const unsigned = validateC02BindingPayload(payload, { now });

  const revocationPath = join(root, C02_REVOCATION_FILENAME);
  if (!regularFile(revocationPath)) fail('缺少 C02 隔离撤回记录');
  const revocationBytes = readFileSync(revocationPath);
  const revocation = verifyC02Envelope(
    revocationBytes, C02_REVOCATION_SCHEMA, 'c02_isolated_preview_revocation',
    trust.key_id, trust.public_key_pem, 'C02 隔离撤回记录',
  );
  const status = revocation['status'];
  const seq = revocation['revocation_seq'];
  const effectiveAt = revocation['effective_at'];
  const expiresExclusive = revocation['expires_exclusive'];
  if (revocation['work_order_id'] !== C02_WORK_ORDER_ID ||
      revocation['grant_id'] !== unsigned.grant_id ||
      revocation['run_id'] !== unsigned.run_id ||
      revocation['qualification_sha256'] !== qualificationSha256 ||
      status !== 'active' ||
      typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1 ||
      !isIsoTimestamp(effectiveAt) || !isIsoTimestamp(expiresExclusive) ||
      Date.parse(effectiveAt) >= Date.parse(expiresExclusive) ||
      now.getTime() < Date.parse(effectiveAt) || now.getTime() >= Date.parse(expiresExclusive)) {
    fail('C02 首次初始化要求已验签、active 且在有效期内的撤回记录');
  }

  const statePath = join(stateRoot, C02_REVOCATION_STATE_FILENAME);
  const state = readC02RevocationState(statePath, true);
  if (state.grants[unsigned.grant_id] !== undefined) {
    fail('该 C02 专用资格已初始化，禁止重复初始化或覆盖历史状态');
  }
  state.grants[unsigned.grant_id] = {
    revoked: false,
    max_seq: seq,
    max_effective_at_ms: Date.parse(effectiveAt),
    qualification_sha256: qualificationSha256,
  };
  writeJson0600Atomic(statePath, state);
  return Object.freeze({
    grant_id: unsigned.grant_id,
    run_id: unsigned.run_id,
    qualification_sha256: qualificationSha256,
    revocation_seq: seq,
    state_path: statePath,
  });
}

function verifySnapshotSumsFile(
  snapshotDir: string,
  expectedEntries: Readonly<Record<string, string>>,
): void {
  const sumsPath = join(snapshotDir, 'SHA256SUMS');
  if (!regularFile(sumsPath)) fail('002 快照 SHA256SUMS 缺失或不是普通文件');
  const lines = readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length !== 4) {
    fail('002 快照 SHA256SUMS 必须严格包含 4 项（manifest 与三表）');
  }
  const seen = new Map<string, string>();
  for (const line of lines) {
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
    if (!match) fail('002 快照 SHA256SUMS 行格式无效');
    const [, digest, rawName] = match;
    const fileName = safeRelativePath(rawName!);
    if (seen.has(fileName)) fail('002 快照 SHA256SUMS 含重复条目');
    seen.set(fileName, digest!);
  }
  const expectedKeys = Object.keys(expectedEntries);
  if (seen.size !== expectedKeys.length) {
    fail('002 快照 SHA256SUMS 条目数与清单不符');
  }
  for (const [fileName, expectedSha] of Object.entries(expectedEntries)) {
    if (seen.get(fileName) !== expectedSha) {
      fail(`002 快照 SHA256SUMS 与清单摘要不符：${fileName}`);
    }
  }
}

export interface C02QualificationLoadOptions {
  readonly trustRootDir?: string;
  readonly stateRootDir?: string;
  readonly runtimeRoot: string;
  readonly now?: Date;
  readonly actualBuildDigest: string;
  /** 是否校验真实 002 快照包文件（预检设为 false，避免在未授权/未占用前触碰真实包）。 */
  readonly verifySnapshotFiles?: boolean;
  /** 仅限隔离合成测试代码注入测试签发公钥；真实 bin 永不传入此参数。 */
  readonly pinnedIssuers?: readonly PinnedC02IssuerKey[];
}

export interface LoadedC02Qualification {
  readonly binding: C02IsolatedPreviewBinding;
  readonly qualificationSha256: string;
  readonly revocationStatePath: string;
  readonly consumptionStatePath: string;
}

export function loadC02IsolatedPreviewQualification(
  env: Readonly<Record<string, string | undefined>>,
  options: C02QualificationLoadOptions,
): LoadedC02Qualification {
  const now = options.now ?? new Date();
  if (!isHex64(options.actualBuildDigest)) fail('缺少当前 AO 构建身份');
  const root = resolve(options.trustRootDir ?? C02_TRUST_ROOT_DEFAULT);
  const stateRoot = resolve(options.stateRootDir ?? C02_STATE_ROOT_DEFAULT);
  assertC02IsolatedRoots(root, stateRoot);

  const qualificationPath = join(root, C02_QUALIFICATION_FILENAME);
  if (!regularFile(qualificationPath)) fail('缺少 C02 专用资格文件');
  const qualificationBytes = readFileSync(qualificationPath);
  const qualificationSha256 = sha256Hex(qualificationBytes);
  const trust = resolvePinnedC02Issuer(
    qualificationBytes,
    options.pinnedIssuers ?? PINNED_C02_TRUSTED_ISSUERS,
  );
  const payload = verifyC02Envelope(
    qualificationBytes, C02_QUALIFICATION_SCHEMA, 'c02_isolated_preview_grant',
    trust.key_id, trust.public_key_pem, 'C02 专用资格',
  );
  if (payload['issuer_id'] !== trust.issuer_id || payload['key_id'] !== trust.key_id) {
    fail('C02 专用资格签发方与固定公钥不符');
  }
  const unsigned = validateC02BindingPayload(payload, { now });

  const revocationStatePath = join(stateRoot, C02_REVOCATION_STATE_FILENAME);
  verifyAndRecordC02Revocation({
    root,
    statePath: revocationStatePath,
    trust,
    grantId: unsigned.grant_id,
    runId: unsigned.run_id,
    qualificationSha256,
    now,
  });

  if (unsigned.build_digest !== options.actualBuildDigest) {
    fail('C02 专用资格构建身份与当前加载构建不符');
  }
  if (unsigned.config_sha256 !== computeC02ConfigDigest(env) ||
      unsigned.runtime_db_path_sha256 !== computeC02DbPathSha256(env)) {
    fail('C02 专用资格配置、来源路径或隔离运行库身份不符');
  }

  const releaseLockPath = join(root, C02_RELEASE_LOCK_FILENAME);
  if (!regularFile(releaseLockPath) || sha256File(releaseLockPath) !== unsigned.release_lock_sha256) {
    fail('C02 专用资格版本锁缺失或摘要不符');
  }
  const releaseLock = readJsonFile(releaseLockPath, 'C02 版本锁');
  if (releaseLock['schema_version'] !== C02_RELEASE_LOCK_SCHEMA ||
      releaseLock['document_kind'] !== 'c02_isolated_preview_release_lock' ||
      releaseLock['work_order_id'] !== C02_WORK_ORDER_ID ||
      releaseLock['candidate_manifest_sha256'] !== unsigned.candidate_manifest_sha256 ||
      releaseLock['release_manifest_sha256'] !== unsigned.release_manifest_sha256 ||
      releaseLock['release_sha256_file_digest'] !== unsigned.release_sha256_file_digest ||
      releaseLock['build_digest'] !== unsigned.build_digest ||
      releaseLock['config_sha256'] !== unsigned.config_sha256 ||
      typeof releaseLock['release_root'] !== 'string' ||
      !isAbsolute(releaseLock['release_root'])) {
    fail('C02 版本锁字段与签发正文不符');
  }
  const releaseRoot = resolve(releaseLock['release_root']);
  if (realOrResolve(releaseRoot) !== realOrResolve(options.runtimeRoot)) {
    fail('C02 版本锁运行目录与当前加载目录不符');
  }
  if (sha256File(join(releaseRoot, 'candidate.sha256')) !== unsigned.candidate_manifest_sha256 ||
      sha256File(join(releaseRoot, 'release-manifest.json')) !== unsigned.release_manifest_sha256 ||
      sha256File(join(releaseRoot, 'RELEASE.sha256')) !== unsigned.release_sha256_file_digest) {
    fail('C02 专用资格绑定的候选或发布清单摘要不符');
  }

  // DDA 1.3.1 / 011
  const ddaPath = requireEnvAbs(env, 'DDA_CONTRACT_PATH');
  const ddaBytes = readFileSync(ddaPath);
  if (sha256Hex(ddaBytes) !== unsigned.consumption_contract_sha256) {
    fail('DDA 消费契约摘要与 C02 资格不符');
  }
  let dda: Record<string, unknown>;
  try {
    dda = JSON.parse(ddaBytes.toString('utf8')) as Record<string, unknown>;
  } catch {
    fail('DDA 消费契约不是合法 JSON');
  }
  const ddaGaps = dda['declared_gaps'];
  const assets = Array.isArray(dda['assets']) ? dda['assets'] : [];
  if (dda['contract_id'] !== 'domain-data-contract' || dda['version'] !== '1.3.1' ||
      dda['schema_migration'] !== '011' || !Array.isArray(ddaGaps) ||
      ddaGaps.length !== DAILY_002_DECLARED_GAPS.length ||
      !DAILY_002_DECLARED_GAPS.every((gap) => ddaGaps.includes(gap)) ||
      !assets.some((a) => isRecord(a) && a['asset_id'] === 'fact_member_monthly_active') ||
      !assets.some((a) => isRecord(a) && a['asset_id'] === 'dim_member_profile')) {
    fail('DDA 消费契约版本、缺口或资产不符');
  }

  // DOA 0.2.0-draft + 0.3.0-draft（原锁须保持 verification_only）
  const doaRoot = requireEnvAbs(env, 'DOA_ROOT');
  const basePath = join(doaRoot, 'contracts/domain-ontology-contract-v1.json');
  if (sha256File(basePath) !== unsigned.doa_base_sha256) fail('DOA 基础契约摘要不符');
  const base = readJsonFile(basePath, 'DOA 基础契约');
  if (base['contract_id'] !== 'domain-ontology-contract' ||
      base['version'] !== unsigned.doa_base_version) fail('DOA 基础契约版本不符');
  const extensionPath = join(doaRoot, 'contracts/recall-monthly-v1.json');
  if (sha256File(extensionPath) !== unsigned.doa_extension_sha256) fail('DOA 月度扩展摘要不符');
  const extension = readJsonFile(extensionPath, 'DOA 月度扩展');
  if (extension['contract_id'] !== 'recall-monthly' ||
      extension['version'] !== unsigned.doa_monthly_version ||
      extension['base_contract_version'] !== unsigned.doa_base_version) {
    fail('DOA 月度扩展版本不符');
  }
  const shapeRef = extension['shape'];
  const locksRef = extension['locks'];
  if (!isRecord(shapeRef) || !isRecord(locksRef)) fail('DOA 月度扩展引用缺失');
  const shapePath = resolve(doaRoot, safeRelativePath(shapeRef['path']));
  const locksPath = resolve(doaRoot, safeRelativePath(locksRef['path']));
  if (!isInside(doaRoot, shapePath) || !isInside(doaRoot, locksPath)) fail('DOA 引用路径越界');
  if (sha256File(shapePath) !== shapeRef['sha256'] ||
      shapeRef['sha256'] !== unsigned.doa_shape_sha256) fail('DOA 月度 Shape 摘要不符');
  if (sha256File(locksPath) !== locksRef['sha256'] ||
      locksRef['sha256'] !== unsigned.doa_lock_sha256) fail('DOA 月度锁摘要不符');
  const lock = readJsonFile(locksPath, 'DOA 月度锁');
  const lockSnapshot = lock['snapshot'];
  const lockContracts = lock['contracts'];
  const lockKnowledge = lock['knowledge'];
  if (lock['version'] !== unsigned.doa_monthly_version ||
      lock['scope'] !== 'member_monthly_only' ||
      lock['status'] !== 'verification_only' ||
      !isRecord(lockSnapshot) || !isRecord(lockKnowledge) || !Array.isArray(lockContracts) ||
      lockSnapshot['snapshot_id'] !== unsigned.snapshot_id ||
      lockSnapshot['contract_version'] !== unsigned.snapshot_contract_version ||
      lockSnapshot['processing_version'] !== unsigned.processing_version ||
      lockSnapshot['coverage_min_month'] !== unsigned.coverage_min_month ||
      lockSnapshot['coverage_max_month'] !== unsigned.coverage_max_month ||
      lockKnowledge['release_tag'] !== unsigned.dka_tag ||
      lockKnowledge['commit'] !== unsigned.dka_commit) {
    fail('DOA 月度锁与 C02 资格身份不符');
  }
  const selectedContract = lockContracts.find((item) => isRecord(item) && item['version'] === '1.3.1');
  const publishedContract = lockContracts.find((item) => isRecord(item) && item['version'] === '1.2.2');
  if (!isRecord(selectedContract) || !isRecord(publishedContract) ||
      selectedContract['sha256'] !== unsigned.consumption_contract_sha256 ||
      selectedContract['schema_migration'] !== '011' ||
      publishedContract['sha256'] !== unsigned.snapshot_contract_sha256 ||
      publishedContract['schema_migration'] !== '009') {
    fail('DOA 月度锁双版本契约绑定不符');
  }
  if (typeof lockKnowledge['binding_path'] === 'string') {
    const dataBinding = resolve(doaRoot, safeRelativePath(lockKnowledge['binding_path']));
    if (!isInside(doaRoot, dataBinding) || !isHex64(lockKnowledge['binding_sha256']) ||
        sha256File(dataBinding) !== lockKnowledge['binding_sha256']) {
      fail('DOA 知识绑定文件摘要不符');
    }
  }

  // DKA 四锚点
  const dkaRoot = requireEnvAbs(env, 'DKA_ROOT');
  const actualAnchors = DKA_CARDS.map((card) => {
    const filePath = resolve(dkaRoot, card.file);
    if (!isInside(dkaRoot, filePath) || !regularFile(filePath)) fail('DKA 依据文件缺失');
    return {
      entry_id: card.entry_id, version: card.version, role: card.role,
      sha256: sha256File(filePath),
    };
  });
  if (unsigned.dka_anchors.length !== actualAnchors.length ||
      actualAnchors.some((actual) => !unsigned.dka_anchors.some((anchor) =>
        anchor.entry_id === actual.entry_id && anchor.version === actual.version &&
        anchor.role === actual.role && anchor.sha256 === actual.sha256))) {
    fail('DKA 四锚点与原件不符');
  }
  const lockAnchors = lockKnowledge['anchors'];
  if (!Array.isArray(lockAnchors) ||
      actualAnchors.some((actual) => !lockAnchors.some((anchor) =>
        isRecord(anchor) && anchor['entry_id'] === actual.entry_id &&
        anchor['version'] === actual.version && anchor['role'] === actual.role &&
        anchor['sha256'] === actual.sha256))) {
    fail('DOA 锁中的 DKA 锚点与原件不符');
  }

  // 临时空排除依据（C01 零行 + 用户确认系统外无剔除；不得用空库替代证明）
  const exclusionPath = join(root, C02_EXCLUSION_FILENAME);
  if (!regularFile(exclusionPath) || sha256File(exclusionPath) !== unsigned.exclusion_source_sha256) {
    fail('C02 临时空排除依据缺失或摘要不符');
  }
  const exclusion = readJsonFile(exclusionPath, 'C02 临时空排除依据');
  if (exclusion['schema_version'] !== C02_EXCLUSION_SCHEMA ||
      exclusion['document_kind'] !== 'c02_ephemeral_empty_exclusion_basis' ||
      exclusion['work_order_id'] !== C02_WORK_ORDER_ID ||
      exclusion['status'] !== 'active' ||
      exclusion['snapshot_id'] !== 'SNAP-202611-002' ||
      exclusion['manifest_sha256'] !== unsigned.dda_manifest_sha256 ||
      exclusion['c01_summary_sha256'] !== C02_C01_SUMMARY_SHA256 ||
      exclusion['c01_as_of'] !== C02_C01_AS_OF ||
      exclusion['user_zero_external_exclusion_confirmed'] !== true ||
      exclusion['effective_exclusion_count'] !== 0 ||
      !Array.isArray(exclusion['rulings']) || exclusion['rulings'].length !== 0 ||
      !isIsoTimestamp(exclusion['as_of']) || !isIsoTimestamp(exclusion['expires_exclusive']) ||
      now.getTime() < Date.parse(exclusion['as_of']) ||
      now.getTime() >= Date.parse(exclusion['expires_exclusive'])) {
    fail('C02 临时空排除依据字段、证据摘要、时点或有效期不符');
  }
  const decisionsDigest = sha256Hex(canonicalJson([]));
  if (decisionsDigest !== unsigned.exclusion_decisions_digest) {
    fail('C02 临时空排除依据摘要不符');
  }

  // 真实 002 快照完整性核验（仅在非预检阶段执行，预检严禁触碰真实包）
  if (options.verifySnapshotFiles !== false) {
    const snapshotsRaw = requireEnvAbs(env, 'AO_RECALL_SNAPSHOTS_DIR');
    const snapshotDir = join(snapshotsRaw, 'SNAP-202611-002');
    const manifestPath = join(snapshotDir, 'manifest.json');
    if (!regularFile(manifestPath) || sha256File(manifestPath) !== unsigned.dda_manifest_sha256) {
      fail('002 快照清单缺失或摘要与 C02 资格不符');
    }
    const manifest = readJsonFile(manifestPath, '002 快照清单');
    if (manifest['snapshot_id'] !== 'SNAP-202611-002' ||
        manifest['contract_version'] !== unsigned.snapshot_contract_version ||
        manifest['processing_version'] !== unsigned.processing_version ||
        manifest['coverage_min_month'] !== unsigned.coverage_min_month ||
        manifest['coverage_max_month'] !== unsigned.coverage_max_month ||
        manifest['snapshot_kind'] !== undefined ||
        manifest['revoked'] === true ||
        manifest['withdrawn'] === true ||
        (manifest['published'] !== undefined && manifest['published'] !== true) ||
        (manifest['status'] !== undefined && manifest['status'] !== 'published')) {
      fail('002 快照发布身份、用途或发布状态不符');
    }
    const quality = manifest['quality_result'];
    if (!isRecord(quality) || !isRecord(quality['gate']) || quality['gate']['passed'] !== true ||
        !isRecord(quality['reconciliation']) || quality['reconciliation']['status'] !== 'PASS') {
      fail('002 快照质量门未通过');
    }
    const tables = manifest['tables'];
    if (!isRecord(tables)) fail('002 快照表清单缺失');
    const sumEntries: Record<string, string> = {
      'manifest.json': unsigned.dda_manifest_sha256,
    };
    for (const table of ['dim_member_profile', 'dim_shop', 'fact_member_monthly_active'] as const) {
      const entry = tables[table];
      if (!isRecord(entry) || typeof entry['file'] !== 'string' || !isHex64(entry['sha256'])) {
        fail(`002 快照表绑定无效：${table}`);
      }
      const relFile = safeRelativePath(entry['file']);
      const tablePath = resolve(snapshotDir, relFile);
      if (!isInside(snapshotDir, tablePath) || !regularFile(tablePath) ||
          sha256File(tablePath) !== entry['sha256']) {
        fail(`002 快照表摘要不符：${table}`);
      }
      sumEntries[relFile] = entry['sha256'];
    }
    verifySnapshotSumsFile(snapshotDir, sumEntries);
  }

  const binding: C02IsolatedPreviewBinding = Object.freeze({
    ...unsigned,
    allowed_actions: Object.freeze(['read', 'batch_preview'] as const),
    allowed_tools: Object.freeze([...unsigned.allowed_tools]),
    dka_anchors: Object.freeze(unsigned.dka_anchors.map((anchor) => Object.freeze({ ...anchor }))),
    revocation_state: 'active',
  });
  assertRecall002C02PreviewBinding(binding, { now });
  return Object.freeze({
    binding,
    qualificationSha256,
    revocationStatePath,
    consumptionStatePath: join(stateRoot, C02_CONSUMPTION_STATE_FILENAME),
  });
}

export interface C02ConsumptionRecord {
  readonly schema_version: typeof C02_CONSUMPTION_STATE_SCHEMA;
  readonly work_order_id: typeof C02_WORK_ORDER_ID;
  readonly grant_id: string;
  readonly run_id: string;
  readonly qualification_sha256: string;
  readonly status: 'claimed' | 'preview_started' | 'preview_completed' | 'closed';
  readonly preview_count: number;
  readonly token_write_count: number;
  readonly claimed_at: string;
  readonly preview_started_at: string | null;
  readonly preview_completed_at: string | null;
  readonly closed: boolean;
  readonly closed_at: string | null;
  readonly exit_status: string | null;
}

function readC02ConsumptionState(path: string): C02ConsumptionRecord {
  if (!regularFile(path)) fail('C02 单次消费记录缺失或不是普通文件');
  const st = lstatSync(path);
  if ((st.mode & 0o077) !== 0) fail('C02 单次消费记录权限必须为 0600');
  const parsed = readJsonFile(path, 'C02 单次消费记录');
  if (parsed['schema_version'] !== C02_CONSUMPTION_STATE_SCHEMA ||
      parsed['work_order_id'] !== C02_WORK_ORDER_ID ||
      !isSafeId(parsed['grant_id']) || !isSafeId(parsed['run_id']) ||
      !isHex64(parsed['qualification_sha256']) ||
      typeof parsed['preview_count'] !== 'number' || !Number.isInteger(parsed['preview_count']) ||
      typeof parsed['token_write_count'] !== 'number' || !Number.isInteger(parsed['token_write_count']) ||
      typeof parsed['closed'] !== 'boolean') {
    fail('C02 单次消费记录结构无效');
  }
  return parsed as unknown as C02ConsumptionRecord;
}

/** 预检：不触碰真实 002 快照、不创建消费记录、不消耗唯一机会。 */
export function preflightC02IsolatedPreviewQualification(
  env: Readonly<Record<string, string | undefined>>,
  options: Omit<C02QualificationLoadOptions, 'verifySnapshotFiles'>,
): LoadedC02Qualification {
  const loaded = loadC02IsolatedPreviewQualification(env, {
    ...options,
    verifySnapshotFiles: false,
  });
  if (existsSync(loaded.consumptionStatePath)) {
    fail('C02 唯一运行机会已被占用或已结束，禁止重入');
  }
  return loaded;
}

/** 在首次真实读包前原子独占登记消费记录（O_CREAT | O_EXCL, 0600）。 */
export function claimC02SingleExecution(
  loaded: LoadedC02Qualification,
  now: Date = new Date(),
): C02ConsumptionRecord {
  const dir = dirname(loaded.consumptionStatePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const record: C02ConsumptionRecord = {
    schema_version: C02_CONSUMPTION_STATE_SCHEMA,
    work_order_id: C02_WORK_ORDER_ID,
    grant_id: loaded.binding.grant_id,
    run_id: loaded.binding.run_id,
    qualification_sha256: loaded.qualificationSha256,
    status: 'claimed',
    preview_count: 0,
    token_write_count: 0,
    claimed_at: now.toISOString(),
    preview_started_at: null,
    preview_completed_at: null,
    closed: false,
    closed_at: null,
    exit_status: null,
  };
  let fd: number | null = null;
  try {
    fd = openSync(loaded.consumptionStatePath, 'wx', 0o600);
    writeSync(fd, `${JSON.stringify(record, null, 2)}\n`, 0, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
  } catch (error) {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      fail('C02 单次执行已被占用，拒绝重入或并发运行');
    }
    fail('C02 单次消费记录原子创建失败');
  }
  return record;
}

export function assertC02ConsumptionActive(loaded: LoadedC02Qualification): C02ConsumptionRecord {
  const rec = readC02ConsumptionState(loaded.consumptionStatePath);
  if (rec.grant_id !== loaded.binding.grant_id ||
      rec.run_id !== loaded.binding.run_id ||
      rec.qualification_sha256 !== loaded.qualificationSha256 ||
      rec.closed === true ||
      rec.status === 'closed') {
    fail('C02 单次执行记录已关闭或与当前资格不符');
  }
  return rec;
}

export function recordC02PreviewStart(
  loaded: LoadedC02Qualification,
  now: Date = new Date(),
): C02ConsumptionRecord {
  const rec = assertC02ConsumptionActive(loaded);
  if (rec.status !== 'claimed' || rec.preview_count !== 0 || rec.token_write_count !== 0) {
    fail('C02 唯一一次预览已使用，拒绝第二次预览或重试');
  }
  const updated: C02ConsumptionRecord = {
    ...rec,
    status: 'preview_started',
    preview_count: 1,
    token_write_count: 1,
    preview_started_at: now.toISOString(),
  };
  writeJson0600Atomic(loaded.consumptionStatePath, updated);
  return updated;
}

export function recordC02PreviewCompleted(
  loaded: LoadedC02Qualification,
  now: Date = new Date(),
): C02ConsumptionRecord {
  const rec = assertC02ConsumptionActive(loaded);
  if (rec.status !== 'preview_started' || rec.preview_count !== 1) {
    fail('C02 预览完成状态非法');
  }
  const updated: C02ConsumptionRecord = {
    ...rec,
    status: 'preview_completed',
    preview_completed_at: now.toISOString(),
  };
  writeJson0600Atomic(loaded.consumptionStatePath, updated);
  return updated;
}

export function closeC02Execution(
  loaded: LoadedC02Qualification,
  exitStatus: string,
  now: Date = new Date(),
): C02ConsumptionRecord {
  if (!existsSync(loaded.consumptionStatePath)) {
    fail('C02 单次消费记录缺失，无法关闭');
  }
  const rec = readC02ConsumptionState(loaded.consumptionStatePath);
  if (rec.closed === true) return rec;
  const updated: C02ConsumptionRecord = {
    ...rec,
    status: 'closed',
    closed: true,
    closed_at: now.toISOString(),
    exit_status: exitStatus,
  };
  writeJson0600Atomic(loaded.consumptionStatePath, updated);
  return updated;
}
