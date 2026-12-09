import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import type { M2EvidenceTrack, M2LifecycleStage, M2ProductCard } from '../m2/index.js';
import * as m5Entry from './index.js';
import { M5KernelError, M5_RULES } from './index.js';
import type {
  M5EvidenceTrack,
  M5Input,
  M5KernelErrorCode,
  M5Manifest,
} from './index.js';

type Extends<Left, Right> = Left extends Right ? true : false;
type Assert<Value extends true> = Value;

describe('M5 公开导出与跨模块类型（AO-CORE-07 / R39）', () => {
  it.each(['issueContentWorkorder', 'M5_RULES', 'M5KernelError'] as const)(
    '主入口与 M5 入口的 %s 引用相等',
    (name) => {
      expect(core[name]).toBe(m5Entry[name]);
    },
  );

  it('M5 复用 M2 商品卡、生命周期与证据轨类型', () => {
    const productCompatible: Assert<Extends<M5Input['product'], M2ProductCard>> = true;
    const lifecycleCompatible: Assert<
      Extends<M5Manifest['lifecycle_stage'], M2LifecycleStage>
    > = true;
    const evidenceCompatible: Assert<Extends<M5EvidenceTrack, M2EvidenceTrack>> = true;
    expect(productCompatible).toBe(true);
    expect(lifecycleCompatible).toBe(true);
    expect(evidenceCompatible).toBe(true);
  });

  it('主入口不导出夹具或 M5 内部校验 / 证据 / 短码辅助函数', () => {
    expect(Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key))).toEqual([]);
    expect('validateM5Input' in core).toBe(false);
    expect('resolveEffectiveE0Draft' in core).toBe(false);
    expect('nextWorkOrderCode' in core).toBe(false);
  });
});

describe('M5 冻结规则与模块错误（§6.7）', () => {
  it('M5_RULES 固定 5 渠道槽位序、高摩擦阈值、短码格式与月度序号边界', () => {
    expect(M5_RULES).toEqual({
      fabeSlotOrderByChannel: {
        douyin_short_video: ['B', 'E', 'F/A', 'P'],
        douyin_live: ['B', 'E', 'F/A', 'P'],
        tmall_jd_pdp: ['F', 'A', 'B', 'E'],
        private_domain_1v1: ['B', 'A', 'E', 'P'],
        offline_store: ['B', 'F/A', 'E', 'P'],
      },
      highFrictionThreshold: 60,
      highFrictionSlotOrder: ['E', 'F', 'A', 'B'],
      workOrderCodeFormat: 'CG-YYMM-NNNNN',
      workOrderSequenceDigits: 5,
      workOrderMonthlySequenceMax: 99999,
      discountComparisonTolerance: 1e-9,
    });
    expect(Object.isFrozen(M5_RULES)).toBe(true);
    expect(Object.isFrozen(M5_RULES.fabeSlotOrderByChannel)).toBe(true);
    expect(Object.isFrozen(M5_RULES.highFrictionSlotOrder)).toBe(true);
    for (const order of Object.values(M5_RULES.fabeSlotOrderByChannel)) {
      expect(Object.isFrozen(order)).toBe(true);
    }
  });

  it.each([
    'WO_INPUT_INVALID',
    'WO_STORE_REQUIRED',
    'WO_PRODUCT_CARD_INVALID',
    'WO_EVIDENCE_UNAVAILABLE',
    'WO_E1_TERMS_REQUIRED',
    'WO_FABRICATION_BLOCKED',
    'WO_SEQUENCE_EXHAUSTED',
    'WO_MARGIN_FLOOR_UNAVAILABLE',
  ] as const)('M5KernelError 保留模块名与错误码 %s', (code: M5KernelErrorCode) => {
    const error = new M5KernelError(code, '合成错误');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('M5KernelError');
    expect(error.code).toBe(code);
    expect(error.message).toBe('合成错误');
  });
});
