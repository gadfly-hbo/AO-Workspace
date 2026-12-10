/**
 * 运行态 8 个 `ao_*` 工具的 JSON Schema 单一真源。
 *
 * 逐字对齐 v2 规格书 §2.5（`docs/prd/ao-workbench-v2-agent-spec.md` 行 489–868）；
 * 任何字段（`type` / `enum` / `const` / `required` / `additionalProperties` / `default` /
 * `minimum` / `maximum` / `minLength` / `minItems` / `maxItems` / `pattern` / `description`）
 * 都不得自行增删或改写。`outputSchema` 为成功 `data` 的形状（spec §16.2 R2：
 * 信封经 `content[0].text` 与 CLI 承载，`structuredContent` 仅承载 `data`）。
 * Schema 为纯 JSON Schema 对象（不引入 zod），全部深冻结，避免运行期被改写。
 */
import { deepFreeze } from './upstream.js';
import type { JsonSchema } from './upstream.js';

/**
 * 运行态 Schema 的节点类型：在上游 `JsonSchema` 基础上追加数组长度关键字
 * （§2.5 的 `minItems` / `maxItems`）。不重复实现 `deepFreeze`。
 */
export interface RuntimeJsonSchema extends JsonSchema {
  readonly minItems?: number;
  readonly maxItems?: number;
}

/** 运行态工具名，顺序与规格书 §2.5 的 1–8 一致。 */
export const RUNTIME_TOOL_NAMES = Object.freeze([
  'ao_check_audience_and_pls',
  'ao_draft_and_approve_e0',
  'ao_eval_map_and_push',
  'ao_optimize_assortment',
  'ao_issue_content_workorder',
  'ao_review_e1_and_export_proposal',
  'ao_predict_channel_allocation',
  'ao_audit_channel_transfer_and_eval',
] as const);

export type RuntimeToolName = (typeof RUNTIME_TOOL_NAMES)[number];

export interface RuntimeToolSchema {
  readonly name: RuntimeToolName;
  readonly description: string;
  readonly inputSchema: RuntimeJsonSchema;
  readonly outputSchema: RuntimeJsonSchema;
}

// ---------------------------------------------------------------------------
// 1. ao_check_audience_and_pls（§2.5-1）
// ---------------------------------------------------------------------------
export const AO_CHECK_AUDIENCE_AND_PLS_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['entity_type', 'entity_id'],
  properties: {
    entity_type: { type: 'string', enum: ['shop', 'channel_account'] },
    entity_id: { type: 'string' },
    compare_entity_ids: { type: 'array', items: { type: 'string' }, maxItems: 2 },
    view_mode: { type: 'string', enum: ['seed', 'sensitive'], default: 'sensitive' },
    persist_snapshot: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const AO_CHECK_AUDIENCE_AND_PLS_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['assessment_id', 'gate_status', 'allow_enter_m3', 'platform_lights', 'pls_code'],
  properties: {
    assessment_id: { type: 'string' },
    gate_status: {
      type: 'string',
      enum: ['full', 'degraded', 'proxy', 'unsupported'],
    },
    allow_enter_m3: { type: 'boolean' },
    platform_lights: {
      type: 'object',
      required: ['age_light', 'sex_light', 'ios_light', 'province_light'],
      properties: {
        age_light: { type: 'string', enum: ['green', 'yellow', 'red', 'na'] },
        sex_light: { type: 'string', enum: ['green', 'yellow', 'red', 'na'] },
        ios_light: { type: 'string', enum: ['green', 'yellow', 'red', 'na'] },
        province_light: { type: 'string', enum: ['green', 'yellow', 'red', 'na'] },
      },
    },
    pls_code: { type: ['string', 'null'] },
    cross_platform_scores: {
      type: ['object', 'null'],
      description: 'proxy 与 unsupported 状态下严格为 null',
      properties: {
        s_p3: { type: 'number' },
        s_s1: { type: 'number' },
        s_s2_friction: { type: 'number' },
      },
    },
    degraded_dimensions: { type: 'array', items: { type: 'string' } },
    warning_codes: { type: 'array', items: { type: 'string' } },
  },
});

// ---------------------------------------------------------------------------
// 2. ao_draft_and_approve_e0（§2.5-2）
// ---------------------------------------------------------------------------
export const AO_DRAFT_AND_APPROVE_E0_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['action', 'product_id'],
  properties: {
    action: { type: 'string', enum: ['save_draft', 'approve', 'reject'] },
    product_id: { type: 'string' },
    skc_id: { type: ['string', 'null'] },
    approval_id: { type: 'string', description: 'approve/reject 时必填' },
    draft_payload: {
      type: 'object',
      properties: {
        physical_inference: { type: 'string' },
        continuation_proof: { type: ['string', 'null'] },
        live_demo_checklist: { type: 'array', items: { type: 'string' } },
      },
    },
    reviewer_id: { type: 'string' },
    review_note: { type: 'string' },
  },
  additionalProperties: false,
});

export const AO_DRAFT_AND_APPROVE_E0_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: [
    'approval_id',
    'product_id',
    'approval_status',
    'badge_stage',
    'fabrication_check_passed',
  ],
  properties: {
    approval_id: { type: 'string' },
    product_id: { type: 'string' },
    approval_status: { type: 'string', enum: ['ai_draft', 'approved', 'rejected'] },
    badge_stage: { type: 'string', enum: ['V1_E0_ONLY', 'V2_E1_READY'] },
    fabrication_check_passed: { type: 'boolean' },
    fabrication_violations: { type: 'array', items: { type: 'string' } },
  },
});

// ---------------------------------------------------------------------------
// 3. ao_eval_map_and_push（§2.5-3）
// ---------------------------------------------------------------------------
export const AO_EVAL_MAP_AND_PUSH_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['direction', 'entity_type', 'entity_id', 'product_id'],
  properties: {
    direction: { type: 'string', enum: ['person_to_product', 'product_to_person'] },
    entity_type: { type: 'string', enum: ['shop', 'channel_account'] },
    entity_id: { type: 'string' },
    product_id: { type: 'string' },
    proposed_discount: { type: 'number', minimum: 0.1, maximum: 1.0, default: 1.0 },
    push_target: { type: 'string', enum: ['none', 'M4', 'M5'], default: 'none' },
    q4_override_reason: { type: ['string', 'null'], minLength: 10 },
    operator_id: { type: 'string' },
  },
  additionalProperties: false,
});

export const AO_EVAL_MAP_AND_PUSH_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: [
    'm_score',
    'a_score',
    'quadrant',
    'feature_scope_used',
    'discount_floor_applied',
    'pushed',
  ],
  properties: {
    m_score: { type: 'number' },
    a_score: { type: 'number' },
    quadrant: { type: 'string', enum: ['Q1', 'Q2', 'Q3', 'Q4'] },
    feature_scope_used: { type: 'string', enum: ['pre_launch_f_only', 'post_launch_full'] },
    discount_floor_applied: { type: 'number' },
    size_warning: { type: 'boolean' },
    recommended_action: { type: 'string' },
    pushed: { type: 'boolean' },
    override_audit_id: { type: ['string', 'null'] },
  },
});

// ---------------------------------------------------------------------------
// 4. ao_optimize_assortment（§2.5-4）
// ---------------------------------------------------------------------------
export const AO_OPTIMIZE_ASSORTMENT_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['entity_type', 'entity_id', 'scene', 'target_slots_k', 'candidate_product_ids'],
  properties: {
    entity_type: { type: 'string', enum: ['shop', 'channel_account'] },
    entity_id: { type: 'string' },
    scene: {
      type: 'string',
      enum: ['store_normal', 'store_promo', 'live_normal', 'live_promo'],
    },
    target_slots_k: { type: 'integer', minimum: 1, maximum: 200 },
    candidate_product_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
    auto_replace_risks: { type: 'boolean', default: false },
    persist_plan: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const AO_OPTIMIZE_ASSORTMENT_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['plan_id', 'selected_count', 'quadrant_mix', 'risk_lights', 'selected_items'],
  properties: {
    plan_id: { type: 'string' },
    selected_count: { type: 'integer' },
    quadrant_mix: {
      type: 'object',
      required: ['Q1', 'Q2_icebreak', 'Q2_scale', 'Q3', 'Q4'],
      properties: {
        Q1: { type: 'number' },
        Q2_icebreak: { type: 'number' },
        Q2_scale: { type: 'number' },
        Q3: { type: 'number' },
        Q4: { type: 'number' },
      },
    },
    risk_lights: {
      type: 'object',
      required: ['q4_overflow', 'zero_review_overflow', 'size_shortage_detected'],
      properties: {
        q4_overflow: { type: 'boolean' },
        zero_review_overflow: { type: 'boolean' },
        size_shortage_detected: { type: 'boolean' },
      },
    },
    kicked_and_replaced: { type: 'array', items: { type: 'object' } },
    selected_items: { type: 'array', items: { type: 'object' } },
    live_sequence_4stage: {
      type: ['array', 'null'],
      description: '仅 live_* 场景返回 4 段过品序位',
    },
  },
});

// ---------------------------------------------------------------------------
// 5. ao_issue_content_workorder（§2.5-5）
// ---------------------------------------------------------------------------
export const AO_ISSUE_CONTENT_WORKORDER_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: [
    'product_id',
    'target_entity_type',
    'target_entity_id',
    'channel_code',
    'selected_benefit_id',
    'selected_benefit_text',
    'prompt_discount',
  ],
  properties: {
    product_id: { type: 'string' },
    skc_id: { type: ['string', 'null'] },
    target_entity_type: { type: 'string', enum: ['shop', 'channel_account'] },
    target_entity_id: { type: 'string' },
    channel_code: {
      type: 'string',
      enum: [
        'douyin_short_video',
        'douyin_live',
        'tmall_jd_pdp',
        'private_domain_1v1',
        'offline_store',
      ],
    },
    selected_benefit_id: { type: 'string' },
    selected_benefit_text: { type: 'string' },
    prompt_discount: { type: 'number', minimum: 0.1, maximum: 1.0 },
    issued_by: { type: 'string' },
  },
  additionalProperties: false,
});

export const AO_ISSUE_CONTENT_WORKORDER_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['work_order_code', 'evidence_track', 'fabe_slot_order', 'manifest', 'script_blocks'],
  properties: {
    work_order_code: { type: 'string', pattern: '^CG-\\d{4}-\\d{5}$' },
    evidence_track: { type: 'string', enum: ['E0', 'E1'] },
    fabe_slot_order: { type: 'array', items: { type: 'string' } },
    manifest: { type: 'object' },
    script_blocks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['slot', 'readonly', 'content'],
        properties: {
          slot: { type: 'string' },
          readonly: { type: 'boolean' },
          content: { type: 'string' },
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 6. ao_review_e1_and_export_proposal（§2.5-6）
// ---------------------------------------------------------------------------
export const AO_REVIEW_E1_AND_EXPORT_PROPOSAL_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id', 'action'],
  properties: {
    product_id: { type: 'string' },
    action: { type: 'string', enum: ['inspect', 'adopt_v2_b', 'export_proposal'] },
    adopted_benefit_terms: { type: 'array', items: { type: 'string' } },
    approved_by: { type: 'string' },
  },
  additionalProperties: false,
});

export const AO_REVIEW_E1_AND_EXPORT_PROPOSAL_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id', 'scope', 'clustering_unlocked', 'anomaly_tag'],
  properties: {
    product_id: { type: 'string' },
    scope: { type: 'string', const: 'product_global_only' },
    clustering_unlocked: { type: 'boolean' },
    new_positive_terms: { type: 'array', items: { type: 'string' } },
    size_warning_to_m5: { type: ['string', 'null'] },
    planning_redesign_note: { type: ['string', 'null'] },
    anomaly_tag: {
      type: 'string',
      enum: ['normal', 'high_score_low_sale', 'low_score_hit'],
    },
    evolution_id: { type: ['string', 'null'] },
    governance_proposal_bundle: { type: ['object', 'null'] },
  },
});

// ---------------------------------------------------------------------------
// 7. ao_predict_channel_allocation（§2.5-7）
// ---------------------------------------------------------------------------
export const AO_PREDICT_CHANNEL_ALLOCATION_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['product_ids', 'candidate_entity_ids'],
  properties: {
    product_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
    candidate_entity_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
    persist_ledger: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const AO_PREDICT_CHANNEL_ALLOCATION_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['external_model_version', 'feature_scope', 'recommendations'],
  properties: {
    external_model_version: { type: 'string' },
    feature_scope: { type: 'string', const: 'pre_launch_only' },
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'product_id',
          'predicted_pls_code',
          'target_entity_id',
          'match_score',
          'priority_tier',
          'suggested_initial_alloc_ratio',
        ],
        properties: {
          product_id: { type: 'string' },
          predicted_pls_code: { type: 'string' },
          target_entity_id: { type: 'string' },
          match_score: { type: 'number' },
          priority_tier: { type: 'string', enum: ['S', 'A', 'B'] },
          suggested_initial_alloc_ratio: { type: 'number' },
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 8. ao_audit_channel_transfer_and_eval（§2.5-8）
// ---------------------------------------------------------------------------
export const AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_INPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id', 'action'],
  properties: {
    product_id: { type: 'string' },
    action: { type: 'string', enum: ['audit', 'adopt', 'reject', 'export_deviation'] },
    ledger_id: { type: 'string', description: 'adopt/reject 时必填' },
    decision_note: { type: 'string' },
    decided_by: { type: 'string' },
  },
  additionalProperties: false,
});

export const AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_OUTPUT_SCHEMA: RuntimeJsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id', 'buyer_uv', 'transfer_suggestions', 'deviation_eval'],
  properties: {
    product_id: { type: 'string' },
    buyer_uv: { type: 'integer', minimum: 2000 },
    transfer_suggestions: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'ledger_id',
          'source_shop_id',
          'source_match_score',
          'source_stock_qty',
          'target_shop_id',
          'target_match_score',
          'match_delta',
          'suggested_transfer_qty',
          'decision_status',
        ],
        properties: {
          ledger_id: { type: 'string' },
          source_shop_id: { type: 'string' },
          source_match_score: { type: 'number' },
          source_stock_qty: { type: 'integer' },
          target_shop_id: { type: 'string' },
          target_match_score: { type: 'number' },
          match_delta: { type: 'number' },
          suggested_transfer_qty: { type: 'integer' },
          decision_status: { type: 'string', enum: ['pending', 'adopted', 'rejected'] },
        },
      },
    },
    deviation_eval: {
      type: ['object', 'null'],
      description: '当存在历史路径 A 预测快照时返回双轨物理隔离偏差报告',
      properties: {
        pred_portrait_snapshot: { type: 'object' },
        obs_portrait_snapshot: { type: 'object' },
        mae_dim: { type: 'number' },
        topk_overlap: { type: 'number' },
        report_id: { type: 'string' },
      },
    },
  },
});

const AO_CHECK_AUDIENCE_AND_PLS_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_check_audience_and_pls' as const,
  description:
    'M1 人群安检与 PLS 融合：单平台仅出 proxy 参考画像并禁用跨平台融合总分，三平台全红灯 unsupported 阻断进入 M3。',
  inputSchema: AO_CHECK_AUDIENCE_AND_PLS_INPUT_SCHEMA,
  outputSchema: AO_CHECK_AUDIENCE_AND_PLS_OUTPUT_SCHEMA,
});

const AO_DRAFT_AND_APPROVE_E0_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_draft_and_approve_e0' as const,
  description:
    'M2 商品 E0 反编造校验与人工审批：草稿强制为 ai_draft，仅显式 approve + reviewer_id 可跃迁 approved。',
  inputSchema: AO_DRAFT_AND_APPROVE_E0_INPUT_SCHEMA,
  outputSchema: AO_DRAFT_AND_APPROVE_E0_OUTPUT_SCHEMA,
});

const AO_EVAL_MAP_AND_PUSH_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_eval_map_and_push' as const,
  description:
    'M3 单款双向 MAP 评估与软拦截流转：unsupported 直接拒绝，pre_launch 只读 F，7.0 折红线与 Q4 红区放行原因硬拦截。',
  inputSchema: AO_EVAL_MAP_AND_PUSH_INPUT_SCHEMA,
  outputSchema: AO_EVAL_MAP_AND_PUSH_OUTPUT_SCHEMA,
});

const AO_OPTIMIZE_ASSORTMENT_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_optimize_assortment' as const,
  description:
    'M4 波段货盘体检与排品推演：Q4 / 0 评价 / 主推断码三颗结构红灯，自动踢出补位，直播场景按 4 段序输出。',
  inputSchema: AO_OPTIMIZE_ASSORTMENT_INPUT_SCHEMA,
  outputSchema: AO_OPTIMIZE_ASSORTMENT_OUTPUT_SCHEMA,
});

const AO_ISSUE_CONTENT_WORKORDER_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_issue_content_workorder' as const,
  description:
    'M5 5 渠道 FABE 工单校验与签发：E1<30 走 E0 轨需已批准记录，7.0 折红线，锁定只读 F/A 并签发 CG-YYMM-NNNNN。',
  inputSchema: AO_ISSUE_CONTENT_WORKORDER_INPUT_SCHEMA,
  outputSchema: AO_ISSUE_CONTENT_WORKORDER_OUTPUT_SCHEMA,
});

const AO_REVIEW_E1_AND_EXPORT_PROPOSAL_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_review_e1_and_export_proposal' as const,
  description:
    'M6 E1 口碑聚类与治理提案导出：≥14 天且 ≥20 条才解锁聚类，支持款级异常捞取、V2 实证 B 升级与提案包（不写回三仓）。',
  inputSchema: AO_REVIEW_E1_AND_EXPORT_PROPOSAL_INPUT_SCHEMA,
  outputSchema: AO_REVIEW_E1_AND_EXPORT_PROPOSAL_OUTPUT_SCHEMA,
});

const AO_PREDICT_CHANNEL_ALLOCATION_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_predict_channel_allocation' as const,
  description:
    'M7 路径 A 外部新品预测分货：严格 pre_launch_only 特征域调用外部模型，模型不可用或超时显式报错且拒出假画像。',
  inputSchema: AO_PREDICT_CHANNEL_ALLOCATION_INPUT_SCHEMA,
  outputSchema: AO_PREDICT_CHANNEL_ALLOCATION_OUTPUT_SCHEMA,
});

const AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_TOOL: RuntimeToolSchema = Object.freeze({
  name: 'ao_audit_channel_transfer_and_eval' as const,
  description:
    'M7 路径 B 在售货渠审计与双轨验真：UV<2000 强制样本不足，仅低匹配高库存调出门店向高匹配门店出调拨建议，预测与观察画像物理隔离。',
  inputSchema: AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_INPUT_SCHEMA,
  outputSchema: AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_OUTPUT_SCHEMA,
});

/** 8 工具清单（顺序即规格 §2.5 的 1–8），供 tools/list 与 CLI 子命令注册共用。 */
export const RUNTIME_TOOL_SCHEMAS: readonly RuntimeToolSchema[] = Object.freeze([
  AO_CHECK_AUDIENCE_AND_PLS_TOOL,
  AO_DRAFT_AND_APPROVE_E0_TOOL,
  AO_EVAL_MAP_AND_PUSH_TOOL,
  AO_OPTIMIZE_ASSORTMENT_TOOL,
  AO_ISSUE_CONTENT_WORKORDER_TOOL,
  AO_REVIEW_E1_AND_EXPORT_PROPOSAL_TOOL,
  AO_PREDICT_CHANNEL_ALLOCATION_TOOL,
  AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_TOOL,
]);

/** 按工具名索引的同一批对象（身份不变，避免第二份 Schema 漂移）。 */
export const RUNTIME_TOOL_SCHEMA_BY_NAME: Readonly<
  Record<RuntimeToolName, RuntimeToolSchema>
> = Object.freeze({
  ao_check_audience_and_pls: AO_CHECK_AUDIENCE_AND_PLS_TOOL,
  ao_draft_and_approve_e0: AO_DRAFT_AND_APPROVE_E0_TOOL,
  ao_eval_map_and_push: AO_EVAL_MAP_AND_PUSH_TOOL,
  ao_optimize_assortment: AO_OPTIMIZE_ASSORTMENT_TOOL,
  ao_issue_content_workorder: AO_ISSUE_CONTENT_WORKORDER_TOOL,
  ao_review_e1_and_export_proposal: AO_REVIEW_E1_AND_EXPORT_PROPOSAL_TOOL,
  ao_predict_channel_allocation: AO_PREDICT_CHANNEL_ALLOCATION_TOOL,
  ao_audit_channel_transfer_and_eval: AO_AUDIT_CHANNEL_TRANSFER_AND_EVAL_TOOL,
});