import { describe, expect, it } from 'vitest';
import { MOCK_06 } from './mock-06.js';

/** PRD 第 4 章 m6.e1.*：上架 ≥14 天 且 有效评价 ≥20 条（AND）。 */
const MIN_DAYS = 14;
const MIN_REVIEWS = 20;
/** PRD 第 4 章 m6.matrix.anomaly_sellthrough_cutoffs：高分低销 < 0.35。 */
const HIGH_SCORE_LOW_SALE_CUTOFF = 0.35;
const QUADRANT_M_CUTOFF = 60;

describe('MOCK-06 · M6 聚类门禁与异常捞取（PRD §5.7）', () => {
  const productsOf = () => MOCK_06.data.products;
  const expectedOf = (productId: string) => {
    const found = MOCK_06.expected.cases.find((entry) => entry.product_id === productId);
    if (!found) throw new Error(`缺少 ${productId} 的期望结论`);
    return found;
  };

  it('3 款的上市天数 / 评价数与 PRD 点名数字一致', () => {
    const products = productsOf();
    expect(products.map((product) => product.days_since_launch)).toEqual([10, 20, 25]);
    expect(products.map((product) => product.review_stats.valid_review_count)).toEqual([25, 16, 45]);
  });

  it('按 ≥14 天且 ≥20 条复核 clustering_unlocked 与期望一致', () => {
    for (const product of productsOf()) {
      const unlocked =
        product.days_since_launch >= MIN_DAYS &&
        product.review_stats.valid_review_count >= MIN_REVIEWS;
      const expected = expectedOf(product.product_id);
      expect(unlocked, product.product_id).toBe(expected.clustering_unlocked);
      if (unlocked) {
        expect(expected.error_code).toBeNull();
      } else {
        expect(expected.error_code).toBe('CLUSTERING_GATE_UNMET');
      }
    }
  });

  it('锁止款如实披露所差天数与条数（① 差 4 天 0 条；② 差 0 天 4 条）', () => {
    const products = productsOf();
    const first = products[0]!;
    const second = products[1]!;
    const firstGap = expectedOf(first.product_id);
    const secondGap = expectedOf(second.product_id);
    expect(firstGap.gap_days).toBe(Math.max(0, MIN_DAYS - first.days_since_launch));
    expect(firstGap.gap_reviews).toBe(
      Math.max(0, MIN_REVIEWS - first.review_stats.valid_review_count),
    );
    expect([firstGap.gap_days, firstGap.gap_reviews]).toEqual([4, 0]);
    expect(secondGap.gap_days).toBe(Math.max(0, MIN_DAYS - second.days_since_launch));
    expect(secondGap.gap_reviews).toBe(
      Math.max(0, MIN_REVIEWS - second.review_stats.valid_review_count),
    );
    expect([secondGap.gap_days, secondGap.gap_reviews]).toEqual([0, 4]);
  });

  it('③ 解锁且按「历史 M ≥60 且售罄率 <0.35」标记 high_score_low_sale', () => {
    const products = productsOf();
    const third = products[2]!;
    const expected = expectedOf(third.product_id);
    expect(expected.clustering_unlocked).toBe(true);
    expect(third.prior_m_score).toBeGreaterThanOrEqual(QUADRANT_M_CUTOFF);
    expect(['Q1', 'Q2']).toContain(third.prior_quadrant);
    expect(third.ops_snapshot.sell_through_rate).toBeLessThan(HIGH_SCORE_LOW_SALE_CUTOFF);
    expect(expected.anomaly_tag).toBe('high_score_low_sale');
    expect(expectedOf(products[0]!.product_id).anomaly_tag).toBe('normal');
    expect(expectedOf(products[1]!.product_id).anomaly_tag).toBe('normal');
  });

  it('expected 不钉无基线可推导的 new_positive_terms，买家高频词仅保留为输入', () => {
    for (const expected of MOCK_06.expected.cases) {
      expect(Object.keys(expected)).toEqual([
        'product_id',
        'clustering_unlocked',
        'error_code',
        'gap_days',
        'gap_reviews',
        'anomaly_tag',
      ]);
      expect(expected).not.toHaveProperty('new_positive_terms');
    }
    expect(JSON.stringify(MOCK_06.expected)).not.toContain('new_positive_terms');
    expect(MOCK_06.data.products.every((product) => product.positive_terms.length > 0)).toBe(true);
  });

  it('经营快照与评价字段覆盖 PRD 要求，且高频词为合成短语', () => {
    for (const product of productsOf()) {
      expect(product.product_name).toContain('合成');
      expect(product.review_stats.valid_positive_count).toBeLessThanOrEqual(
        product.review_stats.valid_review_count,
      );
      expect(product.review_stats.defect_return_rate).toBeGreaterThanOrEqual(0);
      expect(product.review_stats.defect_return_rate).toBeLessThanOrEqual(1);
      expect(product.ops_snapshot.sell_through_rate).toBeGreaterThanOrEqual(0);
      expect(product.ops_snapshot.sell_through_rate).toBeLessThanOrEqual(1);
      expect(product.ops_snapshot.avg_discount).toBeGreaterThan(0);
      expect(product.ops_snapshot.gross_margin_rate).toBeGreaterThanOrEqual(0);
      expect(product.ops_snapshot.gross_margin_rate).toBeLessThanOrEqual(1);
      expect(product.ops_snapshot.weeks_of_supply).toBeGreaterThanOrEqual(0);
      expect(product.positive_terms.length).toBeGreaterThan(0);
      expect(product.negative_terms.length).toBeGreaterThan(0);
    }
  });
});