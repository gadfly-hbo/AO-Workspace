import type { Traceability } from '../traceability.js';

/** 7 个合成黄金夹具编号（PRD §5.7）。 */
export const FIXTURE_IDS = Object.freeze([
  'MOCK-01',
  'MOCK-02',
  'MOCK-03',
  'MOCK-04',
  'MOCK-05',
  'MOCK-06',
  'MOCK-07',
] as const);

export type FixtureId = (typeof FIXTURE_IDS)[number];

export type FixtureModule = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7';

/** 夹具编号到主覆盖模块的固定映射（校验器据此拒绝错配）。 */
export const FIXTURE_MODULE_BY_ID: Readonly<Record<FixtureId, FixtureModule>> = Object.freeze({
  'MOCK-01': 'M1',
  'MOCK-02': 'M2',
  'MOCK-03': 'M3',
  'MOCK-04': 'M4',
  'MOCK-05': 'M5',
  'MOCK-06': 'M6',
  'MOCK-07': 'M7',
} as const);

/**
 * 合成黄金夹具的通用形态。
 *
 * - `synthetic: true` 为字面量类型，校验器据此拒绝缺少合成标记的对象；
 * - `expected` 只承载内核必须复现的结论标签，不含任何计算实现；
 * - 夹具模块顶层不调用时钟 / 随机数，所有时间戳为字面量（确定性）。
 */
export interface SyntheticFixture<
  Id extends FixtureId = FixtureId,
  Data = unknown,
  Expected = unknown,
> {
  readonly id: Id;
  readonly synthetic: true;
  readonly module: FixtureModule;
  readonly description: string;
  readonly traceability: Traceability;
  readonly data: Data;
  readonly expected: Expected;
}