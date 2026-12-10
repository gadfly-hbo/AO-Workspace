import { describe, expect, it } from 'vitest';
import { MOCK_07 } from '../fixtures/mock-07.js';
import { computeDeviationMetrics, M7KernelError } from './index.js';
import type { M7PortraitNumericVector, M7PortraitVector } from './index.js';

const DIMENSION_KEYS = [
  'age_le30',
  'age_31_40',
  'age_ge41',
  'female_ratio',
  's_p3_score',
  's_s1_score',
  's_fric_score',
] as const;
const VECTOR_KEYS = [...DIMENSION_KEYS, 'top_l_genes'] as const;

function numeric(overrides: Partial<M7PortraitNumericVector> = {}): M7PortraitNumericVector {
  return {
    age_le30: 0.3,
    age_31_40: 0.45,
    age_ge41: 0.25,
    female_ratio: 0.75,
    s_p3_score: 60,
    s_s1_score: 50,
    s_fric_score: 40,
    ...overrides,
  };
}

function vector(
  overrides: Partial<M7PortraitNumericVector> = {},
  genes: readonly string[] = ['L1-合成通勤', 'L2-合成轻暖', 'L3-合成新品'],
): M7PortraitVector {
  return { ...numeric(overrides), top_l_genes: [...genes] };
}

const ZERO: Partial<M7PortraitNumericVector> = {
  age_le30: 0,
  age_31_40: 0,
  age_ge41: 0,
  female_ratio: 0,
  s_p3_score: 0,
  s_s1_score: 0,
  s_fric_score: 0,
};

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

function expectInvalidInput(fn: () => unknown): void {
  const caught = capture(fn);
  expect(caught).toBeInstanceOf(M7KernelError);
  expect(caught).toMatchObject({ name: 'M7KernelError', code: 'M7_INPUT_INVALID' });
}

describe('M7 双轨偏差手算对照（AO-M7-13 / R19 / §6.9）', () => {
  it('MOCK-07 ③：原始单位的 MAE_dim = 1，TopK_Overlap = 2 / 3，逐维误差按固定键序取 4 位小数', () => {
    const eligible = MOCK_07.data.eligible_uv_product;
    const metrics = computeDeviationMetrics(
      eligible.pred_portrait_snapshot.vector,
      eligible.obs_portrait_snapshot.vector,
    );
    expect(Object.keys(metrics)).toEqual(['dimension_mae', 'mae_dim', 'topk_overlap']);
    expect(metrics.mae_dim).toBe(MOCK_07.expected.mae_dim);
    expect(metrics.mae_dim).toBe(1);
    expect(metrics.topk_overlap).toBeCloseTo(MOCK_07.expected.topk_overlap, 12);
    expect(Object.keys(metrics.dimension_mae)).toEqual([...DIMENSION_KEYS]);
    expect(metrics.dimension_mae).toEqual({
      age_le30: 0.03,
      age_31_40: 0.02,
      age_ge41: 0.01,
      female_ratio: 0.04,
      s_p3_score: 3.7,
      s_s1_score: 3,
      s_fric_score: 0.2,
    });
  });

  it('MAE_dim 用未取整的逐维差值求和：若改用取整后的逐维值会得到 0.0001', () => {
    const metrics = computeDeviationMetrics(
      vector(ZERO),
      vector({
        ...ZERO,
        age_le30: 0.000099,
        age_31_40: 0.000099,
        age_ge41: 0.000099,
        female_ratio: 0.000052,
      }),
    );
    // 取整后的逐维值是 4 个 0.0001：4 / 7 × 10⁴ = 0.571 → 会得到 0.0001；
    // 未取整的和是 0.000349：0.000349 / 7 × 10⁴ = 0.4986 → 必须得到 0。
    expect(metrics.dimension_mae).toEqual({ ...numeric(ZERO), age_le30: 0.0001, age_31_40: 0.0001, age_ge41: 0.0001, female_ratio: 0.0001 });
    expect(metrics.mae_dim).toBe(0);
  });

  it('评分维的小数差值取 4 位小数，TopK_Overlap 不取整', () => {
    const metrics = computeDeviationMetrics(
      vector({ s_p3_score: 69.7, s_s1_score: 58, s_fric_score: 47 }, ['L1-甲', 'L2-乙', 'L3-丙', 'L4-丁']),
      vector({ s_p3_score: 66.1234, s_s1_score: 55, s_fric_score: 47 }, ['L1-甲', 'L2-乙', 'L4-丁', 'L3-丙']),
    );
    expect(metrics.dimension_mae.s_p3_score).toBe(3.5766);
    // 预测 Top3 = {甲, 乙, 丙}，观察 Top3 = {甲, 乙, 丁}：丁在预测里排第 4、丙在观察里排第 4，交集只有 2。
    expect(metrics.topk_overlap).toBe(2 / 3);
  });

  it('TopK_Overlap 的 0 / 3、1 / 3、3 / 3 与排名顺序无关性', () => {
    const base = ['L1-甲', 'L2-乙', 'L3-丙'];
    expect(computeDeviationMetrics(vector({}, base), vector({}, ['L4-丁', 'L5-戊', 'L6-己'])).topk_overlap).toBe(0);
    expect(computeDeviationMetrics(vector({}, base), vector({}, ['L1-甲', 'L5-戊', 'L6-己'])).topk_overlap).toBe(1 / 3);
    expect(computeDeviationMetrics(vector({}, base), vector({}, ['L3-丙', 'L1-甲', 'L2-乙'])).topk_overlap).toBe(1);
  });

  it('完全相同的画像：逐维误差全为 0、MAE_dim 为 0；零向量不触发零向量守卫', () => {
    const zeroA = vector(ZERO);
    const metrics = computeDeviationMetrics(zeroA, structuredClone(zeroA));
    expect(metrics.mae_dim).toBe(0);
    expect(Object.values(metrics.dimension_mae).every((value) => value === 0)).toBe(true);
    expect(metrics.topk_overlap).toBe(1);
  });
});

describe('M7 偏差指标入参校验与不可变（AO-M7-15）', () => {
  it('向量键序固定为 7 个数值维加 top_l_genes', () => {
    expect(Object.keys(vector())).toEqual([...VECTOR_KEYS]);
  });

  it.each([
    ['缺少数值维', (value: M7PortraitVector) => ({ ...value, s_fric_score: undefined })],
    ['数值维越界', (value: M7PortraitVector) => ({ ...value, female_ratio: 1.01 })],
    ['数值维非有限数', (value: M7PortraitVector) => ({ ...value, s_p3_score: Number.NaN })],
    ['基因不足 3 个', (value: M7PortraitVector) => ({ ...value, top_l_genes: ['L1-甲', 'L2-乙'] })],
    ['基因重复', (value: M7PortraitVector) => ({ ...value, top_l_genes: ['L1-甲', 'L1-甲', 'L3-丙'] })],
    ['基因含空白', (value: M7PortraitVector) => ({ ...value, top_l_genes: ['L1-甲', ' ', 'L3-丙'] })],
    ['向量出现键集以外的键', (value: M7PortraitVector) => ({ ...value, extra: 1 })],
  ] as const)('预测或观察画像%s时抛 M7_INPUT_INVALID', (_name, transform) => {
    const valid = vector();
    const broken = transform(valid) as unknown as M7PortraitVector;
    expectInvalidInput(() => computeDeviationMetrics(broken, valid));
    expectInvalidInput(() => computeDeviationMetrics(valid, broken));
  });

  it('非对象或 null 向量抛 M7_INPUT_INVALID', () => {
    for (const broken of [null, undefined, 42, [], 'x'] as unknown[]) {
      expectInvalidInput(() => computeDeviationMetrics(broken as M7PortraitVector, vector()));
      expectInvalidInput(() => computeDeviationMetrics(vector(), broken as M7PortraitVector));
    }
  });

  it('返回对象与嵌套结构冻结，入参不被改写', () => {
    const pred = vector();
    const obs = vector({ s_s1_score: 51 });
    const before = JSON.stringify([pred, obs]);
    const metrics = computeDeviationMetrics(pred, obs);
    expect(Object.isFrozen(metrics)).toBe(true);
    expect(Object.isFrozen(metrics.dimension_mae)).toBe(true);
    expect(JSON.stringify([pred, obs])).toBe(before);
  });
});
