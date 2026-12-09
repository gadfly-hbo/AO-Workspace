import { describe, expect, it } from 'vitest';
import { MOCK_07 } from './mock-07.js';

/** PRD 第 4 章 m7.audit.min_buyer_uv / m7.transfer.match_score_thresholds。 */
const MIN_BUYER_UV = 2000;
const SOURCE_SCORE_MAX = 45;
const TARGET_SCORE_MIN = 70;
const MATCH_DELTA_MIN = 20;

interface PortraitVector {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly s_p3_score: number;
  readonly s_s1_score: number;
  readonly s_fric_score: number;
}

/** PRD 第 3.7 节（行 682）公式：MAE_dim = 1/D Σ|v_pred,d − v_obs,d|，D = 7 个数值维。 */
function maeDim(pred: PortraitVector, obs: PortraitVector): number {
  const dims: ReadonlyArray<keyof PortraitVector> = [
    'age_le30',
    'age_31_40',
    'age_ge41',
    'female_ratio',
    's_p3_score',
    's_s1_score',
    's_fric_score',
  ];
  const sum = dims.reduce((acc, dim) => acc + Math.abs(pred[dim] - obs[dim]), 0);
  return sum / dims.length;
}

/** PRD 第 3.7 节（行 682）公式：TopK_Overlap = |Top3(L_pred) ∩ Top3(L_obs)| / 3。 */
function topkOverlap(predGenes: readonly string[], obsGenes: readonly string[]): number {
  const obsTop3 = new Set(obsGenes.slice(0, 3));
  const hits = predGenes.slice(0, 3).filter((gene) => obsTop3.has(gene)).length;
  return hits / 3;
}

describe('MOCK-07 · M7 UV 门禁与双轨隔离（PRD §5.7）', () => {
  it('① 上架前新品走路径 A：feature_scope=pre_launch_only，外部模型版本含 SYN', () => {
    const { pre_launch_product: product } = MOCK_07.data;
    expect(product.lifecycle_stage).toBe('pre_launch');
    expect(MOCK_07.expected.pre_launch_verdict.feature_scope).toBe('pre_launch_only');
    expect(product.external_model_version).toContain('SYN');
    expect(MOCK_07.expected.pre_launch_verdict.external_model_version).toBe(
      product.external_model_version,
    );
    const vector = product.predicted_pls_vector;
    for (const dim of [
      'age_le30',
      'age_31_40',
      'age_ge41',
      'female_ratio',
      's_p3_score',
      's_s1_score',
      's_fric_score',
    ] as const) {
      expect(typeof vector[dim], dim).toBe('number');
    }
    expect(vector.top_l_genes.length).toBeGreaterThanOrEqual(3);
    expect(product.candidate_entities.length).toBeGreaterThanOrEqual(2);
    expect(product.candidate_entities.length).toBeLessThanOrEqual(3);
    expect(MOCK_07.expected.pre_launch_verdict.recommendation_count).toBe(
      product.candidate_entities.length,
    );
    for (const entity of product.candidate_entities) {
      expect(Object.keys(entity)).toEqual(['entity_id', 'entity_name', 'portrait_vector']);
      expect(entity.entity_id).toContain('-SYN-');
      expect(entity.entity_name).toContain('合成');
      expect(JSON.stringify(entity)).not.toMatch(
        /match_score|priority_tier|suggested_initial_alloc_ratio/,
      );
    }
  });

  it('② UV=1420 < 2000 → INSUFFICIENT_UV_SAMPLE，且数据中没有任何匹配分或调拨建议字段', () => {
    const product = MOCK_07.data.insufficient_uv_product;
    expect(product.distinct_buyer_uv).toBe(1420);
    expect(product.distinct_buyer_uv).toBeLessThan(MIN_BUYER_UV);
    expect(MOCK_07.expected.insufficient_uv_verdict.error_code).toBe('INSUFFICIENT_UV_SAMPLE');
    expect(MOCK_07.expected.insufficient_uv_verdict.sample_gate).toBe(MIN_BUYER_UV);
    expect(MOCK_07.expected.insufficient_uv_verdict.match_scores).toBeNull();
    expect(MOCK_07.expected.insufficient_uv_verdict.transfer_suggestions).toBeNull();

    const keys = Object.keys(product as unknown as Record<string, unknown>);
    expect(keys.filter((key) => /match|transfer/i.test(key))).toEqual([]);
    expect(JSON.stringify(product)).not.toMatch(/match_score|transfer_suggestions|ledger_id/);
  });

  it('③ UV=2650 达标，验证调拨对与不成立对照（不钉分货件数，R13）', () => {
    const product = MOCK_07.data.eligible_uv_product;
    expect(product.buyer_uv).toBe(2650);
    expect(product.buyer_uv).toBeGreaterThanOrEqual(MIN_BUYER_UV);

    const suggestion = MOCK_07.expected.transfer_suggestion;
    expect(Object.keys(suggestion)).toEqual([
      'ledger_id',
      'product_id',
      'source_shop_id',
      'source_match_score',
      'source_stock_qty',
      'target_shop_id',
      'target_match_score',
      'match_delta',
      'decision_status',
    ]);
    expect(JSON.stringify(suggestion)).not.toContain('suggested_transfer_qty');
    expect(suggestion.source_match_score).toBeLessThan(SOURCE_SCORE_MAX);
    expect(suggestion.target_match_score).toBeGreaterThanOrEqual(TARGET_SCORE_MIN);
    expect(suggestion.match_delta).toBeGreaterThanOrEqual(MATCH_DELTA_MIN);
    expect(suggestion.match_delta).toBeCloseTo(
      Math.abs(suggestion.target_match_score - suggestion.source_match_score),
      10,
    );
    expect(suggestion.decision_status).toBe('pending');

    const control = MOCK_07.expected.control_pair;
    expect(control.match_delta).toBeCloseTo(
      Math.abs(control.target_match_score - control.source_match_score),
      10,
    );
    const controlQualifies =
      control.source_match_score < SOURCE_SCORE_MAX &&
      control.target_match_score >= TARGET_SCORE_MIN &&
      control.match_delta >= MATCH_DELTA_MIN;
    expect(controlQualifies).toBe(false);
    expect(control.match_delta).toBeLessThan(MATCH_DELTA_MIN);
  });

  it('分店库存快照字段与 dda_get_store_stock_snapshot 输出结构一致', () => {
    const snapshot = MOCK_07.data.eligible_uv_product.store_stock_snapshot;
    expect(snapshot.product_id).toBe(MOCK_07.data.eligible_uv_product.product_id);
    expect(snapshot.snapshot_date).toBe('2026-12-07');
    const shopIds = snapshot.store_stocks.map((stock) => stock.shop_id);
    expect(new Set(shopIds).size).toBe(shopIds.length);
    for (const stock of snapshot.store_stocks) {
      expect(stock.shop_id).toContain('-SYN-');
      expect(stock.shop_name).toContain('合成');
      expect(Number.isInteger(stock.available_stock_qty)).toBe(true);
      expect(stock.in_stock_sizes).toBeLessThanOrEqual(stock.total_sizes);
    }
    expect(shopIds).toContain(MOCK_07.expected.transfer_suggestion.source_shop_id);
    expect(shopIds).toContain(MOCK_07.expected.transfer_suggestion.target_shop_id);
    expect(shopIds).toContain(MOCK_07.expected.control_pair.source_shop_id);
    expect(shopIds).toContain(MOCK_07.expected.control_pair.target_shop_id);
  });

  it('双轨偏差：pred 与 obs 为独立键且按 PRD 682 行公式复算 MAE 与 TopK=2/3', () => {
    const product = MOCK_07.data.eligible_uv_product;
    const pred = product.pred_portrait_snapshot;
    const obs = product.obs_portrait_snapshot;
    expect(pred).not.toBe(obs);
    expect(pred.snapshot_id).not.toBe(obs.snapshot_id);
    expect(pred.source).toBe('external_model_prediction');
    expect(obs.source).toBe('dda_observed_portrait');
    expect(Object.keys(product)).toEqual(
      expect.arrayContaining(['pred_portrait_snapshot', 'obs_portrait_snapshot']),
    );

    const recomputedMae = maeDim(pred.vector, obs.vector);
    expect(recomputedMae).toBeCloseTo(MOCK_07.expected.mae_dim, 10);
    expect(MOCK_07.expected.mae_dim).toBeCloseTo(1.0, 10);

    const recomputedTopk = topkOverlap(pred.vector.top_l_genes, obs.vector.top_l_genes);
    expect(recomputedTopk).toBeCloseTo(MOCK_07.expected.topk_overlap, 10);
    expect(MOCK_07.expected.topk_overlap).toBeCloseTo(2 / 3, 10);
  });
});