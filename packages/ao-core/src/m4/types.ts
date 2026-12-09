import type { M2LifecycleStage } from '../m2/index.js';
import type { M3EntityType, M3Quadrant } from '../m3/index.js';
import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M4EntityType = M3EntityType;
export type M4Scene = 'store_normal' | 'store_promo' | 'live_normal' | 'live_promo';
export type M4Role = 'Q1' | 'Q2_icebreak' | 'Q2_scale' | 'Q3' | 'Q4';
export type M4LiveRole = Exclude<M4Role, 'Q4'>;
export type M4PriceBand = '¥0-399' | '¥400-699' | '¥700-999' | '¥1000+';
export type M4KickReason = 'Q4' | 'HERO_SIZE_SHORTAGE';

export interface M4MapScores {
  readonly m_score: number;
  readonly a_score: number;
}

export interface M4Candidate {
  readonly product_id: string;
  readonly product_name: string | null;
  readonly tag_price: number;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly is_hero: boolean;
  readonly size_completeness_rate: number | null;
  readonly valid_review_count: number;
  readonly e0_approved: boolean;
  readonly map_scores: M4MapScores;
}

export interface M4Input {
  readonly entity_type: M4EntityType;
  readonly entity_id: string;
  readonly scene: M4Scene;
  readonly target_slots_k: number;
  readonly candidates: readonly M4Candidate[];
  readonly selected_product_ids?: readonly string[];
  readonly season_batch_filter?: string | null;
  readonly auto_replace_risks?: boolean;
  readonly persist_plan?: boolean;
  readonly created_by?: string | null;
}

export interface M4Deps {
  readonly traceability: TraceabilityInput;
  readonly store?: RuntimeStore;
  readonly now?: () => Date;
  readonly nextPlanId?: () => string;
}

export interface M4QuadrantMix {
  readonly Q1: number;
  readonly Q2_icebreak: number;
  readonly Q2_scale: number;
  readonly Q3: number;
  readonly Q4: number;
}

export interface M4SceneBenchmark {
  readonly Q1: number;
  readonly Q2: number;
  readonly Q3: number;
  readonly Q4_max: number;
}

export interface M4RiskLights {
  readonly q4_overflow: boolean;
  readonly zero_review_overflow: boolean;
  readonly size_shortage_detected: boolean;
}

export interface M4KickedReplacement {
  readonly kicked_product_id: string;
  readonly kick_reason: M4KickReason;
  readonly replacement_product_id: string | null;
}

export interface M4SelectedItem {
  readonly product_id: string;
  readonly product_name: string | null;
  readonly tag_price: number;
  readonly price_band: M4PriceBand;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly quadrant: M3Quadrant;
  readonly m_score: number;
  readonly a_score: number;
  readonly is_hero: boolean;
  readonly size_completeness_rate: number | null;
  readonly valid_review_count: number;
}

export interface M4LiveSequenceStage {
  readonly stage: 1 | 2 | 3 | 4;
  readonly name: '福利引流' | '利润主推' | '形象新品' | '返场券收割';
  readonly role: M4LiveRole;
  readonly product_ids: readonly string[];
}

export interface M4Plan {
  readonly plan_id: string;
  readonly entity_type: M4EntityType;
  readonly entity_id: string;
  readonly scene: M4Scene;
  readonly target_slots_k: number;
  readonly candidate_count: number;
  readonly selected_count: number;
  readonly unfilled_slots: number;
  readonly quadrant_mix: M4QuadrantMix;
  readonly scene_benchmark: M4SceneBenchmark;
  readonly risk_lights: M4RiskLights;
  readonly auto_replace_applied: boolean;
  readonly kicked_and_replaced: readonly M4KickedReplacement[];
  readonly selected_items: readonly M4SelectedItem[];
  readonly live_sequence_4stage: readonly M4LiveSequenceStage[] | null;
}

export interface M4AssortmentPlanData {
  readonly plan_id: string;
  readonly entity_type: M4EntityType;
  readonly entity_id: string;
  readonly scene: M4Scene;
  readonly season_batch_filter: string | null;
  readonly target_slots_k: number;
  readonly candidate_product_ids: readonly string[];
  readonly initial_selected_product_ids: readonly string[];
  readonly auto_replace_risks: boolean;
  readonly selected_items_json: readonly M4SelectedItem[];
  readonly kicked_replaced_json: readonly M4KickedReplacement[];
  readonly quadrant_mix: M4QuadrantMix;
  readonly health_lights_json: M4RiskLights;
  readonly live_sequence_json: readonly M4LiveSequenceStage[] | null;
  readonly created_by: string | null;
  readonly exported_at: null;
}
