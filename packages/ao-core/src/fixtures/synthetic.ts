import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';

/** 合成数据命名约定：业务实体 ID 必含该段，显示名称必含「合成」。 */
export const SYNTHETIC_ID_MARK = '-SYN-';
export const SYNTHETIC_NAME_MARK = '合成';

/** 工单短码格式被 PRD 冻结为 `CG-YYMM-NNNNN`，无法包含 SYN 段，校验器对该字段单独放行。 */
export const WORK_ORDER_CODE_PATTERN = /^CG-\d{4}-\d{5}$/;

/** 夹具使用的固定时钟：所有合成溯源都以该时刻执行，保证可重放。 */
export const SYNTHETIC_NOW = '2026-12-07T08:00:00.000Z';

const SYNTHETIC_TRACEABILITY_BASE = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261207-01',
  doa_contract_version: '1.0.0',
  external_model_version: 'N/A',
} as const;

/** M7 路径 A 样例使用含 SYN 的合成外部模型版本。 */
export const SYNTHETIC_EXTERNAL_MODEL_VERSION = 'ao-external-portrait-SYN-v0.1.0';

const FIXED_CLOCK = { now: (): Date => new Date(SYNTHETIC_NOW) };

/** 合成溯源：复用分段 A 的 `createTraceability`，上游三项显式传入（R1 / R11）。 */
export const SYNTHETIC_TRACEABILITY: Traceability = createTraceability(
  SYNTHETIC_TRACEABILITY_BASE,
  FIXED_CLOCK,
);

/** M7 路径 A 的合成溯源（外部模型版本含 SYN）。 */
export const SYNTHETIC_M7_TRACEABILITY: Traceability = createTraceability(
  {
    ...SYNTHETIC_TRACEABILITY_BASE,
    external_model_version: SYNTHETIC_EXTERNAL_MODEL_VERSION,
  },
  FIXED_CLOCK,
);

export function isSyntheticId(value: unknown): boolean {
  return typeof value === 'string' && value.includes(SYNTHETIC_ID_MARK);
}

export function hasSyntheticName(value: unknown): boolean {
  return typeof value === 'string' && value.includes(SYNTHETIC_NAME_MARK);
}

export function isRatio(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/** 深冻结：数组与嵌套对象逐层冻结，保证夹具不可被改写。 */
export function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) {
    return value;
  }
  for (const item of Object.values(value)) {
    deepFreeze(item);
  }
  return Object.freeze(value);
}