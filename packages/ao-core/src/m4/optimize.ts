import { randomUUID } from 'node:crypto';
import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M4KernelError } from './errors.js';
import {
  buildM4LiveSequence,
  computeM4Health,
  evaluateM4Candidate,
  replaceM4Risks,
  selectInitialCandidates,
  sortM4ForOutput,
  toM4SelectedItem,
} from './health.js';
import { M4_RULES } from './rules.js';
import type {
  M4AssortmentPlanData,
  M4Deps,
  M4Input,
  M4Plan,
} from './types.js';
import { validateM4Deps, validateM4Input } from './validation.js';

const PLAN_TABLE = 'ao_assortment_plan' as const;

function makeTraceability(deps: M4Deps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M4KernelError('M4_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

export function optimizeAssortment(input: M4Input, deps: M4Deps): AoEnvelope<M4Plan> {
  const normalized = validateM4Input(input);
  validateM4Deps(deps);
  const traceability = makeTraceability(deps);
  const planId = deps.nextPlanId?.() ?? `PLAN-${randomUUID()}`;
  if (typeof planId !== 'string' || planId.trim() === '') {
    throw new M4KernelError('M4_INPUT_INVALID', 'deps.nextPlanId 必须返回非空白字符串');
  }
  if (normalized.persist_plan && deps.store === undefined) {
    throw new M4KernelError('M4_STORE_REQUIRED', 'persist_plan=true 时必须提供 deps.store 落盘');
  }

  const candidates = normalized.candidates.map(evaluateM4Candidate);
  const initialSelection = selectInitialCandidates(
    candidates,
    normalized.selected_product_ids,
    normalized.target_slots_k,
  );
  const replacement = normalized.auto_replace_risks
    ? replaceM4Risks(initialSelection, candidates, normalized.target_slots_k, normalized.scene)
    : { finalSelection: initialSelection, kickedAndReplaced: [] };
  const sortedSelection = sortM4ForOutput(replacement.finalSelection, normalized.scene);
  const selectedItems = Object.freeze(sortedSelection.map(toM4SelectedItem));
  const health = computeM4Health(replacement.finalSelection, normalized.target_slots_k);
  const liveScene = normalized.scene === 'live_normal' || normalized.scene === 'live_promo';
  const liveSequence = liveScene ? buildM4LiveSequence(sortedSelection) : null;
  const kickedAndReplaced = Object.freeze([...replacement.kickedAndReplaced]);
  const plan: M4Plan = Object.freeze({
    plan_id: planId,
    entity_type: normalized.entity_type,
    entity_id: normalized.entity_id,
    scene: normalized.scene,
    target_slots_k: normalized.target_slots_k,
    candidate_count: normalized.candidates.length,
    selected_count: replacement.finalSelection.length,
    unfilled_slots: normalized.target_slots_k - replacement.finalSelection.length,
    quadrant_mix: health.quadrantMix,
    scene_benchmark: M4_RULES.sceneBenchmarks[normalized.scene],
    risk_lights: health.riskLights,
    auto_replace_applied: normalized.auto_replace_risks,
    kicked_and_replaced: kickedAndReplaced,
    selected_items: selectedItems,
    live_sequence_4stage: liveSequence,
  });

  if (normalized.persist_plan) {
    if (deps.store === undefined) {
      throw new M4KernelError('M4_STORE_REQUIRED', 'persist_plan=true 时必须提供 deps.store 落盘');
    }
    const recordData: M4AssortmentPlanData = Object.freeze({
      plan_id: planId,
      entity_type: normalized.entity_type,
      entity_id: normalized.entity_id,
      scene: normalized.scene,
      season_batch_filter: normalized.season_batch_filter,
      target_slots_k: normalized.target_slots_k,
      candidate_product_ids: Object.freeze(
        normalized.candidates.map((candidate) => candidate.product_id),
      ),
      initial_selected_product_ids: Object.freeze(
        initialSelection.map((item) => item.candidate.product_id),
      ),
      auto_replace_risks: normalized.auto_replace_risks,
      selected_items_json: selectedItems,
      kicked_replaced_json: kickedAndReplaced,
      quadrant_mix: health.quadrantMix,
      health_lights_json: health.riskLights,
      live_sequence_json: liveSequence,
      created_by: normalized.created_by,
      exported_at: null,
    });
    deps.store.insert<M4AssortmentPlanData>(
      PLAN_TABLE,
      { id: planId, data: recordData },
      {
        traceability,
        summary: `实体 ${normalized.entity_id} 的 M4 波段货盘体检与排品方案已保存`,
      },
    );
  }
  return successEnvelope(plan, traceability);
}
