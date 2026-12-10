import { M3_RULES } from '../m3/index.js';
import { M6_RULES } from './rules.js';
import type {
  M6AnomalyTag,
  M6NormalizedAdoptInput,
  M6NormalizedInspectInput,
  M6Product,
  M6WeightCalibrationNote,
} from './types.js';

export interface M6Conclusion {
  readonly new_positive_terms: readonly string[];
  readonly top_negative_clusters: readonly string[];
  readonly term_review_ref_counts: ReadonlyMap<string, number | null>;
  readonly anomaly_tag: M6AnomalyTag;
  readonly size_warning_to_m5: string | null;
  readonly planning_redesign_note: string | null;
}

export function formatM6Template(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (placeholder, key: string) => {
    const value = values[key];
    return value === undefined ? placeholder : String(value);
  });
}

export function resolveM6Anomaly(product: M6Product): M6AnomalyTag {
  const sellThrough = product.ops_snapshot.sell_through_rate;
  if (
    product.prior_m_score >= M3_RULES.quadrantCutoffs.m &&
    sellThrough < M6_RULES.anomalySellThroughCutoffs.highScoreLowSale
  ) {
    return 'high_score_low_sale';
  }
  if (
    product.prior_m_score < M3_RULES.quadrantCutoffs.m &&
    sellThrough >= M6_RULES.anomalySellThroughCutoffs.lowScoreHit
  ) {
    return 'low_score_hit';
  }
  return 'normal';
}

function defectPercent(product: M6Product): string {
  return (product.review_stats.defect_return_rate * 100).toFixed(1);
}

function sellThroughPercent(product: M6Product): string {
  return String(Number((product.ops_snapshot.sell_through_rate * 100).toFixed(2)));
}

function discount(product: M6Product): string {
  return String(Number((product.ops_snapshot.avg_discount * 10).toFixed(2)));
}

function quotedTerms(terms: readonly string[]): string {
  return terms.map((term) => `「${term}」`).join('');
}

export function buildM6Conclusion(input: M6NormalizedInspectInput | M6NormalizedAdoptInput): M6Conclusion {
  const v1Terms = new Set(input.v1_selling_points);
  const newPositiveTerms = input.e1_positive_terms.filter((term) => !v1Terms.has(term));
  const refCounts = new Map<string, number | null>();
  for (const term of [...input.e1_positive_terms, ...input.e1_negative_terms]) {
    refCounts.set(term, input.review_ref_counts.get(term) ?? null);
  }
  const hasNegativeTerms = input.e1_negative_terms.length > 0;
  const terms = quotedTerms(input.e1_negative_terms);
  const sizeWarning = hasNegativeTerms
    ? formatM6Template(M6_RULES.templates.sizeWarningToM5, {
        terms,
        defect_return_rate: defectPercent(input.product),
      })
    : null;
  const planningNote = hasNegativeTerms
    ? formatM6Template(M6_RULES.templates.planningRedesignNote, {
        product_id: input.product.product_id,
        defect_return_rate: defectPercent(input.product),
        terms,
      })
    : null;
  return Object.freeze({
    new_positive_terms: Object.freeze([...newPositiveTerms]),
    top_negative_clusters: Object.freeze([...input.e1_negative_terms]),
    term_review_ref_counts: refCounts,
    anomaly_tag: resolveM6Anomaly(input.product),
    size_warning_to_m5: sizeWarning,
    planning_redesign_note: planningNote,
  });
}

export function buildEmptyM6Conclusion(product: M6Product): M6Conclusion {
  return Object.freeze({
    new_positive_terms: Object.freeze([]),
    top_negative_clusters: Object.freeze([]),
    term_review_ref_counts: new Map(),
    anomaly_tag: resolveM6Anomaly(product),
    size_warning_to_m5: null,
    planning_redesign_note: null,
  });
}

export function buildM6WeightCalibrationNote(
  product: M6Product,
  anomaly: Exclude<M6AnomalyTag, 'normal'>,
): M6WeightCalibrationNote {
  const template = M6_RULES.templates.weightCalibrationNotes[anomaly];
  const note = formatM6Template(template, {
    quadrant: product.prior_quadrant,
    m: product.prior_m_score,
    sell_through_rate: sellThroughPercent(product),
    avg_discount: discount(product),
    low_sale_cutoff: Math.round(M6_RULES.anomalySellThroughCutoffs.highScoreLowSale * 100),
    hit_cutoff: Math.round(M6_RULES.anomalySellThroughCutoffs.lowScoreHit * 100),
  });
  return Object.freeze({
    product_id: product.product_id,
    anomaly_tag: anomaly,
    prior_m_score: product.prior_m_score,
    prior_quadrant: product.prior_quadrant,
    sell_through_rate: product.ops_snapshot.sell_through_rate,
    avg_discount: product.ops_snapshot.avg_discount,
    note,
  });
}
