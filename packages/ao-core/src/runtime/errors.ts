/** AO Runtime Store 的统一错误码（路径、仓储、事务与生命周期）。 */
export type RuntimeStoreErrorCode =
  | 'AO_RUNTIME_DB_PATH_MISSING'
  | 'AO_RUNTIME_DB_PATH_BLANK'
  | 'AO_RUNTIME_DB_PATH_RELATIVE'
  | 'AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY'
  | 'AO_RUNTIME_DB_PATH_UNRESOLVABLE'
  | 'AO_RUNTIME_DB_DIR_UNWRITABLE'
  | 'AO_RUNTIME_DB_OPEN_FAILED'
  | 'AO_RUNTIME_OPTION_INVALID'
  | 'AO_RUNTIME_DB_BUSY'
  | 'AO_RUNTIME_TABLE_UNKNOWN'
  | 'AO_RUNTIME_RECORD_INVALID'
  | 'AO_RUNTIME_TRACEABILITY_INVALID'
  | 'AO_RUNTIME_PRIMARY_KEY_MISMATCH'
  | 'AO_RUNTIME_RECORD_EXISTS'
  | 'AO_RUNTIME_RECORD_NOT_FOUND'
  | 'AO_RUNTIME_TRANSACTION_NESTED'
  | 'AO_RUNTIME_TRANSACTION_ASYNC'
  | 'AO_RUNTIME_TRANSACTION_ACTIVE'
  | 'AO_RUNTIME_TRANSACTION_CLOSED'
  | 'AO_RUNTIME_EVENT_INVALID'
  | 'AO_RUNTIME_LISTENER_INVALID'
  | 'AO_RUNTIME_STORE_CLOSED';

export interface RuntimeStoreErrorOptions {
  readonly cause?: unknown;
}

/** 带机器可读 code 的运行时存储错误；不同失败语义用不同 code 区分。 */
export class RuntimeStoreError extends Error {
  readonly code: RuntimeStoreErrorCode;

  constructor(code: RuntimeStoreErrorCode, message: string, options: RuntimeStoreErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'RuntimeStoreError';
    this.code = code;
  }
}