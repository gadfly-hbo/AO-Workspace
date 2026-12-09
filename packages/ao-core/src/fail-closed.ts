/** 7 类 Fail-Closed 错误码：名称与顺序逐字对齐规格书 §2.6（行 876–882）。 */
export const FAIL_CLOSED_ERROR_CODES = Object.freeze([
  'UNSUPPORTED_ENTITY',
  'PROXY_SCORE_DISABLED',
  'E0_NOT_APPROVED',
  'Q4_INTERCEPT_REQUIRED',
  'DISCOUNT_BELOW_70',
  'CLUSTERING_GATE_UNMET',
  'INSUFFICIENT_UV_SAMPLE',
] as const);

export type FailClosedCode = (typeof FAIL_CLOSED_ERROR_CODES)[number];

/** 错误码到机器可读恢复动作的映射；`INSUFFICIENT_UV_SAMPLE` 为规格书冻结值，其余为 R5 派生命名。 */
export const RECOVERY_ACTIONS = Object.freeze({
  UNSUPPORTED_ENTITY: 'BLOCK_M3_AND_EXPLAIN_CONFLICT',
  PROXY_SCORE_DISABLED: 'SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE',
  E0_NOT_APPROVED: 'STOP_AND_RENDER_E0_APPROVAL_CARD',
  Q4_INTERCEPT_REQUIRED: 'RENDER_Q4_INTERCEPT_CARD_REQUIRE_REASON',
  DISCOUNT_BELOW_70: 'REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70',
  CLUSTERING_GATE_UNMET: 'KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP',
  INSUFFICIENT_UV_SAMPLE: 'DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP',
} as const satisfies Readonly<Record<FailClosedCode, string>>);

export type RecoveryAction = (typeof RECOVERY_ACTIONS)[FailClosedCode];

export type FailClosedModule = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7';

export interface FailClosedCatalogEntry {
  readonly code: FailClosedCode;
  readonly trigger_modules: readonly FailClosedModule[];
  readonly trigger_tools: readonly string[];
  readonly recovery_action: RecoveryAction;
}

function defineEntry(
  code: FailClosedCode,
  trigger_modules: readonly FailClosedModule[],
  trigger_tools: readonly string[],
): FailClosedCatalogEntry {
  return Object.freeze({
    code,
    trigger_modules: Object.freeze([...trigger_modules]),
    trigger_tools: Object.freeze([...trigger_tools]),
    recovery_action: RECOVERY_ACTIONS[code],
  });
}

/** 每个错误码的触发模块 / 工具逐项对齐规格书 §2.6「触发模块与工具」列。 */
export const FAIL_CLOSED_ERROR_CATALOG: Readonly<Record<FailClosedCode, FailClosedCatalogEntry>> =
  Object.freeze({
    UNSUPPORTED_ENTITY: defineEntry(
      'UNSUPPORTED_ENTITY',
      ['M1', 'M3'],
      ['ao_check_audience_and_pls', 'ao_eval_map_and_push'],
    ),
    PROXY_SCORE_DISABLED: defineEntry(
      'PROXY_SCORE_DISABLED',
      ['M1'],
      ['ao_check_audience_and_pls'],
    ),
    E0_NOT_APPROVED: defineEntry('E0_NOT_APPROVED', ['M5'], ['ao_issue_content_workorder']),
    Q4_INTERCEPT_REQUIRED: defineEntry(
      'Q4_INTERCEPT_REQUIRED',
      ['M3'],
      ['ao_eval_map_and_push'],
    ),
    DISCOUNT_BELOW_70: defineEntry(
      'DISCOUNT_BELOW_70',
      ['M3', 'M5'],
      ['ao_eval_map_and_push', 'ao_issue_content_workorder'],
    ),
    CLUSTERING_GATE_UNMET: defineEntry(
      'CLUSTERING_GATE_UNMET',
      ['M6'],
      ['ao_review_e1_and_export_proposal'],
    ),
    INSUFFICIENT_UV_SAMPLE: defineEntry(
      'INSUFFICIENT_UV_SAMPLE',
      ['M7'],
      ['ao_audit_channel_transfer_and_eval'],
    ),
  });

export interface FailClosedError {
  readonly code: FailClosedCode;
  readonly message: string;
  readonly recovery_action: RecoveryAction;
}

const FAIL_CLOSED_CODE_SET: ReadonlySet<string> = new Set<string>(FAIL_CLOSED_ERROR_CODES);

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return String(value);
}

export function isFailClosedCode(value: unknown): value is FailClosedCode {
  return typeof value === 'string' && FAIL_CLOSED_CODE_SET.has(value);
}

export function assertFailClosedCode(value: unknown): FailClosedCode {
  if (!isFailClosedCode(value)) {
    throw new Error(
      `未知的 Fail-Closed 错误码：${describeValue(value)}；允许值：${FAIL_CLOSED_ERROR_CODES.join(', ')}`,
    );
  }
  return value;
}

export function createFailClosedError(code: FailClosedCode, message: string): FailClosedError {
  const validCode = assertFailClosedCode(code);
  if (typeof message !== 'string' || message.trim() === '') {
    throw new Error('Fail-Closed error.message 必须是非空字符串');
  }
  return Object.freeze({
    code: validCode,
    message,
    recovery_action: RECOVERY_ACTIONS[validCode],
  });
}