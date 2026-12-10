export type M7KernelErrorCode =
  | 'M7_INPUT_INVALID'
  | 'M7_STORE_REQUIRED'
  | 'M7_EXTERNAL_MODEL_REQUIRED'
  | 'M7_EXTERNAL_MODEL_UNAVAILABLE'
  | 'M7_EXTERNAL_RESPONSE_INVALID'
  | 'M7_PRODUCT_NOT_PRE_LAUNCH'
  | 'M7_PRODUCT_PRE_LAUNCH'
  | 'M7_LEDGER_NOT_FOUND'
  | 'M7_LEDGER_PRODUCT_MISMATCH'
  | 'M7_LEDGER_PATH_MISMATCH'
  | 'M7_LEDGER_ALREADY_DECIDED'
  | 'M7_DECIDER_REQUIRED'
  | 'M7_PREDICTION_HISTORY_MISSING';

export interface M7KernelErrorOptions {
  readonly cause?: unknown;
}

export class M7KernelError extends Error {
  readonly code: M7KernelErrorCode;

  constructor(code: M7KernelErrorCode, message: string, options?: M7KernelErrorOptions) {
    super(message, options);
    this.name = 'M7KernelError';
    this.code = code;
  }
}
