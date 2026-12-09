export type M5KernelErrorCode =
  | 'WO_INPUT_INVALID'
  | 'WO_STORE_REQUIRED'
  | 'WO_PRODUCT_CARD_INVALID'
  | 'WO_EVIDENCE_UNAVAILABLE'
  | 'WO_E1_TERMS_REQUIRED'
  | 'WO_FABRICATION_BLOCKED'
  | 'WO_SEQUENCE_EXHAUSTED'
  | 'WO_MARGIN_FLOOR_UNAVAILABLE';

export class M5KernelError extends Error {
  readonly code: M5KernelErrorCode;

  constructor(code: M5KernelErrorCode, message: string) {
    super(message);
    this.name = 'M5KernelError';
    this.code = code;
  }
}
