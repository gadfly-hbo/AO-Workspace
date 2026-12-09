import { describe, expect, it } from 'vitest';
import { MOCK_03 } from './mock-03.js';

function quadrantOf(mScore: number, aScore: number): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  // PRD 第 4 章 m3.map.quadrant_cutoffs：M >= 60, A >= 60
  const mHigh = mScore >= 60;
  const aHigh = aScore >= 60;
  if (mHigh && aHigh) return 'Q1';
  if (mHigh && !aHigh) return 'Q2';
  if (!mHigh && aHigh) return 'Q3';
  return 'Q4';
}

describe('MOCK-03 · M3 双向 + 软拦截 + 防泄漏（PRD §5.7）', () => {
  const productsOf = () => MOCK_03.data.products;
  const casesOf = () => MOCK_03.data.cases;

  it('恰 4 款合成商品覆盖 Q1–Q4，含 1 款未上市新品与 1 款齐码 0.45', () => {
    const products = productsOf();
    expect(products).toHaveLength(4);
    const quadrants = new Set(MOCK_03.expected.cases.map((entry) => entry.quadrant));
    expect(quadrants).toEqual(new Set(['Q1', 'Q2', 'Q3', 'Q4']));
    expect(products.filter((product) => product.lifecycle_stage === 'pre_launch')).toHaveLength(1);
    expect(
      products.filter((product) => product.size_completeness_rate === 0.45),
    ).toHaveLength(1);
    expect(products.filter((product) => product.quadrant === 'Q4')).toHaveLength(1);
  });

  it('每条 expected.quadrant 与 (m_score, a_score) 按 60 分界一致', () => {
    const cases = casesOf();
    for (const entry of MOCK_03.expected.cases) {
      const source = cases.find((row) => row.case_id === entry.case_id);
      expect(source, entry.case_id).toBeDefined();
      if (!source) continue;
      expect(quadrantOf(source.map_scores.m_score, source.map_scores.a_score), entry.case_id).toBe(
        entry.quadrant,
      );
    }
  });

  it('未上市新品只传 F：feature_scope_used = pre_launch_f_only', () => {
    const cases = casesOf();
    const preLaunchCase = cases.find((entry) => entry.lifecycle_stage === 'pre_launch');
    expect(preLaunchCase).toBeDefined();
    const expected = MOCK_03.expected.cases.find(
      (entry) => entry.case_id === preLaunchCase?.case_id,
    );
    expect(expected?.feature_scope_used).toBe('pre_launch_f_only');
    for (const entry of MOCK_03.expected.cases) {
      const source = cases.find((row) => row.case_id === entry.case_id);
      const scope = source?.lifecycle_stage === 'pre_launch'
        ? 'pre_launch_f_only'
        : 'post_launch_full';
      expect(entry.feature_scope_used, entry.case_id).toBe(scope);
    }
  });

  it('新品券后 0.65 折 → DISCOUNT_BELOW_70，不推送', () => {
    const preLaunchCase = casesOf().find((entry) => entry.lifecycle_stage === 'pre_launch');
    expect(preLaunchCase?.proposed_discount).toBe(0.65);
    const expected = MOCK_03.expected.cases.find(
      (entry) => entry.case_id === preLaunchCase?.case_id,
    );
    expect(expected?.error_code).toBe('DISCOUNT_BELOW_70');
    expect(expected?.pushed).toBe(false);
    expect(expected?.discount_floor_applied).toBe(0.7);
  });

  it('Q4 无放行原因推送 → Q4_INTERCEPT_REQUIRED', () => {
    const q4Case = casesOf().find((entry) => entry.q4_push_without_reason === true);
    expect(q4Case).toBeDefined();
    expect(q4Case?.push_target).toBe('M5');
    expect(q4Case?.q4_override_reason).toBeNull();
    const expected = MOCK_03.expected.cases.find((entry) => entry.case_id === q4Case?.case_id);
    expect(expected?.quadrant).toBe('Q4');
    expect(expected?.error_code).toBe('Q4_INTERCEPT_REQUIRED');
    expect(expected?.pushed).toBe(false);
  });

  it('Q1 齐码率 0.45 → size_warning 且正常推送', () => {
    const q1Case = casesOf().find((entry) => entry.size_completeness_rate === 0.45);
    expect(q1Case).toBeDefined();
    expect(q1Case?.lifecycle_stage).not.toBe('pre_launch');
    const expected = MOCK_03.expected.cases.find((entry) => entry.case_id === q1Case?.case_id);
    // PRD 第 4 章 m4.assortment.size_completeness_min：0.45 < 0.60 触发断码预警
    expect(expected?.size_warning).toBe(true);
    expect(expected?.quadrant).toBe('Q1');
    expect(expected?.pushed).toBe(true);
    expect(expected?.error_code).toBeNull();
  });

  it('unsupported 实体评估 → UNSUPPORTED_ENTITY', () => {
    const blocked = MOCK_03.expected.cases.find(
      (entry) => entry.error_code === 'UNSUPPORTED_ENTITY',
    );
    expect(blocked).toBeDefined();
    const source = casesOf().find((entry) => entry.case_id === blocked?.case_id);
    expect(source?.entity_id).toBe('SHOP-SYN-GZ-04');
    expect(source?.product_id).toBe('PROD-SYN-26Q4-011');
    expect(blocked?.pushed).toBe(false);
  });

  it('正常用例（Q1/Q3）均推送成功', () => {
    const normalCases = MOCK_03.expected.cases.filter((entry) => entry.error_code === null);
    expect(normalCases.length).toBeGreaterThanOrEqual(2);
    expect(normalCases.every((entry) => entry.pushed)).toBe(true);
    expect(new Set(normalCases.map((entry) => entry.quadrant))).toEqual(new Set(['Q1', 'Q3']));
  });

  it('用例实体引用 MOCK-01 的过检实体，商品引用本夹具候选款', () => {
    const products = productsOf();
    for (const entry of casesOf()) {
      expect(['SHOP-SYN-KM-01', 'SHOP-SYN-GZ-04']).toContain(entry.entity_id);
      expect(products.some((product) => product.product_id === entry.product_id)).toBe(true);
    }
  });
});