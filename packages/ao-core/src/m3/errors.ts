export type M3KernelErrorCode =
  | 'M3_INPUT_INVALID'
  | 'M3_STORE_REQUIRED'
  | 'M3_PRODUCT_CARD_INVALID'
  | 'M3_ENTITY_PROXY'
  | 'M3_AUDIENCE_SCORES_UNAVAILABLE'
  | 'M3_SIZE_RATE_REQUIRED'
  | 'M3_MARGIN_FLOOR_UNAVAILABLE';

export class M3KernelError extends Error {
  readonly code: M3KernelErrorCode;

  constructor(code: M3KernelErrorCode, message: string) {
    super(message);
    this.name = 'M3KernelError';
    this.code = code;
  }
}
