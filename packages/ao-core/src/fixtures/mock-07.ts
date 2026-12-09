import {
  SYNTHETIC_EXTERNAL_MODEL_VERSION,
  SYNTHETIC_M7_TRACEABILITY,
} from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export interface Mock07NumericVector {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly s_p3_score: number;
  readonly s_s1_score: number;
  readonly s_fric_score: number;
}

/** PRD §5.4 `predicted_pls_vector`：7 个数值维 + Top L 基因。 */
export interface Mock07PortraitVector extends Mock07NumericVector {
  readonly top_l_genes: readonly string[];
}

/**
 * 路径 A 候选门店只保留输入侧画像与标识。
 * `match_score` / `priority_tier` / `suggested_initial_alloc_ratio` 由 #8 定公式后补钉（R13）。
 */
export interface Mock07CandidateEntity {
  readonly entity_id: string;
  readonly entity_name: string;
  readonly portrait_vector: Mock07NumericVector;
}

export interface Mock07PreLaunchProduct {
  readonly product_id: string;
  readonly product_name: string;
  readonly lifecycle_stage: 'pre_launch';
  readonly external_model_version: string;
  readonly predicted_pls_code: string;
  readonly request_feature_scope: 'pre_launch_only';
  readonly predicted_pls_vector: Mock07PortraitVector;
  readonly candidate_entities: readonly Mock07CandidateEntity[];
}

export interface Mock07InsufficientUvProduct {
  readonly product_id: string;
  readonly product_name: string;
  readonly lifecycle_stage: 'scale';
  readonly distinct_buyer_uv: number;
}

export interface Mock07StoreStock {
  readonly shop_id: string;
  readonly shop_name: string;
  readonly available_stock_qty: number;
  readonly in_stock_sizes: number;
  readonly total_sizes: number;
}

export interface Mock07StoreStockSnapshot {
  readonly product_id: string;
  readonly snapshot_date: string;
  readonly store_stocks: readonly Mock07StoreStock[];
}

export interface Mock07StoreMatchScore {
  readonly shop_id: string;
  readonly match_score: number;
}

export interface Mock07PortraitSnapshot {
  readonly snapshot_id: string;
  readonly source: 'external_model_prediction' | 'dda_observed_portrait';
  readonly captured_at: string;
  readonly vector: Mock07PortraitVector;
}

export interface Mock07EligibleUvProduct {
  readonly product_id: string;
  readonly product_name: string;
  readonly lifecycle_stage: 'scale';
  readonly buyer_uv: number;
  readonly store_stock_snapshot: Mock07StoreStockSnapshot;
  readonly store_match_scores: readonly Mock07StoreMatchScore[];
  /** 历史路径 A 预测画像存档，物理隔离，独立只读字段。 */
  readonly pred_portrait_snapshot: Mock07PortraitSnapshot;
  /** 上市后真实观察画像，物理隔离，独立只读字段。 */
  readonly obs_portrait_snapshot: Mock07PortraitSnapshot;
}

export interface Mock07Data {
  readonly pre_launch_product: Mock07PreLaunchProduct;
  readonly insufficient_uv_product: Mock07InsufficientUvProduct;
  readonly eligible_uv_product: Mock07EligibleUvProduct;
}

export interface Mock07TransferSuggestion {
  readonly ledger_id: string;
  readonly product_id: string;
  readonly source_shop_id: string;
  readonly source_match_score: number;
  readonly source_stock_qty: number;
  readonly target_shop_id: string;
  readonly target_match_score: number;
  readonly match_delta: number;
  readonly decision_status: 'pending';
}

export interface Mock07Expected {
  readonly pre_launch_verdict: {
    readonly feature_scope: 'pre_launch_only';
    readonly external_model_version: string;
    readonly recommendation_count: number;
  };
  readonly insufficient_uv_verdict: {
    readonly error_code: 'INSUFFICIENT_UV_SAMPLE';
    readonly sample_gate: number;
    readonly match_scores: null;
    readonly transfer_suggestions: null;
  };
  readonly transfer_suggestion: Mock07TransferSuggestion;
  readonly control_pair: {
    readonly source_shop_id: string;
    readonly source_match_score: number;
    readonly target_shop_id: string;
    readonly target_match_score: number;
    readonly match_delta: number;
    readonly generates_transfer: false;
  };
  /**
   * 手算过程（PRD 第 3.7 节行 682，D = 7 个数值维）：
   * |0.34-0.31| + |0.45-0.47| + |0.21-0.22| + |0.78-0.74| = 0.03 + 0.02 + 0.01 + 0.04 = 0.10
   * |66-69.7| + |58-55| + |47-47.2| = 3.70 + 3.00 + 0.20 = 6.90
   * (0.10 + 6.90) / 7 = 1.00
   * Top3(L_pred) ∩ Top3(L_obs) = {L1-通勤极简, L2-轻户外} → 2 / 3。
   */
  readonly mae_dim: number;
  readonly topk_overlap: number;
  readonly deviation_report_id: string;
}

/**
 * MOCK-07 · M7 UV 门禁与双轨隔离（PRD §5.7）。
 *
 * ① 上架前新品走路径 A（仅 F，feature_scope=pre_launch_only，外部合成模型版本含 SYN）；
 * ② 在售 UV=1420 < 门槛 2000，禁止任何匹配分与调拨建议；
 * ③ 在售 UV=2650：调出门店 <45 分且高库存、调入门店 ≥70 分、差值 38 ≥20；
 *    对照组差值 12 <20 不成立；预测画像与真实画像分别独立存放。
 * 门槛取 PRD 第 4 章 m7.audit.min_buyer_uv = 2000、m7.transfer.match_score_thresholds。
 * 路径 A 的匹配分 / 优先级 / 分货比例与调拨建议件数依赖尚未实现的算法，本夹具不钉（R13），
 * 由 #8 定公式后补钉。
 */
export const MOCK_07: SyntheticFixture<'MOCK-07', Mock07Data, Mock07Expected> =
  defineSyntheticFixture({
    id: 'MOCK-07',
    synthetic: true,
    module: 'M7',
    description: 'M7 UV 门禁与双轨隔离：路径 A 新品预测、UV=1420 样本不足、UV=2650 调拨与预测/真实偏差',
    traceability: SYNTHETIC_M7_TRACEABILITY,
    data: {
      pre_launch_product: {
        product_id: 'PROD-SYN-26Q4-301',
        product_name: '合成·雾紫轻薄短款羽绒服',
        lifecycle_stage: 'pre_launch',
        external_model_version: SYNTHETIC_EXTERNAL_MODEL_VERSION,
        predicted_pls_code: 'P[职场通勤·中腰]×L[通勤极简·国货新品]×S[7-9折用券·抖音直播]',
        request_feature_scope: 'pre_launch_only',
        predicted_pls_vector: {
          age_le30: 0.34,
          age_31_40: 0.45,
          age_ge41: 0.21,
          female_ratio: 0.78,
          s_p3_score: 66,
          s_s1_score: 58,
          s_fric_score: 47,
          top_l_genes: ['L1-通勤极简', 'L2-轻户外', 'L3-国货新品'],
        },
        candidate_entities: [
          {
            entity_id: 'SHOP-SYN-KM-01',
            entity_name: '合成·昆明南屏街一店',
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
            entity_name: '合成·成都春熙路二店',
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
            entity_name: '合成·苏州观前街五店',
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
        ],
      },
      insufficient_uv_product: {
        product_id: 'PROD-SYN-26Q4-302',
        product_name: '合成·奶咖色短款面包羽绒服',
        lifecycle_stage: 'scale',
        distinct_buyer_uv: 1420,
      },
      eligible_uv_product: {
        product_id: 'PROD-SYN-26Q4-303',
        product_name: '合成·雾蓝轻薄排骨羽绒服',
        lifecycle_stage: 'scale',
        buyer_uv: 2650,
        store_stock_snapshot: {
          product_id: 'PROD-SYN-26Q4-303',
          snapshot_date: '2026-12-07',
          store_stocks: [
            {
              shop_id: 'SHOP-SYN-KM-01',
              shop_name: '合成·昆明南屏街一店',
              available_stock_qty: 96,
              in_stock_sizes: 8,
              total_sizes: 9,
            },
            {
              shop_id: 'SHOP-SYN-CD-02',
              shop_name: '合成·成都春熙路二店',
              available_stock_qty: 12,
              in_stock_sizes: 5,
              total_sizes: 9,
            },
            {
              shop_id: 'SHOP-SYN-GZ-04',
              shop_name: '合成·广州天河四店',
              available_stock_qty: 40,
              in_stock_sizes: 6,
              total_sizes: 9,
            },
            {
              shop_id: 'SHOP-SYN-SZ-05',
              shop_name: '合成·苏州观前街五店',
              available_stock_qty: 25,
              in_stock_sizes: 7,
              total_sizes: 9,
            },
          ],
        },
        store_match_scores: [
          { shop_id: 'SHOP-SYN-KM-01', match_score: 38 },
          { shop_id: 'SHOP-SYN-CD-02', match_score: 76 },
          { shop_id: 'SHOP-SYN-GZ-04', match_score: 54 },
          { shop_id: 'SHOP-SYN-SZ-05', match_score: 66 },
        ],
        pred_portrait_snapshot: {
          snapshot_id: 'SNAP-SYN-PRED-2612-0001',
          source: 'external_model_prediction',
          captured_at: '2026-11-20T02:00:00.000Z',
          vector: {
            age_le30: 0.34,
            age_31_40: 0.45,
            age_ge41: 0.21,
            female_ratio: 0.78,
            s_p3_score: 66,
            s_s1_score: 58,
            s_fric_score: 47,
            top_l_genes: ['L1-通勤极简', 'L2-轻户外', 'L3-国货新品'],
          },
        },
        obs_portrait_snapshot: {
          snapshot_id: 'SNAP-SYN-OBS-2612-0001',
          source: 'dda_observed_portrait',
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
    },
    expected: {
      pre_launch_verdict: {
        feature_scope: 'pre_launch_only',
        external_model_version: SYNTHETIC_EXTERNAL_MODEL_VERSION,
        recommendation_count: 3,
      },
      insufficient_uv_verdict: {
        error_code: 'INSUFFICIENT_UV_SAMPLE',
        sample_gate: 2000,
        match_scores: null,
        transfer_suggestions: null,
      },
      transfer_suggestion: {
        ledger_id: 'LEDGER-SYN-2612-0001',
        product_id: 'PROD-SYN-26Q4-303',
        source_shop_id: 'SHOP-SYN-KM-01',
        source_match_score: 38,
        source_stock_qty: 96,
        target_shop_id: 'SHOP-SYN-CD-02',
        target_match_score: 76,
        match_delta: 38,
        decision_status: 'pending',
      },
      control_pair: {
        source_shop_id: 'SHOP-SYN-GZ-04',
        source_match_score: 54,
        target_shop_id: 'SHOP-SYN-SZ-05',
        target_match_score: 66,
        match_delta: 12,
        generates_transfer: false,
      },
      mae_dim: 1,
      topk_overlap: 2 / 3,
      deviation_report_id: 'RPT-SYN-2612-0001',
    },
  });