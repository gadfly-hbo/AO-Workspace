/**
 * 合成运行态输入束字面量（synthetic：全部为虚构实体与数值，不含任何真实业务数据）。
 *
 * 对齐来源（在 ao-mcp 内以 TS 字面量重新表达，不导入 ao-core 未导出的夹具）：
 * - M1：`MOCK-01` 四实体画像 + `MOCK-01` 黄金 PLS 特征包 / 基因（由 M1 内核测试同源口径转写）；
 * - M2 / M5：`MOCK-02` / `MOCK-05` 商品卡与人群；
 * - M3：`MOCK-03` 商品 / audience / motivation 黄金输入（f_match 等为夹具输入侧结论，非即时计算）；
 * - M4：`MOCK-04` 24 款候选池与初始货盘（象限以冻结分档值反推，与 #7 黄金测试同口径）；
 * - M6：`MOCK-06` 三款商品与评价词 / 计数；
 * - M7A：`MOCK-07` ① 预上市新品 301 与三候选实体画像向量；
 * - M7B：`MOCK-07` ②③ 302 / 303 的 UV、门店匹配与观察画像。
 *
 * 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块，spec §9 / D4）。
 */
import { deepFreeze } from '../schemas/upstream.js';
import type {
  M1RuntimeBundle,
  M2RuntimeBundle,
  M3RuntimeBundle,
  M4RuntimeBundle,
  M5RuntimeBundle,
  M6RuntimeBundle,
  M7AuditRuntimeBundle,
} from './bundles.js';
import type { M7CandidateEntity, M7PredictProduct } from '@ao/core';

/** 合成溯源默认值：DDA 快照批次与 DOA 本体契约版本（DDA 契约版本取自合成契约 1.0.1）。 */
export const SYNTHETIC_RUNTIME_TRACEABILITY_DEFAULTS = deepFreeze({
  dda_snapshot_id: 'SNAP-SYN-20261207-01',
  doa_contract_version: '1.0.0',
});

const GOLDEN_PLS_FEATURES = {
  jd: {
    p3: { very_high: 0.1, high: 0.2, mid: 0.4, low: 0.3, house_tgi: 160 },
    s1: { promo_extreme_or_high: 0.3, promo_mid: 0.2, coupon_modifier: 1.1 },
    s2: {
      review_extreme: 0.1,
      review_high: 0.2,
      review_mid: 0.3,
      impulse_ratio: 0.25,
      impulse_tgi: 160,
    },
  },
  tmall: {
    p3: { l1: 0.2, l2: 0.3, l3: 0.3, l4: 0.15, l5: 0.05 },
    s1: { discount_high: 0.4, discount_mid: 0.3 },
  },
  douyin: {
    p3: { high: 0.2, mid: 0.5, low: 0.3, annual_spend_over_1000: 0.4 },
  },
} as const;

/** M1 输入束：四实体画像与 KM / CD 的黄金 PLS 包（ACC 单平台 proxy、GZ 三平台冲突）。 */
export const M1_RUNTIME_BUNDLES: readonly M1RuntimeBundle[] = deepFreeze([
  {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-KM-01',
    portraits_by_platform: {
      tmall: {
        age_le30: 0.2,
        age_31_40: 0.45,
        age_ge41: 0.35,
        female_ratio: 0.72,
        ios_ratio: 0.38,
        top1_province: '云南',
        top1_province_ratio: 0.21,
        top_tags: ['通勤极简', '婚庆备货', '品质先锋'],
      },
      douyin: {
        age_le30: 0.22,
        age_31_40: 0.44,
        age_ge41: 0.34,
        female_ratio: 0.75,
        ios_ratio: 0.42,
        top1_province: '云南',
        top1_province_ratio: 0.23,
        top_tags: ['孕产', '轻户外', '国货新品'],
      },
      jd: {
        age_le30: 0.19,
        age_31_40: 0.46,
        age_ge41: 0.35,
        female_ratio: 0.7,
        ios_ratio: 0.4,
        top1_province: '云南',
        top1_province_ratio: 0.2,
        top_tags: ['未婚', '品质先锋', '高净值'],
      },
    },
    pls: {
      sensitive: {
        features: GOLDEN_PLS_FEATURES,
        genes: [
          { drawer: 'P2', platform: 'jd', label: '未婚', ratio: 0.31, tgi: 128, category: 'static' },
          {
            drawer: 'P2',
            platform: 'douyin',
            label: '孕产',
            ratio: 0.18,
            tgi: 165,
            category: 'transaction',
          },
          {
            drawer: 'L2',
            platform: 'tmall',
            label: '婚庆',
            ratio: 0.12,
            tgi: 142,
            category: 'transaction',
          },
          { drawer: 'L1', platform: 'tmall', label: '简约', ratio: 0.2, tgi: 140, category: 'static' },
          { drawer: 'L3', platform: 'jd', label: '国货', ratio: 0.2, tgi: 140, category: 'transaction' },
          { drawer: 'S1', platform: 'jd', label: '满减', ratio: 0.2, tgi: 140, category: 'static' },
          {
            drawer: 'S3',
            platform: 'douyin',
            label: '直播',
            ratio: 0.2,
            tgi: 140,
            category: 'transaction',
          },
        ],
      },
    },
  },
  {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-CD-02',
    portraits_by_platform: {
      tmall: {
        age_le30: 0.2,
        age_31_40: 0.42,
        age_ge41: 0.38,
        female_ratio: 0.68,
        ios_ratio: 0.48,
        top1_province: '四川',
        top1_province_ratio: 0.18,
        top_tags: ['通勤极简', '居家育儿'],
      },
      douyin: {
        age_le30: 0.18,
        age_31_40: 0.47,
        age_ge41: 0.35,
        female_ratio: 0.85,
        ios_ratio: 0.5,
        top1_province: '四川',
        top1_province_ratio: 0.16,
        top_tags: ['孕产', '轻户外'],
      },
      jd: {
        age_le30: 0.16,
        age_31_40: 0.44,
        age_ge41: 0.4,
        female_ratio: 0.78,
        ios_ratio: 0.6,
        top1_province: '四川',
        top1_province_ratio: 0.15,
        top_tags: ['未婚', '性价比'],
      },
    },
    pls: {
      sensitive: {
        features: GOLDEN_PLS_FEATURES,
        genes: [
          {
            drawer: 'S1',
            platform: 'jd',
            label: '性价比',
            ratio: 0.26,
            tgi: 133,
            category: 'static',
          },
          {
            drawer: 'L2',
            platform: 'douyin',
            label: '居家育儿',
            ratio: 0.22,
            tgi: 151,
            category: 'transaction',
          },
          { drawer: 'P2', platform: 'jd', label: '家庭', ratio: 0.2, tgi: 140, category: 'static' },
          { drawer: 'L1', platform: 'tmall', label: '简约', ratio: 0.2, tgi: 140, category: 'static' },
          { drawer: 'L3', platform: 'jd', label: '国货', ratio: 0.2, tgi: 140, category: 'transaction' },
          {
            drawer: 'S3',
            platform: 'douyin',
            label: '直播',
            ratio: 0.2,
            tgi: 140,
            category: 'transaction',
          },
        ],
      },
    },
  },
  {
    entity_type: 'shop',
    entity_id: 'SHOP-SYN-GZ-04',
    portraits_by_platform: {
      tmall: {
        age_le30: 0.55,
        age_31_40: 0.3,
        age_ge41: 0.15,
        female_ratio: 0.4,
        ios_ratio: 0.3,
        top1_province: '广东',
        top1_province_ratio: 0.25,
        top_tags: ['潮流实用', '大促囤货'],
      },
      douyin: {
        age_le30: 0.3,
        age_31_40: 0.35,
        age_ge41: 0.35,
        female_ratio: 0.8,
        ios_ratio: 0.32,
        top1_province: '浙江',
        top1_province_ratio: 0.22,
        top_tags: ['婚庆', '孕产'],
      },
      jd: {
        age_le30: 0.25,
        age_31_40: 0.4,
        age_ge41: 0.35,
        female_ratio: 0.6,
        ios_ratio: 0.31,
        top1_province: '江苏',
        top1_province_ratio: 0.2,
        top_tags: ['未婚', '数码尝鲜'],
      },
    },
    // 三平台冲突实体不产出 PLS 分；空包由内核如实标 PLS_FEATURES_MISSING，不编造特征。
    pls: {},
  },
  {
    entity_type: 'channel_account',
    entity_id: 'ACC-SYN-DY-003',
    portraits_by_platform: {
      douyin: {
        age_le30: 0.26,
        age_31_40: 0.4,
        age_ge41: 0.34,
        female_ratio: 0.81,
        ios_ratio: 0.52,
        top1_province: '广东',
        top1_province_ratio: 0.17,
        top_tags: ['国货新品', '轻户外'],
      },
    },
    // 单平台 proxy 实体禁用融合总分；空包不参与计算。
    pls: {},
  },
]);

/** M2 输入束：001 / 002 商品卡（含 `cost_multiplier: null` 与 source_gaps 缺口声明）。 */
export const M2_RUNTIME_BUNDLES: readonly (M2RuntimeBundle & { readonly product_id: string })[] =
  deepFreeze([
    {
      product_id: 'PROD-SYN-26Q4-001',
      product: {
        product_id: 'PROD-SYN-26Q4-001',
        skc_id: 'SKC-SYN-26Q4-001-BLK',
        product_name: '合成·轻暖三防极简短款羽绒服',
        product_season: '26Q4',
        batch_code: 'BATCH-SYN-26Q4-001',
        lifecycle_stage: 'icebreak',
        tag_price: 899,
        is_continuation: true,
        pattern_code: 'PTN-SYN-25Q4-017',
        objective_attrs: {
          fabric: '合成·高密防风聚酯纤维',
          fill: '合成·90%白鸭绒',
          silhouette: '短款直筒',
          weight_gram: '186',
          care: '可机洗',
        },
        selling_points: ['合成·轻量不压身', '合成·三防易打理'],
        review_stats: {
          days_since_launch: 6,
          valid_review_count: 12,
          valid_positive_count: 11,
          defect_return_rate: 0.04,
        },
        ops_snapshot: {
          size_completeness_rate: 0.72,
          gross_margin_rate: 0.51,
          sell_through_rate: 0.18,
          avg_discount: 0.86,
          cost_multiplier: null,
        },
        source_gaps: [
          'cost_multiplier_missing',
          'pre_launch_physical_qc_missing',
          'pre_launch_amateur_photo_missing',
        ],
      },
    },
    {
      product_id: 'PROD-SYN-26Q4-002',
      product: {
        product_id: 'PROD-SYN-26Q4-002',
        skc_id: 'SKC-SYN-26Q4-002-OAT',
        product_name: '合成·哑光燕麦白中长款羽绒服',
        product_season: '26Q4',
        batch_code: 'BATCH-SYN-26Q4-002',
        lifecycle_stage: 'scale',
        tag_price: 1099,
        is_continuation: false,
        pattern_code: null,
        objective_attrs: {
          fabric: '合成·哑光尼龙面料',
          fill: '合成·85%白鸭绒',
          silhouette: '中长款收腰',
          weight_gram: '242',
          care: '干洗优先',
        },
        selling_points: ['合成·哑光质感', '合成·收腰显瘦'],
        review_stats: {
          days_since_launch: 28,
          valid_review_count: 38,
          valid_positive_count: 34,
          defect_return_rate: 0.06,
        },
        ops_snapshot: {
          size_completeness_rate: 0.83,
          gross_margin_rate: 0.55,
          sell_through_rate: 0.42,
          avg_discount: 0.79,
          cost_multiplier: null,
        },
        source_gaps: ['cost_multiplier_missing'],
      },
    },
  ]);

const M3_PRODUCT_011 = {
  product_id: 'PROD-SYN-26Q4-011',
  product_name: '合成·轻暖三防极简短款羽绒服',
  product_season: '26Q4',
  batch_code: 'BATCH-SYN-26Q4-011',
  lifecycle_stage: 'icebreak',
  tag_price: 899,
  is_continuation: false,
  pattern_code: null,
  objective_attrs: {
    fabric: '合成·高密防风聚酯纤维',
    fill: '合成·90%白鸭绒',
    silhouette: '短款直筒',
  },
  review_stats: {
    days_since_launch: 30,
    valid_review_count: 10,
    valid_positive_count: 8,
    defect_return_rate: 0.05,
  },
  ops_snapshot: {
    size_completeness_rate: 0.45,
    gross_margin_rate: null,
    sell_through_rate: null,
    avg_discount: null,
    cost_multiplier: null,
  },
} as const;

const M3_PRODUCT_012 = {
  product_id: 'PROD-SYN-26Q4-012',
  product_name: '合成·哑光燕麦白中长款羽绒服',
  product_season: '26Q4',
  batch_code: 'BATCH-SYN-26Q4-012',
  lifecycle_stage: 'pre_launch',
  tag_price: 1099,
  is_continuation: false,
  pattern_code: null,
  objective_attrs: {
    fabric: '合成·哑光尼龙面料',
    fill: '合成·85%白鸭绒',
    silhouette: '中长款收腰',
  },
  review_stats: {
    days_since_launch: 0,
    valid_review_count: 0,
    valid_positive_count: 0,
    defect_return_rate: null,
  },
  ops_snapshot: {
    size_completeness_rate: null,
    gross_margin_rate: null,
    sell_through_rate: null,
    avg_discount: null,
    cost_multiplier: null,
  },
} as const;

const M3_PRODUCT_013 = {
  product_id: 'PROD-SYN-26Q4-013',
  product_name: '合成·雾蓝轻薄排骨羽绒服',
  product_season: '26Q4',
  batch_code: 'BATCH-SYN-26Q4-013',
  lifecycle_stage: 'icebreak',
  tag_price: 699,
  is_continuation: false,
  pattern_code: null,
  objective_attrs: {
    fabric: '合成·轻薄再生尼龙',
    fill: '合成·80%白鸭绒',
    silhouette: '排骨绗缝短款',
  },
  review_stats: {
    days_since_launch: 30,
    valid_review_count: 10,
    valid_positive_count: 8,
    defect_return_rate: 0.06,
  },
  ops_snapshot: {
    size_completeness_rate: 0.78,
    gross_margin_rate: null,
    sell_through_rate: null,
    avg_discount: null,
    cost_multiplier: null,
  },
} as const;

const M3_PRODUCT_014 = {
  product_id: 'PROD-SYN-26Q4-014',
  product_name: '合成·焦糖棕廓形厚羽绒服',
  product_season: '26Q4',
  batch_code: 'BATCH-SYN-26Q4-014',
  lifecycle_stage: 'scale',
  tag_price: 1299,
  is_continuation: false,
  pattern_code: null,
  objective_attrs: {
    fabric: '合成·厚织棉感聚酯',
    fill: '合成·95%白鹅绒',
    silhouette: '廓形加长',
  },
  review_stats: {
    days_since_launch: 45,
    valid_review_count: 45,
    valid_positive_count: 40,
    defect_return_rate: 0.07,
  },
  ops_snapshot: {
    size_completeness_rate: 0.68,
    gross_margin_rate: null,
    sell_through_rate: null,
    avg_discount: null,
    cost_multiplier: null,
  },
} as const;

const M3_AUDIENCE_GOLDEN = {
  gate_status: 'full',
  allow_enter_m3: true,
  cross_platform_scores: { s_p3: 50, s_s2_friction: 70 },
} as const;

/** M3 输入束：MOCK-03 五个用例的富输入（audience / motivation 为夹具黄金值）。 */
export const M3_RUNTIME_BUNDLES: readonly (M3RuntimeBundle & {
  readonly entity_id: string;
  readonly product_id: string;
})[] = deepFreeze([
  {
    entity_id: 'SHOP-SYN-KM-01',
    product_id: 'PROD-SYN-26Q4-011',
    product: M3_PRODUCT_011,
    audience: M3_AUDIENCE_GOLDEN,
    motivation: {
      f_match: { L1: 60, L2: 60, L3: 60, P2: 60 },
      selling_point_match: 80,
    },
  },
  {
    entity_id: 'SHOP-SYN-KM-01',
    product_id: 'PROD-SYN-26Q4-012',
    product: M3_PRODUCT_012,
    audience: {
      gate_status: 'full',
      allow_enter_m3: true,
      cross_platform_scores: { s_p3: 0, s_s2_friction: 70 },
    },
    motivation: { f_match: { L1: 70, L2: 70, L3: 70, P2: 70 } },
  },
  {
    entity_id: 'SHOP-SYN-KM-01',
    product_id: 'PROD-SYN-26Q4-013',
    product: M3_PRODUCT_013,
    audience: {
      gate_status: 'full',
      allow_enter_m3: true,
      cross_platform_scores: { s_p3: 100, s_s2_friction: 50 },
    },
    motivation: { f_match: { L1: 40, L2: 40, L3: 40, P2: 40 } },
  },
  {
    entity_id: 'SHOP-SYN-KM-01',
    product_id: 'PROD-SYN-26Q4-014',
    product: M3_PRODUCT_014,
    audience: {
      gate_status: 'full',
      allow_enter_m3: true,
      cross_platform_scores: { s_p3: 30, s_s2_friction: 90 },
    },
    motivation: {
      f_match: { L1: 45, L2: 45, L3: 45, P2: 45 },
      selling_point_match: 45,
      e1_positive_match: 45,
    },
  },
  {
    entity_id: 'SHOP-SYN-GZ-04',
    product_id: 'PROD-SYN-26Q4-011',
    product: M3_PRODUCT_011,
    audience: {
      gate_status: 'unsupported',
      allow_enter_m3: false,
      cross_platform_scores: null,
    },
    motivation: {
      f_match: { L1: 60, L2: 60, L3: 60, P2: 60 },
      selling_point_match: 80,
    },
  },
]);

/** MOCK-04 象限 → 冻结分档值（与 #7 M4 黄金测试同口径：仅用于复现象限结论）。 */
const M4_SCORES_BY_QUADRANT = {
  Q1: { m_score: 80, a_score: 80 },
  Q2: { m_score: 80, a_score: 40 },
  Q3: { m_score: 40, a_score: 80 },
  Q4: { m_score: 40, a_score: 40 },
} as const;

/** M4 输入束：MOCK-04 的 24 款候选池与 16 款初始货盘。 */
export const M4_RUNTIME_BUNDLES: readonly (M4RuntimeBundle & { readonly entity_id: string })[] =
  deepFreeze([
    {
      entity_id: 'SHOP-SYN-KM-01',
      candidates: [
        {
          product_id: 'PROD-SYN-26Q4-101',
          product_name: '合成·轻暖三防极简短款羽绒服',
          tag_price: 899,
          lifecycle_stage: 'icebreak',
          is_hero: true,
          size_completeness_rate: 0.47,
          valid_review_count: 46,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-102',
          product_name: '合成·哑光燕麦白中长款羽绒服',
          tag_price: 1099,
          lifecycle_stage: 'icebreak',
          is_hero: true,
          size_completeness_rate: 0.52,
          valid_review_count: 39,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-103',
          product_name: '合成·雾蓝轻薄排骨羽绒服',
          tag_price: 699,
          lifecycle_stage: 'icebreak',
          is_hero: true,
          size_completeness_rate: 0.88,
          valid_review_count: 52,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-104',
          product_name: '合成·焦糖棕廓形厚羽绒服',
          tag_price: 1299,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.82,
          valid_review_count: 61,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-105',
          product_name: '合成·奶白立领短款面包服',
          tag_price: 799,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.76,
          valid_review_count: 33,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-106',
          product_name: '合成·石墨灰工装连帽羽绒服',
          tag_price: 959,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.9,
          valid_review_count: 41,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-107',
          product_name: '合成·雾霾蓝轻薄羽绒马甲',
          tag_price: 499,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.84,
          valid_review_count: 28,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-108',
          product_name: '合成·浅卡其菱格绗缝羽绒服',
          tag_price: 749,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.81,
          valid_review_count: 25,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-109',
          product_name: '合成·黛蓝收腰中长羽绒服',
          tag_price: 1049,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.79,
          valid_review_count: 37,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q1,
        },
        {
          product_id: 'PROD-SYN-26Q4-110',
          product_name: '合成·奶油白短款羽绒服',
          tag_price: 599,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.72,
          valid_review_count: 8,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-111',
          product_name: '合成·黑色基础款轻羽绒',
          tag_price: 459,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.68,
          valid_review_count: 0,
          e0_approved: false,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-112',
          product_name: '合成·燕麦色宽松面包服',
          tag_price: 549,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.75,
          valid_review_count: 0,
          e0_approved: false,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-113',
          product_name: '合成·军绿工装短羽绒',
          tag_price: 629,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.77,
          valid_review_count: 0,
          e0_approved: false,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-114',
          product_name: '合成·浅灰连帽轻薄羽绒',
          tag_price: 519,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.7,
          valid_review_count: 12,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-115',
          product_name: '合成·奶茶色短款羽绒马甲',
          tag_price: 429,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.86,
          valid_review_count: 5,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-116',
          product_name: '合成·雾粉短款羽绒服',
          tag_price: 579,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.88,
          valid_review_count: 0,
          e0_approved: false,
          map_scores: M4_SCORES_BY_QUADRANT.Q2,
        },
        {
          product_id: 'PROD-SYN-26Q4-117',
          product_name: '合成·象牙白廓形长羽绒服',
          tag_price: 1399,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.74,
          valid_review_count: 22,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-118',
          product_name: '合成·棕绿撞色机能羽绒服',
          tag_price: 1199,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.66,
          valid_review_count: 18,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-119',
          product_name: '合成·银灰金属感短羽绒',
          tag_price: 999,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.71,
          valid_review_count: 16,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-120',
          product_name: '合成·绛红新中式羽绒服',
          tag_price: 1499,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.8,
          valid_review_count: 14,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-121',
          product_name: '合成·墨黑长款羽绒大衣',
          tag_price: 1599,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.78,
          valid_review_count: 11,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-122',
          product_name: '合成·米白绗缝长款羽绒服',
          tag_price: 999,
          lifecycle_stage: 'pre_launch',
          is_hero: false,
          size_completeness_rate: 0,
          valid_review_count: 0,
          e0_approved: false,
          map_scores: M4_SCORES_BY_QUADRANT.Q3,
        },
        {
          product_id: 'PROD-SYN-26Q4-123',
          product_name: '合成·荧光绿短款羽绒服',
          tag_price: 899,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.73,
          valid_review_count: 19,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q4,
        },
        {
          product_id: 'PROD-SYN-26Q4-124',
          product_name: '合成·紫罗兰拼接羽绒服',
          tag_price: 1099,
          lifecycle_stage: 'icebreak',
          is_hero: false,
          size_completeness_rate: 0.7,
          valid_review_count: 15,
          e0_approved: true,
          map_scores: M4_SCORES_BY_QUADRANT.Q4,
        },
      ],
      selected_product_ids: [
        'PROD-SYN-26Q4-101',
        'PROD-SYN-26Q4-102',
        'PROD-SYN-26Q4-103',
        'PROD-SYN-26Q4-104',
        'PROD-SYN-26Q4-105',
        'PROD-SYN-26Q4-106',
        'PROD-SYN-26Q4-110',
        'PROD-SYN-26Q4-111',
        'PROD-SYN-26Q4-112',
        'PROD-SYN-26Q4-113',
        'PROD-SYN-26Q4-114',
        'PROD-SYN-26Q4-117',
        'PROD-SYN-26Q4-118',
        'PROD-SYN-26Q4-119',
        'PROD-SYN-26Q4-123',
        'PROD-SYN-26Q4-124',
      ],
    },
  ]);

/** M5 输入束：001 商品卡 + MOCK-05 首个黄金 PLS 人群（抖音直播、S2 摩擦 48）。 */
export const M5_RUNTIME_BUNDLES: readonly (M5RuntimeBundle & { readonly product_id: string })[] =
  deepFreeze([
    {
      product_id: 'PROD-SYN-26Q4-001',
      product: M2_RUNTIME_BUNDLES[0]!.product,
      pls_code: 'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
      pls_s2_friction: 48,
      // 该商品 E1=12 < 30 走 E0 轨，不伪造 E1 好评词证据。
      e1_positive_terms: [],
    },
  ]);

/** M6 输入束：MOCK-06 三款商品、V1 卖点与评价词 / 计数（词序即夹具原文顺序）。 */
export const M6_RUNTIME_BUNDLES: readonly (M6RuntimeBundle & { readonly product_id: string })[] =
  deepFreeze([
    {
      product_id: 'PROD-SYN-26Q4-201',
      product: {
        product_id: 'PROD-SYN-26Q4-201',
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
      },
      v1_selling_points: ['合成·V1 企划卖点'],
      e1_positive_terms: ['合成·上身轻', '合成·颜色干净'],
      e1_negative_terms: ['合成·袖长偏长'],
      review_ref_counts: {
        '合成·上身轻': 1,
        '合成·颜色干净': 2,
        '合成·袖长偏长': 3,
      },
    },
    {
      product_id: 'PROD-SYN-26Q4-202',
      product: {
        product_id: 'PROD-SYN-26Q4-202',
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
      },
      v1_selling_points: ['合成·V1 企划卖点'],
      e1_positive_terms: ['合成·版型挺括'],
      e1_negative_terms: ['合成·偏小一码', '合成·肩宽显壮'],
      review_ref_counts: {
        '合成·版型挺括': 1,
        '合成·偏小一码': 2,
        '合成·肩宽显壮': 3,
      },
    },
    {
      product_id: 'PROD-SYN-26Q4-203',
      product: {
        product_id: 'PROD-SYN-26Q4-203',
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
      },
      v1_selling_points: ['合成·V1 企划卖点'],
      e1_positive_terms: ['合成·抱娃不勾丝', '合成·机洗不起球', '合成·轻但不塌'],
      e1_negative_terms: ['合成·拉链略涩'],
      review_ref_counts: {
        '合成·抱娃不勾丝': 1,
        '合成·机洗不起球': 2,
        '合成·轻但不塌': 3,
        '合成·拉链略涩': 4,
      },
    },
  ]);

/** M7 路径 A 输入束：MOCK-07 ① 的预上市新品 301 与三候选门店画像向量。 */
export const M7_RUNTIME_PREDICT_PRODUCTS: readonly M7PredictProduct[] = deepFreeze([
  {
    product_id: 'PROD-SYN-26Q4-301',
    lifecycle_stage: 'pre_launch',
    tag_price: 999,
    product_season: '26Q4',
    objective_attrs: {
      fabric: '合成·轻薄防风尼龙',
      fill: '合成·90%白鸭绒',
      silhouette: '短款合身',
    },
  },
]);

export const M7_RUNTIME_CANDIDATE_ENTITIES: readonly M7CandidateEntity[] = deepFreeze([
  {
    entity_id: 'SHOP-SYN-KM-01',
    portrait_vector: {
      age_le30: 0.3,
      age_31_40: 0.44,
      age_ge41: 0.26,
      female_ratio: 0.74,
      s_p3_score: 68,
      s_s1_score: 61,
      s_fric_score: 52,
    },
  },
  {
    entity_id: 'SHOP-SYN-CD-02',
    portrait_vector: {
      age_le30: 0.28,
      age_31_40: 0.46,
      age_ge41: 0.26,
      female_ratio: 0.8,
      s_p3_score: 63,
      s_s1_score: 58,
      s_fric_score: 49,
    },
  },
  {
    entity_id: 'SHOP-SYN-SZ-05',
    portrait_vector: {
      age_le30: 0.35,
      age_31_40: 0.42,
      age_ge41: 0.23,
      female_ratio: 0.69,
      s_p3_score: 59,
      s_s1_score: 55,
      s_fric_score: 44,
    },
  },
]);

/** M7 路径 B 输入束：303（UV 2650、四店匹配/库存、观察画像）与 302（UV 1420）。 */
export const M7_RUNTIME_AUDIT_BUNDLES: readonly M7AuditRuntimeBundle[] = deepFreeze([
  {
    product_id: 'PROD-SYN-26Q4-303',
    lifecycle_stage: 'scale',
    distinct_buyer_uv: 2650,
    stores: [
      { shop_id: 'SHOP-SYN-KM-01', match_score: 38, available_stock_qty: 96 },
      { shop_id: 'SHOP-SYN-CD-02', match_score: 76, available_stock_qty: 12 },
      { shop_id: 'SHOP-SYN-GZ-04', match_score: 54, available_stock_qty: 40 },
      { shop_id: 'SHOP-SYN-SZ-05', match_score: 66, available_stock_qty: 25 },
    ],
    observed_portrait: {
      snapshot_id: 'SNAP-SYN-OBS-2612-0001',
      captured_at: '2026-12-07T02:00:00.000Z',
      vector: {
        age_le30: 0.31,
        age_31_40: 0.47,
        age_ge41: 0.22,
        female_ratio: 0.74,
        s_p3_score: 69.7,
        s_s1_score: 55,
        s_fric_score: 47.2,
        top_l_genes: ['L1-通勤极简', 'L2-轻户外', 'L3-品质先锋'],
      },
    },
  },
  {
    product_id: 'PROD-SYN-26Q4-302',
    lifecycle_stage: 'scale',
    distinct_buyer_uv: 1420,
  },
]);