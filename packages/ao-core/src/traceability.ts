import { AO_CODE_VERSION, AO_RULE_VERSION } from './version.js';
import type { C02IsolatedPreviewBinding, DailyRecallBinding, SyntheticRecallBinding } from './recall/types.js';

/** 规格书 §2.2 / PRD §1.5 的 5 项强制溯源键（顺序固定在前）。 */
export const TRACEABILITY_MANDATORY_KEYS = Object.freeze([
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
] as const);

/** 完整溯源元包的 7 个键：5 项强制键在前，追加 AO 代码版本与执行时间戳（R1）。 */
export const TRACEABILITY_KEYS = Object.freeze([
  ...TRACEABILITY_MANDATORY_KEYS,
  'ao_code_version',
  'executed_at',
] as const);

export type TraceabilityKey = (typeof TRACEABILITY_KEYS)[number];

export interface TraceabilityInput {
  /** 上游 DDA 契约版本，无默认值（R11）。 */
  dda_contract_version: string;
  /** DDA 受控快照批次 ID，无默认值（R11）。 */
  dda_snapshot_id: string;
  /** 上游 DOA 本体契约版本，无默认值（R11）。 */
  doa_contract_version: string;
  /** AO 规则集版本，缺省取 `AO_RULE_VERSION`。 */
  ao_rule_version?: string;
  /** 外部模型版本；缺省或 `null` 时显式记 "N/A"（R11）。 */
  external_model_version?: string | null;
  synthetic_test_binding?: SyntheticRecallBinding;
  daily_binding?: DailyRecallBinding;
  c02_preview_binding?: C02IsolatedPreviewBinding;
}

export interface Traceability {
  readonly dda_contract_version: string;
  readonly dda_snapshot_id: string;
  readonly doa_contract_version: string;
  readonly ao_rule_version: string;
  readonly external_model_version: string;
  readonly ao_code_version: string;
  readonly executed_at: string;
  readonly synthetic_test_binding?: SyntheticRecallBinding;
  readonly daily_binding?: DailyRecallBinding;
  readonly c02_preview_binding?: C02IsolatedPreviewBinding;
}

const NO_EXTERNAL_MODEL = 'N/A';

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return String(value);
}

function requireNonBlankString(value: unknown, key: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`traceability.${key} 必须是非空字符串，实际收到 ${describeValue(value)}`);
  }
  return value;
}

/**
 * 构造不可变溯源元包。
 *
 * 上游三项（DDA 契约版本、快照标识、DOA 契约版本）没有默认值，缺失 / 空白 / 非字符串即抛错；
 * `executed_at` 来自注入时钟，测试可固定时间以获得可重放结果。
 */
export function createTraceability(
  input: TraceabilityInput,
  deps: { readonly now?: () => Date } = {},
): Traceability {
  if (input === null || typeof input !== 'object') {
    throw new Error(`traceability input 必须是对象，实际收到 ${describeValue(input)}`);
  }

  const dda_contract_version = requireNonBlankString(
    input.dda_contract_version,
    'dda_contract_version',
  );
  const dda_snapshot_id = requireNonBlankString(input.dda_snapshot_id, 'dda_snapshot_id');
  const doa_contract_version = requireNonBlankString(
    input.doa_contract_version,
    'doa_contract_version',
  );
  const ao_rule_version =
    input.ao_rule_version === undefined
      ? AO_RULE_VERSION
      : requireNonBlankString(input.ao_rule_version, 'ao_rule_version');
  const external_model_version =
    input.external_model_version === undefined || input.external_model_version === null
      ? NO_EXTERNAL_MODEL
      : requireNonBlankString(input.external_model_version, 'external_model_version');

  const now = deps.now ?? ((): Date => new Date());
  const executedAt = now();
  if (!(executedAt instanceof Date) || Number.isNaN(executedAt.getTime())) {
    throw new Error('traceability.executed_at 的时钟必须返回有效 Date');
  }

  return Object.freeze({
    dda_contract_version,
    dda_snapshot_id,
    doa_contract_version,
    ao_rule_version,
    external_model_version,
    ao_code_version: AO_CODE_VERSION,
    executed_at: executedAt.toISOString(),
    ...(input.synthetic_test_binding === undefined
      ? {}
      : { synthetic_test_binding: input.synthetic_test_binding }),
    ...(input.daily_binding === undefined ? {} : { daily_binding: input.daily_binding }),
    ...(input.c02_preview_binding === undefined
      ? {}
      : { c02_preview_binding: input.c02_preview_binding }),
  });
}