import { describe, expect, it } from 'vitest';
import {
  RUNTIME_TOOL_NAMES,
  RUNTIME_TOOL_SCHEMAS,
  RUNTIME_TOOL_SCHEMA_BY_NAME,
} from './runtime.js';
import type { RuntimeToolName } from './runtime.js';

/**
 * 期望值按 v2 规格书 §2.5（`docs/prd/ao-workbench-v2-agent-spec.md` 行 489–868）独立转写，
 * 不复用实现中的对象引用，避免「同一份错误被复制两次」的自证。
 * `outputSchema` 为成功 `data` 的形状（spec §16.2 R2：逐字声明，信封经 content/CLI 承载）。
 */
interface ExpectedTool {
  readonly description: string;
  readonly inputSchema: unknown;
  readonly outputSchema: unknown;
}

const EXPECTED_TOOLS: Readonly<Record<RuntimeToolName, ExpectedTool>> = {
  ao_check_audience_and_pls: {
    description:
      'M1 人群安检与 PLS 融合：单平台仅出 proxy 参考画像并禁用跨平台融合总分，三平台全红灯 unsupported 阻断进入 M3。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
  ao_draft_and_approve_e0: {
    description:
      'M2 商品 E0 反编造校验与人工审批：草稿强制为 ai_draft，仅显式 approve + reviewer_id 可跃迁 approved。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
  ao_eval_map_and_push: {
    description:
      'M3 单款双向 MAP 评估与软拦截流转：unsupported 直接拒绝，pre_launch 只读 F，7.0 折红线与 Q4 红区放行原因硬拦截。',
    inputSchema: {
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
    },
    outputSchema: {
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
        feature_scope_used: {
          type: 'string',
          enum: ['pre_launch_f_only', 'post_launch_full'],
        },
        discount_floor_applied: { type: 'number' },
        size_warning: { type: 'boolean' },
        recommended_action: { type: 'string' },
        pushed: { type: 'boolean' },
        override_audit_id: { type: ['string', 'null'] },
      },
    },
  },
  ao_optimize_assortment: {
    description:
      'M4 波段货盘体检与排品推演：Q4 / 0 评价 / 主推断码三颗结构红灯，自动踢出补位，直播场景按 4 段序输出。',
    inputSchema: {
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
        candidate_product_ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
        },
        auto_replace_risks: { type: 'boolean', default: false },
        persist_plan: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  ao_issue_content_workorder: {
    description:
      'M5 5 渠道 FABE 工单校验与签发：E1<30 走 E0 轨需已批准记录，7.0 折红线，锁定只读 F/A 并签发 CG-YYMM-NNNNN。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
  ao_review_e1_and_export_proposal: {
    description:
      'M6 E1 口碑聚类与治理提案导出：≥14 天且 ≥20 条才解锁聚类，支持款级异常捞取、V2 实证 B 升级与提案包（不写回三仓）。',
    inputSchema: {
      type: 'object',
      required: ['product_id', 'action'],
      properties: {
        product_id: { type: 'string' },
        action: { type: 'string', enum: ['inspect', 'adopt_v2_b', 'export_proposal'] },
        adopted_benefit_terms: { type: 'array', items: { type: 'string' } },
        approved_by: { type: 'string' },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  ao_predict_channel_allocation: {
    description:
      'M7 路径 A 外部新品预测分货：严格 pre_launch_only 特征域调用外部模型，模型不可用或超时显式报错且拒出假画像。',
    inputSchema: {
      type: 'object',
      required: ['product_ids', 'candidate_entity_ids'],
      properties: {
        product_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
        candidate_entity_ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
        persist_ledger: { type: 'boolean', default: true },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  ao_audit_channel_transfer_and_eval: {
    description:
      'M7 路径 B 在售货渠审计与双轨验真：UV<2000 强制样本不足，仅低匹配高库存调出门店向高匹配门店出调拨建议，预测与观察画像物理隔离。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
};

const EXPECTED_NAMES: readonly RuntimeToolName[] = [
  'ao_check_audience_and_pls',
  'ao_draft_and_approve_e0',
  'ao_eval_map_and_push',
  'ao_optimize_assortment',
  'ao_issue_content_workorder',
  'ao_review_e1_and_export_proposal',
  'ao_predict_channel_allocation',
  'ao_audit_channel_transfer_and_eval',
];

describe('运行态 8 工具 JSON Schema 单一真源（AO-P2-01 / spec §6.1）', () => {
  it('工具名恰为规格 §2.5 的 1–8 顺序', () => {
    expect([...RUNTIME_TOOL_NAMES]).toEqual(EXPECTED_NAMES);
    expect(RUNTIME_TOOL_SCHEMAS.map((tool) => tool.name)).toEqual(EXPECTED_NAMES);
  });

  it('按名索引与清单是同一批对象（身份不变，避免第二份 Schema 漂移）', () => {
    expect(Object.keys(RUNTIME_TOOL_SCHEMA_BY_NAME).sort()).toEqual([...EXPECTED_NAMES].sort());
    for (const tool of RUNTIME_TOOL_SCHEMAS) {
      expect(RUNTIME_TOOL_SCHEMA_BY_NAME[tool.name]).toBe(tool);
    }
  });

  it.each(EXPECTED_NAMES.map((name) => [name] as const))(
    '%s 的 inputSchema / outputSchema 与规格 §2.5 逐字一致',
    (name) => {
      const tool = RUNTIME_TOOL_SCHEMA_BY_NAME[name];
      expect(tool).toBeDefined();
      expect(tool.description).toBe(EXPECTED_TOOLS[name].description);
      expect(tool.inputSchema).toStrictEqual(EXPECTED_TOOLS[name].inputSchema);
      expect(tool.outputSchema).toStrictEqual(EXPECTED_TOOLS[name].outputSchema);
    },
  );

  it('Schema 全部深冻结（清单、按名索引与逐层属性均不可改写）', () => {
    expect(Object.isFrozen(RUNTIME_TOOL_NAMES)).toBe(true);
    expect(Object.isFrozen(RUNTIME_TOOL_SCHEMAS)).toBe(true);
    expect(Object.isFrozen(RUNTIME_TOOL_SCHEMA_BY_NAME)).toBe(true);
    for (const tool of RUNTIME_TOOL_SCHEMAS) {
      expect(Object.isFrozen(tool)).toBe(true);
      expect(Object.isFrozen(tool.inputSchema)).toBe(true);
      expect(Object.isFrozen(tool.outputSchema)).toBe(true);
      expect(Object.isFrozen(tool.inputSchema.properties)).toBe(true);
      expect(Object.isFrozen(tool.outputSchema.required)).toBe(true);
    }
  });

  it('关键契约钉值：required / const / enum / 数值边界逐项独立复核', () => {
    /** 测试侧独立声明的 Schema 节点视图（含运行态追加的数组长度关键字）。 */
    interface SchemaNode {
      readonly type?: string | readonly string[];
      readonly enum?: readonly unknown[];
      readonly const?: unknown;
      readonly required?: readonly string[];
      readonly properties?: Readonly<Record<string, SchemaNode>>;
      readonly additionalProperties?: boolean;
      readonly default?: unknown;
      readonly description?: string;
      readonly minimum?: number;
      readonly maximum?: number;
      readonly minLength?: number;
      readonly pattern?: string;
      readonly minItems?: number;
      readonly maxItems?: number;
    }

    const m1Input = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_check_audience_and_pls.inputSchema as SchemaNode;
    expect(m1Input.required).toEqual(['entity_type', 'entity_id']);
    expect(m1Input.additionalProperties).toBe(false);
    expect(m1Input.properties?.['compare_entity_ids']?.maxItems).toBe(2);

    const m1Output = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_check_audience_and_pls.outputSchema as SchemaNode;
    expect(m1Output.required).toEqual([
      'assessment_id',
      'gate_status',
      'allow_enter_m3',
      'platform_lights',
      'pls_code',
    ]);
    expect(m1Output.properties?.['cross_platform_scores']?.description).toBe(
      'proxy 与 unsupported 状态下严格为 null',
    );

    const m3Input = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_eval_map_and_push.inputSchema as SchemaNode;
    expect(m3Input.properties?.['proposed_discount']).toEqual({
      type: 'number',
      minimum: 0.1,
      maximum: 1.0,
      default: 1.0,
    });
    expect(m3Input.properties?.['q4_override_reason']?.minLength).toBe(10);
    expect(m3Input.properties?.['push_target']?.enum).toEqual(['none', 'M4', 'M5']);

    const m4Input = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_optimize_assortment.inputSchema as SchemaNode;
    expect(m4Input.properties?.['scene']?.enum).toEqual([
      'store_normal',
      'store_promo',
      'live_normal',
      'live_promo',
    ]);
    expect(m4Input.properties?.['target_slots_k']).toEqual({
      type: 'integer',
      minimum: 1,
      maximum: 200,
    });
    expect(m4Input.properties?.['candidate_product_ids']?.minItems).toBe(1);

    const m5Input = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_issue_content_workorder.inputSchema as SchemaNode;
    expect(m5Input.properties?.['channel_code']?.enum).toEqual([
      'douyin_short_video',
      'douyin_live',
      'tmall_jd_pdp',
      'private_domain_1v1',
      'offline_store',
    ]);
    const m5Output = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_issue_content_workorder.outputSchema as SchemaNode;
    expect(m5Output.properties?.['work_order_code']?.pattern).toBe('^CG-\\d{4}-\\d{5}$');

    const m6Output = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_review_e1_and_export_proposal
      .outputSchema as SchemaNode;
    expect(m6Output.properties?.['scope']?.const).toBe('product_global_only');

    const m7aInput = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_predict_channel_allocation
      .inputSchema as SchemaNode;
    expect(m7aInput.properties?.['product_ids']?.minItems).toBe(1);
    expect(m7aInput.properties?.['candidate_entity_ids']?.minItems).toBe(1);
    const m7aOutput = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_predict_channel_allocation
      .outputSchema as SchemaNode;
    expect(m7aOutput.properties?.['feature_scope']).toEqual({
      type: 'string',
      const: 'pre_launch_only',
    });

    const m7bInput = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_audit_channel_transfer_and_eval
      .inputSchema as SchemaNode;
    expect(m7bInput.properties?.['action']?.enum).toEqual([
      'audit',
      'adopt',
      'reject',
      'export_deviation',
    ]);
    const m7bOutput = RUNTIME_TOOL_SCHEMA_BY_NAME.ao_audit_channel_transfer_and_eval
      .outputSchema as SchemaNode;
    expect(m7bOutput.properties?.['buyer_uv']).toEqual({ type: 'integer', minimum: 2000 });
  });
});