import { createPublicKey, randomBytes, verify } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { RecallKernelError } from './errors.js';
import { canonicalJson, sha256Hex } from './guards.js';
import type { DailyExternalKnowledgeWindow, DailyGrantContinuation, DailyRecallBinding } from './types.js';

function stableHomeDirectory(): string {
  try {
    const home = userInfo().homedir;
    if (home !== '') return home;
  } catch {
    // 仅当系统账户目录不可读时退回 os.homedir()
  }
  return homedir();
}

export const DAILY_FORMAL_TRUST_ROOT = join(
  stableHomeDirectory(), '.ao', 'qualifications', 'g03-wb-01', 'daily-002',
);

export const DAILY_FORMAL_STATE_ROOT = join(
  stableHomeDirectory(), '.ao', 'state', 'g03-wb-01', 'daily-002',
);

export interface PinnedDailyIssuerKey {
  readonly authority_id: 'DAPM';
  readonly issuer_id: string;
  readonly key_id: string;
  readonly public_key_pem: string;
  readonly public_key_sha256: string;
  readonly valid_from: string;
  readonly valid_to: string;
}

/**
 * 代码级固定可信签发方公钥表（G03-WB-01/002 日常切换前增量候选）。
 * 仅固化 DAPM 正式日常公开验签条目（daily-002-issuer.public.json，文件 SHA-256:
 * d5d1f180b02008a8aa5ba9d130b0e4ae7d2c50b14bfa25bc5b602dc576190fc4）。
 * 与 PINNED_C02_TRUSTED_ISSUERS 物理隔离；绝不从待验证目录自指定可信公钥。
 * 公钥有效期不代表允许运行的时段；正式资格签发与生效仍须另行批准。
 */
export const PINNED_DAILY_TRUSTED_ISSUERS: readonly PinnedDailyIssuerKey[] = Object.freeze([
  Object.freeze({
    authority_id: 'DAPM' as const,
    issuer_id: 'dapm-g03-wb-01-002-daily',
    key_id: 'daily-002-e4b1e1edfff30f00',
    public_key_pem:
      '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAOyrtr6+DfrOiancWNvM8Gg7m98SbHneMvQU2LOX6Ma8=\n-----END PUBLIC KEY-----\n',
    public_key_sha256: 'e4b1e1edfff30f00471688b8117db3960ff2be9ffc1be5e46049a7fac480a5b9',
    valid_from: '2026-12-23T15:27:59.748Z',
    valid_to: '2027-12-14T00:00:00+08:00',
  }),
]);

export const DAILY_FORMAL_ACTIONS = Object.freeze([
  'read',
  'diagnosis_report',
  'anomaly_list',
  'batch_preview',
  'batch_issue',
  'batch_export',
  'decision_approve',
  'decision_reject',
  'review_run',
  'review_get',
  'review_delivery_pack',
] as const);

export const DAILY_FORMAL_TOOLS = Object.freeze([
  'dda_get_member_snapshot_meta',
  'dka_get_recall_rules',
  'dda_search_stores',
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_diagnosis_report',
  'ao_recall_anomaly_review',
  'ao_recall_issue_batch',
  'ao_recall_review_batch',
] as const);

export const DAILY_002_DECLARED_GAPS = Object.freeze([
  'coupon_redemption',
  'inventory_availability',
] as const);

const DAILY_ACTION_SET = new Set<string>(DAILY_FORMAL_ACTIONS);
const DAILY_TOOL_SET = new Set<string>(DAILY_FORMAL_TOOLS);
const HEX64 = /^[0-9a-f]{64}$/;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{2,95}$/;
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
const QUALIFICATION_FILENAME = 'qualification.json';
const REVOCATION_FILENAME = 'revocation.json';
const REVOCATION_STATE_FILENAME = 'revocation-state.json';
const RELEASE_LOCK_FILENAME = 'release-lock.json';
const EXCLUSION_FILENAME = 'exclusion-basis.json';
const QUALIFICATION_SCHEMA = 'ao-recall-daily-qualification/1';
const REVOCATION_SCHEMA = 'ao-recall-daily-revocation/1';
const REVOCATION_STATE_SCHEMA = 'ao-recall-daily-revocation-state/1';
const RELEASE_LOCK_SCHEMA = 'ao-recall-daily-release-lock/1';
const EXCLUSION_SCHEMA = 'ao-recall-exclusion-basis/1';
const VALID_EFFECTIVE_RULING_STATUSES = new Set<string>(['excluded', 'kept', 'revoked']);
const VALID_REVOCATION_STATUSES = new Set<string>(['active', 'revoked']);
const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_MONTH_DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DAILY_TERM_UNTIL_REVOKED = 'until_revoked';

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

export function computeDailyConfigDigest(
  env: Readonly<Record<string, string | undefined>>,
): string {
  return sha256Hex(canonicalJson({
    dda_contract_path: normalizeEnvPath(env['DDA_CONTRACT_PATH']),
    dka_root: normalizeEnvPath(env['DKA_ROOT']),
    doa_root: normalizeEnvPath(env['DOA_ROOT']),
    snapshots_dir: normalizeEnvPath(env['AO_RECALL_SNAPSHOTS_DIR']),
  }));
}

export function computeDailyDbPathSha256(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const raw = (env['AO_RUNTIME_DB_PATH'] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) fail('AO_RUNTIME_DB_PATH 必须是绝对路径');
  let normalized = resolve(raw);
  try {
    normalized = resolve(realpathSync.native(raw));
  } catch {
    // 尚未创建的空库按解析后的绝对路径绑定
  }
  return sha256Hex(normalized);
}

function requireEnvAbs(
  env: Readonly<Record<string, string | undefined>>,
  key: string,
): string {
  const raw = (env[key] ?? '').trim();
  if (raw === '' || !isAbsolute(raw)) fail(`${key} 必须是绝对路径`);
  return resolve(raw);
}

function verifyEnvelope(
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
      Buffer.from(canonicalJson({ schema_version: parsed['schema_version'], payload: parsed['payload'] }), 'utf8'),
      createPublicKey(publicKeyPem),
      signatureBytes,
    );
  } catch {
    fail(`${label}信任公钥无法解析`);
  }
  if (!valid) fail(`${label} Ed25519 签名校验未通过`);
  return parsed['payload'];
}

interface RevocationStateEntry {
  readonly revoked: boolean;
  readonly max_seq: number;
  readonly max_effective_at_ms: number;
  readonly qualification_sha256: string;
  readonly revoked_at?: string;
  readonly reason?: string | null;
}

interface RevocationStateFile {
  readonly schema_version: typeof REVOCATION_STATE_SCHEMA;
  readonly grants: Record<string, RevocationStateEntry>;
}

function assertTrustRootDir(root: string): void {
  try {
    const st = lstatSync(root);
    if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o077) !== 0) {
      fail('日常资格信任根必须是私有真实目录（0700）');
    }
  } catch (error) {
    if (error instanceof RecallKernelError) throw error;
    fail('日常资格信任根不存在');
  }
}

function resolvePinnedIssuer(
  qualificationBytes: Buffer,
  issuers: readonly PinnedDailyIssuerKey[],
  now: Date,
  checkWindowAtNow = true,
): PinnedDailyIssuerKey {
  let parsed: unknown;
  try {
    parsed = JSON.parse(qualificationBytes.toString('utf8'));
  } catch {
    fail('日常正式资格不是合法 JSON');
  }
  if (!isRecord(parsed) || !isRecord(parsed['payload']) || !isRecord(parsed['signature'])) {
    fail('日常正式资格结构或类型不符');
  }
  const hintIssuerId = parsed['payload']['issuer_id'];
  const hintKeyId = parsed['signature']['key_id'];
  if (!isSafeId(hintIssuerId) || !isSafeId(hintKeyId)) {
    fail('日常资格签发方或密钥标识无效');
  }
  const matched = issuers.find(
    (entry) =>
      entry.authority_id === 'DAPM' &&
      entry.issuer_id === hintIssuerId &&
      entry.key_id === hintKeyId,
  );
  if (matched === undefined) {
    fail('日常资格签发方或公钥不在固定可信信任根清单中');
  }
  if (typeof matched.public_key_pem !== 'string' ||
      !matched.public_key_pem.includes('BEGIN PUBLIC KEY') ||
      !isHex64(matched.public_key_sha256) ||
      sha256Hex(matched.public_key_pem) !== matched.public_key_sha256 ||
      !isIsoTimestamp(matched.valid_from) || !isIsoTimestamp(matched.valid_to)) {
    fail('固定可信签发方公钥条目无效');
  }
  if (checkWindowAtNow) {
    assertIssuerWindowAtNow(matched, now);
  }
  return matched;
}

function assertIssuerWindowAtNow(trust: PinnedDailyIssuerKey, now: Date): void {
  const nowMs = now.getTime();
  if (nowMs < Date.parse(trust.valid_from) || nowMs >= Date.parse(trust.valid_to)) {
    fail('固定可信签发方公钥未生效或已过期');
  }
}

function isLongTermTermPayload(payload: Record<string, unknown>): boolean {
  return payload['term_type'] === DAILY_TERM_UNTIL_REVOKED;
}

function peekQualificationIsLongTerm(qualificationBytes: Buffer): boolean {
  try {
    const parsed = JSON.parse(qualificationBytes.toString('utf8')) as unknown;
    if (!isRecord(parsed) || !isRecord(parsed['payload'])) return false;
    return isLongTermTermPayload(parsed['payload']);
  } catch {
    return false;
  }
}

function readRevocationState(statePath: string, allowMissing = false): RevocationStateFile {
  if (!existsSync(statePath)) {
    if (allowMissing) {
      return { schema_version: REVOCATION_STATE_SCHEMA, grants: {} };
    }
    fail('日常资格撤回状态账本缺失，拒绝当作首次使用自动补建');
  }
  let st;
  try {
    st = lstatSync(statePath);
  } catch {
    fail('撤回状态账本不可读');
  }
  if (!st.isFile() || st.isSymbolicLink()) {
    fail('撤回状态账本必须是普通文件（禁止符号链接）');
  }
  if ((st.mode & 0o077) !== 0) {
    fail('撤回状态账本权限必须为仅当前用户可访问（0600）');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    fail('撤回状态账本不是合法 JSON，拒绝放行');
  }
  if (!isRecord(parsed) ||
      parsed['schema_version'] !== REVOCATION_STATE_SCHEMA ||
      !isRecord(parsed['grants'])) {
    fail('撤回状态账本结构无效，拒绝放行');
  }
  const grants: Record<string, RevocationStateEntry> = {};
  for (const [grantId, raw] of Object.entries(parsed['grants'])) {
    if (!isSafeId(grantId) || !isRecord(raw) ||
        typeof raw['revoked'] !== 'boolean' ||
        typeof raw['max_seq'] !== 'number' || !Number.isSafeInteger(raw['max_seq']) || raw['max_seq'] < 1 ||
        typeof raw['max_effective_at_ms'] !== 'number' || !Number.isFinite(raw['max_effective_at_ms']) ||
        !isHex64(raw['qualification_sha256'])) {
      fail('撤回状态账本条目无效，拒绝放行');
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
  return { schema_version: REVOCATION_STATE_SCHEMA, grants };
}

function writeRevocationStateAtomic(statePath: string, state: RevocationStateFile): void {
  const dir = dirname(statePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const dirStat = lstatSync(dir);
  if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) {
    fail('撤回状态目录必须是真实目录');
  }
  const tmpPath = `${statePath}.tmp-${process.pid}-${randomBytes(8).toString('hex')}`;
  const serialized = `${JSON.stringify(state, null, 2)}\n`;
  let fd: number | null = null;
  try {
    fd = openSync(tmpPath, 'wx', 0o600);
    writeSync(fd, serialized, 0, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(tmpPath, statePath);
    try {
      const dirFd = openSync(dir, 'r');
      try {
        fsyncSync(dirFd);
      } finally {
        closeSync(dirFd);
      }
    } catch {
      // 某些文件系统不支持目录 fsync；文件本身已 fsync
    }
  } catch (error) {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    if (existsSync(tmpPath)) {
      try { unlinkSync(tmpPath); } catch { /* ignore */ }
    }
    if (error instanceof RecallKernelError) throw error;
    fail('撤回状态账本持久化失败，拒绝放行');
  }
}

function verifyRevocationTermFields(
  revocation: Record<string, unknown>,
  longTerm: boolean,
): { readonly effectiveMs: number; readonly expiresMs: number } {
  const expiresExclusive = revocation['expires_exclusive'];
  if (longTerm) {
    if (revocation['term_type'] !== DAILY_TERM_UNTIL_REVOKED || expiresExclusive !== undefined) {
      fail('长期日常资格撤回记录期限类型无效或含日期占位');
    }
  } else if (revocation['term_type'] !== undefined || !isIsoTimestamp(expiresExclusive)) {
    fail('日常资格撤回记录有效期字段无效');
  }
  const effectiveMs = Date.parse(String(revocation['effective_at']));
  const expiresMs = longTerm ? Number.POSITIVE_INFINITY : Date.parse(String(expiresExclusive));
  if (longTerm && !Number.isFinite(effectiveMs)) fail('日常资格撤回记录生效时间无效');
  if (effectiveMs >= expiresMs) fail('日常资格撤回记录有效期无效');
  return { effectiveMs, expiresMs };
}

function prepareRevocationStateCommit(params: {
  readonly root: string;
  readonly statePath: string;
  readonly trust: PinnedDailyIssuerKey;
  readonly grantId: string;
  readonly qualificationSha256: string;
  readonly now: Date;
  readonly longTerm: boolean;
  readonly continuation?: DailyGrantContinuation;
}): (() => void) | null {
  const revocationPath = join(params.root, REVOCATION_FILENAME);
  if (!regularFile(revocationPath)) fail('缺少日常资格撤回记录');
  const revocationBytes = readFileSync(revocationPath);
  const revocation = verifyEnvelope(
    revocationBytes, REVOCATION_SCHEMA, 'daily_qualification_revocation',
    params.trust.key_id, params.trust.public_key_pem, '日常资格撤回记录',
  );
  const status = revocation['status'];
  const seq = revocation['revocation_seq'];
  const effectiveAt = revocation['effective_at'];
  const reason = revocation['reason'];
  if (revocation['grant_id'] !== params.grantId ||
      revocation['qualification_sha256'] !== params.qualificationSha256 ||
      typeof status !== 'string' || !VALID_REVOCATION_STATUSES.has(status) ||
      typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1 ||
      !isIsoTimestamp(effectiveAt) ||
      (reason !== null && typeof reason !== 'string')) {
    fail('日常资格撤回记录无效');
  }
  const { effectiveMs, expiresMs } = verifyRevocationTermFields(revocation, params.longTerm);

  if (status === 'revoked') {
    // 撤回优先于公钥有效期：已验签撤回立即落墓碑并阻断权限
    if (existsSync(params.statePath)) {
      const state = readRevocationState(params.statePath);
      const prev = state.grants[params.grantId];
      state.grants[params.grantId] = {
        revoked: true,
        max_seq: Math.max(prev?.max_seq ?? 0, seq),
        max_effective_at_ms: Math.max(prev?.max_effective_at_ms ?? 0, effectiveMs),
        qualification_sha256: params.qualificationSha256,
        revoked_at: effectiveAt,
        reason: reason ?? null,
      };
      writeRevocationStateAtomic(params.statePath, state);
      fail('日常资格已撤回');
    }
    fail('日常资格已撤回（且本地撤回状态账本缺失）');
  }

  const commitEntry = (entry: RevocationStateEntry): (() => void) => () => {
    const fresh = readRevocationState(params.statePath, false);
    fresh.grants[params.grantId] = entry;
    writeRevocationStateAtomic(params.statePath, fresh);
  };

  const state = readRevocationState(params.statePath, false);
  const prev = state.grants[params.grantId];
  const nowMs = params.now.getTime();

  if (params.continuation !== undefined && prev === undefined) {
    // 前驱未撤回与摘要一致性在首次接续登记时核验；后续加载由本 grant 自身账本与撤回记录把关
    const pred = state.grants[params.continuation.predecessor_grant_id];
    if (pred === undefined) fail('接续前驱资格未在本地撤回账本登记，拒绝自动接续');
    if (pred.revoked === true) fail('接续前驱资格已被撤回，拒绝恢复或接续已撤销授权');
    if (pred.qualification_sha256 !== params.continuation.predecessor_qualification_sha256) {
      fail('接续前驱资格摘要与本地撤回账本记录不符');
    }
    if (nowMs < effectiveMs || nowMs >= expiresMs) fail('日常资格撤回状态未生效或已过期');
    assertIssuerWindowAtNow(params.trust, params.now);
    if (nowMs >= Date.parse(params.continuation.predecessor_expires_exclusive)) {
      fail('前驱日常资格已过原有效期，拒绝首次接续切换');
    }
    return commitEntry({
      revoked: false, max_seq: seq, max_effective_at_ms: effectiveMs,
      qualification_sha256: params.qualificationSha256,
    });
  }

  if (prev === undefined) {
    fail('日常资格本地撤回账本缺少本授权记录，拒绝当作首次使用自动登记');
  }
  if (prev.revoked === true) {
    fail('日常资格曾被撤回，旧有效状态不可恢复权限');
  }
  if (prev.qualification_sha256 !== params.qualificationSha256) {
    fail('日常资格本地撤回账本记录的资格摘要与当前文件不符');
  }
  if (nowMs < effectiveMs || nowMs >= expiresMs) {
    fail('日常资格撤回状态未生效或已过期');
  }
  if (seq < prev.max_seq || effectiveMs < prev.max_effective_at_ms) {
    fail('检测到撤回状态序号或生效时间回退，拒绝恢复旧状态');
  }
  if (seq > prev.max_seq || effectiveMs > prev.max_effective_at_ms) {
    if (params.longTerm) assertIssuerWindowAtNow(params.trust, params.now);
    return commitEntry({
      revoked: false, max_seq: seq, max_effective_at_ms: effectiveMs,
      qualification_sha256: params.qualificationSha256,
    });
  }
  return null;
}

export interface InitializeDailyRevocationStateOptions {
  readonly trustRootDir: string;
  readonly revocationStatePath: string;
  readonly pinnedIssuers: readonly PinnedDailyIssuerKey[];
  readonly now?: Date;
}

export interface InitializedDailyRevocationState {
  readonly grant_id: string;
  readonly qualification_sha256: string;
  readonly revocation_seq: number;
  readonly state_path: string;
}

/**
 * 受控首次初始化本地撤回状态账本（仅限受控准备流程/隔离测试夹具调用）。
 * 日常加载入口绝不得调用本函数；已存在本授权记录时拒绝覆写或重置历史状态。
 */
export function initializeDailyRevocationState(
  options: InitializeDailyRevocationStateOptions,
): InitializedDailyRevocationState {
  const now = options.now ?? new Date();
  const root = resolve(options.trustRootDir);
  assertTrustRootDir(root);
  const qualificationPath = join(root, QUALIFICATION_FILENAME);
  if (!regularFile(qualificationPath)) fail('缺少日常正式资格文件');
  const qualificationBytes = readFileSync(qualificationPath);
  const qualificationSha256 = sha256Hex(qualificationBytes);
  const longTerm = peekQualificationIsLongTerm(qualificationBytes);
  const trust = resolvePinnedIssuer(qualificationBytes, options.pinnedIssuers, now, !longTerm);
  const payload = verifyEnvelope(
    qualificationBytes, QUALIFICATION_SCHEMA, 'daily_qualification_grant',
    trust.key_id, trust.public_key_pem, '日常正式资格',
  );
  if (payload['issuer_id'] !== trust.issuer_id || payload['key_id'] !== trust.key_id) {
    fail('日常资格签发方与固定可信签发根不符');
  }
  const unsigned = validateBindingPayload(payload, { now });

  const revocationPath = join(root, REVOCATION_FILENAME);
  if (!regularFile(revocationPath)) fail('缺少日常资格撤回记录');
  const revocationBytes = readFileSync(revocationPath);
  const revocation = verifyEnvelope(
    revocationBytes, REVOCATION_SCHEMA, 'daily_qualification_revocation',
    trust.key_id, trust.public_key_pem, '日常资格撤回记录',
  );
  const status = revocation['status'];
  const seq = revocation['revocation_seq'];
  const effectiveAt = revocation['effective_at'];
  const reason = revocation['reason'];
  if (revocation['grant_id'] !== unsigned.grant_id ||
      revocation['qualification_sha256'] !== qualificationSha256 ||
      typeof status !== 'string' || status !== 'active' ||
      typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1 ||
      !isIsoTimestamp(effectiveAt) ||
      (reason !== null && typeof reason !== 'string')) {
    fail('首次初始化要求已验签且状态为 active 的有效撤回记录');
  }
  const { effectiveMs, expiresMs } = verifyRevocationTermFields(revocation, longTerm);
  const nowMs = now.getTime();
  if (longTerm) assertIssuerWindowAtNow(trust, now);
  if (nowMs < effectiveMs || nowMs >= expiresMs) {
    fail('日常资格撤回记录未生效或已过期，禁止初始化');
  }

  const statePath = resolve(options.revocationStatePath);
  const state = readRevocationState(statePath, true);
  if (state.grants[unsigned.grant_id] !== undefined) {
    fail('该日常资格已在撤回状态账本中初始化，禁止重复初始化或覆盖历史状态');
  }
  state.grants[unsigned.grant_id] = {
    revoked: false,
    max_seq: seq,
    max_effective_at_ms: effectiveMs,
    qualification_sha256: qualificationSha256,
  };
  writeRevocationStateAtomic(statePath, state);
  return Object.freeze({
    grant_id: unsigned.grant_id,
    qualification_sha256: qualificationSha256,
    revocation_seq: seq,
    state_path: statePath,
  });
}

function validateDailyContinuation(value: unknown): DailyGrantContinuation {
  if (!isRecord(value)) fail('日常资格接续 continuation 必须是对象');
  const keys = Object.keys(value);
  const expected = [
    'predecessor_grant_id', 'predecessor_qualification_sha256',
    'predecessor_binding_sha256', 'predecessor_expires_exclusive',
  ];
  if (keys.length !== expected.length || !expected.every((k) => keys.includes(k))) {
    fail('日常资格接续 continuation 字段集合无效');
  }
  if (!isSafeId(value['predecessor_grant_id']) ||
      !isHex64(value['predecessor_qualification_sha256']) ||
      !isHex64(value['predecessor_binding_sha256']) ||
      !isIsoTimestamp(value['predecessor_expires_exclusive'])) {
    fail('日常资格接续 continuation 字段值无效');
  }
  return value as unknown as DailyGrantContinuation;
}

function validateDailyPayloadFields(payload: Record<string, unknown>): void {
  const anchors = payload['dka_anchors'];
  const actions = payload['allowed_actions'];
  const tools = payload['allowed_tools'];
  const stores = payload['allowed_store_codes'];
  if (payload['binding_kind'] !== 'daily_formal_v1' ||
      !isSafeId(payload['grant_id']) || !isSafeId(payload['issuer_id']) ||
      !isSafeId(payload['key_id']) ||
      typeof payload['authority_ref'] !== 'string' || payload['authority_ref'].trim() === '' ||
      payload['snapshot_id'] !== 'SNAP-202611-002' ||
      payload['snapshot_contract_version'] !== '1.2.2' ||
      payload['consumption_contract_version'] !== '1.3.1' ||
      payload['processing_version'] !== 'member-monthly-snapshot-v2' ||
      payload['coverage_min_month'] !== '2024-01' ||
      payload['coverage_max_month'] !== '2026-11' ||
      payload['doa_base_version'] !== '0.2.0-draft' ||
      payload['doa_monthly_version'] !== '0.3.0-draft' ||
      payload['list_purpose'] !== 'operational_candidate_list' ||
      payload['contact_eligibility_source_sha256'] !== undefined) {
    fail('日常资格版本、名单用途或快照身份不符');
  }
  for (const key of [
    'snapshot_contract_sha256', 'consumption_contract_sha256', 'dda_manifest_sha256',
    'doa_base_sha256', 'doa_extension_sha256', 'doa_shape_sha256', 'doa_lock_sha256',
    'candidate_manifest_sha256', 'release_manifest_sha256', 'release_sha256_file_digest',
    'release_lock_sha256', 'build_digest', 'config_sha256', 'runtime_db_path_sha256',
    'exclusion_source_sha256', 'exclusion_decisions_digest',
  ]) {
    if (!isHex64(payload[key])) fail(`日常资格字段摘要无效：${key}`);
  }
  if (typeof payload['dka_tag'] !== 'string' || payload['dka_tag'].trim() === '' ||
      typeof payload['dka_commit'] !== 'string' || payload['dka_commit'].trim() === '') {
    fail('日常资格知识版本无效');
  }
  if (!Array.isArray(anchors) || anchors.length !== 4 ||
      anchors.some((anchor) => {
        if (!isRecord(anchor)) return true;
        return typeof anchor['entry_id'] !== 'string' || typeof anchor['version'] !== 'string' ||
          typeof anchor['role'] !== 'string' || !isHex64(anchor['sha256']);
      })) {
    fail('日常资格知识锚点无效');
  }
  if (!Array.isArray(actions) || actions.length === 0 ||
      actions.some((item) => typeof item !== 'string' || !DAILY_ACTION_SET.has(item))) {
    fail('日常资格动作范围无效');
  }
  if (!Array.isArray(tools) || tools.length === 0 ||
      tools.some((item) => typeof item !== 'string' || !DAILY_TOOL_SET.has(item))) {
    fail('日常资格工具范围无效');
  }
  if (!Array.isArray(stores) || stores.length === 0 ||
      stores.some((item) => typeof item !== 'string' || item.trim() === '' || item !== item.trim())) {
    fail('日常资格获准门店范围无效');
  }
  const termType = payload['term_type'];
  if (termType === undefined) {
    if (!isIsoTimestamp(payload['valid_from']) || !isIsoTimestamp(payload['expires_exclusive']) ||
        Date.parse(payload['valid_from'] as string) >= Date.parse(payload['expires_exclusive'] as string)) {
      fail('日常资格未生效或已过期');
    }
  } else if (termType === DAILY_TERM_UNTIL_REVOKED) {
    if (!isIsoTimestamp(payload['valid_from']) || payload['expires_exclusive'] !== undefined) {
      fail('长期日常资格期限字段无效（禁止 expires_exclusive 日期占位）');
    }
  } else {
    fail('日常资格 term_type 期限类型无效');
  }
  if (payload['continuation'] !== undefined) {
    const cont = validateDailyContinuation(payload['continuation']);
    if (cont.predecessor_grant_id === payload['grant_id']) {
      fail('日常资格接续前驱 grant_id 不能等于自身');
    }
  }
}

function validateBindingPayload(
  payload: Record<string, unknown>,
  check: { readonly now: Date; readonly requiredActions?: readonly string[] },
): Omit<DailyRecallBinding, 'revocation_state'> {
  validateDailyPayloadFields(payload);
  const nowMs = check.now.getTime();
  const validFromMs = Date.parse(payload['valid_from'] as string);
  if (nowMs < validFromMs) {
    fail('日常资格未生效或已过期');
  }
  if (payload['term_type'] !== DAILY_TERM_UNTIL_REVOKED && nowMs >= Date.parse(payload['expires_exclusive'] as string)) {
    fail('日常资格未生效或已过期');
  }
  if (check.requiredActions !== undefined &&
      !check.requiredActions.every((action) => (payload['allowed_actions'] as string[]).includes(action))) {
    fail('日常资格未授权所需动作');
  }
  return payload as unknown as Omit<DailyRecallBinding, 'revocation_state'>;
}

export function computeDailyBindingSha256(binding: unknown): string {
  return sha256Hex(canonicalJson(binding));
}

export function isValidDailyBindingAtCreation(
  priorBinding: unknown,
  batchCreatedAt: unknown,
): priorBinding is DailyRecallBinding {
  try {
    if (!isRecord(priorBinding) || priorBinding['revocation_state'] !== 'active' || !isIsoTimestamp(batchCreatedAt)) {
      return false;
    }
    validateDailyPayloadFields(priorBinding);
    const createdMs = Date.parse(batchCreatedAt);
    if (createdMs < Date.parse(priorBinding['valid_from'] as string)) return false;
    if (priorBinding['expires_exclusive'] !== undefined && createdMs >= Date.parse(priorBinding['expires_exclusive'] as string)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isHistoricalDailyBatchSourceCompatible(
  priorBinding: unknown,
  currentBinding: unknown,
  check: {
    readonly batchCreatedAt: string;
    readonly now: Date;
    readonly requiredActions?: readonly string[];
    readonly snapshotId?: string;
  },
): boolean {
  try {
    const snapshotId = check.snapshotId ?? 'SNAP-202611-002';
    const actionOpts = check.requiredActions === undefined ? {} : { requiredActions: check.requiredActions };
    if (!isRecall002DailyBinding(currentBinding, { snapshotId, now: check.now, ...actionOpts })) return false;
    if (!isRecord(priorBinding) || priorBinding['revocation_state'] !== 'active') return false;
    if (canonicalJson(priorBinding) === canonicalJson(currentBinding)) {
      return isRecall002DailyBinding(priorBinding, { snapshotId, now: check.now, ...actionOpts });
    }
    const cont = currentBinding.continuation;
    if (cont === undefined) return false;
    validateDailyContinuation(cont);
    if (priorBinding['grant_id'] !== cont.predecessor_grant_id) return false;
    if (computeDailyBindingSha256(priorBinding) !== cont.predecessor_binding_sha256) return false;
    if (!isValidDailyBindingAtCreation(priorBinding, check.batchCreatedAt)) return false;
    // 来源精确匹配（build_digest 属版本加载身份，允许经签名 continuation 从旧发布接续到新发布）
    const sourceKeys = [
      'snapshot_id', 'snapshot_contract_sha256', 'consumption_contract_sha256', 'dda_manifest_sha256',
      'doa_base_sha256', 'doa_extension_sha256', 'doa_shape_sha256', 'doa_lock_sha256',
      'dka_tag', 'dka_commit', 'config_sha256', 'runtime_db_path_sha256',
      'snapshot_contract_version', 'consumption_contract_version', 'processing_version',
      'coverage_min_month', 'coverage_max_month', 'doa_base_version', 'doa_monthly_version', 'list_purpose',
    ] as const;
    for (const key of sourceKeys) {
      if (priorBinding[key] !== currentBinding[key]) return false;
    }
    if (canonicalJson(priorBinding['dka_anchors']) !== canonicalJson(currentBinding.dka_anchors)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isDailyExternalKnowledgeWindowActive(
  window: DailyExternalKnowledgeWindow | undefined,
  now: Date,
): boolean {
  if (window === undefined) return true;
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  return today >= window.valid_from && today < window.expires_exclusive;
}

export function isRecall002DailyBinding(
  binding: unknown,
  check: { readonly snapshotId?: string; readonly now?: Date; readonly requiredActions?: readonly string[] } = {},
): binding is DailyRecallBinding {
  if (!isRecord(binding)) return false;
  if (check.snapshotId !== undefined && check.snapshotId !== 'SNAP-202611-002') return false;
  const now = check.now ?? new Date();
  try {
    validateBindingPayload(binding, { now, ...(check.requiredActions === undefined ? {} : { requiredActions: check.requiredActions }) });
  } catch {
    return false;
  }
  return binding['revocation_state'] === 'active';
}

export function assertRecall002DailyBinding(
  binding: unknown,
  check: { readonly snapshotId?: string; readonly now?: Date; readonly requiredActions?: readonly string[] } = {},
): DailyRecallBinding {
  if (!isRecall002DailyBinding(binding, check)) {
    fail('002 日常正式资格绑定缺失、失效、撤回或动作未获准');
  }
  return binding;
}

export interface DailyQualificationLoadOptions {
  readonly trustRootDir?: string;
  readonly runtimeRoot: string;
  readonly now?: Date;
  readonly actualBuildDigest: string;
  /** 仅限隔离合成测试代码注入固定可信签发公钥；不得经环境变量或请求参数提供。 */
  readonly pinnedIssuers?: readonly PinnedDailyIssuerKey[];
  /** 仅限隔离合成测试指定撤回防回退账本路径；未传时随 trustRootDir 或默认私有状态根隔离。 */
  readonly revocationStatePath?: string;
}

export interface LoadedDailyQualification {
  readonly binding: DailyRecallBinding;
  readonly qualificationSha256: string;
  readonly externalKnowledge: DailyExternalKnowledgeWindow;
}

function verifyDailySnapshotSumsFile(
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

export function loadDailyQualification(
  env: Readonly<Record<string, string | undefined>>,
  options: DailyQualificationLoadOptions,
): LoadedDailyQualification {
  const now = options.now ?? new Date();
  if (!isHex64(options.actualBuildDigest)) fail('缺少当前 AO 构建身份');
  const root = resolve(options.trustRootDir ?? DAILY_FORMAL_TRUST_ROOT);
  assertTrustRootDir(root);

  const qualificationPath = join(root, QUALIFICATION_FILENAME);
  if (!regularFile(qualificationPath)) fail('缺少日常正式资格文件');
  const qualificationBytes = readFileSync(qualificationPath);
  const qualificationSha256 = sha256Hex(qualificationBytes);
  const issuers = options.pinnedIssuers ?? PINNED_DAILY_TRUSTED_ISSUERS;
  const longTerm = peekQualificationIsLongTerm(qualificationBytes);
  const trust = resolvePinnedIssuer(qualificationBytes, issuers, now, !longTerm);
  const payload = verifyEnvelope(
    qualificationBytes, QUALIFICATION_SCHEMA, 'daily_qualification_grant',
    trust.key_id, trust.public_key_pem, '日常正式资格',
  );
  if (payload['issuer_id'] !== trust.issuer_id || payload['key_id'] !== trust.key_id) {
    fail('日常资格签发方与固定可信签发根不符');
  }
  const unsigned = validateBindingPayload(payload, { now });

  // 先核验签名撤回状态与单调防回退账本：撤回状态第一时间落盘墓碑并阻断恢复。
  const revocationStatePath = options.revocationStatePath !== undefined
    ? resolve(options.revocationStatePath)
    : options.trustRootDir !== undefined
      ? join(root, `.${REVOCATION_STATE_FILENAME}`)
      : join(DAILY_FORMAL_STATE_ROOT, REVOCATION_STATE_FILENAME);
  // active 账本登记/推进先完成规则校验并暂存提交闭包，待下方 build/来源/快照/排除全部通过后原子落盘；revoked 墓碑已在上方即时落盘并抛错。
  const commitActiveRevocation = prepareRevocationStateCommit({
    root,
    statePath: revocationStatePath,
    trust,
    grantId: unsigned.grant_id,
    qualificationSha256,
    now,
    longTerm: unsigned.term_type === DAILY_TERM_UNTIL_REVOKED,
    ...(unsigned.continuation === undefined ? {} : { continuation: unsigned.continuation }),
  });

  if (unsigned.build_digest !== options.actualBuildDigest) {
    fail('日常资格构建身份与当前加载构建不符');
  }
  if (unsigned.config_sha256 !== computeDailyConfigDigest(env) ||
      unsigned.runtime_db_path_sha256 !== computeDailyDbPathSha256(env)) {
    fail('日常资格配置、来源路径或运行库身份不符');
  }

  // 验证版本锁、三仓来源、快照与历史排除依据原件。
  const releaseLockPath = join(root, RELEASE_LOCK_FILENAME);
  if (!regularFile(releaseLockPath)) fail('缺少日常资格版本锁');
  if (sha256File(releaseLockPath) !== unsigned.release_lock_sha256) {
    fail('日常资格版本锁摘要不符');
  }
  const releaseLock = readJsonFile(releaseLockPath, '日常资格版本锁');
  if (releaseLock['schema_version'] !== RELEASE_LOCK_SCHEMA ||
      releaseLock['document_kind'] !== 'daily_release_lock' ||
      releaseLock['candidate_manifest_sha256'] !== unsigned.candidate_manifest_sha256 ||
      releaseLock['release_manifest_sha256'] !== unsigned.release_manifest_sha256 ||
      releaseLock['release_sha256_file_digest'] !== unsigned.release_sha256_file_digest ||
      releaseLock['build_digest'] !== unsigned.build_digest ||
      releaseLock['config_sha256'] !== unsigned.config_sha256 ||
      typeof releaseLock['release_root'] !== 'string' ||
      !isAbsolute(releaseLock['release_root'])) {
    fail('日常资格版本锁字段与签发正文不符');
  }
  const releaseRoot = resolve(releaseLock['release_root']);
  const runtimeRoot = resolve(options.runtimeRoot);
  let releaseReal = releaseRoot;
  let runtimeReal = runtimeRoot;
  try { releaseReal = resolve(realpathSync.native(releaseRoot)); } catch { /* 使用解析路径 */ }
  try { runtimeReal = resolve(realpathSync.native(runtimeRoot)); } catch { /* 使用解析路径 */ }
  if (releaseReal !== runtimeReal) {
    fail('日常资格版本锁运行目录与当前加载目录不符');
  }
  if (sha256File(join(releaseRoot, 'candidate.sha256')) !== unsigned.candidate_manifest_sha256 ||
      sha256File(join(releaseRoot, 'release-manifest.json')) !== unsigned.release_manifest_sha256 ||
      sha256File(join(releaseRoot, 'RELEASE.sha256')) !== unsigned.release_sha256_file_digest) {
    fail('日常资格绑定的候选或发布清单摘要不符');
  }

  const ddaPath = requireEnvAbs(env, 'DDA_CONTRACT_PATH');
  const ddaBytes = readFileSync(ddaPath);
  if (sha256Hex(ddaBytes) !== unsigned.consumption_contract_sha256) {
    fail('DDA 消费契约摘要与日常资格不符');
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
      !Array.isArray(assets) ||
      !assets.some((asset) => isRecord(asset) && asset['asset_id'] === 'fact_member_monthly_active') ||
      !assets.some((asset) => isRecord(asset) && asset['asset_id'] === 'dim_member_profile')) {
    fail('DDA 消费契约版本、缺口或资产不符');
  }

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
  const shapeRel = safeRelativePath(shapeRef['path']);
  const locksRel = safeRelativePath(locksRef['path']);
  const shapePath = resolve(doaRoot, shapeRel);
  const locksPath = resolve(doaRoot, locksRel);
  if (!isInside(doaRoot, shapePath) || !isInside(doaRoot, locksPath)) fail('DOA 引用路径越界');
  if (sha256File(shapePath) !== shapeRef['sha256'] ||
      shapeRef['sha256'] !== unsigned.doa_shape_sha256) fail('DOA 月度 Shape 摘要不符');
  if (sha256File(locksPath) !== locksRef['sha256'] ||
      locksRef['sha256'] !== unsigned.doa_lock_sha256) fail('DOA 月度锁摘要不符');
  const lock = readJsonFile(locksPath, 'DOA 月度锁');
  const lockSnapshot = lock['snapshot'];
  const lockContracts = lock['contracts'];
  const lockKnowledge = lock['knowledge'];
  if (lock['version'] !== unsigned.doa_monthly_version || lock['scope'] !== 'member_monthly_only' ||
      !isRecord(lockSnapshot) || !isRecord(lockKnowledge) || !Array.isArray(lockContracts) ||
      lockSnapshot['snapshot_id'] !== unsigned.snapshot_id ||
      lockSnapshot['contract_version'] !== unsigned.snapshot_contract_version ||
      lockSnapshot['processing_version'] !== unsigned.processing_version ||
      lockSnapshot['coverage_min_month'] !== unsigned.coverage_min_month ||
      lockSnapshot['coverage_max_month'] !== unsigned.coverage_max_month ||
      lockKnowledge['release_tag'] !== unsigned.dka_tag ||
      lockKnowledge['commit'] !== unsigned.dka_commit) {
    fail('DOA 月度锁与日常资格身份不符');
  }
  const selectedContract = lockContracts.find((item) => isRecord(item) && item['version'] === '1.3.1');
  const publishedContract = lockContracts.find((item) => isRecord(item) && item['version'] === '1.2.2');
  if (!isRecord(selectedContract) || !isRecord(publishedContract) ||
      selectedContract['sha256'] !== unsigned.consumption_contract_sha256 ||
      selectedContract['schema_migration'] !== '011' ||
      !Array.isArray(selectedContract['declared_gaps']) ||
      !DAILY_002_DECLARED_GAPS.every((gap) => (selectedContract['declared_gaps'] as unknown[]).includes(gap)) ||
      publishedContract['sha256'] !== unsigned.snapshot_contract_sha256 ||
      publishedContract['schema_migration'] !== '009') {
    fail('DOA 月度锁契约绑定不符');
  }
  if (typeof lockKnowledge['binding_path'] === 'string') {
    const dataBinding = resolve(doaRoot, safeRelativePath(lockKnowledge['binding_path']));
    if (!isInside(doaRoot, dataBinding) || !isHex64(lockKnowledge['binding_sha256']) ||
        sha256File(dataBinding) !== lockKnowledge['binding_sha256']) {
      fail('DOA 知识绑定文件摘要不符');
    }
  }
  if (typeof lockKnowledge['valid_from'] !== 'string' || !YEAR_MONTH_DAY_RE.test(lockKnowledge['valid_from']) ||
      typeof lockKnowledge['expires_exclusive'] !== 'string' || !YEAR_MONTH_DAY_RE.test(lockKnowledge['expires_exclusive']) ||
      lockKnowledge['valid_from'] >= lockKnowledge['expires_exclusive']) {
    fail('DOA 锁知识有效期窗口字段无效');
  }
  const externalKnowledge: DailyExternalKnowledgeWindow = Object.freeze({
    valid_from: lockKnowledge['valid_from'],
    expires_exclusive: lockKnowledge['expires_exclusive'],
  });

  const dkaRoot = requireEnvAbs(env, 'DKA_ROOT');
  const actualAnchors = DKA_CARDS.map((card) => {
    const filePath = resolve(dkaRoot, card.file);
    if (!isInside(dkaRoot, filePath) || !regularFile(filePath)) fail('DKA 依据文件缺失');
    return {
      entry_id: card.entry_id, version: card.version, role: card.role,
      sha256: sha256File(filePath),
    };
  });
  const bindingAnchors = unsigned.dka_anchors;
  if (bindingAnchors.length !== actualAnchors.length ||
      actualAnchors.some((actual) => !bindingAnchors.some((anchor) =>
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

  const snapshotsRaw = requireEnvAbs(env, 'AO_RECALL_SNAPSHOTS_DIR');
  const snapshotDir = join(snapshotsRaw, 'SNAP-202611-002');
  const manifestPath = join(snapshotDir, 'manifest.json');
  if (!regularFile(manifestPath) || sha256File(manifestPath) !== unsigned.dda_manifest_sha256) {
    fail('002 快照清单摘要与日常资格不符');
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
  for (const table of ['dim_member_profile', 'dim_shop', 'fact_member_monthly_active']) {
    const entry = tables[table];
    if (!isRecord(entry) || typeof entry['file'] !== 'string' ||
        !isHex64(entry['sha256'])) fail('002 快照表绑定无效');
    const relFile = safeRelativePath(entry['file']);
    const tablePath = resolve(snapshotDir, relFile);
    if (!isInside(snapshotDir, tablePath) || !regularFile(tablePath) ||
        sha256File(tablePath) !== entry['sha256']) {
      fail('002 快照表摘要不符');
    }
    sumEntries[relFile] = entry['sha256'];
  }
  verifyDailySnapshotSumsFile(snapshotDir, sumEntries);

  const exclusionPath = join(root, EXCLUSION_FILENAME);
  if (!regularFile(exclusionPath) || sha256File(exclusionPath) !== unsigned.exclusion_source_sha256) {
    fail('有效排除来源缺失或摘要不符');
  }
  const exclusion = readJsonFile(exclusionPath, '有效排除来源');
  const longTermExcl = unsigned.term_type === DAILY_TERM_UNTIL_REVOKED;
  const exclTermInvalid = longTermExcl
    ? exclusion['term_type'] !== DAILY_TERM_UNTIL_REVOKED || exclusion['expires_exclusive'] !== undefined
    : exclusion['term_type'] !== undefined || !isIsoTimestamp(exclusion['expires_exclusive']);
  const exclExpired = longTermExcl
    ? false
    : now.getTime() >= Date.parse(String(exclusion['expires_exclusive']));
  if (exclusion['schema_version'] !== EXCLUSION_SCHEMA || exclusion['status'] !== 'active' ||
      typeof exclusion['source_id'] !== 'string' || exclusion['source_id'].trim() === '' ||
      typeof exclusion['authority'] !== 'string' || exclusion['authority'].trim() === '' ||
      typeof exclusion['responsibility'] !== 'string' || exclusion['responsibility'].trim() === '' ||
      (exclusion['source_kind'] !== undefined && exclusion['source_kind'] !== 'ao_recall_anomaly_ruling') ||
      (exclusion['db_path_sha256'] !== undefined && exclusion['db_path_sha256'] !== unsigned.runtime_db_path_sha256) ||
      exclusion['snapshot_id'] !== unsigned.snapshot_id ||
      exclusion['manifest_sha256'] !== unsigned.dda_manifest_sha256 ||
      !isIsoTimestamp(exclusion['as_of']) || exclTermInvalid || exclExpired ||
      now.getTime() < Date.parse(exclusion['as_of']) ||
      !Array.isArray(exclusion['rulings'])) {
    fail('有效排除来源字段、范围或有效期不符');
  }
  const effectiveStatuses = new Map<string, 'excluded' | 'kept' | 'revoked'>();
  for (const ruling of exclusion['rulings']) {
    if (!isRecord(ruling) ||
        typeof ruling['member_key'] !== 'string' ||
        ruling['member_key'].trim() === '' ||
        ruling['member_key'] !== ruling['member_key'].trim() ||
        typeof ruling['status'] !== 'string' ||
        !VALID_EFFECTIVE_RULING_STATUSES.has(ruling['status']) ||
        typeof ruling['stat_month'] !== 'string' ||
        !YEAR_MONTH_RE.test(ruling['stat_month'])) {
      fail('有效排除来源裁定记录无效（状态须为严格字符串枚举 excluded/kept/revoked）');
    }
    effectiveStatuses.set(
      ruling['member_key'],
      ruling['status'] as 'excluded' | 'kept' | 'revoked',
    );
  }
  const excludedKeys: string[] = [];
  for (const [memberKey, status] of effectiveStatuses.entries()) {
    if (status === 'excluded') excludedKeys.push(memberKey);
  }
  const decisionsDigest = sha256Hex(canonicalJson(excludedKeys.sort()));
  if (decisionsDigest !== unsigned.exclusion_decisions_digest) {
    fail('有效排除来源裁定摘要与日常资格不符');
  }

  if (commitActiveRevocation !== null) commitActiveRevocation();
  const binding: DailyRecallBinding = Object.freeze({
    ...unsigned,
    allowed_store_codes: Object.freeze([...new Set(unsigned.allowed_store_codes)]),
    allowed_actions: Object.freeze([...unsigned.allowed_actions]),
    allowed_tools: Object.freeze([...unsigned.allowed_tools]),
    dka_anchors: Object.freeze(unsigned.dka_anchors.map((anchor) => Object.freeze({ ...anchor }))),
    revocation_state: 'active',
  });
  assertRecall002DailyBinding(binding, { now });
  return Object.freeze({ binding, qualificationSha256, externalKnowledge });
}

function walkDistFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) out.push(...walkDistFiles(path));
    else if (st.isFile()) out.push(path);
  }
  return out;
}

function packageBuildDigest(packageRoot: string): string | null {
  try {
    const pkgSha = sha256File(join(packageRoot, 'package.json'));
    const distDir = join(packageRoot, 'dist');
    const lines = walkDistFiles(distDir).map((path) =>
      `${sha256File(path)}  ${relative(distDir, path)}`);
    const coreLink = join(packageRoot, 'node_modules/@ao/core');
    if (!existsSync(coreLink)) return null;
    const coreRoot = realpathSync.native(coreLink);
    const corePkgSha = sha256File(join(coreRoot, 'package.json'));
    const coreDistDir = join(coreRoot, 'dist');
    const coreLines = walkDistFiles(coreDistDir).map((path) =>
      `${sha256File(path)}  ${relative(coreDistDir, path)}`);
    return sha256Hex(
      `package.json:${pkgSha}\ndist:\n${lines.join('\n')}\n` +
      `core_package.json:${corePkgSha}\ncore_dist:\n${coreLines.join('\n')}`,
    );
  } catch {
    return null;
  }
}

export function computeBuildDigestFromMcpPackageRoot(mcpPackageRoot: string): string | null {
  return packageBuildDigest(mcpPackageRoot);
}

export function computeRecallBuildDigestFromPackageRoots(
  mcpPackageRoot: string,
  decisionPackageRoot: string,
): string | null {
  const mcp = packageBuildDigest(mcpPackageRoot);
  const decision = packageBuildDigest(decisionPackageRoot);
  if (mcp === null || decision === null) return null;
  return sha256Hex(`mcp:${mcp}\ndecision:${decision}`);
}

export function assertDailyStoreScope(
  binding: DailyRecallBinding | undefined,
  storeCodes: readonly string[] | undefined,
): void {
  if (binding === undefined) return;
  if (storeCodes === undefined || storeCodes.length === 0) {
    fail('002 日常正式资格查询必须限定获准门店');
  }
  const allowed = new Set(binding.allowed_store_codes);
  if (storeCodes.some((code) => !allowed.has(code))) {
    fail('所选门店不在 002 日常正式资格获准范围');
  }
}
