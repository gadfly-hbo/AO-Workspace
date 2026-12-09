import type { M2LifecycleStage, M2ProductCard } from '../m2/index.js';
import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M3Direction = 'person_to_product' | 'product_to_person';
export type M3EntityType = 'shop' | 'channel_account';
export type M3GateStatus = 'full' | 'degraded' | 'proxy' | 'unsupported';
export type M3Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type M3FeatureScope = 'pre_launch_f_only' | 'post_launch_full';
export type M3PushTarget = 'none' | 'M4' | 'M5';
export type M3PushModule = Exclude<M3PushTarget, 'none'>;

/** M3 只依赖融合分中的 P3 与 S2 摩擦；M1Assessment 可结构兼容地直接传入。 */
export interface M3CrossPlatformScores {
  readonly s_p3: number;
  readonly s_s2_friction: number;
}

export interface M3Audience {
  readonly gate_status: M3GateStatus;
  readonly allow_enter_m3: boolean;
  readonly cross_platform_scores: M3CrossPlatformScores | null;
}

export interface M3FMatch {
  readonly L1: number;
  readonly L2: number;
  readonly L3: number;
  readonly P2: number;
}

export interface M3Motivation {
  readonly f_match: M3FMatch;
  readonly selling_point_match?: number;
  readonly e1_positive_match?: number;
}

export interface M3Input {
  readonly direction: M3Direction;
  readonly entity_type: M3EntityType;
  readonly entity_id: string;
  readonly product_id: string;
  readonly product: M2ProductCard;
  readonly audience: M3Audience;
  readonly motivation: M3Motivation;
  readonly proposed_discount?: number;
  readonly push_target?: M3PushTarget;
  readonly q4_override_reason?: string | null;
  readonly operator_id?: string;
}

export interface M3Deps {
  readonly traceability: TraceabilityInput;
  readonly store?: RuntimeStore;
  readonly now?: () => Date;
  readonly nextOverrideId?: () => string;
}

export interface M3MBreakdown {
  readonly f_match: M3FMatch;
  readonly f_match_score: number;
  readonly selling_point_match: number | null;
  readonly e1_positive_match: number | null;
}

export interface M3ABreakdown {
  readonly s_p3: number;
  readonly tag_price: number;
  readonly price_cap: number;
  readonly price_fit: number;
  readonly s_fric: number;
  readonly e1_ready: boolean;
  readonly e1_friction_reduction: number;
  readonly s_fric_adjusted: number;
  readonly size_completeness_rate: number | null;
  readonly size_penalty_factor: number;
}

export interface M3ScoreCalculation {
  readonly m_score: number;
  readonly a_score: number;
  readonly quadrant: M3Quadrant;
  readonly feature_scope_used: M3FeatureScope;
  readonly size_warning: boolean;
  readonly m_breakdown: M3MBreakdown;
  readonly a_breakdown: M3ABreakdown;
}

export interface M3Evaluation {
  readonly m_score: number;
  readonly a_score: number;
  readonly quadrant: M3Quadrant;
  readonly feature_scope_used: M3FeatureScope;
  readonly discount_floor_applied: number | null;
  readonly size_warning: boolean;
  readonly recommended_action: string;
  readonly pushed: boolean;
  readonly override_audit_id: string | null;
  readonly direction: M3Direction;
  readonly entity_type: M3EntityType;
  readonly entity_id: string;
  readonly product_id: string;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly push_target: M3PushTarget;
  readonly proposed_discount: number;
  readonly m_breakdown: M3MBreakdown;
  readonly a_breakdown: M3ABreakdown;
}

export interface M3OverrideAuditData {
  readonly override_id: string;
  readonly product_id: string;
  readonly entity_type: M3EntityType;
  readonly entity_id: string;
  readonly direction: M3Direction;
  readonly m_score: number;
  readonly a_score: number;
  readonly quadrant: 'Q4';
  readonly override_reason: string;
  readonly target_module: M3PushModule;
  readonly operator_id: string;
  readonly operated_at: string;
}
