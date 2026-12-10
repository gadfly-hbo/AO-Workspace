import { describe, expect, it } from 'vitest';
import { computePortraitMatchScore, M7KernelError } from './index.js';
import type { M7KernelErrorCode, M7PortraitNumericVector } from './index.js';

function vector(values: readonly number[]): M7PortraitNumericVector {
  return {
    age_le30: values[0]!,
    age_31_40: values[1]!,
    age_ge41: values[2]!,
    female_ratio: values[3]!,
    s_p3_score: values[4]! * 100,
    s_s1_score: values[5]! * 100,
    s_fric_score: values[6]! * 100,
  };
}

function expectCode(fn: () => number, code: M7KernelErrorCode): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(M7KernelError);
    expect(error).toMatchObject({ name: 'M7KernelError', code });
    return;
  }
  throw new Error(`期望抛出 ${code}`);
}

describe('M7 货渠匹配分手算对照（AO-M7-05 / §6.6）', () => {
  it('例 A：相同七维归一向量的匹配分为 100', () => {
    const value = vector([0.5, 0.3, 0.2, 0.6, 0.8, 0.4, 0.2]);
    expect(computePortraitMatchScore(value, value)).toBe(100);
  });

  it('例 B：正交单维向量的匹配分为 0', () => {
    expect(computePortraitMatchScore(
      vector([1, 0, 0, 0, 0, 0, 0]),
      vector([0, 0, 0, 1, 0, 0, 0]),
    )).toBe(0);
  });

  it('例 C：点积 0.25、模长乘积 0.5 的匹配分为 50', () => {
    expect(computePortraitMatchScore(
      vector([0.5, 0.5, 0, 0, 0, 0, 0]),
      vector([0.5, 0, 0.5, 0, 0, 0, 0]),
    )).toBe(50);
  });

  it('例 D：余弦 0.989949… 四舍五入后的匹配分为 99', () => {
    expect(computePortraitMatchScore(
      vector([0.5, 0.5, 0, 0, 0, 0, 0]),
      vector([0.6, 0.8, 0, 0, 0, 0, 0]),
    )).toBe(99);
  });

  it('评分维先除以 100，不让原始单位压倒占比维', () => {
    const predicted = vector([0, 0, 0, 0, 1, 0, 0]);
    const entity = vector([0, 0, 0, 0, 0.5, 0.5, 0]);
    expect(computePortraitMatchScore(predicted, entity)).toBe(71);
  });

  it('K29：混合占比维与三个评分维的手算例均为 50（F-11 / AO-M7-05）', () => {
    expect(computePortraitMatchScore(
      vector([1, 0, 0, 0, 1, 0, 0]),
      vector([0.7, 0, 0, 0, 0, 0.7, 0]),
    )).toBe(50);
    expect(computePortraitMatchScore(
      vector([1, 0, 0, 0, 0, 1, 0]),
      vector([0.7, 0, 0, 0, 0.7, 0, 0]),
    )).toBe(50);
    expect(computePortraitMatchScore(
      vector([1, 0, 0, 0, 0, 0, 1]),
      vector([0.7, 0, 0, 0, 0.7, 0, 0]),
    )).toBe(50);
  });
});

describe('M7 匹配分零向量与数值边界（AO-M7-05 / AO-M7-15）', () => {
  it('候选实体零向量抛 M7_INPUT_INVALID', () => {
    expectCode(
      () => computePortraitMatchScore(vector([1, 0, 0, 0, 0, 0, 0]), vector([0, 0, 0, 0, 0, 0, 0])),
      'M7_INPUT_INVALID',
    );
  });

  it('预测零向量抛 M7_EXTERNAL_RESPONSE_INVALID', () => {
    expectCode(
      () => computePortraitMatchScore(vector([0, 0, 0, 0, 0, 0, 0]), vector([1, 0, 0, 0, 0, 0, 0])),
      'M7_EXTERNAL_RESPONSE_INVALID',
    );
  });

  it.each([
    ['预测占比维越界', { ...vector([1, 0, 0, 0, 0, 0, 0]), age_le30: 1.01 }, vector([1, 0, 0, 0, 0, 0, 0]), 'M7_EXTERNAL_RESPONSE_INVALID'],
    ['候选评分维越界', vector([1, 0, 0, 0, 0, 0, 0]), { ...vector([1, 0, 0, 0, 0, 0, 0]), s_p3_score: 100.01 }, 'M7_INPUT_INVALID'],
    ['候选数值非有限数', vector([1, 0, 0, 0, 0, 0, 0]), { ...vector([1, 0, 0, 0, 0, 0, 0]), female_ratio: Number.NaN }, 'M7_INPUT_INVALID'],
  ] as const)('%s 按来源抛对应模块错误', (_name, predicted, entity, code) => {
    expectCode(() => computePortraitMatchScore(predicted, entity), code);
  });
});
