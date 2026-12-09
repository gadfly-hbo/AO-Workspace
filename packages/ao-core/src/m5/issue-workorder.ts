import { failureEnvelope, successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createFailClosedError } from '../fail-closed.js';
import { checkE0Fabrication, validateProductFabeCard } from '../m2/index.js';
import type { M2ApprovalData } from '../m2/index.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M5KernelError } from './errors.js';
import {
  assertM5Fabrication,
  labelGeneratedFabricationViolations,
  requireE1PositiveTerms,
  resolveEffectiveE0Draft,
  selectE0Approval,
} from './evidence.js';
import type { M5Evidence } from './evidence.js';
import { M5_RULES } from './rules.js';
import { buildM5Script } from './slots.js';
import type {
  M5Deps,
  M5Input,
  M5Manifest,
  M5WorkOrder,
  M5WorkOrderData,
} from './types.js';
import {
  assertE0OptionalTerms,
  assertSellingPoints,
  validateM5Deps,
  validateM5Input,
} from './validation.js';
import { nextWorkOrderCode } from './work-order-code.js';

const WORK_ORDER_TABLE = 'ao_content_work_order' as const;

function makeTraceability(deps: M5Deps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M5KernelError('WO_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

export function issueContentWorkorder(input: M5Input, deps: M5Deps): AoEnvelope<M5WorkOrder> {
  const normalized = validateM5Input(input);
  validateM5Deps(deps);
  const traceability = makeTraceability(deps);
  const productValidation = validateProductFabeCard(normalized.product);
  if (!productValidation.valid) {
    const violations = productValidation.violations
      .map((violation) => `${violation.field}: ${violation.message}`)
      .join('；');
    throw new M5KernelError(
      'WO_PRODUCT_CARD_INVALID',
      `商品卡未通过 M2 FABE 校验：${violations}`,
    );
  }
  assertSellingPoints(normalized.product);

  const evidenceTrack = productValidation.evidence_track;
  let approval: M2ApprovalData | null = null;
  if (evidenceTrack === 'E0') {
    assertE0OptionalTerms(normalized);
    approval = selectE0Approval(deps.store, normalized.product_id, normalized.skc_id);
    if (approval === null) {
      return failureEnvelope(
        createFailClosedError(
          'E0_NOT_APPROVED',
          `商品 ${normalized.product_id} 尚无匹配的 E0 人工批准记录，已阻断工单签发。`,
        ),
        traceability,
        Object.freeze({
          product_id: normalized.product_id,
          skc_id: normalized.skc_id,
          evidence_track: 'E0',
          required_approval_status: 'approved',
        }),
      );
    }
  }

  const discountFloor = productValidation.discount_floor_applied;
  if (
    discountFloor !== null &&
    normalized.prompt_discount < discountFloor - M5_RULES.discountComparisonTolerance
  ) {
    return failureEnvelope(
      createFailClosedError(
        'DISCOUNT_BELOW_70',
        `签发折率 ${normalized.prompt_discount} 低于已适用底线 ${discountFloor}，已阻断工单签发。`,
      ),
      traceability,
      Object.freeze({
        product_id: normalized.product_id,
        skc_id: normalized.skc_id,
        evidence_track: evidenceTrack,
        prompt_discount: normalized.prompt_discount,
        discount_floor_applied: discountFloor,
      }),
    );
  }
  if (discountFloor === null && normalized.prompt_discount < 1) {
    throw new M5KernelError(
      'WO_MARGIN_FLOOR_UNAVAILABLE',
      '商品已有货品倍率，AO 尚未实现已上市款毛利红线，无法判定该折率是否合规',
    );
  }

  let evidence: M5Evidence;
  if (evidenceTrack === 'E0') {
    if (approval === null) {
      throw new M5KernelError('WO_EVIDENCE_UNAVAILABLE', 'E0 轨缺少已匹配审批记录');
    }
    const effective = resolveEffectiveE0Draft(approval);
    evidence = {
      track: 'E0',
      approvalId: approval.approval_id,
      draft: effective.draft,
      fabricationCheck: effective.fabricationCheck,
    };
  } else {
    evidence = {
      track: 'E1',
      e1PositiveTerms: requireE1PositiveTerms(normalized.e1_positive_terms),
    };
  }

  const script = buildM5Script(normalized, evidence);
  const generatedFabricationCheck = labelGeneratedFabricationViolations(
    checkE0Fabrication({
      physical_inference: script.benefitContent,
      continuation_proof: null,
      live_demo_checklist: [
        script.promotionContent,
        ...(evidence.track === 'E1' ? evidence.e1PositiveTerms : []),
      ],
    }),
  );
  assertM5Fabrication([
    ...(evidence.track === 'E0' ? [evidence.fabricationCheck] : []),
    generatedFabricationCheck,
  ]);

  const order = deps.store.transaction((tx): M5WorkOrder => {
    const workOrderCode = nextWorkOrderCode(tx, traceability.executed_at);
    const evidenceRefs = Object.freeze(
      evidence.track === 'E0' ? [evidence.approvalId] : [],
    );
    const manifest: M5Manifest = Object.freeze({
      work_order_code: workOrderCode,
      product_id: normalized.product_id,
      skc_id: normalized.skc_id,
      target_entity_type: normalized.target_entity_type,
      target_entity_id: normalized.target_entity_id,
      lifecycle_stage: normalized.product.lifecycle_stage,
      channel_code: normalized.channel_code,
      pls_code: normalized.pls_code,
      selected_benefit_id: normalized.selected_benefit_id,
      evidence_track: evidenceTrack,
      evidence_refs: evidenceRefs,
      prompt_discount_floor: discountFloor,
      fabe_sequence_contract:
        `doa-channel-fabe-assembly-sequence#${normalized.channel_code}@1.0.0`,
      high_friction_override_applied: script.highFrictionOverrideApplied,
      traceability,
    });
    const recordData: M5WorkOrderData = Object.freeze({
      work_order_code: workOrderCode,
      product_id: normalized.product_id,
      skc_id: normalized.skc_id,
      target_entity_type: normalized.target_entity_type,
      target_entity_id: normalized.target_entity_id,
      lifecycle_stage: normalized.product.lifecycle_stage,
      channel_code: normalized.channel_code,
      pls_code: normalized.pls_code,
      selected_benefit_id: normalized.selected_benefit_id,
      evidence_track: evidenceTrack,
      evidence_refs: evidenceRefs,
      prompt_discount: normalized.prompt_discount,
      prompt_discount_floor: discountFloor,
      parent_batch_id: normalized.parent_batch_id,
      fabe_slot_order: script.slotOrder,
      high_friction_override_applied: script.highFrictionOverrideApplied,
      manifest_json: manifest,
      script_body_json: script.scriptBlocks,
      issued_by: normalized.issued_by,
      issued_at: traceability.executed_at,
    });
    tx.insert<M5WorkOrderData>(
      WORK_ORDER_TABLE,
      { id: workOrderCode, data: recordData },
      {
        traceability,
        summary: `商品 ${normalized.product_id} 的 ${normalized.channel_code} FABE 工单 ${workOrderCode} 已签发`,
      },
    );
    return Object.freeze({
      work_order_code: workOrderCode,
      evidence_track: evidenceTrack,
      fabe_slot_order: script.slotOrder,
      high_friction_override_applied: script.highFrictionOverrideApplied,
      parent_batch_id: normalized.parent_batch_id,
      manifest,
      script_blocks: script.scriptBlocks,
    });
  });
  return successEnvelope(order, traceability);
}
