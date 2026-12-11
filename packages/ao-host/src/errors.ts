/**
 * `@ao/host` 的可识别错误。
 *
 * 所有 Fail-Closed 路径都抛 `AoPiHostError`，`code` 为稳定机器码，`message` 不含密钥：
 * 构造时由调用方保证；Host 内部注入的 API key 从不出现在 message 中。
 */
export type AoPiHostErrorCode =
  | 'sdk_version_unsupported'
  | 'session_busy'
  | 'configuration_changed'
  | 'configuration_invalid'
  | 'closed'
  | 'not_open'
  | 'session_not_found'
  | 'invalid_server'
  | 'tool_not_allowed'
  | 'tool_context_unavailable'
  | 'skills_invalid'
  | 'open_timeout'
  | 'model_config_invalid'
  | 'model_unavailable'
  | 'runtime_store_invalid'
  | 'host_initialization_failed';

export interface AoPiHostErrorOptions {
  readonly cause?: unknown;
}

export class AoPiHostError extends Error {
  readonly code: AoPiHostErrorCode;

  constructor(code: AoPiHostErrorCode, message: string, options: AoPiHostErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AoPiHostError';
    this.code = code;
  }
}

export function isAoPiHostError(value: unknown): value is AoPiHostError {
  return value instanceof AoPiHostError;
}

/** 稳定错误码集合（供测试与前端映射；不随实现细节漂移）。 */
export const AO_PI_HOST_ERROR_CODES = Object.freeze([
  'sdk_version_unsupported',
  'session_busy',
  'configuration_changed',
  'configuration_invalid',
  'closed',
  'not_open',
  'session_not_found',
  'invalid_server',
  'tool_not_allowed',
  'tool_context_unavailable',
  'skills_invalid',
  'open_timeout',
  'model_config_invalid',
  'model_unavailable',
  'runtime_store_invalid',
  'host_initialization_failed',
] as const satisfies readonly AoPiHostErrorCode[]);