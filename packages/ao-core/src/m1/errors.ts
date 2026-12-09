export type M1KernelErrorCode = 'M1_INPUT_INVALID' | 'M1_STORE_REQUIRED';

export class M1KernelError extends Error {
  readonly code: M1KernelErrorCode;

  constructor(code: M1KernelErrorCode, message: string) {
    super(message);
    this.name = 'M1KernelError';
    this.code = code;
  }
}
