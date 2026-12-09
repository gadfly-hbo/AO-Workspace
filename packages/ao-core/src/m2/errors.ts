export type M2KernelErrorCode =
  | 'E0_INPUT_INVALID'
  | 'E0_STORE_REQUIRED'
  | 'E0_PRODUCT_CARD_INVALID'
  | 'E0_PAYLOAD_INVALID'
  | 'E0_APPROVAL_NOT_FOUND'
  | 'E0_PRODUCT_MISMATCH'
  | 'E0_APPROVAL_STATE_INVALID'
  | 'E0_REVIEWER_REQUIRED'
  | 'E0_INPUT_F_CHANGED'
  | 'E0_FABRICATION_BLOCKED';

export class M2KernelError extends Error {
  readonly code: M2KernelErrorCode;

  constructor(code: M2KernelErrorCode, message: string) {
    super(message);
    this.name = 'M2KernelError';
    this.code = code;
  }
}
