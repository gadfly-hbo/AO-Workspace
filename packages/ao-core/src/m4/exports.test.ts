import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import type { M2LifecycleStage } from '../m2/index.js';
import type { M3EntityType } from '../m3/index.js';
import * as m4Entry from './index.js';
import { M4KernelError, M4_RULES } from './index.js';
import type {
  M4Candidate,
  M4EntityType,
  M4KernelErrorCode,
} from './index.js';

type Extends<Left, Right> = Left extends Right ? true : false;
type Assert<Value extends true> = Value;

describe('M4 公开导出与跨模块类型（AO-CORE-07 / R39）', () => {
  it.each(['optimizeAssortment', 'M4_RULES', 'M4KernelError'] as const)(
    '主入口与 M4 入口的 %s 引用相等',
    (name) => {
      expect(core[name]).toBe(m4Entry[name]);
    },
  );

  it('M4 复用 M3 实体类型与 M2 生命周期类型', () => {
    const entityCompatible: Assert<Extends<M3EntityType, M4EntityType>> = true;
    const lifecycleCompatible: Assert<
      Extends<M4Candidate['lifecycle_stage'], M2LifecycleStage>
    > = true;
    expect(entityCompatible).toBe(true);
    expect(lifecycleCompatible).toBe(true);
  });

  it('主入口不导出夹具或 M4 内部校验 / 体检辅助函数', () => {
    expect(Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key))).toEqual([]);
    expect('validateM4Input' in core).toBe(false);
    expect('computeM4Health' in core).toBe(false);
  });
});

describe('M4 冻结规则与模块错误（§6.7）', () => {
  it('M4_RULES 固定三灯阈值、Q2 分界、容差、K 上限、四场景基准与价格带边界', () => {
    expect(M4_RULES).toEqual({
      q4RatioMax: 0.05,
      zeroReviewRatioMax: 0.25,
      sizeCompletenessMin: 0.6,
      e1ReadyReviewCount: 30,
      comparisonTolerance: 1e-9,
      maxTargetSlots: 200,
      sceneBenchmarks: {
        store_normal: { Q1: 0.5, Q2: 0.3, Q3: 0.2, Q4_max: 0.05 },
        store_promo: { Q1: 0.4, Q2: 0.45, Q3: 0.15, Q4_max: 0.05 },
        live_normal: { Q1: 0.5, Q2: 0.3, Q3: 0.2, Q4_max: 0.05 },
        live_promo: { Q1: 0.4, Q2: 0.45, Q3: 0.15, Q4_max: 0.05 },
      },
      priceBandUpperBounds: [400, 700, 1000],
    });
    expect(Object.isFrozen(M4_RULES)).toBe(true);
    expect(Object.isFrozen(M4_RULES.sceneBenchmarks)).toBe(true);
    expect(Object.isFrozen(M4_RULES.priceBandUpperBounds)).toBe(true);
    for (const benchmark of Object.values(M4_RULES.sceneBenchmarks)) {
      expect(Object.isFrozen(benchmark)).toBe(true);
    }
  });

  it.each(['M4_INPUT_INVALID', 'M4_STORE_REQUIRED'] as const)(
    'M4KernelError 保留模块名与错误码 %s',
    (code: M4KernelErrorCode) => {
      const error = new M4KernelError(code, '合成错误');
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('M4KernelError');
      expect(error.code).toBe(code);
      expect(error.message).toBe('合成错误');
    },
  );
});
