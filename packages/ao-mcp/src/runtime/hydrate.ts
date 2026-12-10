/**
 * 运行态 hydration：瘦入参 + 合成输入束 → `@ao/core` 富内核输入（spec §6.2 / D2）。
 *
 * - 轻量校验 §2.5 `inputSchema` 约束（required / enum / ranges / 数组长度），深校验留给内核；
 * - 富字段（商品卡 / 画像 / audience / motivation / 库存 / 候选实体）取自合成输入束，
 *   绝不即时编造；
 * - 未知 id / 合成集无此实体 → 抛 `RuntimeToolError('RUNTIME_ENTITY_NOT_FOUND')`，
 *   绝不返回 0 / 固定分 / 占位伪装完整能力；
 * - 输入形态与 Schema 不符（缺必填、枚举越界、区间越界、动作不接受的字段）→
 *   `RuntimeToolError('RUNTIME_INPUT_INVALID')`；
 * - 纯函数：不读时钟、不写库、不调用内核。
 */
import type {
  M1Input,
  M2DraftPayload,
  M2Input,
  M2ProductCard,
  M3Input,
  M4Candidate,
  M4Input,
  M4Scene,
  M5ChannelCode,
  M5Input,
  M6Input,
  M7AuditInput,
  M7PredictInput,
} from '@ao/core';
import type { RuntimeBundleSource, RuntimeEntityType } from './bundles.js';

export type RuntimeToolErrorCode = 'RUNTIME_ENTITY_NOT_FOUND' | 'RUNTIME_INPUT_INVALID';

/** 运行态工具的 Fail-Closed 错误；`code` 供 MCP / CLI 层映射为工具错误。 */
export class RuntimeToolError extends Error {
  readonly code: RuntimeToolErrorCode;

  constructor(code: RuntimeToolErrorCode, message: string) {
    super(message);
    this.name = 'RuntimeToolError';
    this.code = code;
  }
}

type Args = Readonly<Record<string, unknown>>;

function describe(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function invalid(message: string): never {
  throw new RuntimeToolError('RUNTIME_INPUT_INVALID', message);
}

function notFound(message: string): never {
  throw new RuntimeToolError('RUNTIME_ENTITY_NOT_FOUND', message);
}

function asRecord(args: unknown): Args {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    invalid(`入参必须是 JSON 对象；实际收到 ${describe(args)}`);
  }
  return args as Args;
}

function requireString(record: Args, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(`${key} 必须是非空字符串；实际收到 ${describe(value)}`);
  }
  return value;
}

function optionalString(record: Args, key: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(`${key} 提供时必须是非空字符串；实际收到 ${describe(value)}`);
  }
  return value;
}

function optionalStringOrNull(record: Args, key: string): string | null | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(`${key} 必须是字符串或 null；实际收到 ${describe(value)}`);
  }
  return value;
}

function requireEnum<T extends string>(record: Args, key: string, allowed: readonly T[]): T {
  const value = record[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    invalid(`${key} 必须是 ${allowed.join(' / ')} 之一；实际收到 ${describe(value)}`);
  }
  return value as T;
}

function optionalEnum<T extends string>(
  record: Args,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    invalid(`${key} 必须是 ${allowed.join(' / ')} 之一；实际收到 ${describe(value)}`);
  }
  return value as T;
}

function optionalBoolean(record: Args, key: string): boolean | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    invalid(`${key} 必须是布尔值；实际收到 ${describe(value)}`);
  }
  return value;
}

function requireNumberInRange(record: Args, key: string, min: number, max: number): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    invalid(`${key} 必须是 [${min}, ${max}] 内的有限数字；实际收到 ${describe(value)}`);
  }
  return value;
}

function optionalNumberInRange(
  record: Args,
  key: string,
  min: number,
  max: number,
): number | undefined {
  if (record[key] === undefined) return undefined;
  return requireNumberInRange(record, key, min, max);
}

function requireIntegerInRange(record: Args, key: string, min: number, max: number): number {
  const value = record[key];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    invalid(`${key} 必须是 ${min}–${max} 内的整数；实际收到 ${describe(value)}`);
  }
  return value;
}

function requireStringArray(record: Args, key: string, minItems: number): readonly string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    invalid(`${key} 必须是字符串数组；实际收到 ${describe(value)}`);
  }
  if (value.length < minItems) {
    invalid(`${key} 至少需要 ${minItems} 项；实际收到 ${String(value.length)} 项`);
  }
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      invalid(`${key} 的每一项必须是非空字符串；实际收到 ${describe(item)}`);
    }
  }
  return value as readonly string[];
}

function optionalStringArray(
  record: Args,
  key: string,
  minItems: number,
  maxItems?: number,
): readonly string[] | undefined {
  if (record[key] === undefined) return undefined;
  const value = requireStringArray(record, key, minItems);
  if (maxItems !== undefined && value.length > maxItems) {
    invalid(`${key} 最多 ${maxItems} 项；实际收到 ${String(value.length)} 项`);
  }
  return value;
}

/** 三段式 E0 草案：缺省 continuation_proof 归一为 null；live_demo_checklist 不得缺省或为空。 */
function readDraftPayload(record: Args, key: string): M2DraftPayload {
  const raw = record[key];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    invalid(`${key} 必须是对象；实际收到 ${describe(raw)}`);
  }
  const payload = raw as Args;
  const physicalInference = requireString(payload, 'physical_inference');
  const continuationRaw = payload['continuation_proof'];
  const continuationProof =
    continuationRaw === undefined || continuationRaw === null
      ? null
      : typeof continuationRaw === 'string' && continuationRaw.trim() !== ''
        ? continuationRaw
        : invalid(
            `continuation_proof 必须是字符串或 null；实际收到 ${describe(continuationRaw)}`,
          );
  const checklistRaw = payload['live_demo_checklist'];
  if (checklistRaw === undefined) {
    invalid('live_demo_checklist 必须提供至少一项（不伪造现场演示清单）');
  }
  if (!Array.isArray(checklistRaw) || checklistRaw.length === 0) {
    invalid(`live_demo_checklist 必须是至少含一项的字符串数组；实际收到 ${describe(checklistRaw)}`);
  }
  const checklist: string[] = [];
  for (const item of checklistRaw) {
    if (typeof item !== 'string' || item.trim() === '') {
      invalid(`live_demo_checklist 的每一项必须是非空字符串；实际收到 ${describe(item)}`);
    }
    checklist.push(item);
  }
  return Object.freeze({
    physical_inference: physicalInference,
    continuation_proof: continuationProof,
    live_demo_checklist: Object.freeze(checklist),
  });
}

/** 请求的 SKC 必须与合成商品已登记 SKC 一致（不一致按「合成集无此实体」处理）。 */
function assertSyntheticSkc(product: M2ProductCard, skcId: string | null | undefined): void {
  if (skcId === undefined || skcId === null) return;
  if (product.skc_id === null || product.skc_id === undefined || product.skc_id !== skcId) {
    notFound(
      `合成上游未为商品 ${product.product_id} 登记 SKC ${skcId}；合成集不编造款内 SKC 明细，真实数据接入见 Phase 4 / 后置 Provider 替换`,
    );
  }
}

function productNotFound(productId: string): never {
  return notFound(
    `合成上游无此商品：product_id=${productId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
  );
}

// ---------------------------------------------------------------------------
// M1：ao_check_audience_and_pls
// ---------------------------------------------------------------------------
export function hydrateM1Input(args: unknown, source: RuntimeBundleSource): M1Input {
  const record = asRecord(args);
  const entityType = requireEnum<RuntimeEntityType>(record, 'entity_type', [
    'shop',
    'channel_account',
  ]);
  const entityId = requireString(record, 'entity_id');
  const compare = optionalStringArray(record, 'compare_entity_ids', 0, 2);
  if (compare !== undefined && compare.length > 0) {
    invalid(
      'compare_entity_ids 暂不支持：合成运行态内核无对比安检入参，不静默丢弃对比请求；请单实体逐次调用',
    );
  }
  const viewMode = optionalEnum(record, 'view_mode', ['seed', 'sensitive'] as const);
  const persistSnapshot = optionalBoolean(record, 'persist_snapshot');

  const bundle = source.getM1Bundle({ entity_type: entityType, entity_id: entityId });
  if (bundle === null) {
    notFound(
      `合成上游无此实体或画像：entity_type=${entityType}，entity_id=${entityId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
    );
  }
  return Object.freeze({
    entity_type: bundle.entity_type,
    entity_id: bundle.entity_id,
    portraits_by_platform: bundle.portraits_by_platform,
    pls: bundle.pls,
    ...(viewMode === undefined ? {} : { view_mode: viewMode }),
    ...(persistSnapshot === undefined ? {} : { persist_snapshot: persistSnapshot }),
  });
}

// ---------------------------------------------------------------------------
// M2：ao_draft_and_approve_e0
// ---------------------------------------------------------------------------
export function hydrateM2Input(args: unknown, source: RuntimeBundleSource): M2Input {
  const record = asRecord(args);
  const action = requireEnum(record, 'action', ['save_draft', 'approve', 'reject'] as const);
  const productId = requireString(record, 'product_id');
  const skcId = optionalStringOrNull(record, 'skc_id');

  const bundle = source.getM2Bundle(productId);
  if (bundle === null) productNotFound(productId);
  assertSyntheticSkc(bundle.product, skcId);

  if (action === 'save_draft') {
    const draftPayload = readDraftPayload(record, 'draft_payload');
    return Object.freeze({ action, product: bundle.product, draft_payload: draftPayload });
  }

  const approvalId = requireString(record, 'approval_id');
  const reviewerId = requireString(record, 'reviewer_id');
  const reviewNote = optionalString(record, 'review_note');
  if (action === 'reject') {
    if (record['draft_payload'] !== undefined) {
      invalid('reject 不接受 draft_payload：驳回动作不修改草案正文');
    }
    return Object.freeze({
      action,
      product: bundle.product,
      approval_id: approvalId,
      reviewer_id: reviewerId,
      ...(reviewNote === undefined ? {} : { review_note: reviewNote }),
    });
  }
  const editedPayload =
    record['draft_payload'] === undefined
      ? undefined
      : readDraftPayload(record, 'draft_payload');
  return Object.freeze({
    action,
    product: bundle.product,
    approval_id: approvalId,
    reviewer_id: reviewerId,
    ...(editedPayload === undefined ? {} : { edited_payload: editedPayload }),
    ...(reviewNote === undefined ? {} : { review_note: reviewNote }),
  });
}

// ---------------------------------------------------------------------------
// M3：ao_eval_map_and_push
// ---------------------------------------------------------------------------
export function hydrateM3Input(args: unknown, source: RuntimeBundleSource): M3Input {
  const record = asRecord(args);
  const direction = requireEnum(record, 'direction', [
    'person_to_product',
    'product_to_person',
  ] as const);
  const entityType = requireEnum<RuntimeEntityType>(record, 'entity_type', [
    'shop',
    'channel_account',
  ]);
  const entityId = requireString(record, 'entity_id');
  const productId = requireString(record, 'product_id');
  const proposedDiscount = optionalNumberInRange(record, 'proposed_discount', 0.1, 1.0) ?? 1.0;
  const pushTarget = optionalEnum(record, 'push_target', ['none', 'M4', 'M5'] as const) ?? 'none';
  const operatorId = optionalString(record, 'operator_id');

  const q4Raw = record['q4_override_reason'];
  let q4OverrideReason: string | null | undefined;
  if (q4Raw === undefined) {
    q4OverrideReason = undefined;
  } else if (q4Raw === null) {
    q4OverrideReason = null;
  } else if (typeof q4Raw === 'string') {
    if (q4Raw.length < 10) {
      invalid(
        `q4_override_reason 提供字符串时不得少于 10 个字符；实际 ${String(q4Raw.length)} 个`,
      );
    }
    q4OverrideReason = q4Raw;
  } else {
    invalid(`q4_override_reason 必须是字符串或 null；实际收到 ${describe(q4Raw)}`);
  }

  const bundle = source.getM3Bundle({ entity_id: entityId, product_id: productId });
  if (bundle === null) {
    notFound(
      `合成上游无此实体 × 商品的评估输入束：entity_id=${entityId}，product_id=${productId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
    );
  }
  return Object.freeze({
    direction,
    entity_type: entityType,
    entity_id: entityId,
    product_id: productId,
    product: bundle.product,
    audience: bundle.audience,
    motivation: bundle.motivation,
    proposed_discount: proposedDiscount,
    push_target: pushTarget,
    ...(q4OverrideReason === undefined ? {} : { q4_override_reason: q4OverrideReason }),
    ...(operatorId === undefined ? {} : { operator_id: operatorId }),
  });
}

// ---------------------------------------------------------------------------
// M4：ao_optimize_assortment
// ---------------------------------------------------------------------------
export function hydrateM4Input(args: unknown, source: RuntimeBundleSource): M4Input {
  const record = asRecord(args);
  const entityType = requireEnum<RuntimeEntityType>(record, 'entity_type', [
    'shop',
    'channel_account',
  ]);
  const entityId = requireString(record, 'entity_id');
  const scene = requireEnum<M4Scene>(record, 'scene', [
    'store_normal',
    'store_promo',
    'live_normal',
    'live_promo',
  ]);
  const targetSlotsK = requireIntegerInRange(record, 'target_slots_k', 1, 200);
  const candidateProductIds = requireStringArray(record, 'candidate_product_ids', 1);
  const autoReplaceRisks = optionalBoolean(record, 'auto_replace_risks');
  const persistPlan = optionalBoolean(record, 'persist_plan');

  const bundle = source.getM4Bundle(entityId);
  if (bundle === null) {
    notFound(
      `合成上游无此实体的货盘候选池：entity_id=${entityId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
    );
  }
  const candidates: M4Candidate[] = [];
  for (const productId of candidateProductIds) {
    const candidate = bundle.candidates.find((entry) => entry.product_id === productId);
    if (candidate === undefined) {
      notFound(
        `合成上游候选池无此商品：product_id=${productId}（entity_id=${entityId}）；合成集不编造候选结论`,
      );
    }
    candidates.push(candidate);
  }
  const selected = bundle.selected_product_ids;
  const missing = selected.filter((productId) => !candidateProductIds.includes(productId));
  if (missing.length > 0) {
    invalid(
      `合成方案的初始货盘含未请求的候选，不能静默改成自动选款：请把 selected_product_ids（${missing.join(', ')}）一并放入 candidate_product_ids`,
    );
  }
  return Object.freeze({
    entity_type: entityType,
    entity_id: entityId,
    scene,
    target_slots_k: targetSlotsK,
    candidates: Object.freeze(candidates),
    selected_product_ids: selected,
    ...(autoReplaceRisks === undefined ? {} : { auto_replace_risks: autoReplaceRisks }),
    ...(persistPlan === undefined ? {} : { persist_plan: persistPlan }),
  });
}

// ---------------------------------------------------------------------------
// M5：ao_issue_content_workorder
// ---------------------------------------------------------------------------
export function hydrateM5Input(args: unknown, source: RuntimeBundleSource): M5Input {
  const record = asRecord(args);
  const productId = requireString(record, 'product_id');
  const skcId = optionalStringOrNull(record, 'skc_id');
  const targetEntityType = requireEnum<RuntimeEntityType>(record, 'target_entity_type', [
    'shop',
    'channel_account',
  ]);
  const targetEntityId = requireString(record, 'target_entity_id');
  const channelCode = requireEnum<M5ChannelCode>(record, 'channel_code', [
    'douyin_short_video',
    'douyin_live',
    'tmall_jd_pdp',
    'private_domain_1v1',
    'offline_store',
  ]);
  const selectedBenefitId = requireString(record, 'selected_benefit_id');
  const selectedBenefitText = requireString(record, 'selected_benefit_text');
  const promptDiscount = requireNumberInRange(record, 'prompt_discount', 0.1, 1.0);
  const issuedBy = optionalString(record, 'issued_by');

  const bundle = source.getM5Bundle(productId);
  if (bundle === null) productNotFound(productId);
  assertSyntheticSkc(bundle.product, skcId);
  const resolvedSkc = skcId ?? bundle.product.skc_id ?? null;
  return Object.freeze({
    product_id: productId,
    skc_id: resolvedSkc,
    target_entity_type: targetEntityType,
    target_entity_id: targetEntityId,
    channel_code: channelCode,
    selected_benefit_id: selectedBenefitId,
    selected_benefit_text: selectedBenefitText,
    prompt_discount: promptDiscount,
    product: bundle.product,
    pls_code: bundle.pls_code,
    ...(bundle.pls_s2_friction === undefined
      ? {}
      : { pls_s2_friction: bundle.pls_s2_friction }),
    e1_positive_terms: bundle.e1_positive_terms,
    ...(issuedBy === undefined ? {} : { issued_by: issuedBy }),
  });
}

// ---------------------------------------------------------------------------
// M6：ao_review_e1_and_export_proposal
// ---------------------------------------------------------------------------
export function hydrateM6Input(args: unknown, source: RuntimeBundleSource): M6Input {
  const record = asRecord(args);
  const productId = requireString(record, 'product_id');
  const action = requireEnum(record, 'action', [
    'inspect',
    'adopt_v2_b',
    'export_proposal',
  ] as const);

  const bundle = source.getM6Bundle(productId);
  if (bundle === null) productNotFound(productId);

  if (action === 'inspect') {
    if (record['adopted_benefit_terms'] !== undefined) {
      invalid('inspect 不接受 adopted_benefit_terms：只读巡检不写回采纳词');
    }
    if (record['approved_by'] !== undefined) {
      invalid('inspect 不接受 approved_by：只读巡检不做审批');
    }
    return Object.freeze({
      action,
      product_id: productId,
      product: bundle.product,
      v1_selling_points: bundle.v1_selling_points,
      e1_positive_terms: bundle.e1_positive_terms,
      e1_negative_terms: bundle.e1_negative_terms,
      review_ref_counts: bundle.review_ref_counts,
    });
  }

  const approvedBy = requireString(record, 'approved_by');
  if (action === 'export_proposal') {
    if (record['adopted_benefit_terms'] !== undefined) {
      invalid('export_proposal 不接受 adopted_benefit_terms：导出只刷新治理提案包');
    }
    return Object.freeze({
      action,
      product_id: productId,
      product: bundle.product,
      approved_by: approvedBy,
    });
  }
  const adoptedBenefitTerms = requireStringArray(record, 'adopted_benefit_terms', 1);
  return Object.freeze({
    action,
    product_id: productId,
    product: bundle.product,
    v1_selling_points: bundle.v1_selling_points,
    e1_positive_terms: bundle.e1_positive_terms,
    e1_negative_terms: bundle.e1_negative_terms,
    review_ref_counts: bundle.review_ref_counts,
    adopted_benefit_terms: adoptedBenefitTerms,
    approved_by: approvedBy,
  });
}

// ---------------------------------------------------------------------------
// M7 路径 A：ao_predict_channel_allocation
// ---------------------------------------------------------------------------
export function hydrateM7PredictInput(args: unknown, source: RuntimeBundleSource): M7PredictInput {
  const record = asRecord(args);
  const productIds = requireStringArray(record, 'product_ids', 1);
  const candidateEntityIds = requireStringArray(record, 'candidate_entity_ids', 1);
  const persistLedger = optionalBoolean(record, 'persist_ledger');

  const bundle = source.getM7PredictBundle({
    product_ids: productIds,
    candidate_entity_ids: candidateEntityIds,
  });
  if (bundle === null) {
    notFound(
      `合成上游无此新品预测输入束：product_ids=${productIds.join(', ')}；candidate_entity_ids=${candidateEntityIds.join(', ')}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
    );
  }
  return Object.freeze({
    products: bundle.products,
    candidate_entities: bundle.candidate_entities,
    ...(persistLedger === undefined ? {} : { persist_ledger: persistLedger }),
  });
}

// ---------------------------------------------------------------------------
// M7 路径 B：ao_audit_channel_transfer_and_eval
// ---------------------------------------------------------------------------
export function hydrateM7AuditInput(args: unknown, source: RuntimeBundleSource): M7AuditInput {
  const record = asRecord(args);
  const productId = requireString(record, 'product_id');
  const action = requireEnum(record, 'action', [
    'audit',
    'adopt',
    'reject',
    'export_deviation',
  ] as const);

  // 采纳 / 驳回只作用于已落盘台账，不需要输入束（未知商品也不影响 hydration）。
  if (action === 'adopt' || action === 'reject') {
    const ledgerId = requireString(record, 'ledger_id');
    const decidedBy = requireString(record, 'decided_by');
    const decisionNote = optionalString(record, 'decision_note');
    return Object.freeze({
      action,
      product_id: productId,
      ledger_id: ledgerId,
      decided_by: decidedBy,
      ...(decisionNote === undefined ? {} : { decision_note: decisionNote }),
    });
  }

  const bundle = source.getM7AuditBundle(productId);
  if (bundle === null) productNotFound(productId);
  if (action === 'export_deviation') {
    const { lifecycle_stage, observed_portrait } = bundle;
    if (lifecycle_stage === undefined || observed_portrait === undefined) {
      invalid(
        `合成集未提供 ${productId} 的上架后生命周期或上市后观察画像，不能伪造双轨偏差报告；export_deviation 需 lifecycle_stage 与 observed_portrait`,
      );
    }
    return Object.freeze({
      action,
      product_id: productId,
      lifecycle_stage,
      distinct_buyer_uv: bundle.distinct_buyer_uv,
      observed_portrait,
    });
  }
  return Object.freeze({
    action,
    product_id: productId,
    ...(bundle.lifecycle_stage === undefined
      ? {}
      : { lifecycle_stage: bundle.lifecycle_stage }),
    distinct_buyer_uv: bundle.distinct_buyer_uv,
    ...(bundle.stores === undefined ? {} : { stores: bundle.stores }),
    ...(bundle.observed_portrait === undefined
      ? {}
      : { observed_portrait: bundle.observed_portrait }),
  });
}