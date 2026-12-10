import type { M3Quadrant } from '../m3/index.js';
import type { RuntimeStore } from '../runtime/store.js';
import type { TraceabilityInput } from '../traceability.js';

export type M6Quadrant = M3Quadrant;
export type M6Action = 'inspect' | 'adopt_v2_b' | 'export_proposal';
export type M6AnomalyTag = 'normal' | 'high_score_low_sale' | 'low_score_hit';

export interface M6ReviewStats {
  readonly valid_review_count: number;
  readonly valid_positive_count: number;
  readonly defect_return_rate: number;
}

export interface M6OpsSnapshot {
  readonly sell_through_rate: number;
  readonly avg_discount: number;
  readonly gross_margin_rate: number;
  readonly weeks_of_supply: number;
}

export interface M6Product {
  readonly product_id: string;
  readonly days_since_launch: number;
  readonly prior_m_score: number;
  readonly prior_quadrant: M6Quadrant;
  readonly review_stats: M6ReviewStats;
  readonly ops_snapshot: M6OpsSnapshot;
}

export type M6InputReviewRefCounts = Readonly<Record<string, number>>;
export type M6NormalizedInputReviewRefCounts = ReadonlyMap<string, number>;
export type M6TermReviewRefCounts = Readonly<Record<string, number | null>>;

interface M6TermsInput {
  readonly product_id: string;
  readonly product: M6Product;
  readonly v1_selling_points: readonly string[];
  readonly e1_positive_terms: readonly string[];
  readonly e1_negative_terms: readonly string[];
  readonly review_ref_counts?: M6InputReviewRefCounts;
}

export interface M6InspectInput extends M6TermsInput {
  readonly action: 'inspect';
}

export interface M6AdoptInput extends M6TermsInput {
  readonly action: 'adopt_v2_b';
  readonly adopted_benefit_terms: readonly string[];
  readonly approved_by: string;
}

export type M6NormalizedInspectInput = Omit<M6InspectInput, 'review_ref_counts'> & {
  readonly review_ref_counts: M6NormalizedInputReviewRefCounts;
};

export type M6NormalizedAdoptInput = Omit<M6AdoptInput, 'review_ref_counts'> & {
  readonly review_ref_counts: M6NormalizedInputReviewRefCounts;
};

export interface M6ExportInput {
  readonly action: 'export_proposal';
  readonly product_id: string;
  readonly product: M6Product;
  readonly approved_by: string;
}

export type M6Input = M6InspectInput | M6AdoptInput | M6ExportInput;

export interface M6Deps {
  readonly traceability: TraceabilityInput;
  readonly store: RuntimeStore;
  readonly now?: () => Date;
  readonly nextEvolutionId?: () => string;
  readonly nextProposalBatchId?: () => string;
}

export interface M6NewPositiveTerm {
  readonly term: string;
  readonly review_ref_count: number | null;
}

export interface M6AdoptedBenefit extends M6NewPositiveTerm {
  readonly adopted_at: string;
}

export interface M6BenefitUpgrade extends M6AdoptedBenefit {
  readonly product_id: string;
}

export interface M6WeightCalibrationNote {
  readonly product_id: string;
  readonly anomaly_tag: Exclude<M6AnomalyTag, 'normal'>;
  readonly prior_m_score: number;
  readonly prior_quadrant: M6Quadrant;
  readonly sell_through_rate: number;
  readonly avg_discount: number;
  readonly note: string;
}

export interface M6ProposalTraceability {
  readonly dda_contract_version: string;
  readonly dda_snapshot_id: string;
  readonly doa_contract_version: string;
  readonly ao_rule_version: string;
  readonly external_model_version: string;
}

export interface M6GovernanceProposalBundle {
  readonly proposal_batch_id: string;
  readonly product_id: string;
  readonly e1_to_v2_benefit_upgrades: readonly M6BenefitUpgrade[];
  readonly ao_weight_calibration_notes: readonly M6WeightCalibrationNote[];
  readonly traceability: M6ProposalTraceability;
}

export interface M6Review {
  readonly product_id: string;
  readonly action: M6Action;
  readonly scope: 'product_global_only';
  readonly clustering_unlocked: true;
  readonly days_since_launch: number;
  readonly valid_review_count: number;
  readonly gap_days: 0;
  readonly gap_reviews: 0;
  readonly defect_return_rate: number;
  readonly ops_snapshot: M6OpsSnapshot;
  readonly prior_map: {
    readonly m_score: number;
    readonly quadrant: M6Quadrant;
  };
  readonly new_positive_terms: readonly string[];
  readonly top_negative_clusters: readonly string[];
  readonly term_review_ref_counts: M6TermReviewRefCounts;
  readonly anomaly_tag: M6AnomalyTag;
  readonly size_warning_to_m5: string | null;
  readonly planning_redesign_note: string | null;
  readonly adopted_v2_benefit: readonly M6AdoptedBenefit[];
  readonly evolution_id: string | null;
  readonly governance_proposal_bundle: M6GovernanceProposalBundle | null;
}

export interface M6ExportReview {
  readonly product_id: string;
  readonly action: 'export_proposal';
  readonly scope: 'product_global_only';
  readonly clustering_unlocked: true;
  readonly days_since_launch: number;
  readonly valid_review_count: number;
  readonly gap_days: 0;
  readonly gap_reviews: 0;
  readonly defect_return_rate: number;
  readonly ops_snapshot: M6OpsSnapshot;
  readonly prior_map: {
    readonly m_score: number;
    readonly quadrant: M6Quadrant;
  };
  readonly anomaly_tag: M6AnomalyTag;
  readonly adopted_v2_benefit: readonly M6AdoptedBenefit[];
  readonly evolution_id: string;
  readonly governance_proposal_bundle: M6GovernanceProposalBundle;
}

export interface M6EvolutionData {
  readonly evolution_id: string;
  readonly product_id: string;
  readonly days_since_launch: number;
  readonly valid_review_count: number;
  readonly defect_return_rate: number;
  readonly new_positive_terms_json: readonly M6NewPositiveTerm[];
  readonly adopted_v2_benefit: readonly M6AdoptedBenefit[];
  readonly size_warning_to_m5: string | null;
  readonly planning_redesign_note: string | null;
  readonly anomaly_tag: M6AnomalyTag;
  readonly governance_export_batch: string | null;
  readonly approved_by: string | null;
  readonly approved_at: string | null;
  readonly exported_by: string | null;
  readonly exported_at: string | null;
}
