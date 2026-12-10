import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M7KernelError } from './errors.js';
import { computePortraitMatchScore } from './portrait.js';
import {
  buildInferenceRequest,
  callExternalModel,
  validateInferenceResponse,
} from './provider.js';
import { M7_RULES } from './rules.js';
import type {
  M7AllocationPlan,
  M7AllocationRecommendation,
  M7CandidateEntity,
  M7InferencePrediction,
  M7LedgerData,
  M7PortraitVector,
  M7PredictDeps,
  M7PredictInput,
  M7PredictProduct,
  M7PriorityTier,
  M7SuccessfulInferencePrediction,
  M7UnpredictedProduct,
} from './types.js';
import {
  compareCodePoints,
  resolveNextLedgerId,
  validateM7Deps,
  validateM7Input,
  validateM7Store,
} from './validation.js';
import type { ValidatedM7PredictInput } from './validation.js';

const LEDGER_TABLE = 'ao_transfer_allocation_ledger' as const;

interface ScoredRecommendation {
  readonly product: M7PredictProduct;
  readonly prediction: M7SuccessfulInferencePrediction;
  readonly entity: M7CandidateEntity;
  readonly score: number;
}

function priorityTier(score: number): M7PriorityTier {
  if (score >= M7_RULES.priorityCutoffs.s) return 'S';
  if (score >= M7_RULES.priorityCutoffs.a) return 'A';
  return 'B';
}

function allocationRatios(scores: readonly number[]): readonly number[] {
  const aligned = scores
    .map((score, index) => ({ score, index }))
    .filter((entry) => entry.score >= M7_RULES.priorityCutoffs.a);
  const integers = Array.from({ length: scores.length }, () => 0);
  if (aligned.length === 0) return Object.freeze(integers);
  const total = aligned.reduce((sum, entry) => sum + entry.score, 0);
  const remainders = aligned.map((entry) => {
    const raw = entry.score * M7_RULES.allocationScale / total;
    const base = Math.floor(raw);
    integers[entry.index] = base;
    return { index: entry.index, fraction: raw - base };
  });
  const allocated = integers.reduce((sum, value) => sum + value, 0);
  const remainder = M7_RULES.allocationScale - allocated;
  const ranked = remainders
    .map((entry, order) => ({ ...entry, order }))
    .sort((left, right) => right.fraction - left.fraction || left.order - right.order);
  for (let index = 0; index < remainder; index += 1) {
    const target = ranked[index]!;
    integers[target.index] = integers[target.index]! + 1;
  }
  return Object.freeze(integers.map((value) => value / M7_RULES.allocationScale));
}

function makeTraceability(deps: M7PredictDeps, externalModelVersion: string): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(
      { ...deps.traceability, external_model_version: externalModelVersion },
      options,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M7KernelError('M7_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

function scoreRecommendations(
  input: ValidatedM7PredictInput,
  predictions: readonly M7InferencePrediction[],
): {
  readonly recommendations: readonly M7AllocationRecommendation[];
  readonly unpredicted: readonly M7UnpredictedProduct[];
  readonly successfulById: ReadonlyMap<string, M7SuccessfulInferencePrediction>;
} {
  const successfulById = new Map<string, M7SuccessfulInferencePrediction>();
  for (const prediction of predictions) {
    if (prediction.status === 'ok') successfulById.set(prediction.product_id, prediction);
  }
  const recommendations: M7AllocationRecommendation[] = [];
  const unpredicted: M7UnpredictedProduct[] = [];
  for (const product of input.products) {
    const prediction = successfulById.get(product.product_id);
    if (prediction === undefined) {
      unpredicted.push(Object.freeze({
        product_id: product.product_id,
        status: 'rejected_missing_features',
      }));
      continue;
    }
    const scored = input.candidate_entities.map((entity): ScoredRecommendation => ({
      product,
      prediction,
      entity,
      score: computePortraitMatchScore(prediction.predicted_pls_vector, entity.portrait_vector),
    }));
    scored.sort((left, right) =>
      right.score - left.score || compareCodePoints(left.entity.entity_id, right.entity.entity_id));
    const ratios = allocationRatios(scored.map((entry) => entry.score));
    for (let index = 0; index < scored.length; index += 1) {
      const entry = scored[index]!;
      recommendations.push(Object.freeze({
        product_id: product.product_id,
        predicted_pls_code: prediction.predicted_pls_code,
        target_entity_id: entry.entity.entity_id,
        match_score: entry.score,
        priority_tier: priorityTier(entry.score),
        suggested_initial_alloc_ratio: ratios[index]!,
        ledger_id: null,
      }));
    }
  }
  return {
    recommendations: Object.freeze(recommendations),
    unpredicted: Object.freeze(unpredicted),
    successfulById,
  };
}

function copyPortraitVector(vector: M7PortraitVector): M7PortraitVector {
  return Object.freeze({
    age_le30: vector.age_le30,
    age_31_40: vector.age_31_40,
    age_ge41: vector.age_ge41,
    female_ratio: vector.female_ratio,
    s_p3_score: vector.s_p3_score,
    s_s1_score: vector.s_s1_score,
    s_fric_score: vector.s_fric_score,
    top_l_genes: Object.freeze([...vector.top_l_genes]),
  });
}

function buildLedgerData(
  recommendation: M7AllocationRecommendation,
  ledgerId: string,
  requestId: string,
  prediction: M7SuccessfulInferencePrediction,
  traceability: Traceability,
): M7LedgerData {
  return Object.freeze({
    ledger_id: ledgerId,
    path_type: 'A_pre_launch',
    product_id: recommendation.product_id,
    request_id: requestId,
    predicted_at: traceability.executed_at,
    predicted_pls_code: recommendation.predicted_pls_code,
    prediction_confidence: prediction.confidence,
    predicted_portrait_json: Object.freeze({
      snapshot_id: requestId,
      source: 'external_model_prediction',
      captured_at: traceability.executed_at,
      vector: copyPortraitVector(prediction.predicted_pls_vector),
    }),
    external_model_version: traceability.external_model_version,
    feature_scope: M7_RULES.featureScope,
    source_shop_id: null,
    target_shop_or_account_id: recommendation.target_entity_id,
    buyer_uv_at_eval: null,
    match_score_source: null,
    match_score_target: recommendation.match_score,
    match_delta: null,
    source_stock_qty: null,
    suggested_qty: null,
    suggested_alloc_ratio: recommendation.suggested_initial_alloc_ratio,
    priority_tier: recommendation.priority_tier,
    decision_status: 'pending',
    decision_note: null,
    decided_by: null,
    decided_at: null,
  });
}

function persistRecommendations(
  recommendations: readonly M7AllocationRecommendation[],
  successfulById: ReadonlyMap<string, M7SuccessfulInferencePrediction>,
  requestId: string,
  deps: M7PredictDeps,
  traceability: Traceability,
): readonly M7AllocationRecommendation[] {
  return deps.store!.transaction((tx) => {
    const persisted: M7AllocationRecommendation[] = [];
    for (const recommendation of recommendations) {
      const ledgerId = resolveNextLedgerId(deps);
      const prediction = successfulById.get(recommendation.product_id)!;
      const data = buildLedgerData(recommendation, ledgerId, requestId, prediction, traceability);
      tx.insert<M7LedgerData>(
        LEDGER_TABLE,
        { id: ledgerId, data },
        {
          traceability,
          summary: `商品 ${recommendation.product_id} 到 ${recommendation.target_entity_id} 的新品预测分货推荐 ${ledgerId} 已写入`,
        },
      );
      persisted.push(Object.freeze({ ...recommendation, ledger_id: ledgerId }));
    }
    return Object.freeze(persisted);
  });
}

export async function predictChannelAllocation(
  input: M7PredictInput,
  deps: M7PredictDeps,
): Promise<AoEnvelope<M7AllocationPlan>> {
  const timeoutMs = validateM7Deps(deps);
  const normalized = validateM7Input(input);
  validateM7Store(deps, normalized.persist_ledger);
  const request = buildInferenceRequest(normalized, deps);
  const rawResponse = await callExternalModel(deps, request, timeoutMs);
  const response = validateInferenceResponse(rawResponse, request, deps);
  const traceability = makeTraceability(deps, response.external_model_version);
  const scored = scoreRecommendations(normalized, response.predictions);
  const recommendations = normalized.persist_ledger && scored.recommendations.length > 0
    ? persistRecommendations(
      scored.recommendations,
      scored.successfulById,
      request.request_id,
      deps,
      traceability,
    )
    : scored.recommendations;
  const plan: M7AllocationPlan = Object.freeze({
    request_id: request.request_id,
    external_model_version: response.external_model_version,
    feature_scope: M7_RULES.featureScope,
    recommendations: Object.freeze([...recommendations]),
    unpredicted_products: scored.unpredicted,
    persisted_ledger_count: normalized.persist_ledger ? recommendations.length : 0,
  });
  return successEnvelope(plan, traceability);
}
