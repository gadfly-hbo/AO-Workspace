import { randomUUID } from 'node:crypto';
import { failureEnvelope, successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createFailClosedError } from '../fail-closed.js';
import { createTraceability, TRACEABILITY_MANDATORY_KEYS } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { M6KernelError } from './errors.js';
import {
  buildM6AdoptionUpdate,
  buildM6ExportUpdate,
  buildNewM6Evolution,
  copyM6AdoptedBenefits,
  findM6Evolution,
  M6_EVOLUTION_TABLE,
} from './evolution.js';
import {
  buildEmptyM6Conclusion,
  buildM6Conclusion,
  buildM6WeightCalibrationNote,
  formatM6Template,
} from './review.js';
import type { M6Conclusion } from './review.js';
import { M6_RULES } from './rules.js';
import type {
  M6Action,
  M6AdoptedBenefit,
  M6AdoptInput,
  M6AnomalyTag,
  M6Deps,
  M6ExportInput,
  M6ExportReview,
  M6GovernanceProposalBundle,
  M6Input,
  M6InspectInput,
  M6NormalizedAdoptInput,
  M6NormalizedInspectInput,
  M6Product,
  M6ProposalTraceability,
  M6Review,
} from './types.js';
import { validateM6Deps, validateM6Input } from './validation.js';

function makeTraceability(deps: M6Deps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M6KernelError('M6_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

function nextEvolutionId(deps: M6Deps): string {
  const id = deps.nextEvolutionId?.() ?? `EVO-E1-${randomUUID()}`;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new M6KernelError('M6_INPUT_INVALID', 'deps.nextEvolutionId 必须返回非空白字符串');
  }
  return id;
}

function nextProposalBatchId(deps: M6Deps): string {
  const id = deps.nextProposalBatchId?.() ?? `GOV-E1-${randomUUID()}`;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new M6KernelError('M6_INPUT_INVALID', 'deps.nextProposalBatchId 必须返回非空白字符串');
  }
  return id;
}

function buildReview(input: {
  readonly action: M6Action;
  readonly product: M6Product;
  readonly conclusion: M6Conclusion;
  readonly adopted: readonly M6AdoptedBenefit[];
  readonly evolutionId: string | null;
  readonly proposalBundle: M6GovernanceProposalBundle | null;
}): M6Review {
  return Object.freeze({
    product_id: input.product.product_id,
    action: input.action,
    scope: M6_RULES.scope,
    clustering_unlocked: true,
    days_since_launch: input.product.days_since_launch,
    valid_review_count: input.product.review_stats.valid_review_count,
    gap_days: 0,
    gap_reviews: 0,
    defect_return_rate: input.product.review_stats.defect_return_rate,
    ops_snapshot: Object.freeze({ ...input.product.ops_snapshot }),
    prior_map: Object.freeze({
      m_score: input.product.prior_m_score,
      quadrant: input.product.prior_quadrant,
    }),
    new_positive_terms: input.conclusion.new_positive_terms,
    top_negative_clusters: input.conclusion.top_negative_clusters,
    term_review_ref_counts: Object.freeze(Object.fromEntries(input.conclusion.term_review_ref_counts)),
    anomaly_tag: input.conclusion.anomaly_tag,
    size_warning_to_m5: input.conclusion.size_warning_to_m5,
    planning_redesign_note: input.conclusion.planning_redesign_note,
    adopted_v2_benefit: copyM6AdoptedBenefits(input.adopted),
    evolution_id: input.evolutionId,
    governance_proposal_bundle: input.proposalBundle,
  });
}

function buildExportReview(input: {
  readonly product: M6Product;
  readonly anomalyTag: M6AnomalyTag;
  readonly adopted: readonly M6AdoptedBenefit[];
  readonly evolutionId: string;
  readonly proposalBundle: M6GovernanceProposalBundle;
}): M6ExportReview {
  return Object.freeze({
    product_id: input.product.product_id,
    action: 'export_proposal',
    scope: M6_RULES.scope,
    clustering_unlocked: true,
    days_since_launch: input.product.days_since_launch,
    valid_review_count: input.product.review_stats.valid_review_count,
    gap_days: 0,
    gap_reviews: 0,
    defect_return_rate: input.product.review_stats.defect_return_rate,
    ops_snapshot: Object.freeze({ ...input.product.ops_snapshot }),
    prior_map: Object.freeze({
      m_score: input.product.prior_m_score,
      quadrant: input.product.prior_quadrant,
    }),
    anomaly_tag: input.anomalyTag,
    adopted_v2_benefit: copyM6AdoptedBenefits(input.adopted),
    evolution_id: input.evolutionId,
    governance_proposal_bundle: input.proposalBundle,
  });
}

function proposalTraceability(traceability: Traceability): M6ProposalTraceability {
  const entries = TRACEABILITY_MANDATORY_KEYS.map((key) => [key, traceability[key]] as const);
  return Object.freeze(Object.fromEntries(entries)) as unknown as M6ProposalTraceability;
}

function buildProposalBundle(input: {
  readonly product: M6Product;
  readonly proposalBatchId: string;
  readonly adopted: readonly M6AdoptedBenefit[];
  readonly conclusion: M6Conclusion;
  readonly traceability: Traceability;
}): M6GovernanceProposalBundle {
  const upgrades = input.adopted.map((entry) => Object.freeze({
    product_id: input.product.product_id,
    term: entry.term,
    review_ref_count: entry.review_ref_count,
    adopted_at: entry.adopted_at,
  }));
  const notes = input.conclusion.anomaly_tag === 'normal'
    ? []
    : [buildM6WeightCalibrationNote(input.product, input.conclusion.anomaly_tag)];
  return Object.freeze({
    proposal_batch_id: input.proposalBatchId,
    product_id: input.product.product_id,
    e1_to_v2_benefit_upgrades: Object.freeze(upgrades),
    ao_weight_calibration_notes: Object.freeze(notes),
    traceability: proposalTraceability(input.traceability),
  });
}

function inspect(
  input: M6NormalizedInspectInput,
  deps: M6Deps,
  traceability: Traceability,
): AoEnvelope<M6Review> {
  const conclusion = buildM6Conclusion(input);
  const record = findM6Evolution(deps.store, input.product_id);
  return successEnvelope(buildReview({
    action: input.action,
    product: input.product,
    conclusion,
    adopted: record?.data.adopted_v2_benefit ?? [],
    evolutionId: record?.data.evolution_id ?? null,
    proposalBundle: null,
  }), traceability);
}

function adopt(
  input: M6NormalizedAdoptInput,
  deps: M6Deps,
  traceability: Traceability,
): AoEnvelope<M6Review> {
  const conclusion = buildM6Conclusion(input);
  const adoptable = new Set(conclusion.new_positive_terms);
  const rejected = input.adopted_benefit_terms.find((term) => !adoptable.has(term));
  if (rejected !== undefined) {
    throw new M6KernelError(
      'M6_TERM_NOT_ADOPTABLE',
      `词 ${rejected} 不在当前新增好评词内，禁止升级为 V2 实证 B`,
    );
  }
  const outcome = deps.store.transaction((tx) => {
    const record = findM6Evolution(tx, input.product_id);
    const existing = copyM6AdoptedBenefits(record?.data.adopted_v2_benefit ?? []);
    const existingTerms = new Set(existing.map((entry) => entry.term));
    const termsToAdd = input.adopted_benefit_terms.filter((term) => !existingTerms.has(term));
    if (termsToAdd.length === 0) {
      return {
        evolutionId: record!.data.evolution_id,
        adopted: existing,
      };
    }
    const additions = termsToAdd.map((term) => Object.freeze({
      term,
      review_ref_count: conclusion.term_review_ref_counts.get(term) ?? null,
      adopted_at: traceability.executed_at,
    }));
    const adopted = Object.freeze([...existing, ...additions]);
    if (record === null) {
      const evolutionId = nextEvolutionId(deps);
      const data = buildNewM6Evolution({
        evolutionId,
        product: input.product,
        conclusion,
        adopted,
        approvedBy: input.approved_by,
        approvedAt: traceability.executed_at,
        governanceExportBatch: null,
        exportedBy: null,
        exportedAt: null,
      });
      tx.insert(
        M6_EVOLUTION_TABLE,
        { id: evolutionId, data },
        {
          traceability,
          summary: `商品 ${input.product_id} 的 V2 实证 B 利益词已由 ${input.approved_by} 确认升级`,
        },
      );
      return { evolutionId, adopted };
    }
    const data = buildM6AdoptionUpdate({
      current: record.data,
      product: input.product,
      conclusion,
      adopted,
      approvedBy: input.approved_by,
      approvedAt: traceability.executed_at,
    });
    tx.update(
      M6_EVOLUTION_TABLE,
      record.id,
      { data },
      {
        traceability,
        summary: `商品 ${input.product_id} 的 V2 实证 B 利益词已由 ${input.approved_by} 追加确认`,
      },
    );
    return { evolutionId: record.data.evolution_id, adopted };
  });
  return successEnvelope(buildReview({
    action: input.action,
    product: input.product,
    conclusion,
    adopted: outcome.adopted,
    evolutionId: outcome.evolutionId,
    proposalBundle: null,
  }), traceability);
}

function exportProposal(
  input: M6ExportInput,
  deps: M6Deps,
  traceability: Traceability,
): AoEnvelope<M6ExportReview> {
  const outcome = deps.store.transaction((tx) => {
    const conclusion = buildEmptyM6Conclusion(input.product);
    const current = findM6Evolution(tx, input.product_id);
    const adopted = copyM6AdoptedBenefits(current?.data.adopted_v2_benefit ?? []);
    if (adopted.length === 0 && conclusion.anomaly_tag === 'normal') {
      throw new M6KernelError(
        'M6_PROPOSAL_EMPTY',
        `商品 ${input.product_id} 没有已采纳升级词或异常校准说明，禁止导出空提案包`,
      );
    }
    const proposalBatchId = nextProposalBatchId(deps);
    const bundle = buildProposalBundle({
      product: input.product,
      proposalBatchId,
      adopted,
      conclusion,
      traceability,
    });
    let evolutionId: string;
    if (current === null) {
      evolutionId = nextEvolutionId(deps);
      const data = buildNewM6Evolution({
        evolutionId,
        product: input.product,
        conclusion,
        adopted: [],
        approvedBy: null,
        approvedAt: null,
        governanceExportBatch: proposalBatchId,
        exportedBy: input.approved_by,
        exportedAt: traceability.executed_at,
      });
      tx.insert(
        M6_EVOLUTION_TABLE,
        { id: evolutionId, data },
        {
          traceability,
          summary: `商品 ${input.product_id} 的治理提案包 ${proposalBatchId} 已由 ${input.approved_by} 确认导出`,
        },
      );
    } else {
      evolutionId = current.data.evolution_id;
      const data = buildM6ExportUpdate({
        current: current.data,
        anomaly: conclusion.anomaly_tag,
        proposalBatchId,
        exportedBy: input.approved_by,
        exportedAt: traceability.executed_at,
      });
      tx.update(
        M6_EVOLUTION_TABLE,
        current.id,
        { data },
        {
          traceability,
          summary: `商品 ${input.product_id} 的治理提案包 ${proposalBatchId} 已由 ${input.approved_by} 确认导出`,
        },
      );
    }
    return {
      anomalyTag: conclusion.anomaly_tag,
      adopted,
      evolutionId,
      bundle,
    };
  });
  return successEnvelope(buildExportReview({
    product: input.product,
    anomalyTag: outcome.anomalyTag,
    adopted: outcome.adopted,
    evolutionId: outcome.evolutionId,
    proposalBundle: outcome.bundle,
  }), traceability);
}

export function reviewE1AndExportProposal(
  input: M6InspectInput | M6AdoptInput,
  deps: M6Deps,
): AoEnvelope<M6Review>;
export function reviewE1AndExportProposal(
  input: M6ExportInput,
  deps: M6Deps,
): AoEnvelope<M6ExportReview>;
export function reviewE1AndExportProposal(
  input: M6Input,
  deps: M6Deps,
): AoEnvelope<M6Review | M6ExportReview>;
export function reviewE1AndExportProposal(
  input: M6Input,
  deps: M6Deps,
): AoEnvelope<M6Review | M6ExportReview> {
  validateM6Deps(deps);
  const normalized = validateM6Input(input);
  const traceability = makeTraceability(deps);
  const product = normalized.product;
  const days = product.days_since_launch;
  const reviews = product.review_stats.valid_review_count;
  if (days < M6_RULES.clustering.minDays || reviews < M6_RULES.clustering.minReviews) {
    const gapDays = Math.max(0, M6_RULES.clustering.minDays - days);
    const gapReviews = Math.max(0, M6_RULES.clustering.minReviews - reviews);
    const message = formatM6Template(M6_RULES.templates.clusteringGate, {
      product_id: product.product_id,
      days,
      reviews,
      minDays: M6_RULES.clustering.minDays,
      minReviews: M6_RULES.clustering.minReviews,
      gap_days: gapDays,
      gap_reviews: gapReviews,
    });
    return failureEnvelope(
      createFailClosedError('CLUSTERING_GATE_UNMET', message),
      traceability,
      Object.freeze({
        product_id: product.product_id,
        scope: M6_RULES.scope,
        clustering_unlocked: false,
        days_since_launch: days,
        valid_review_count: reviews,
        required_min_days: M6_RULES.clustering.minDays,
        required_min_reviews: M6_RULES.clustering.minReviews,
        gap_days: gapDays,
        gap_reviews: gapReviews,
        ops_snapshot: Object.freeze({ ...product.ops_snapshot }),
      }),
    );
  }
  if (normalized.action === 'inspect') return inspect(normalized, deps, traceability);
  if (normalized.action === 'adopt_v2_b') return adopt(normalized, deps, traceability);
  return exportProposal(normalized, deps, traceability);
}
