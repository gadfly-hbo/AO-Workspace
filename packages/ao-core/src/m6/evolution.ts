import type { RuntimeStore, StoredRecord } from '../runtime/store.js';
import type { M6Conclusion } from './review.js';
import type {
  M6AdoptedBenefit,
  M6AnomalyTag,
  M6EvolutionData,
  M6NewPositiveTerm,
  M6Product,
} from './types.js';

export const M6_EVOLUTION_TABLE = 'ao_e1_benefit_evolution' as const;

export function copyM6AdoptedBenefits(
  entries: readonly M6AdoptedBenefit[],
): readonly M6AdoptedBenefit[] {
  return Object.freeze(entries.map((entry) => Object.freeze({
    term: entry.term,
    review_ref_count: entry.review_ref_count,
    adopted_at: entry.adopted_at,
  })));
}

function copyNewPositiveTerms(
  entries: readonly M6NewPositiveTerm[],
): readonly M6NewPositiveTerm[] {
  return Object.freeze(entries.map((entry) => Object.freeze({
    term: entry.term,
    review_ref_count: entry.review_ref_count,
  })));
}

export function newPositiveTermsFromConclusion(
  conclusion: M6Conclusion,
): readonly M6NewPositiveTerm[] {
  return copyNewPositiveTerms(conclusion.new_positive_terms.map((term) => ({
    term,
    review_ref_count: conclusion.term_review_ref_counts.get(term) ?? null,
  })));
}

export function findM6Evolution(
  store: RuntimeStore,
  productId: string,
): StoredRecord<M6EvolutionData> | null {
  return store.list<M6EvolutionData>(
    M6_EVOLUTION_TABLE,
    (record) => record.data.product_id === productId,
  )[0] ?? null;
}

export function buildNewM6Evolution(input: {
  readonly evolutionId: string;
  readonly product: M6Product;
  readonly conclusion: M6Conclusion;
  readonly adopted: readonly M6AdoptedBenefit[];
  readonly approvedBy: string | null;
  readonly approvedAt: string | null;
  readonly governanceExportBatch: string | null;
  readonly exportedBy: string | null;
  readonly exportedAt: string | null;
}): M6EvolutionData {
  return Object.freeze({
    evolution_id: input.evolutionId,
    product_id: input.product.product_id,
    days_since_launch: input.product.days_since_launch,
    valid_review_count: input.product.review_stats.valid_review_count,
    defect_return_rate: input.product.review_stats.defect_return_rate,
    new_positive_terms_json: newPositiveTermsFromConclusion(input.conclusion),
    adopted_v2_benefit: copyM6AdoptedBenefits(input.adopted),
    size_warning_to_m5: input.conclusion.size_warning_to_m5,
    planning_redesign_note: input.conclusion.planning_redesign_note,
    anomaly_tag: input.conclusion.anomaly_tag,
    governance_export_batch: input.governanceExportBatch,
    approved_by: input.approvedBy,
    approved_at: input.approvedAt,
    exported_by: input.exportedBy,
    exported_at: input.exportedAt,
  });
}

export function buildM6AdoptionUpdate(input: {
  readonly current: M6EvolutionData;
  readonly product: M6Product;
  readonly conclusion: M6Conclusion;
  readonly adopted: readonly M6AdoptedBenefit[];
  readonly approvedBy: string;
  readonly approvedAt: string;
}): M6EvolutionData {
  return Object.freeze({
    evolution_id: input.current.evolution_id,
    product_id: input.current.product_id,
    days_since_launch: input.product.days_since_launch,
    valid_review_count: input.product.review_stats.valid_review_count,
    defect_return_rate: input.product.review_stats.defect_return_rate,
    new_positive_terms_json: newPositiveTermsFromConclusion(input.conclusion),
    adopted_v2_benefit: copyM6AdoptedBenefits(input.adopted),
    size_warning_to_m5: input.conclusion.size_warning_to_m5,
    planning_redesign_note: input.conclusion.planning_redesign_note,
    anomaly_tag: input.conclusion.anomaly_tag,
    governance_export_batch: input.current.governance_export_batch,
    approved_by: input.approvedBy,
    approved_at: input.approvedAt,
    exported_by: input.current.exported_by,
    exported_at: input.current.exported_at,
  });
}

export function buildM6ExportUpdate(input: {
  readonly current: M6EvolutionData;
  readonly anomaly: M6AnomalyTag;
  readonly proposalBatchId: string;
  readonly exportedBy: string;
  readonly exportedAt: string;
}): M6EvolutionData {
  return Object.freeze({
    evolution_id: input.current.evolution_id,
    product_id: input.current.product_id,
    days_since_launch: input.current.days_since_launch,
    valid_review_count: input.current.valid_review_count,
    defect_return_rate: input.current.defect_return_rate,
    new_positive_terms_json: copyNewPositiveTerms(input.current.new_positive_terms_json),
    adopted_v2_benefit: copyM6AdoptedBenefits(input.current.adopted_v2_benefit),
    size_warning_to_m5: input.current.size_warning_to_m5,
    planning_redesign_note: input.current.planning_redesign_note,
    anomaly_tag: input.anomaly,
    governance_export_batch: input.proposalBatchId,
    approved_by: input.current.approved_by,
    approved_at: input.current.approved_at,
    exported_by: input.exportedBy,
    exported_at: input.exportedAt,
  });
}
