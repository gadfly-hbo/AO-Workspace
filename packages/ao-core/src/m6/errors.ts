export type M6KernelErrorCode =
  | 'M6_INPUT_INVALID'
  | 'M6_STORE_REQUIRED'
  | 'M6_REVIEWER_REQUIRED'
  | 'M6_TERM_NOT_ADOPTABLE'
  | 'M6_PROPOSAL_EMPTY';

export class M6KernelError extends Error {
  readonly code: M6KernelErrorCode;

  constructor(code: M6KernelErrorCode, message: string) {
    super(message);
    this.name = 'M6KernelError';
    this.code = code;
  }
}
