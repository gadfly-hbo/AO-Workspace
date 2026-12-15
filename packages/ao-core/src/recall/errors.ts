export const RECALL_FAIL_CLOSED_CODES = Object.freeze([
  'CAPABILITY_GAP_BLOCKED',
  'UPSTREAM_QUALITY_BLOCKED',
  'COVERAGE_INSUFFICIENT',
  'ANOMALY_UNCONFIRMED',
  'RECALL_APPROVAL_REQUIRED',
  'HOLDOUT_CONTACT_FORBIDDEN',
  'REVIEW_SNAPSHOT_NOT_READY',
  'PII_LEAK_BLOCKED',
] as const);

export type RecallFailClosedCode = (typeof RECALL_FAIL_CLOSED_CODES)[number];

export const RECALL_RECOVERY_ACTIONS = Object.freeze({
  CAPABILITY_GAP_BLOCKED: 'STOP_AND_DISCLOSE_CAPABILITY_GAPS',
  UPSTREAM_QUALITY_BLOCKED: 'STOP_AND_SHOW_SNAPSHOT_QUALITY',
  COVERAGE_INSUFFICIENT: 'PROMPT_ADJUST_START_MONTH_OR_MARK_PENDING',
  ANOMALY_UNCONFIRMED: 'STOP_AND_REQUIRE_HUMAN_ANOMALY_REVIEW',
  RECALL_APPROVAL_REQUIRED: 'STOP_AND_OPEN_DECISION_PAGE',
  HOLDOUT_CONTACT_FORBIDDEN: 'REJECT_HOLDOUT_CONTACT_OR_ALTERATION',
  REVIEW_SNAPSHOT_NOT_READY: 'WAIT_FOR_NEXT_MONTH_SNAPSHOT',
  PII_LEAK_BLOCKED: 'REJECT_AND_REDACT_PII',
} as const satisfies Readonly<Record<RecallFailClosedCode, string>>);

export type RecallKernelErrorCode =
  | RecallFailClosedCode
  | 'FIRST_ORDER_CONFLICT_BLOCKED'
  | 'NEGATIVE_RESIDUAL_BLOCKED'
  | 'GATE_TOKEN_INVALID'
  | 'APPROVAL_FINGERPRINT_MISMATCH'
  | 'EXPORT_PATH_INVALID'
  | 'RECALL_BATCH_REJECTED'
  | 'RECALL_REVIEW_LOCKED'
  | 'RECALL_METRIC_NOT_ALLOWED'
  | 'RECALL_INPUT_INVALID';

export class RecallKernelError extends Error {
  readonly code: RecallKernelErrorCode;
  readonly recovery_action: string;
  readonly diagnostics: Readonly<Record<string, unknown>> | null;

  constructor(
    code: RecallKernelErrorCode,
    message: string,
    options: {
      readonly diagnostics?: Readonly<Record<string, unknown>> | null;
      readonly cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'RecallKernelError';
    this.code = code;
    this.recovery_action =
      code in RECALL_RECOVERY_ACTIONS
        ? RECALL_RECOVERY_ACTIONS[code as RecallFailClosedCode]
        : `HANDLE_${code}`;
    this.diagnostics = options.diagnostics ?? null;
  }
}
