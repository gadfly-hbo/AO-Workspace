import { randomUUID } from 'node:crypto';
import { failureEnvelope, successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createFailClosedError } from '../fail-closed.js';
import { validateProductFabeCard } from '../m2/index.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M3KernelError } from './errors.js';
import { M3_RULES } from './rules.js';
import { calculateM3Scores } from './scoring.js';
import type {
  M3Deps,
  M3Evaluation,
  M3Input,
  M3OverrideAuditData,
  M3ScoreCalculation,
} from './types.js';
import {
  assertLifecycleAndFeatureRules,
  requireAudienceScores,
  validateM3Deps,
  validateM3Input,
} from './validation.js';
import type { NormalizedM3Input } from './validation.js';

const AUDIT_TABLE = 'ao_map_soft_override_audit' as const;

function makeTraceability(deps: M3Deps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M3KernelError('M3_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

function buildEvaluation(
  input: NormalizedM3Input,
  calculation: M3ScoreCalculation,
  discountFloor: number | null,
  pushed: boolean,
  overrideAuditId: string | null,
): M3Evaluation {
  return Object.freeze({
    m_score: calculation.m_score,
    a_score: calculation.a_score,
    quadrant: calculation.quadrant,
    feature_scope_used: calculation.feature_scope_used,
    discount_floor_applied: discountFloor,
    size_warning: calculation.size_warning,
    recommended_action: M3_RULES.recommendedAction[calculation.quadrant],
    pushed,
    override_audit_id: overrideAuditId,
    direction: input.direction,
    entity_type: input.entity_type,
    entity_id: input.entity_id,
    product_id: input.product_id,
    lifecycle_stage: input.product.lifecycle_stage,
    push_target: input.push_target,
    proposed_discount: input.proposed_discount,
    m_breakdown: calculation.m_breakdown,
    a_breakdown: calculation.a_breakdown,
  });
}

/** Q4 放行理由的有效字数：去除空白、格式 / 分隔符与组合标记后按 Unicode 码点计数。 */
export function countQ4OverrideReasonChars(reason: string | null): number {
  if (reason === null) return 0;
  return [...reason.replace(/[\s\p{C}\p{Z}\p{M}]/gu, '')].length;
}

export function evalMapAndPush(input: M3Input, deps: M3Deps): AoEnvelope<M3Evaluation> {
  const normalized = validateM3Input(input);
  validateM3Deps(deps);
  const traceability = makeTraceability(deps);

  if (
    normalized.audience.gate_status === 'unsupported' ||
    normalized.audience.allow_enter_m3 !== true
  ) {
    return failureEnvelope(
      createFailClosedError(
        'UNSUPPORTED_ENTITY',
        '实体人群画像不可用或冲突，已阻断进入 M3；请先完成数据源治理或改选过检实体。',
      ),
      traceability,
      Object.freeze({
        direction: normalized.direction,
        entity_type: normalized.entity_type,
        entity_id: normalized.entity_id,
        product_id: normalized.product_id,
        gate_status: normalized.audience.gate_status,
        allow_enter_m3: normalized.audience.allow_enter_m3,
        pushed: false,
      }),
    );
  }
  if (normalized.audience.gate_status === 'proxy') {
    throw new M3KernelError(
      'M3_ENTITY_PROXY',
      'proxy 实体只有单平台结果，禁止以代理融合分进入 M3',
    );
  }
  const audienceScores = requireAudienceScores(normalized.audience);

  const productValidation = validateProductFabeCard(normalized.product);
  if (!productValidation.valid) {
    const violations = productValidation.violations
      .map((violation) => `${violation.field}: ${violation.message}`)
      .join('；');
    throw new M3KernelError(
      'M3_PRODUCT_CARD_INVALID',
      `商品卡未通过 M2 FABE 校验：${violations}`,
    );
  }
  assertLifecycleAndFeatureRules(normalized, productValidation.e1_ready);

  const calculation = calculateM3Scores(
    normalized.product,
    normalized.motivation,
    audienceScores,
    productValidation.e1_ready,
  );
  const reason = normalized.q4_override_reason;
  const pushTarget = normalized.push_target;
  if (reason !== null && (calculation.quadrant !== 'Q4' || pushTarget === 'none')) {
    throw new M3KernelError(
      'M3_INPUT_INVALID',
      'q4_override_reason 只能用于 Q4 且推送 M4 / M5 的软拦截放行',
    );
  }

  const discountFloor = productValidation.discount_floor_applied;
  const blockedEvaluation = buildEvaluation(normalized, calculation, discountFloor, false, null);
  if (
    discountFloor !== null &&
    normalized.proposed_discount < discountFloor - M3_RULES.discountComparisonTolerance
  ) {
    return failureEnvelope(
      createFailClosedError(
        'DISCOUNT_BELOW_70',
        `建议折率 ${normalized.proposed_discount} 低于已适用底线 ${discountFloor}，已阻断推送。`,
      ),
      traceability,
      Object.freeze({ ...blockedEvaluation }),
    );
  }
  if (discountFloor === null && normalized.proposed_discount < 1) {
    throw new M3KernelError(
      'M3_MARGIN_FLOOR_UNAVAILABLE',
      '商品已有货品倍率，AO 尚未实现已上市款毛利红线，无法判定该折率是否合规',
    );
  }

  if (pushTarget === 'none') return successEnvelope(blockedEvaluation, traceability);
  if (calculation.quadrant !== 'Q4') {
    return successEnvelope(
      buildEvaluation(normalized, calculation, discountFloor, true, null),
      traceability,
    );
  }

  const providedChars = countQ4OverrideReasonChars(reason);
  if (providedChars < M3_RULES.q4MinReasonChars) {
    return failureEnvelope(
      createFailClosedError(
        'Q4_INTERCEPT_REQUIRED',
        `Q4 推送必须提供至少 ${M3_RULES.q4MinReasonChars} 个有效字符的特批理由；当前为 ${providedChars} 个。`,
      ),
      traceability,
      Object.freeze({
        ...blockedEvaluation,
        min_reason_chars: M3_RULES.q4MinReasonChars,
        provided_chars: providedChars,
      }),
    );
  }
  if (normalized.operator_id === null) {
    throw new M3KernelError('M3_INPUT_INVALID', 'Q4 软拦截放行必须提供非空白 operator_id');
  }
  if (deps.store === undefined) {
    throw new M3KernelError('M3_STORE_REQUIRED', 'Q4 软拦截放行必须提供 deps.store 以落审计');
  }
  const overrideId = deps.nextOverrideId?.() ?? `OVR-Q4-${randomUUID()}`;
  if (typeof overrideId !== 'string' || overrideId.trim() === '') {
    throw new M3KernelError(
      'M3_INPUT_INVALID',
      'deps.nextOverrideId 必须返回非空白字符串',
    );
  }
  const auditData: M3OverrideAuditData = Object.freeze({
    override_id: overrideId,
    product_id: normalized.product_id,
    entity_type: normalized.entity_type,
    entity_id: normalized.entity_id,
    direction: normalized.direction,
    m_score: calculation.m_score,
    a_score: calculation.a_score,
    quadrant: 'Q4',
    override_reason: reason!,
    target_module: pushTarget,
    operator_id: normalized.operator_id,
    operated_at: traceability.executed_at,
  });
  deps.store.insert<M3OverrideAuditData>(
    AUDIT_TABLE,
    { id: overrideId, data: auditData },
    {
      traceability,
      summary: `商品 ${normalized.product_id} 的 Q4 推送已由 ${normalized.operator_id} 特批并留痕`,
    },
  );
  return successEnvelope(
    buildEvaluation(normalized, calculation, discountFloor, true, overrideId),
    traceability,
  );
}
