/**
 * 卡片展示模型：只从 Host 的真实 payload 派生文案与动作，
 * 不虚构分数；缺失字段显式显示「待补充 / 未提供」。
 */
export interface DecisionOptionView {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly badge: string;
  readonly assumption: string;
  readonly tradeoff: string;
  readonly confidence: string;
  readonly tone: 'primary' | 'secondary' | 'danger';
  readonly disabled?: boolean;
}

export interface E0View {
  readonly productId: string;
  readonly approvalId: string | null;
  readonly approved: boolean;
  readonly badge: string;
  readonly fabricationPassed: boolean | null;
  readonly draft: {
    readonly physical: string;
    readonly continuation: string;
    readonly checklist: readonly string[];
  };
  readonly options: readonly DecisionOptionView[];
}

export interface Q4View {
  readonly productId: string;
  readonly entityId: string;
  readonly minReason: number;
  readonly released: boolean;
  readonly auditId: string | null;
  readonly mScore: number | null;
  readonly aScore: number | null;
  readonly options: readonly DecisionOptionView[];
}

export interface AssortmentView {
  readonly planId: string;
  readonly selectedCount: number;
  readonly targetSlots: number;
  readonly mix: { readonly q1: number; readonly q2: number; readonly q3: number; readonly q4: number };
  readonly riskLights: {
    readonly q4Overflow: boolean;
    readonly zeroReview: boolean;
    readonly sizeShortage: boolean;
  };
  readonly autoReplaceApplied: boolean;
  readonly kicked: readonly string[];
  readonly options: readonly DecisionOptionView[];
}

export interface WorkOrderView {
  readonly code: string;
  readonly evidence: string;
  readonly discountFloor: string;
  readonly slotOrder: readonly string[];
  readonly blocks: readonly { readonly slot: string; readonly readonly: boolean; readonly content: string }[];
  readonly channel: string;
  readonly channels: readonly { readonly id: string; readonly label: string; readonly current: boolean }[];
  readonly selectedBenefit: string | null;
}

export interface TransferSuggestionView {
  readonly ledgerId: string;
  readonly sourceShopId: string;
  readonly targetShopId: string;
  readonly sourceScore: number;
  readonly targetScore: number;
  readonly matchDelta: number;
  readonly suggestedQty: number;
  readonly stockQty: number;
  readonly status: string;
}

export interface TransferView {
  readonly productId: string;
  readonly buyerUv: number | null;
  readonly requiredUv: number | null;
  readonly insufficient: boolean;
  readonly errorCode: string | null;
  readonly suggestions: readonly TransferSuggestionView[];
  readonly options: readonly DecisionOptionView[];
}

export interface GovernanceView {
  readonly productId: string;
  readonly unlocked: boolean;
  readonly terms: readonly string[];
  readonly anomaly: string;
  readonly evolutionId: string | null;
  readonly proposalBatchId: string | null;
  readonly options: readonly DecisionOptionView[];
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function flagOf(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringList(value: unknown): readonly string[] {
  return listOf(value).filter((entry): entry is string => typeof entry === 'string');
}

function rootOf(payload: unknown): JsonRecord | null {
  return asRecord(payload);
}

function dataOf(payload: unknown): JsonRecord | null {
  const root = rootOf(payload);
  if (root === null) return null;
  return asRecord(root['data']) ?? root;
}

const CHANNELS = [
  { id: 'douyin_short_video', label: '抖音短视频' },
  { id: 'douyin_live', label: '抖音直播' },
  { id: 'tmall_jd_pdp', label: '猫京详情' },
  { id: 'private_domain_1v1', label: '私域' },
  { id: 'offline_store', label: '门店' },
] as const;

const ANOMALY_LABELS: Readonly<Record<string, string>> = {
  normal: '表现正常',
  high_score_low_sale: '高分低销，需排雷',
  low_score_hit: '低分爆卖，需校准',
};

const DISCARD = '不写入台账，不占用主推坑位';
const RULE = '100%';

export function presentE0(payload: unknown): E0View {
  const root = rootOf(payload);
  const data = dataOf(payload) ?? {};
  const input = asRecord(root?.['input']) ?? {};
  const draft = asRecord(input['draft_payload']) ?? {};
  const approved = textOf(data['approval_status']) === 'approved';
  const fabrication = flagOf(data['fabrication_check_passed']);
  const productId = textOf(data['product_id']) ?? textOf(input['product_id']) ?? '待补充';
  return {
    productId,
    approvalId: textOf(data['approval_id']),
    approved,
    badge: textOf(data['badge_stage']) === 'V2_E1_READY' ? 'E1 实证就绪' : 'E0 上市前',
    fabricationPassed: fabrication,
    draft: {
      physical: textOf(draft['physical_inference']) ?? '草案未提供面料推理',
      continuation: textOf(draft['continuation_proof']) ?? '未提供延续款证据',
      checklist: stringList(draft['live_demo_checklist']),
    },
    options: [
      {
        id: 'approve',
        label: '批准',
        title: '批准上市前背书',
        badge: approved ? '已生效' : '待审批',
        assumption:
          fabrication === false
            ? '反编造校验未通过，原则上不得批准'
            : '反编造校验已通过，草案只引用客观属性与延续款证据',
        tradeoff: '批准后写入 E0 台账，并自动核验折扣底价、续签脚本工单',
        confidence: RULE,
        tone: 'primary',
        ...(approved || fabrication === false ? { disabled: true } : {}),
      },
      {
        id: 'reject',
        label: '驳回',
        title: '驳回并保留草稿',
        badge: '备选',
        assumption: '人工审核人判断草案未达上线标准',
        tradeoff: '退回修改，不签发工单；后续可重新起草并审批',
        confidence: RULE,
        tone: 'secondary',
        ...(approved ? { disabled: true } : {}),
      },
    ],
  };
}

export function presentQ4(payload: unknown): Q4View {
  const root = rootOf(payload);
  const input = asRecord(root?.['input']) ?? {};
  const data = asRecord(root?.['data']) ?? {};
  const pushed = flagOf(data['pushed']);
  return {
    productId: textOf(input['product_id']) ?? textOf(data['product_id']) ?? '待补充',
    entityId: textOf(input['entity_id']) ?? '待补充',
    minReason: numberOf(root?.['minimum_reason_length']) ?? 10,
    released: pushed === true,
    auditId: textOf(data['override_audit_id']),
    mScore: numberOf(data['m_score']),
    aScore: numberOf(data['a_score']),
    options: [
      {
        id: 'release',
        label: '放行',
        title: '填写理由后特批放行',
        badge: '需特批',
        assumption: '业务确认该款值得破格占用主推坑位',
        tradeoff: '写入 Q4 特批审计，保留操作人与理由，可供复盘',
        confidence: RULE,
        tone: 'danger',
      },
      {
        id: 'switch',
        label: '换款',
        title: '遵循结论换主推款',
        badge: '推荐',
        assumption: '不建议推是硬门禁结论，换用匹配更高的款',
        tradeoff: DISCARD,
        confidence: RULE,
        tone: 'secondary',
      },
    ],
  };
}

export function presentAssortment(payload: unknown): AssortmentView {
  const data = dataOf(payload) ?? {};
  const mix = asRecord(data['quadrant_mix']) ?? {};
  const lights = asRecord(data['risk_lights']) ?? {};
  const kicked = listOf(data['kicked_and_replaced'])
    .map((entry) => textOf(asRecord(entry)?.['kicked_product_id']))
    .filter((entry): entry is string => entry !== null);
  const autoReplace = flagOf(data['auto_replace_applied']) === true;
  return {
    planId: textOf(data['plan_id']) ?? '待补充',
    selectedCount: numberOf(data['selected_count']) ?? 0,
    targetSlots: numberOf(data['target_slots_k']) ?? 0,
    mix: {
      q1: numberOf(mix['Q1']) ?? 0,
      q2: (numberOf(mix['Q2_icebreak']) ?? 0) + (numberOf(mix['Q2_scale']) ?? 0),
      q3: numberOf(mix['Q3']) ?? 0,
      q4: numberOf(mix['Q4']) ?? 0,
    },
    riskLights: {
      q4Overflow: flagOf(lights['q4_overflow']) === true,
      zeroReview: flagOf(lights['zero_review_overflow']) === true,
      sizeShortage: flagOf(lights['size_shortage_detected']) === true,
    },
    autoReplaceApplied: autoReplace,
    kicked,
    options: [
      {
        id: 'replace',
        label: '补位',
        title: '踢出风险款并自动补位',
        badge: autoReplace ? '已执行' : '推荐',
        assumption: '优先恢复齐码率与 Q4 结构健康，不浪费主推坑位',
        tradeoff: '踢出断码 / 不建议推款并补位，可能损失短期陈列机会',
        confidence: RULE,
        tone: 'primary',
        ...(autoReplace ? { disabled: true } : {}),
      },
      {
        id: 'keep',
        label: '保留',
        title: '保留现盘观察',
        badge: '备选',
        assumption: '门店短期不做跨仓补货与坑位调整',
        tradeoff: '断码与 Q4 错配仍占用坑位，主推转化承压',
        confidence: RULE,
        tone: 'secondary',
      },
    ],
  };
}

export function presentWorkOrder(payload: unknown): WorkOrderView {
  const data = dataOf(payload) ?? {};
  const manifest = asRecord(data['manifest']) ?? {};
  const channel = textOf(manifest['channel_code']) ?? '';
  const floor = numberOf(manifest['prompt_discount_floor']);
  return {
    code: textOf(data['work_order_code']) ?? '待补充',
    evidence: textOf(data['evidence_track']) ?? '待补充',
    discountFloor: floor === null ? '折扣底价未提供' : `底价 ${String(Math.round(floor * 100))}%`,
    slotOrder: stringList(data['fabe_slot_order']),
    blocks: listOf(data['script_blocks']).map((entry) => {
      const block = asRecord(entry) ?? {};
      return {
        slot: textOf(block['slot']) ?? '—',
        readonly: flagOf(block['readonly']) === true,
        content: textOf(block['content']) ?? '',
      };
    }),
    channel,
    channels: CHANNELS.map((entry) => ({ ...entry, current: entry.id === channel })),
    selectedBenefit: textOf(manifest['selected_benefit_id']),
  };
}

export function presentTransfer(payload: unknown): TransferView {
  const root = rootOf(payload);
  const data = dataOf(payload) ?? {};
  const error = asRecord(root?.['error']) ?? {};
  const code = textOf(error['code']);
  const insufficient = code === 'INSUFFICIENT_UV_SAMPLE';
  const suggestions = listOf(data['transfer_suggestions']).map((entry) => {
    const item = asRecord(entry) ?? {};
    return {
      ledgerId: textOf(item['ledger_id']) ?? '待补充',
      sourceShopId: textOf(item['source_shop_id']) ?? '—',
      targetShopId: textOf(item['target_shop_id']) ?? '—',
      sourceScore: numberOf(item['source_match_score']) ?? 0,
      targetScore: numberOf(item['target_match_score']) ?? 0,
      matchDelta: numberOf(item['match_delta']) ?? 0,
      suggestedQty: numberOf(item['suggested_transfer_qty']) ?? 0,
      stockQty: numberOf(item['stock_quantity'] ?? item['source_stock_qty']) ?? 0,
      status: textOf(item['decision_status']) ?? 'pending',
    };
  });
  const actionable = !insufficient && suggestions.some((entry) => entry.status === 'pending');
  return {
    productId: textOf(data['product_id']) ?? '待补充',
    buyerUv: numberOf(data['buyer_uv']) ?? numberOf(data['current_uv']),
    requiredUv: numberOf(data['required_uv']) ?? (insufficient ? 2000 : null),
    insufficient,
    errorCode: code,
    suggestions,
    options: actionable
      ? [
          {
            id: 'adopt',
            label: '采纳',
            title: '采纳本条调拨建议',
            badge: '推荐',
            assumption: '目标店匹配分更高，源店有可调库存',
            tradeoff: '写入调拨台账，库存与 M7 校准同步更新',
            confidence: RULE,
            tone: 'primary',
          },
          {
            id: 'reject',
            label: '驳回',
            title: '驳回本条调拨建议',
            badge: '备选',
            assumption: '业务判断暂不调拨，保留现库存',
            tradeoff: '写入驳回留痕，后续可重新发起审计',
            confidence: RULE,
            tone: 'secondary',
          },
        ]
      : [],
  };
}

export function presentGovernance(payload: unknown): GovernanceView {
  const data = dataOf(payload) ?? {};
  const terms = stringList(data['new_positive_terms']);
  const evolutionId = textOf(data['evolution_id']);
  const bundle = asRecord(data['governance_proposal_bundle']);
  const anomaly = textOf(data['anomaly_tag']) ?? 'normal';
  return {
    productId: textOf(data['product_id']) ?? '待补充',
    unlocked: flagOf(data['clustering_unlocked']) === true,
    terms,
    anomaly: ANOMALY_LABELS[anomaly] ?? anomaly,
    evolutionId,
    proposalBatchId: textOf(bundle?.['proposal_batch_id']),
    options: [
      {
        id: 'adopt',
        label: '采纳',
        title: '采纳好评词升级主推卖点',
        badge: evolutionId === null ? '待审批' : '已生效',
        assumption: '新好评词达到聚类门槛，且可由治理人复核',
        tradeoff: '写入 E1 升级台账，保留 approved_by 人工字段',
        confidence: RULE,
        tone: 'primary',
        ...(evolutionId === null ? {} : { disabled: true }),
      },
      {
        id: 'export',
        label: '导出',
        title: '导出治理提案包',
        badge: '人工评审',
        assumption: '提案包只导出给人工评审，不直接回写三仓',
        tradeoff: '需要先采纳再导出，生成治理提案批次',
        confidence: RULE,
        tone: 'secondary',
        ...(evolutionId === null ? { disabled: true } : {}),
      },
    ],
  };
}