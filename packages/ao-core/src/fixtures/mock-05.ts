import { SYNTHETIC_TRACEABILITY } from './synthetic.js';
import type { SyntheticFixture } from './types.js';
import { defineSyntheticFixture } from './validate.js';

export type Mock05ChannelCode =
  | 'douyin_short_video'
  | 'douyin_live'
  | 'tmall_jd_pdp'
  | 'private_domain_1v1'
  | 'offline_store';

export interface Mock05Product {
  readonly product_id: string;
  readonly skc_id: string;
  readonly product_name: string;
  readonly lifecycle_stage: 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
  readonly F: readonly string[];
  readonly A: readonly string[];
}

export interface Mock05E0Record {
  readonly approval_id: string;
  readonly product_id: string;
  readonly approval_status: 'ai_draft' | 'approved';
  readonly evidence_track: 'E0';
  readonly reviewed_by: string | null;
  readonly reviewed_at: string | null;
}

export interface Mock05Audience {
  readonly pls_code: string;
  readonly audience_label: string;
  readonly selected_benefit_id: string;
  readonly selected_benefit_text: string;
  readonly pls_s2_friction: number;
  readonly high_friction_override_applied: boolean;
}

export interface Mock05Manifest {
  readonly work_order_code: string;
  readonly product_id: string;
  readonly skc_id: string;
  readonly target_entity_type: 'shop' | 'channel_account';
  readonly target_entity_id: string;
  readonly lifecycle_stage: 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
  readonly channel_code: Mock05ChannelCode;
  readonly pls_code: string;
  readonly selected_benefit_id: string;
  readonly evidence_track: 'E0' | 'E1';
  readonly evidence_refs: readonly string[];
  /**
   * 折扣底线：`[0, 1]` 的折率下限。
   * `null` 仅限「商品已有货品倍率 + 毛利红线未接入 + 正价（折率 = 1）签发」这一情形（PRD §1.4，R36，2026-12-12 契约变更）；其余必须是数字。
   */
  readonly prompt_discount_floor: number | null;
  readonly fabe_sequence_contract: string;
  readonly traceability: typeof SYNTHETIC_TRACEABILITY;
}

export interface Mock05Data {
  readonly product: Mock05Product;
  readonly approved_e0: Mock05E0Record;
  readonly ai_draft_e0: Mock05E0Record;
  readonly audiences: readonly Mock05Audience[];
  readonly prompt_discount: number;
  readonly manifest_sample: Mock05Manifest;
}

export interface Mock05WorkOrderExpectation {
  readonly work_order_code: string;
  readonly channel_code: Mock05ChannelCode;
  readonly pls_code: string;
  readonly parent_batch_id: string;
}

export interface Mock05Expected {
  readonly fabe_slot_order_by_channel: Readonly<Record<Mock05ChannelCode, readonly string[]>>;
  /** PRD §3.5『5 渠道结构化槽位模板与 1 拍 N 变裂变规则』表的展示写法逐字保留；机器侧顺序只取规范槽位记号（R14）。 */
  readonly slot_display_by_channel: Readonly<Record<Mock05ChannelCode, string>>;
  readonly high_friction_override: {
    readonly condition: 'pls_s2_friction >= 60';
    readonly slot_order: readonly string[];
  };
  readonly f_a_readonly: true;
  readonly readonly_slots: readonly string[];
  readonly evidence_track: 'E0';
  readonly work_orders: readonly Mock05WorkOrderExpectation[];
  readonly negative_cases: readonly Readonly<Record<string, string | number>>[];
}

/**
 * MOCK-05 · M5 5 渠道工单签发（PRD §5.7）。
 *
 * 槽位顺序逐字对齐 PRD §3.5『5 渠道结构化槽位模板与 1 拍 N 变裂变规则』表，统一用规范槽位记号（R14）：
 * 抖音短视频/直播 B → E → F/A → P；猫京详情 F → A → B → E（摩擦 ≥60 时 E 前置）；
 * 私域 1v1 B → A → E → P；线下门店 B → F/A → E → P（展示写法「口语 B → F/A 导览 → 现场 E → P」
 * 另放 `slot_display_by_channel`）。`prompt_discount_floor` 是折扣红线 0.70，不是本次实际折扣（R15）；
 * 按 PRD §1.4 的 R36 契约变更，该字段类型收宽为 `number | null`——有货品倍率且正价签发时写 `null`，
 * 本样例保持「红线已知」的 0.70，`null` 形态由 `mock-05.test.ts` 的契约用例覆盖。
 * 证据引用 MOCK-02 的 approved / ai_draft 审批记录，短码按 PRD 冻结格式 `CG-YYMM-NNNNN`。
 */
export const MOCK_05: SyntheticFixture<'MOCK-05', Mock05Data, Mock05Expected> =
  defineSyntheticFixture({
    id: 'MOCK-05',
    synthetic: true,
    module: 'M5',
    description: 'M5 5 渠道工单签发：同一 SKC 面向 2 个 PLS 人群的 1 拍 N 变 + 5 渠道槽位顺序 + 合法 Manifest',
    traceability: SYNTHETIC_TRACEABILITY,
    data: {
      product: {
        product_id: 'PROD-SYN-26Q4-001',
        skc_id: 'SKC-SYN-26Q4-001-BLK',
        product_name: '合成·轻暖三防极简短款羽绒服',
        lifecycle_stage: 'icebreak',
        F: ['合成·高密防风聚酯纤维', '合成·90%白鸭绒', '合成·短款直筒版型'],
        A: ['合成·比上代轻 18 克', '合成·同价位少见的可机洗'],
      },
      approved_e0: {
        approval_id: 'APPR-SYN-E0-26Q4-001',
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'approved',
        evidence_track: 'E0',
        reviewed_by: 'SYN-REVIEWER-01',
        reviewed_at: '2026-12-07T09:30:00.000Z',
      },
      ai_draft_e0: {
        approval_id: 'APPR-SYN-E0-26Q4-000',
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'ai_draft',
        evidence_track: 'E0',
        reviewed_by: null,
        reviewed_at: null,
      },
      audiences: [
        {
          pls_code:
            'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
          audience_label: '合成·备婚孕产人群',
          selected_benefit_id: 'DKA-B-SYN-2026-0014',
          selected_benefit_text: '合成·不勒小腹好打理，孕期产后通勤都能穿',
          pls_s2_friction: 48,
          high_friction_override_applied: false,
        },
        {
          pls_code: 'P[职场通勤·基础]×L[通勤极简·品质先锋]×S[正价礼赠·私域导购]',
          audience_label: '合成·职场通勤人群',
          selected_benefit_id: 'DKA-B-SYN-2026-0015',
          selected_benefit_text: '合成·一衣三季通勤叠穿不臃肿',
          pls_s2_friction: 66,
          high_friction_override_applied: true,
        },
      ],
      prompt_discount: 0.78,
      manifest_sample: {
        work_order_code: 'CG-2605-00001',
        product_id: 'PROD-SYN-26Q4-001',
        skc_id: 'SKC-SYN-26Q4-001-BLK',
        target_entity_type: 'channel_account',
        target_entity_id: 'ACC-SYN-DY-003',
        lifecycle_stage: 'icebreak',
        channel_code: 'douyin_live',
        pls_code: 'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
        selected_benefit_id: 'DKA-B-SYN-2026-0014',
        evidence_track: 'E0',
        evidence_refs: ['APPR-SYN-E0-26Q4-001'],
        prompt_discount_floor: 0.7,
        fabe_sequence_contract: 'doa-channel-fabe-assembly-sequence#douyin_live@1.0.0',
        traceability: SYNTHETIC_TRACEABILITY,
      },
    },
    expected: {
      fabe_slot_order_by_channel: {
        douyin_short_video: ['B', 'E', 'F/A', 'P'],
        douyin_live: ['B', 'E', 'F/A', 'P'],
        tmall_jd_pdp: ['F', 'A', 'B', 'E'],
        private_domain_1v1: ['B', 'A', 'E', 'P'],
        offline_store: ['B', 'F/A', 'E', 'P'],
      },
      slot_display_by_channel: {
        douyin_short_video: 'B → E → F/A → P',
        douyin_live: 'B → E → F/A → P',
        tmall_jd_pdp: 'F → A → B → E',
        private_domain_1v1: 'B → A → E → P',
        offline_store: '口语 B → F/A 导览 → 现场 E → P',
      },
      high_friction_override: {
        condition: 'pls_s2_friction >= 60',
        slot_order: ['E', 'F', 'A', 'B'],
      },
      f_a_readonly: true,
      readonly_slots: ['F', 'A'],
      evidence_track: 'E0',
      work_orders: [
        {
          work_order_code: 'CG-2605-00001',
          channel_code: 'douyin_live',
          pls_code: 'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
          parent_batch_id: 'BATCH-SYN-2605-0001',
        },
        {
          work_order_code: 'CG-2605-00002',
          channel_code: 'tmall_jd_pdp',
          pls_code: 'P[职场通勤·基础]×L[通勤极简·品质先锋]×S[正价礼赠·私域导购]',
          parent_batch_id: 'BATCH-SYN-2605-0001',
        },
      ],
      negative_cases: [
        {
          case_id: 'CASE-SYN-M5-N1',
          scenario: 'reference_ai_draft_approval',
          approval_id: 'APPR-SYN-E0-26Q4-000',
          error_code: 'E0_NOT_APPROVED',
        },
        {
          case_id: 'CASE-SYN-M5-N2',
          scenario: 'new_product_discount_below_0_70',
          prompt_discount: 0.65,
          error_code: 'DISCOUNT_BELOW_70',
        },
      ],
    },
  });