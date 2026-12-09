import { describe, expect, it } from 'vitest';
import { MOCK_02 } from '../fixtures/mock-02.js';
import { validateProductFabeCard } from './index.js';
import type { M2ProductCard, M2ProductCardViolation } from './index.js';

function validProduct(): M2ProductCard {
  return {
    product_id: 'PROD-SYN-M2-001',
    skc_id: 'SKC-SYN-M2-001',
    lifecycle_stage: 'pre_launch',
    tag_price: 399,
    product_season: '26Q4',
    batch_code: 'BATCH-SYN-M2-001',
    is_continuation: true,
    pattern_code: 'PTN-SYN-M2-001',
    objective_attrs: { fabric: '合成·高密面料', fill: '合成·90%白鸭绒' },
    review_stats: {
      days_since_launch: 0,
      valid_review_count: 12,
      valid_positive_count: 10,
      defect_return_rate: null,
    },
    ops_snapshot: {
      size_completeness_rate: 0.8,
      gross_margin_rate: 0.5,
      sell_through_rate: null,
      avg_discount: 0.9,
      cost_multiplier: null,
    },
  };
}

function invalidProduct(patch: Readonly<Record<string, unknown>>): M2ProductCard {
  return { ...validProduct(), ...patch } as M2ProductCard;
}

function violationOf(product: M2ProductCard, code: M2ProductCardViolation['code']) {
  const violation = validateProductFabeCard(product).violations.find(
    (candidate) => candidate.code === code,
  );
  if (violation === undefined) throw new Error(`期望商品卡违规码 ${code}`);
  return violation;
}

describe('M2 商品卡 FABE 结构校验（AO-M2-01）', () => {
  it.each(MOCK_02.data.products.map((product, index) => ({ product, index })))(
    'MOCK-02 第 $index 款商品结论逐项等于夹具预期',
    ({ product, index }) => {
      const expected = MOCK_02.expected.products[index];
      if (expected === undefined) throw new Error('夹具商品预期缺失');
      const structurallyCompatible: M2ProductCard = product;
      expect(validateProductFabeCard(structurallyCompatible)).toEqual({
        valid: true,
        violations: [],
        badge_stage: expected.badge_stage,
        evidence_track: expected.evidence_track,
        e1_ready: expected.badge_stage === 'V2_E1_READY',
        discount_floor_applied: expected.discount_floor_applied,
        cost_multiplier_source: expected.cost_multiplier_source,
      });
    },
  );

  it.each([
    {
      name: 'product_id 空白',
      patch: { product_id: '  ' },
      field: 'product_id',
      code: 'FABE_PRODUCT_ID_INVALID',
    },
    {
      name: 'skc_id 为空白字符串',
      patch: { skc_id: '  ' },
      field: 'skc_id',
      code: 'FABE_SKC_ID_INVALID',
    },
    {
      name: 'skc_id 为数字',
      patch: { skc_id: 123 },
      field: 'skc_id',
      code: 'FABE_SKC_ID_INVALID',
    },
    {
      name: 'lifecycle_stage 非法',
      patch: { lifecycle_stage: 'unknown' },
      field: 'lifecycle_stage',
      code: 'FABE_LIFECYCLE_INVALID',
    },
    {
      name: 'tag_price 为 0',
      patch: { tag_price: 0 },
      field: 'tag_price',
      code: 'FABE_TAG_PRICE_INVALID',
    },
    {
      name: 'tag_price 为负数',
      patch: { tag_price: -1 },
      field: 'tag_price',
      code: 'FABE_TAG_PRICE_INVALID',
    },
    {
      name: 'tag_price 为 NaN',
      patch: { tag_price: Number.NaN },
      field: 'tag_price',
      code: 'FABE_TAG_PRICE_INVALID',
    },
    {
      name: 'product_season 空白',
      patch: { product_season: ' ' },
      field: 'product_season',
      code: 'FABE_SEASON_INVALID',
    },
    {
      name: 'batch_code 空白',
      patch: { batch_code: '\t' },
      field: 'batch_code',
      code: 'FABE_BATCH_INVALID',
    },
    {
      name: 'is_continuation 非布尔',
      patch: { is_continuation: 'yes' },
      field: 'is_continuation',
      code: 'FABE_CONTINUATION_PATTERN_MISSING',
    },
    {
      name: '延续款缺 pattern_code',
      patch: { is_continuation: true, pattern_code: null },
      field: 'pattern_code',
      code: 'FABE_CONTINUATION_PATTERN_MISSING',
    },
    {
      name: 'objective_attrs 为空对象',
      patch: { objective_attrs: {} },
      field: 'objective_attrs',
      code: 'FABE_F_EMPTY',
    },
    {
      name: 'objective_attrs 值不是字符串',
      patch: { objective_attrs: { fabric: 123 } },
      field: 'objective_attrs.fabric',
      code: 'FABE_F_ATTR_INVALID',
    },
    {
      name: 'objective_attrs 键空白',
      patch: { objective_attrs: { ' ': '高密面料' } },
      field: 'objective_attrs',
      code: 'FABE_F_ATTR_INVALID',
    },
    {
      name: '评价数为负数',
      patch: {
        review_stats: { ...validProduct().review_stats, valid_review_count: -1 },
      },
      field: 'review_stats.valid_review_count',
      code: 'FABE_REVIEW_STATS_INVALID',
    },
    {
      name: '评价数为非整数',
      patch: {
        review_stats: { ...validProduct().review_stats, valid_review_count: 1.5 },
      },
      field: 'review_stats.valid_review_count',
      code: 'FABE_REVIEW_STATS_INVALID',
    },
    {
      name: '上市天数为非整数',
      patch: {
        review_stats: { ...validProduct().review_stats, days_since_launch: 1.5 },
      },
      field: 'review_stats.days_since_launch',
      code: 'FABE_REVIEW_STATS_INVALID',
    },
    {
      name: '好评数大于评价数',
      patch: {
        review_stats: {
          ...validProduct().review_stats,
          valid_review_count: 2,
          valid_positive_count: 3,
        },
      },
      field: 'review_stats.valid_positive_count',
      code: 'FABE_REVIEW_STATS_INVALID',
    },
    {
      name: 'ops_snapshot 比率大于 1',
      patch: {
        ops_snapshot: { ...validProduct().ops_snapshot, gross_margin_rate: 1.2 },
      },
      field: 'ops_snapshot.gross_margin_rate',
      code: 'FABE_OPS_SNAPSHOT_INVALID',
    },
    {
      name: 'R1-J：经营比率为负数',
      patch: {
        ops_snapshot: { ...validProduct().ops_snapshot, gross_margin_rate: -0.1 },
      },
      field: 'ops_snapshot.gross_margin_rate',
      code: 'FABE_OPS_SNAPSHOT_INVALID',
    },
    {
      name: 'cost_multiplier 为 0',
      patch: { ops_snapshot: { ...validProduct().ops_snapshot, cost_multiplier: 0 } },
      field: 'ops_snapshot.cost_multiplier',
      code: 'FABE_OPS_SNAPSHOT_INVALID',
    },
  ] as const)('$name 时返回对应违规码', ({ patch, field, code }) => {
    const result = validateProductFabeCard(invalidProduct(patch));
    expect(result.valid).toBe(false);
    expect(violationOf(invalidProduct(patch), code)).toMatchObject({ field, code });
    expect(violationOf(invalidProduct(patch), code).message).toMatch(/[\u3400-\u9fff]/);
  });

  it.each([
    { count: 29, badge: 'V1_E0_ONLY', track: 'E0', ready: false },
    { count: 30, badge: 'V2_E1_READY', track: 'E1', ready: true },
  ] as const)('有效评价数 $count 时证据轨判定为 $track', ({ count, badge, track, ready }) => {
    const result = validateProductFabeCard(
      invalidProduct({
        review_stats: {
          ...validProduct().review_stats,
          valid_review_count: count,
          valid_positive_count: 10,
        },
      }),
    );
    expect(result).toMatchObject({
      badge_stage: badge,
      evidence_track: track,
      e1_ready: ready,
    });
  });

  it('cost_multiplier 有值时不应用配置兜底折扣', () => {
    const result = validateProductFabeCard(
      invalidProduct({ ops_snapshot: { ...validProduct().ops_snapshot, cost_multiplier: 2.5 } }),
    );
    expect(result.discount_floor_applied).toBeNull();
    expect(result.cost_multiplier_source).toBe('dda_cost_multiplier');
  });

  it('多处违规按商品卡字段顺序完整列出', () => {
    const result = validateProductFabeCard(
      invalidProduct({
        product_id: ' ',
        skc_id: 7,
        lifecycle_stage: 'bad',
        tag_price: 0,
        product_season: ' ',
        batch_code: '',
        is_continuation: true,
        pattern_code: null,
        objective_attrs: {},
        review_stats: { days_since_launch: -1, valid_review_count: -1, valid_positive_count: 2 },
        ops_snapshot: { ...validProduct().ops_snapshot, cost_multiplier: 0 },
      }),
    );
    expect(result.violations.map((violation) => violation.field)).toEqual([
      'product_id',
      'skc_id',
      'lifecycle_stage',
      'tag_price',
      'product_season',
      'batch_code',
      'pattern_code',
      'objective_attrs',
      'review_stats.days_since_launch',
      'review_stats.valid_review_count',
      'review_stats.valid_positive_count',
      'ops_snapshot.cost_multiplier',
    ]);
  });
});
