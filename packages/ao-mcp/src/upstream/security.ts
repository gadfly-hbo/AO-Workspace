/**
 * 上游只读安全守卫（Fail-Closed，AO-P2-02 / spec §5.4）。
 *
 * - 表名守卫：规范化（trim + lowercase）后以 `ods_` / `meta_` 开头的表一律拒绝；
 * - 写意图守卫：Provider 只暴露只读方法，此守卫拦截经工具入参浮现的显式写语义；
 * - 统一错误类型 `UpstreamReadonlyError` 携带机器可读 `code`，供上层映射为工具错误。
 */

export type UpstreamReadonlyErrorCode =
  | 'UPSTREAM_NON_PUBLIC_TABLE_DENIED'
  | 'UPSTREAM_TABLE_NAME_INVALID'
  | 'UPSTREAM_WRITE_DENIED'
  | 'DDA_CONTRACT_PATH_MISSING'
  | 'DDA_CONTRACT_PATH_BLANK'
  | 'DDA_CONTRACT_FILE_UNREADABLE'
  | 'DDA_CONTRACT_JSON_INVALID'
  | 'DDA_CONTRACT_SHAPE_INVALID'
  | 'DDA_CONTRACT_ID_MISMATCH'
  | 'DDA_CONTRACT_VERSION_INVALID'
  | 'DDA_CONTRACT_MAJOR_UNSUPPORTED'
  | 'DDA_CONTRACT_NOT_ACTIVE'
  | 'DDA_CONTRACT_NOT_READ_ONLY'
  | 'DDA_CONTRACT_ASSETS_MISSING'
  | 'DDA_CONTRACT_ASSET_ID_INVALID'
  | 'DDA_CONTRACT_TABLE_INVALID'
  | 'DDA_CONTRACT_REQUIRED_ASSET_MISSING'
  | 'DDA_CONTRACT_PUBLIC_TABLE_DENIED'
  | 'DDA_CONTRACT_TABLE_OVERLAP'
  | 'DDA_CONTRACT_ASSET_SHAPE_INVALID'
  | 'DDA_CONTRACT_ASSET_STATUS_INVALID'
  // 分段 A2 追加：合成 Provider 的业务层失败语义（只增不改，既有 code 语义不变）。
  | 'UPSTREAM_ENTITY_NOT_FOUND'
  | 'UPSTREAM_INPUT_INVALID';

export interface UpstreamReadonlyErrorOptions {
  readonly cause?: unknown;
}

/** 上游只读消费的 Fail-Closed 错误；不同失败语义用不同 code 区分。 */
export class UpstreamReadonlyError extends Error {
  readonly code: UpstreamReadonlyErrorCode;

  constructor(
    code: UpstreamReadonlyErrorCode,
    message: string,
    options: UpstreamReadonlyErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'UpstreamReadonlyError';
    this.code = code;
  }
}

export const NON_PUBLIC_TABLE_PREFIXES = Object.freeze(['ods_', 'meta_'] as const);

export const WRITE_SQL_KEYWORDS = Object.freeze([
  'insert',
  'update',
  'delete',
  'drop',
  'alter',
  'create',
  'truncate',
] as const);

export const WRITE_INTENT_MODES = Object.freeze([
  'write',
  'mutate',
  'insert',
  'update',
  'delete',
  'upsert',
  'replace',
  'ddl',
  'dml',
  'execute',
] as const);

export interface UpstreamAccessIntent {
  readonly write?: boolean;
  readonly mutate?: boolean;
  readonly mode?: string;
  readonly operation?: string;
  readonly query?: string;
  readonly sql?: string;
}

export function isNonPublicTable(name: unknown): boolean {
  if (typeof name !== 'string') return true;
  const normalized = name.trim().toLowerCase();
  return NON_PUBLIC_TABLE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * 只读表名守卫：拒绝 `ods_*` / `meta_*`（规范化后前缀匹配）与空白 / 非字符串表名，
 * 通过时返回规范化（trim + lowercase）表名。Fail-Closed，绝不降级为放行。
 */
export function assertReadableTable(name: unknown): string {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new UpstreamReadonlyError(
      'UPSTREAM_TABLE_NAME_INVALID',
      `上游只读访问需要非空公开表名；实际收到 ${describeValue(name)}`,
    );
  }
  if (isNonPublicTable(name)) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_NON_PUBLIC_TABLE_DENIED',
      `禁止只读访问 ODS / 接入元数据表：${name.trim()}；上游只读 Provider 仅暴露公开资产表`,
    );
  }
  return name.trim().toLowerCase();
}

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return String(value);
}

const WRITE_INTENT_MODE_SET: ReadonlySet<string> = new Set<string>(WRITE_INTENT_MODES);

const WRITE_SQL_KEYWORD_PATTERN = new RegExp(`\\b(?:${WRITE_SQL_KEYWORDS.join('|')})\\b`, 'i');

const READONLY_QUERY_FIELDS = Object.freeze(['query', 'sql'] as const);

function isWriteIntentToken(value: string): boolean {
  return WRITE_INTENT_MODE_SET.has(value.trim().toLowerCase());
}

function describeSql(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact.length <= 120 ? compact : `${compact.slice(0, 120)}…`;
}

/**
 * 写意图守卫：Provider 只暴露只读方法，此守卫拦截经工具入参浮现的显式写语义
 * （`write` / `mutate` 标志、写模式 `mode` / `operation`、SQL 写关键字）。
 * 只要命中即 Fail-Closed，绝不把写请求透传给上游。
 */
export function assertReadOnly(intent?: UpstreamAccessIntent): void {
  if (intent === undefined) return;
  if (intent.write === true) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_WRITE_DENIED',
      '拒绝写请求：上游只读 Provider 不接受 write=true 的意图',
    );
  }
  if (intent.mutate === true) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_WRITE_DENIED',
      '拒绝写请求：上游只读 Provider 不接受 mutate=true 的意图',
    );
  }
  if (typeof intent.mode === 'string' && isWriteIntentToken(intent.mode)) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_WRITE_DENIED',
      `拒绝写请求：上游只读 Provider 不接受写模式 mode=${JSON.stringify(intent.mode)}`,
    );
  }
  if (typeof intent.operation === 'string' && isWriteIntentToken(intent.operation)) {
    throw new UpstreamReadonlyError(
      'UPSTREAM_WRITE_DENIED',
      `拒绝写请求：上游只读 Provider 不接受写操作 operation=${JSON.stringify(intent.operation)}`,
    );
  }
  for (const field of READONLY_QUERY_FIELDS) {
    const text = intent[field];
    if (typeof text === 'string' && WRITE_SQL_KEYWORD_PATTERN.test(text)) {
      throw new UpstreamReadonlyError(
        'UPSTREAM_WRITE_DENIED',
        `拒绝写请求：上游只读 Provider 不接受含 SQL 写关键字（insert/update/delete/drop/alter/create/truncate）的语句：${describeSql(text)}`,
      );
    }
  }
}