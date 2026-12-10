import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M7FeatureScope = 'pre_launch_only';
export type M7PriorityTier = 'S' | 'A' | 'B';
export type M7PredictionStatus = 'ok' | 'rejected_missing_features';
export type M7LedgerPathType = 'A_pre_launch' | 'B_post_launch';
export type M7LedgerDecisionStatus = 'pending' | 'adopted' | 'rejected';

export interface M7PortraitNumericVector {
  readonly age_le30: number;
  readonly age_31_40: number;
  readonly age_ge41: number;
  readonly female_ratio: number;
  readonly s_p3_score: number;
  readonly s_s1_score: number;
  readonly s_fric_score: number;
}

export interface M7PortraitVector extends M7PortraitNumericVector {
  readonly top_l_genes: readonly string[];
}

export interface M7PortraitSnapshot {
  readonly snapshot_id: string;
  readonly source: 'external_model_prediction' | 'dda_observed_portrait';
  readonly captured_at: string;
  readonly vector: M7PortraitVector;
}

export interface M7PredictProduct {
  readonly product_id: string;
  readonly lifecycle_stage: string;
  readonly tag_price: number;
  readonly product_season: string;
  readonly objective_attrs: Readonly<Record<string, string>>;
  readonly selling_points?: readonly string[];
}

export interface M7CandidateEntity {
  readonly entity_id: string;
  readonly portrait_vector: M7PortraitNumericVector;
}

export interface M7PredictInput {
  readonly products: readonly M7PredictProduct[];
  readonly candidate_entities: readonly M7CandidateEntity[];
  readonly persist_ledger?: boolean;
}

export interface M7InferenceRequestProduct {
  readonly product_id: string;
  readonly product_season: string;
  readonly tag_price: number;
  readonly objective_attrs: Readonly<Record<string, string>>;
  readonly selling_points?: readonly string[];
}

export interface M7InferenceRequest {
  readonly request_id: string;
  readonly dda_snapshot_id: string;
  readonly feature_scope: M7FeatureScope;
  readonly products: readonly M7InferenceRequestProduct[];
}

interface M7InferencePredictionBase {
  readonly product_id: string;
  readonly confidence: number;
}

export interface M7SuccessfulInferencePrediction extends M7InferencePredictionBase {
  readonly status: 'ok';
  readonly predicted_pls_code: string;
  readonly predicted_pls_vector: M7PortraitVector;
}

export interface M7RejectedInferencePrediction extends M7InferencePredictionBase {
  readonly status: 'rejected_missing_features';
  readonly predicted_pls_code?: string;
  readonly predicted_pls_vector?: M7PortraitVector;
}

export type M7InferencePrediction = M7SuccessfulInferencePrediction | M7RejectedInferencePrediction;

export interface M7InferenceResponse {
  readonly request_id: string;
  readonly external_model_version: string;
  readonly generated_at: string;
  readonly predictions: readonly M7InferencePrediction[];
}

export interface M7ExternalPortraitProvider {
  infer(request: M7InferenceRequest): Promise<M7InferenceResponse>;
}

export interface M7PredictDeps {
  readonly traceability: TraceabilityInput;
  readonly externalModel: M7ExternalPortraitProvider;
  readonly store?: RuntimeStore;
  readonly now?: () => Date;
  readonly timeoutMs?: number;
  readonly nextRequestId?: () => string;
  readonly nextLedgerId?: () => string;
}

export interface M7AllocationRecommendation {
  readonly product_id: string;
  readonly predicted_pls_code: string;
  readonly target_entity_id: string;
  readonly match_score: number;
  readonly priority_tier: M7PriorityTier;
  readonly suggested_initial_alloc_ratio: number;
  readonly ledger_id: string | null;
}

export interface M7UnpredictedProduct {
  readonly product_id: string;
  readonly status: 'rejected_missing_features';
}

export interface M7AllocationPlan {
  readonly request_id: string;
  readonly external_model_version: string;
  readonly feature_scope: M7FeatureScope;
  readonly recommendations: readonly M7AllocationRecommendation[];
  readonly unpredicted_products: readonly M7UnpredictedProduct[];
  readonly persisted_ledger_count: number;
}

export interface M7LedgerData {
  readonly ledger_id: string;
  readonly path_type: M7LedgerPathType;
  readonly product_id: string;
  readonly request_id: string | null;
  readonly predicted_at: string | null;
  readonly predicted_pls_code: string | null;
  readonly prediction_confidence: number | null;
  readonly predicted_portrait_json: M7PortraitSnapshot | null;
  readonly external_model_version: string | null;
  readonly feature_scope: string | null;
  readonly source_shop_id: string | null;
  readonly target_shop_or_account_id: string | null;
  readonly buyer_uv_at_eval: number | null;
  readonly match_score_source: number | null;
  readonly match_score_target: number | null;
  readonly match_delta: number | null;
  readonly source_stock_qty: number | null;
  readonly suggested_qty: number | null;
  readonly suggested_alloc_ratio: number | null;
  readonly priority_tier: M7PriorityTier | null;
  readonly decision_status: M7LedgerDecisionStatus;
  readonly decision_note: string | null;
  readonly decided_by: string | null;
  readonly decided_at: string | null;
}

export type M7PostLaunchStage = 'icebreak' | 'scale' | 'clearance';
export type M7AuditAction = 'audit' | 'export_deviation' | 'adopt' | 'reject';

export interface M7StoreMatch {
  readonly shop_id: string;
  readonly match_score: number;
  readonly available_stock_qty: number;
}

export interface M7ObservedPortraitInput {
  readonly snapshot_id: string;
  readonly captured_at: string;
  readonly vector: M7PortraitVector;
}

export interface M7AuditActionInput {
  readonly action: 'audit';
  readonly product_id: string;
  readonly lifecycle_stage?: string;
  readonly distinct_buyer_uv: number;
  readonly stores?: readonly M7StoreMatch[];
  readonly observed_portrait?: M7ObservedPortraitInput;
}

export interface M7ExportDeviationInput {
  readonly action: 'export_deviation';
  readonly product_id: string;
  readonly lifecycle_stage: string;
  readonly distinct_buyer_uv: number;
  readonly observed_portrait: M7ObservedPortraitInput;
}

export interface M7DecisionInput {
  readonly action: 'adopt' | 'reject';
  readonly product_id: string;
  readonly ledger_id: string;
  readonly decided_by: string;
  readonly decision_note?: string | null;
}

export type M7AuditInput = M7AuditActionInput | M7ExportDeviationInput | M7DecisionInput;

export interface M7AuditDeps {
  readonly traceability: TraceabilityInput;
  readonly store: RuntimeStore;
  readonly now?: () => Date;
  readonly nextLedgerId?: () => string;
  readonly nextReportId?: () => string;
}

export type M7DimensionMae = M7PortraitNumericVector;

export interface M7DeviationMetrics {
  readonly dimension_mae: M7DimensionMae;
  readonly mae_dim: number;
  readonly topk_overlap: number;
}

export interface M7TransferSuggestion {
  readonly ledger_id: string;
  readonly product_id: string;
  readonly source_shop_id: string;
  readonly source_match_score: number;
  readonly source_stock_qty: number;
  readonly target_shop_id: string;
  readonly target_match_score: number;
  readonly match_delta: number;
  readonly suggested_transfer_qty: number;
  readonly decision_status: 'pending';
}

export interface M7DeviationEval {
  readonly report_id: string;
  readonly pred_portrait_snapshot: M7PortraitSnapshot;
  readonly obs_portrait_snapshot: M7PortraitSnapshot;
  readonly mae_dim: number;
  readonly topk_overlap: number;
}

export interface M7AuditActionOutput {
  readonly product_id: string;
  readonly action: 'audit';
  readonly lifecycle_stage: M7PostLaunchStage;
  readonly buyer_uv: number;
  readonly required_uv: number;
  readonly store_matches: readonly M7StoreMatch[];
  readonly transfer_suggestions: readonly M7TransferSuggestion[];
  readonly deviation_eval: M7DeviationEval | null;
  readonly persisted_ledger_count: number;
}

export interface M7DeviationExportOutput {
  readonly report_id: string;
  readonly product_id: string;
  readonly action: 'export_deviation';
  readonly lifecycle_stage: M7PostLaunchStage;
  readonly buyer_uv: number;
  readonly required_uv: number;
  readonly pred_portrait_snapshot: M7PortraitSnapshot;
  readonly obs_portrait_snapshot: M7PortraitSnapshot;
  readonly dimension_mae: M7DimensionMae;
  readonly mae_dim: number;
  readonly topk_overlap: number;
  readonly exported_to_external_at: string;
}

export interface M7DecisionOutput {
  readonly ledger_id: string;
  readonly product_id: string;
  readonly action: 'adopt' | 'reject';
  readonly path_type: 'B_post_launch';
  readonly source_shop_id: string;
  readonly target_shop_or_account_id: string;
  readonly suggested_qty: number;
  readonly decision_status: 'adopted' | 'rejected';
  readonly decision_note: string | null;
  readonly decided_by: string;
  readonly decided_at: string;
}

export type M7AuditResult = M7AuditActionOutput | M7DeviationExportOutput | M7DecisionOutput;

export type M7DecisionStatus = 'adopted' | 'rejected';

export interface M7DeviationReportData {
  readonly report_id: string;
  readonly product_id: string;
  readonly buyer_uv: number;
  readonly pred_portrait_snapshot_json: M7PortraitSnapshot;
  readonly obs_portrait_snapshot_json: M7PortraitSnapshot;
  readonly dimension_mae_json: M7DimensionMae;
  readonly mae_dim: number;
  readonly top_gene_overlap_rate: number;
  readonly external_model_version: string;
  readonly exported_to_external_at: string | null;
  readonly generated_at: string;
}
