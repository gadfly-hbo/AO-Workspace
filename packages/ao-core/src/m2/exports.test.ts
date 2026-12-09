import { describe, expect, it } from 'vitest';
import * as core from '../index.js';
import * as m2Entry from './index.js';

describe('M2 公开导出', () => {
  it.each([
    'validateProductFabeCard',
    'checkE0Fabrication',
    'draftAndApproveE0',
    'getE0Approval',
    'M2_RULES',
    'M2KernelError',
  ] as const)('主入口与 M2 入口的 %s 引用相等', (name) => {
    expect(core[name]).toBe(m2Entry[name]);
  });

  it('M2_RULES 冻结 E1 阈值与新品折扣兜底', () => {
    expect(m2Entry.M2_RULES).toEqual({
      e1ReadyMinReviewCount: 30,
      newProductDiscountFloor: 0.7,
    });
    expect(Object.isFrozen(m2Entry.M2_RULES)).toBe(true);
  });

  it('主入口仍不导出夹具、黄金样例或合成数据', () => {
    const leaking = Object.keys(core).filter((key) => /fixture|golden|mock|synthetic/i.test(key));
    expect(leaking).toEqual([]);
  });
});
