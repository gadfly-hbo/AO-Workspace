import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock02LifecycleStage = 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
export type Mock02BadgeStage = 'V1_E0_ONLY' | 'V2_E1_READY';
export type Mock02EvidenceTrack = 'E0' | 'E1';
export type Mock02ApprovalStatus = 'ai_draft' | 'approved' | 'rejected';

/** 字段与规格书 `dda_get_product_fabe_and_ops` 输出结构对齐。 */
export interface Mock02Product {
  readonly product_id: string;
  readonly skc_id: string;
  readonly product_name: string;
  readonly product_season: string;
  readonly batch_code: string;
  readonly lifecycle_stage: Mock02LifecycleStage;
  readonly tag_price: number;
  readonly is_continuation: boolean;
  readonly pattern_code: string | null;
  readonly objective_attrs: Readonly<Record<string, string>>;
  readonly selling_points: readonly string[];
  readonly review_stats: {
    readonly days_since_launch: number;
    readonly valid_review_count: number;
    readonly valid_positive_count: number;
    readonly defect_return_rate: number | null;
  };
  readonly ops_snapshot: {
    readonly size_completeness_rate: number | null;
    readonly gross_margin_rate: number | null;
    readonly sell_through_rate: number | null;
    readonly avg_discount: number | null;
    readonly cost_multiplier: number | null;
  };
  readonly source_gaps: readonly string[];
}

/** 三段式 AI 草案（PRD §3.2：物理特征推理背书 + 延续款历史自证 + 主播现场演示清单）。 */
export interface Mock02AiDraftPayload {
  readonly physical_inference: string;
  readonly continuation_proof: string | null;
  readonly live_demo_checklist: readonly string[];
}

/** 字段按 PRD §5.6 `ao_e0_ai_draft_approval` 组织。 */
export interface Mock02Approval {
  readonly approval_id: string;
  readonly product_id: string;
  readonly skc_id: string;
  readonly input_f_snapshot_hash: string;
  readonly ai_draft_payload: Mock02AiDraftPayload;
  readonly approval_status: Mock02ApprovalStatus;
  readonly edited_payload_json: Readonly<Record<string, unknown>> | null;
  readonly reviewed_by: string | null;
  readonly reviewed_at: string | null;
  readonly traceability: typeof SYNTHETIC_TRACEABILITY;
}

export interface Mock02ProductExpectation {
  readonly product_id: string;
  readonly badge_stage: Mock02BadgeStage;
  readonly evidence_track: Mock02EvidenceTrack;
  readonly discount_floor_applied: number;
  readonly cost_multiplier_source: 'config_plane_default_floor';
}

export interface Mock02Data {
  readonly products: readonly Mock02Product[];
  readonly e0_approvals: readonly Mock02Approval[];
}

export interface Mock02Expected {
  readonly products: readonly Mock02ProductExpectation[];
  readonly e0_signing_check: {
    readonly with_ai_draft: 'E0_NOT_APPROVED';
    readonly with_approved: 'ALLOWED';
    readonly threshold_boundary: {
      readonly valid_review_count_below: number;
      readonly valid_review_count_at_or_above: number;
    };
  };
  readonly discount_floor_applied: number;
}

/**
 * MOCK-02 · M2 E0/E1 与防编造（PRD §5.7）。
 *
 * 2 款新品均缺失 `货品倍率`（`cost_multiplier: null`），按 PRD 第 4 章默认 7.0 折兜底；
 * E1 达标阈值取 `m2.e1.ready_positive_count = 30`。
 */
export const MOCK_02: SyntheticFixture<'MOCK-02', Mock02Data, Mock02Expected> =
  defineSyntheticFixture({
    id: 'MOCK-02',
    synthetic: true,
    module: 'M2',
    description: 'M2 E0/E1 与防编造：E1=12 仅 E0 态 + E1=38 就位态，含 ai_draft / approved 两条审批记录',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      products: [
        {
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
        {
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
      ],
      e0_approvals: [
        {
          approval_id: 'APPR-SYN-E0-26Q4-000',
          product_id: 'PROD-SYN-26Q4-001',
          skc_id: 'SKC-SYN-26Q4-001-BLK',
          input_f_snapshot_hash: 'sha256:SYN-A1B2C3D4E5F6',
          ai_draft_payload: {
            physical_inference:
              '合成·依据客观属性 F 推断：短款直筒版型配合高密防风面料，适合通勤叠穿场景；未编造任何质检数值。',
            continuation_proof:
              '合成·延续款 PTN-SYN-25Q4-017 历史评价中的「轻量不压身」被买家反复提及，可作延续款自证。',
            live_demo_checklist: [
              '合成·直播现场称重展示轻量',
              '合成·泼水演示三防效果',
              '合成·内搭大衣演示叠穿',
            ],
          },
          approval_status: 'ai_draft',
          edited_payload_json: null,
          reviewed_by: null,
          reviewed_at: null,
          traceability: SYNTHETIC_TRACEABILITY,
        },
        {
          approval_id: 'APPR-SYN-E0-26Q4-001',
          product_id: 'PROD-SYN-26Q4-001',
          skc_id: 'SKC-SYN-26Q4-001-BLK',
          input_f_snapshot_hash: 'sha256:SYN-A1B2C3D4E5F6',
          ai_draft_payload: {
            physical_inference:
              '合成·依据客观属性 F 推断：短款直筒版型配合高密防风面料，适合通勤叠穿场景；未编造任何质检数值。',
            continuation_proof:
              '合成·延续款 PTN-SYN-25Q4-017 历史评价中的「轻量不压身」被买家反复提及，可作延续款自证。',
            live_demo_checklist: [
              '合成·直播现场称重展示轻量',
              '合成·泼水演示三防效果',
              '合成·内搭大衣演示叠穿',
            ],
          },
          approval_status: 'approved',
          edited_payload_json: {
            editor_note: '合成·审核删去「大牌同源」措辞，仅保留客观属性推导。',
          },
          reviewed_by: 'SYN-REVIEWER-01',
          reviewed_at: '2026-12-07T09:30:00.000Z',
          traceability: SYNTHETIC_TRACEABILITY,
        },
      ],
    },
    expected: {
      products: [
        {
          product_id: 'PROD-SYN-26Q4-001',
          badge_stage: 'V1_E0_ONLY',
          evidence_track: 'E0',
          discount_floor_applied: 0.7,
          cost_multiplier_source: 'config_plane_default_floor',
        },
        {
          product_id: 'PROD-SYN-26Q4-002',
          badge_stage: 'V2_E1_READY',
          evidence_track: 'E1',
          discount_floor_applied: 0.7,
          cost_multiplier_source: 'config_plane_default_floor',
        },
      ],
      e0_signing_check: {
        with_ai_draft: 'E0_NOT_APPROVED',
        with_approved: 'ALLOWED',
        threshold_boundary: { valid_review_count_below: 12, valid_review_count_at_or_above: 38 },
      },
      discount_floor_applied: 0.7,
    },
  });