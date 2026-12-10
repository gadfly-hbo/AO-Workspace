import { describe, expect, it } from 'vitest';
import { createSyntheticRuntimeBundleSource } from './bundles.js';

/**
 * 期望值按 `packages/ao-core/src/fixtures/mock-01.ts`…`mock-07.ts` 的输入侧数值
 * 在测试内独立重写（不导入夹具、不读取实现对象引用），并映射到 A2 的规范合成 ID。
 */
const source = createSyntheticRuntimeBundleSource();

function quadrantOf(mScore: number, aScore: number): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const mHigh = mScore >= 60;
  const aHigh = aScore >= 60;
  if (mHigh && aHigh) return 'Q1';
  if (mHigh) return 'Q2';
  if (aHigh) return 'Q3';
  return 'Q4';
}

describe('合成运行态输入束（spec §6.2：按规范合成 ID 键控的 MOCK 对齐数据）', () => {
  it('M1：三家全画像店铺 + 单平台抖音账号键控可查，缺失画像实体返回 null', () => {
    const km = source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' });
    expect(km).not.toBeNull();
    expect(km?.entity_type).toBe('shop');
    expect(km?.portraits_by_platform.tmall?.age_le30).toBe(0.2);
    expect(km?.portraits_by_platform.tmall?.female_ratio).toBe(0.72);
    expect(km?.portraits_by_platform.douyin?.ios_ratio).toBe(0.42);
    expect(km?.portraits_by_platform.jd?.top1_province).toBe('云南');
    expect(km?.portraits_by_platform.jd?.top_tags).toEqual(['未婚', '品质先锋', '高净值']);

    const account = source.getM1Bundle({
      entity_type: 'channel_account',
      entity_id: 'ACC-SYN-DY-003',
    });
    expect(account?.portraits_by_platform.douyin?.female_ratio).toBe(0.81);
    expect(account?.portraits_by_platform.tmall).toBeUndefined();

    // SHOP-SYN-SZ-05 只有库存、无画像事实：不得编造空画像伪装受支持。
    expect(source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-SZ-05' })).toBeNull();
    // entity_type 与 entity_id 必须同时命中。
    expect(
      source.getM1Bundle({ entity_type: 'channel_account', entity_id: 'SHOP-SYN-KM-01' }),
    ).toBeNull();
    expect(source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN' })).toBeNull();
  });

  it('M1：KM / CD 带 MOCK-01 黄金 PLS 特征包（full / degraded 才能产出融合分）', () => {
    const km = source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' });
    const pack = km?.pls?.sensitive;
    expect(pack?.features?.jd?.p3).toEqual({
      very_high: 0.1,
      high: 0.2,
      mid: 0.4,
      low: 0.3,
      house_tgi: 160,
    });
    expect(pack?.features?.tmall?.p3?.l3).toBe(0.3);
    expect(pack?.features?.douyin?.p3?.annual_spend_over_1000).toBe(0.4);
    expect(pack?.genes?.some((gene) => gene.label === '未婚' && gene.category === 'static')).toBe(
      true,
    );
    const cd = source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-CD-02' });
    expect(cd?.pls?.sensitive?.genes?.some((gene) => gene.label === '性价比')).toBe(true);
  });

  it('M2：001 / 002 商品卡逐字段对齐 MOCK-02（含 cost_multiplier: null 缺口）', () => {
    const one = source.getM2Bundle('PROD-SYN-26Q4-001');
    expect(one?.product).toMatchObject({
      product_id: 'PROD-SYN-26Q4-001',
      skc_id: 'SKC-SYN-26Q4-001-BLK',
      lifecycle_stage: 'icebreak',
      tag_price: 899,
      product_season: '26Q4',
      batch_code: 'BATCH-SYN-26Q4-001',
      is_continuation: true,
      pattern_code: 'PTN-SYN-25Q4-017',
    });
    expect(one?.product.review_stats).toEqual({
      days_since_launch: 6,
      valid_review_count: 12,
      valid_positive_count: 11,
      defect_return_rate: 0.04,
    });
    expect(one?.product.ops_snapshot.cost_multiplier).toBeNull();
    expect(one?.product.ops_snapshot.size_completeness_rate).toBe(0.72);
    expect(one?.product.source_gaps).toContain('cost_multiplier_missing');

    const two = source.getM2Bundle('PROD-SYN-26Q4-002');
    expect(two?.product.lifecycle_stage).toBe('scale');
    expect(two?.product.tag_price).toBe(1099);
    expect(two?.product.is_continuation).toBe(false);
    expect(two?.product.pattern_code).toBeNull();
    expect(two?.product.review_stats.valid_review_count).toBe(38);
    expect(source.getM2Bundle('PROD-SYN-26Q4-999')).toBeNull();
  });

  it('M3：五个用例的 audience / motivation 为 MOCK-03 黄金值（非即时计算）', () => {
    const case01 = source.getM3Bundle({
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-011',
    });
    expect(case01?.product.tag_price).toBe(899);
    expect(case01?.product.lifecycle_stage).toBe('icebreak');
    expect(case01?.product.ops_snapshot.size_completeness_rate).toBe(0.45);
    expect(case01?.audience).toEqual({
      gate_status: 'full',
      allow_enter_m3: true,
      cross_platform_scores: { s_p3: 50, s_s2_friction: 70 },
    });
    expect(case01?.motivation).toEqual({
      f_match: { L1: 60, L2: 60, L3: 60, P2: 60 },
      selling_point_match: 80,
    });

    const case02 = source.getM3Bundle({
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-012',
    });
    expect(case02?.product.lifecycle_stage).toBe('pre_launch');
    expect(case02?.motivation).toEqual({ f_match: { L1: 70, L2: 70, L3: 70, P2: 70 } });

    const case03 = source.getM3Bundle({
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-013',
    });
    expect(case03?.audience.cross_platform_scores).toEqual({ s_p3: 100, s_s2_friction: 50 });
    expect(case03?.motivation).toEqual({ f_match: { L1: 40, L2: 40, L3: 40, P2: 40 } });

    const case04 = source.getM3Bundle({
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-014',
    });
    expect(case04?.motivation).toEqual({
      f_match: { L1: 45, L2: 45, L3: 45, P2: 45 },
      selling_point_match: 45,
      e1_positive_match: 45,
    });

    const case05 = source.getM3Bundle({
      entity_id: 'SHOP-SYN-GZ-04',
      product_id: 'PROD-SYN-26Q4-011',
    });
    expect(case05?.audience).toEqual({
      gate_status: 'unsupported',
      allow_enter_m3: false,
      cross_platform_scores: null,
    });

    expect(
      source.getM3Bundle({ entity_id: 'SHOP-SYN-KM-01', product_id: 'PROD-SYN-26Q4-014' })?.product
        .tag_price,
    ).toBe(1299);
    expect(
      source.getM3Bundle({ entity_id: 'SHOP-SYN-KM-01', product_id: 'PROD-SYN-26Q4-099' }),
    ).toBeNull();
    expect(
      source.getM3Bundle({ entity_id: 'ACC-SYN-DY-003', product_id: 'PROD-SYN-26Q4-011' }),
    ).toBeNull();
  });

  it('M4：24 款候选池逐项对齐 MOCK-04（象限映射、主推、预上市、初始货盘）', () => {
    const bundle = source.getM4Bundle('SHOP-SYN-KM-01');
    expect(bundle?.candidates).toHaveLength(24);
    expect(bundle?.candidates.map((candidate) => candidate.product_id)).toContain(
      'PROD-SYN-26Q4-101',
    );
    const hero = bundle?.candidates.find((candidate) => candidate.product_id === 'PROD-SYN-26Q4-101');
    expect(hero).toMatchObject({
      product_name: '合成·轻暖三防极简短款羽绒服',
      tag_price: 899,
      lifecycle_stage: 'icebreak',
      is_hero: true,
      size_completeness_rate: 0.47,
      valid_review_count: 46,
      e0_approved: true,
    });
    expect(quadrantOf(hero?.map_scores.m_score ?? 0, hero?.map_scores.a_score ?? 0)).toBe('Q1');

    const preLaunch = bundle?.candidates.find(
      (candidate) => candidate.product_id === 'PROD-SYN-26Q4-122',
    );
    expect(preLaunch?.lifecycle_stage).toBe('pre_launch');
    expect(preLaunch?.e0_approved).toBe(false);
    expect(quadrantOf(preLaunch?.map_scores.m_score ?? 0, preLaunch?.map_scores.a_score ?? 0)).toBe(
      'Q3',
    );

    const q4 = bundle?.candidates.find((candidate) => candidate.product_id === 'PROD-SYN-26Q4-123');
    expect(quadrantOf(q4?.map_scores.m_score ?? 0, q4?.map_scores.a_score ?? 0)).toBe('Q4');
    expect(q4?.valid_review_count).toBe(19);

    expect(bundle?.selected_product_ids).toHaveLength(16);
    expect(bundle?.selected_product_ids).toContain('PROD-SYN-26Q4-123');
    expect(bundle?.selected_product_ids).toContain('PROD-SYN-26Q4-124');
    expect(source.getM4Bundle('SHOP-SYN-UNKNOWN')).toBeNull();
  });

  it('M5：商品卡 + 首个黄金 PLS 人群（抖音直播、摩擦 48）', () => {
    const bundle = source.getM5Bundle('PROD-SYN-26Q4-001');
    expect(bundle?.product.product_id).toBe('PROD-SYN-26Q4-001');
    expect(bundle?.pls_code).toBe(
      'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
    );
    expect(bundle?.pls_s2_friction).toBe(48);
    expect(source.getM5Bundle('PROD-SYN-26Q4-303')).toBeNull();
  });

  it('M6：三款 MOCK-06 商品（10 天/25 条、20 天/16 条、25 天/45 条）与评价词计数', () => {
    const locked = source.getM6Bundle('PROD-SYN-26Q4-201');
    expect(locked?.product).toMatchObject({
      product_id: 'PROD-SYN-26Q4-201',
      days_since_launch: 10,
      prior_m_score: 62,
      prior_quadrant: 'Q2',
      review_stats: { valid_review_count: 25, valid_positive_count: 19, defect_return_rate: 0.12 },
      ops_snapshot: {
        sell_through_rate: 0.31,
        avg_discount: 0.82,
        gross_margin_rate: 0.48,
        weeks_of_supply: 3.6,
      },
    });
    expect(locked?.v1_selling_points.length).toBeGreaterThan(0);
    expect(locked?.e1_positive_terms).toEqual(['合成·上身轻', '合成·颜色干净']);
    expect(locked?.e1_negative_terms).toEqual(['合成·袖长偏长']);
    expect(locked?.review_ref_counts).toEqual({
      '合成·上身轻': 1,
      '合成·颜色干净': 2,
      '合成·袖长偏长': 3,
    });

    const unlocked = source.getM6Bundle('PROD-SYN-26Q4-203');
    expect(unlocked?.product.days_since_launch).toBe(25);
    expect(unlocked?.product.review_stats.valid_review_count).toBe(45);
    expect(unlocked?.product.prior_quadrant).toBe('Q1');
    expect(unlocked?.product.ops_snapshot.sell_through_rate).toBe(0.28);
    expect(unlocked?.e1_positive_terms).toHaveLength(3);
    expect(Object.keys(unlocked?.review_ref_counts ?? {})).toHaveLength(4);

    expect(source.getM6Bundle('PROD-SYN-26Q4-999')).toBeNull();
  });

  it('M7A：预上市新品 301 + 三候选实体画像向量（MOCK-07 ①），未见组合返回 null', () => {
    const bundle = source.getM7PredictBundle({
      product_ids: ['PROD-SYN-26Q4-301'],
      candidate_entity_ids: ['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05'],
    });
    expect(bundle?.products).toHaveLength(1);
    expect(bundle?.products[0]).toMatchObject({
      product_id: 'PROD-SYN-26Q4-301',
      lifecycle_stage: 'pre_launch',
      tag_price: 999,
      product_season: '26Q4',
    });
    expect(bundle?.candidate_entities.map((entity) => entity.entity_id)).toEqual([
      'SHOP-SYN-KM-01',
      'SHOP-SYN-CD-02',
      'SHOP-SYN-SZ-05',
    ]);
    expect(bundle?.candidate_entities[0]?.portrait_vector).toEqual({
      age_le30: 0.3,
      age_31_40: 0.44,
      age_ge41: 0.26,
      female_ratio: 0.74,
      s_p3_score: 68,
      s_s1_score: 61,
      s_fric_score: 52,
    });

    // 子集按请求顺序返回；未知商品 / 未知实体一律 null。
    const subset = source.getM7PredictBundle({
      product_ids: ['PROD-SYN-26Q4-301'],
      candidate_entity_ids: ['SHOP-SYN-SZ-05', 'SHOP-SYN-KM-01'],
    });
    expect(subset?.candidate_entities.map((entity) => entity.entity_id)).toEqual([
      'SHOP-SYN-SZ-05',
      'SHOP-SYN-KM-01',
    ]);
    expect(
      source.getM7PredictBundle({
        product_ids: ['PROD-SYN-26Q4-303'],
        candidate_entity_ids: ['SHOP-SYN-KM-01'],
      }),
    ).toBeNull();
    expect(
      source.getM7PredictBundle({
        product_ids: ['PROD-SYN-26Q4-301'],
        candidate_entity_ids: ['SHOP-SYN-GZ-04'],
      }),
    ).toBeNull();
  });

  it('M7B：303（UV 2650，门店匹配 + 四店库存 + 观察画像）与 302（UV 1420）', () => {
    const eligible = source.getM7AuditBundle('PROD-SYN-26Q4-303');
    expect(eligible?.distinct_buyer_uv).toBe(2650);
    expect(eligible?.lifecycle_stage).toBe('scale');
    expect(eligible?.stores).toEqual([
      { shop_id: 'SHOP-SYN-KM-01', match_score: 38, available_stock_qty: 96 },
      { shop_id: 'SHOP-SYN-CD-02', match_score: 76, available_stock_qty: 12 },
      { shop_id: 'SHOP-SYN-GZ-04', match_score: 54, available_stock_qty: 40 },
      { shop_id: 'SHOP-SYN-SZ-05', match_score: 66, available_stock_qty: 25 },
    ]);
    expect(eligible?.observed_portrait?.snapshot_id).toBe('SNAP-SYN-OBS-2612-0001');
    expect(eligible?.observed_portrait?.captured_at).toBe('2026-12-07T02:00:00.000Z');
    expect(eligible?.observed_portrait?.vector.s_p3_score).toBe(69.7);
    expect(eligible?.observed_portrait?.vector.top_l_genes).toEqual([
      'L1-通勤极简',
      'L2-轻户外',
      'L3-品质先锋',
    ]);

    const insufficient = source.getM7AuditBundle('PROD-SYN-26Q4-302');
    expect(insufficient?.distinct_buyer_uv).toBe(1420);
    expect(insufficient?.stores).toBeUndefined();
    expect(insufficient?.observed_portrait).toBeUndefined();

    expect(source.getM7AuditBundle('PROD-SYN-26Q4-999')).toBeNull();
  });

  it('所有输入束深冻结，调用方无法改写（含嵌套数组与画像对象）', () => {
    const km = source.getM1Bundle({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' });
    expect(Object.isFrozen(km)).toBe(true);
    expect(Object.isFrozen(km?.portraits_by_platform)).toBe(true);
    expect(Object.isFrozen(km?.portraits_by_platform.tmall)).toBe(true);
    expect(Object.isFrozen(km?.portraits_by_platform.tmall?.top_tags)).toBe(true);

    const m4 = source.getM4Bundle('SHOP-SYN-KM-01');
    expect(Object.isFrozen(m4)).toBe(true);
    expect(Object.isFrozen(m4?.candidates)).toBe(true);
    expect(Object.isFrozen(m4?.candidates[0])).toBe(true);

    const m7a = source.getM7PredictBundle({
      product_ids: ['PROD-SYN-26Q4-301'],
      candidate_entity_ids: ['SHOP-SYN-KM-01'],
    });
    expect(Object.isFrozen(m7a)).toBe(true);
    expect(Object.isFrozen(m7a?.candidate_entities[0]?.portrait_vector)).toBe(true);

    expect(Object.isFrozen(source)).toBe(true);
  });
});