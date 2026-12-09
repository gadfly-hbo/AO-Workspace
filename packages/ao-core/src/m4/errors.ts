export type M4KernelErrorCode = 'M4_INPUT_INVALID' | 'M4_STORE_REQUIRED';

export class M4KernelError extends Error {
  readonly code: M4KernelErrorCode;

  constructor(code: M4KernelErrorCode, message: string) {
    super(message);
    this.name = 'M4KernelError';
    this.code = code;
  }
}
