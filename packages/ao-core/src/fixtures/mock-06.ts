import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock06AnomalyTag = 'normal' | 'high_score_low_sale' | 'low_score_hit';
export type Mock06Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface Mock06Product {
  readonly product_id: string;
  readonly product_name: string;
  readonly days_since_launch: number;
  readonly prior_m_score: number;
  readonly prior_quadrant: Mock06Quadrant;
  readonly review_stats: {
    readonly valid_review_count: number;
    readonly valid_positive_count: number;
    readonly defect_return_rate: number;
  };
  readonly ops_snapshot: {
    readonly sell_through_rate: number;
    readonly avg_discount: number;
    readonly gross_margin_rate: number;
    readonly weeks_of_supply: number;
  };
  readonly positive_terms: readonly string[];
  readonly negative_terms: readonly string[];
}

export interface Mock06ExpectedCase {
  readonly product_id: string;
  readonly clustering_unlocked: boolean;
  readonly error_code: 'CLUSTERING_GATE_UNMET' | null;
  readonly gap_days: number;
  readonly gap_reviews: number;
  readonly anomaly_tag: Mock06AnomalyTag;
}

export interface Mock06Data {
  readonly products: readonly Mock06Product[];
}

export interface Mock06Expected {
  readonly scope: 'product_global_only';
  readonly cases: readonly Mock06ExpectedCase[];
}

/**
 * MOCK-06 · M6 聚类门禁与异常捞取（PRD §5.7）。
 *
 * 门禁取 PRD 第 4 章 `m6.e1.clustering_min_days = 14` 且 `m6.e1.clustering_min_reviews = 20`（AND）；
 * 异常捞取取 `m6.matrix.anomaly_sellthrough_cutoffs`：高分低销 < 0.35。
 * 评价词均为合成短语，不含真实买家内容。
 */
export const MOCK_06: SyntheticFixture<'MOCK-06', Mock06Data, Mock06Expected> =
  defineSyntheticFixture({
    id: 'MOCK-06',
    synthetic: true,
    module: 'M6',
    description: 'M6 聚类门禁与异常捞取：10 天/25 条与 20 天/16 条锁止，25 天/45 条解锁并捞取高分低销',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      products: [
        {
          product_id: 'PROD-SYN-26Q4-201',
          product_name: '合成·轻暖三防极简短款羽绒服',
          days_since_launch: 10,
          prior_m_score: 62,
          prior_quadrant: 'Q2',
          review_stats: {
            valid_review_count: 25,
            valid_positive_count: 19,
            defect_return_rate: 0.12,
          },
          ops_snapshot: {
            sell_through_rate: 0.31,
            avg_discount: 0.82,
            gross_margin_rate: 0.48,
            weeks_of_supply: 3.6,
          },
          positive_terms: ['合成·上身轻', '合成·颜色干净'],
          negative_terms: ['合成·袖长偏长'],
        },
        {
          product_id: 'PROD-SYN-26Q4-202',
          product_name: '合成·哑光燕麦白中长款羽绒服',
          days_since_launch: 20,
          prior_m_score: 44,
          prior_quadrant: 'Q3',
          review_stats: {
            valid_review_count: 16,
            valid_positive_count: 9,
            defect_return_rate: 0.18,
          },
          ops_snapshot: {
            sell_through_rate: 0.22,
            avg_discount: 0.7,
            gross_margin_rate: 0.41,
            weeks_of_supply: 5.2,
          },
          positive_terms: ['合成·版型挺括'],
          negative_terms: ['合成·偏小一码', '合成·肩宽显壮'],
        },
        {
          product_id: 'PROD-SYN-26Q4-203',
          product_name: '合成·雾蓝轻薄排骨羽绒服',
          days_since_launch: 25,
          prior_m_score: 71,
          prior_quadrant: 'Q1',
          review_stats: {
            valid_review_count: 45,
            valid_positive_count: 38,
            defect_return_rate: 0.07,
          },
          ops_snapshot: {
            sell_through_rate: 0.28,
            avg_discount: 0.86,
            gross_margin_rate: 0.53,
            weeks_of_supply: 2.4,
          },
          positive_terms: ['合成·抱娃不勾丝', '合成·机洗不起球', '合成·轻但不塌'],
          negative_terms: ['合成·拉链略涩'],
        },
      ],
    },
    expected: {
      scope: 'product_global_only',
      cases: [
        {
          product_id: 'PROD-SYN-26Q4-201',
          clustering_unlocked: false,
          error_code: 'CLUSTERING_GATE_UNMET',
          gap_days: 4,
          gap_reviews: 0,
          anomaly_tag: 'normal',
        },
        {
          product_id: 'PROD-SYN-26Q4-202',
          clustering_unlocked: false,
          error_code: 'CLUSTERING_GATE_UNMET',
          gap_days: 0,
          gap_reviews: 4,
          anomaly_tag: 'normal',
        },
        {
          product_id: 'PROD-SYN-26Q4-203',
          clustering_unlocked: true,
          error_code: null,
          gap_days: 0,
          gap_reviews: 0,
          anomaly_tag: 'high_score_low_sale',
        },
      ],
    },
  });