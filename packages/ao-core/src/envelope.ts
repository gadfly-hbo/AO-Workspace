import { RECOVERY_ACTIONS, assertFailClosedCode } from './fail-closed.js';
import type { FailClosedError } from './fail-closed.js';
import type { Traceability } from './traceability.js';

export interface AoSuccess<T> {
  readonly ok: true;
  readonly data: T;
  readonly error: null;
  readonly traceability: Traceability;
}

export interface AoFailure {
  readonly ok: false;
  /** 只承载诊断上下文；没有诊断上下文时严格为 `null`，绝不填充伪造分数或 `0`。 */
  readonly data: Readonly<Record<string, unknown>> | null;
  readonly error: FailClosedError;
  readonly traceability: Traceability;
}

export type AoEnvelope<T = unknown> = AoSuccess<T> | AoFailure;

function readTraceabilityField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`traceability.${key} 缺失或为空白`);
  }
  return value;
}

function toFrozenTraceability(value: unknown): Traceability {
  if (value === null || typeof value !== 'object') {
    throw new Error('traceability 必须是包含 7 个键的对象');
  }
  const record = value as Record<string, unknown>;
  const traceability: Traceability = {
    dda_contract_version: readTraceabilityField(record, 'dda_contract_version'),
    dda_snapshot_id: readTraceabilityField(record, 'dda_snapshot_id'),
    doa_contract_version: readTraceabilityField(record, 'doa_contract_version'),
    ao_rule_version: readTraceabilityField(record, 'ao_rule_version'),
    external_model_version: readTraceabilityField(record, 'external_model_version'),
    ao_code_version: readTraceabilityField(record, 'ao_code_version'),
    executed_at: readTraceabilityField(record, 'executed_at'),
  };
  return Object.freeze(traceability);
}

function toFrozenFailClosedError(value: unknown): FailClosedError {
  if (value === null || typeof value !== 'object') {
    throw new Error('error 必须是 FailClosedError 对象');
  }
  const record = value as Record<string, unknown>;
  const code = assertFailClosedCode(record.code);
  const message = record.message;
  if (typeof message !== 'string' || message.trim() === '') {
    throw new Error('error.message 必须是非空字符串');
  }
  const recoveryAction = RECOVERY_ACTIONS[code];
  if (record.recovery_action !== recoveryAction) {
    throw new Error(
      `error.recovery_action 与错误码 ${code} 的标准恢复动作不一致，必须为 ${recoveryAction}`,
    );
  }
  return Object.freeze({ code, message, recovery_action: recoveryAction });
}

function toDiagnostics(value: unknown): Readonly<Record<string, unknown>> | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('failureEnvelope 的 diagnostics 必须是普通对象或 null');
  }
  return value as Readonly<Record<string, unknown>>;
}

/** 成功信封：`ok=true`、`error=null`，顶层键顺序固定为 ok, data, error, traceability。 */
export function successEnvelope<T>(data: T, traceability: Traceability): AoSuccess<T> {
  const envelope: AoSuccess<T> = {
    ok: true,
    data,
    error: null,
    traceability: toFrozenTraceability(traceability),
  };
  return Object.freeze(envelope);
}

/** Fail-Closed 信封：`ok=false`，`data` 仅承载诊断上下文（无则为 `null`）。 */
export function failureEnvelope(
  error: FailClosedError,
  traceability: Traceability,
  diagnostics: Readonly<Record<string, unknown>> | null = null,
): AoFailure {
  const envelope: AoFailure = {
    ok: false,
    data: toDiagnostics(diagnostics),
    error: toFrozenFailClosedError(error),
    traceability: toFrozenTraceability(traceability),
  };
  return Object.freeze(envelope);
}