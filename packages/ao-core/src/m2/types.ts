import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M2LifecycleStage = 'pre_launch' | 'icebreak' | 'scale' | 'clearance';
export type M2BadgeStage = 'V1_E0_ONLY' | 'V2_E1_READY';
export type M2EvidenceTrack = 'E0' | 'E1';
export type M2ApprovalStatus = 'ai_draft' | 'approved' | 'rejected';
export type M2ApprovalAction = 'save_draft' | 'approve' | 'reject';
export type M2LastAction = 'save_draft' | 'approve' | 'edit_approve' | 'reject';
export type M2CostMultiplierSource = 'config_plane_default_floor' | 'dda_cost_multiplier';

export interface M2ReviewStats {
  readonly days_since_launch: number;
  readonly valid_review_count: number;
  readonly valid_positive_count: number;
  readonly defect_return_rate?: number | null;
}

export interface M2OpsSnapshot {
  readonly size_completeness_rate: number | null;
  readonly gross_margin_rate: number | null;
  readonly sell_through_rate: number | null;
  readonly avg_discount: number | null;
  readonly cost_multiplier?: number | null;
}

export interface M2ProductCard {
  readonly product_id: string;
  readonly skc_id?: string | null;
  readonly lifecycle_stage: M2LifecycleStage;
  readonly tag_price: number;
  readonly product_season: string;
  readonly batch_code: string;
  readonly is_continuation: boolean;
  readonly pattern_code?: string | null;
  readonly objective_attrs: Readonly<Record<string, string>>;
  readonly review_stats: M2ReviewStats;
  readonly ops_snapshot: M2OpsSnapshot;
  readonly product_name?: string;
  readonly selling_points?: readonly string[];
  readonly source_gaps?: readonly string[];
}

export type M2ProductCardViolationCode =
  | 'FABE_PRODUCT_ID_INVALID'
  | 'FABE_SKC_ID_INVALID'
  | 'FABE_LIFECYCLE_INVALID'
  | 'FABE_TAG_PRICE_INVALID'
  | 'FABE_SEASON_INVALID'
  | 'FABE_BATCH_INVALID'
  | 'FABE_CONTINUATION_PATTERN_MISSING'
  | 'FABE_F_EMPTY'
  | 'FABE_F_ATTR_INVALID'
  | 'FABE_REVIEW_STATS_INVALID'
  | 'FABE_OPS_SNAPSHOT_INVALID';

export interface M2ProductCardViolation {
  readonly field: string;
  readonly code: M2ProductCardViolationCode;
  readonly message: string;
}

export interface M2ProductCardValidation {
  readonly valid: boolean;
  readonly violations: readonly M2ProductCardViolation[];
  readonly badge_stage: M2BadgeStage;
  readonly evidence_track: M2EvidenceTrack;
  readonly e1_ready: boolean;
  readonly discount_floor_applied: number | null;
  readonly cost_multiplier_source: M2CostMultiplierSource;
}

export interface M2DraftPayload {
  readonly physical_inference: string;
  readonly continuation_proof: string | null;
  readonly live_demo_checklist: readonly string[];
}

export type M2FabricationRuleCode =
  | 'E0_QC_METRIC'
  | 'E0_QC_CERTIFICATE'
  | 'E0_BRAND_ORIGIN'
  | 'E0_FAKE_PHOTO';

export interface M2FabricationViolation {
  readonly field: string;
  readonly code: M2FabricationRuleCode;
  readonly evidence: string;
}

export interface M2FabricationCheck {
  readonly passed: boolean;
  readonly violations: readonly M2FabricationViolation[];
}

export interface M2ApprovalData {
  readonly approval_id: string;
  readonly product_id: string;
  readonly skc_id: string | null;
  readonly input_f_snapshot_hash: string;
  readonly ai_draft_payload: M2DraftPayload;
  readonly approval_status: M2ApprovalStatus;
  readonly edited_payload_json: M2DraftPayload | Readonly<Record<string, unknown>> | null;
  readonly reviewed_by: string | null;
  readonly reviewed_at: string | null;
  readonly review_note: string | null;
  readonly last_action: M2LastAction;
  readonly fabrication_check_passed: boolean;
  readonly fabrication_violations: readonly string[];
  readonly badge_stage: M2BadgeStage;
  readonly drafted_at: string;
}

export interface M2ApprovalResult {
  readonly approval_id: string;
  readonly product_id: string;
  readonly skc_id: string | null;
  readonly approval_status: M2ApprovalStatus;
  readonly last_action: M2LastAction;
  readonly badge_stage: M2BadgeStage;
  readonly evidence_track: M2EvidenceTrack;
  readonly fabrication_check_passed: boolean;
  readonly fabrication_violations: readonly string[];
}

export interface M2SaveDraftInput {
  readonly action: 'save_draft';
  readonly product: M2ProductCard;
  readonly draft_payload: M2DraftPayload;
}

export interface M2ApproveInput {
  readonly action: 'approve';
  readonly product: M2ProductCard;
  readonly approval_id: string;
  readonly reviewer_id: string;
  readonly edited_payload?: M2DraftPayload;
  readonly review_note?: string;
}

export interface M2RejectInput {
  readonly action: 'reject';
  readonly product: M2ProductCard;
  readonly approval_id: string;
  readonly reviewer_id: string;
  readonly review_note?: string;
}

export type M2Input = M2SaveDraftInput | M2ApproveInput | M2RejectInput;

export interface M2Deps {
  readonly traceability: TraceabilityInput;
  readonly store: RuntimeStore;
  readonly now?: () => Date;
  readonly nextApprovalId?: () => string;
}
