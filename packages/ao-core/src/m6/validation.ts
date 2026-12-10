import { M3_RULES } from '../m3/index.js';
import { M6KernelError } from './errors.js';
import type {
  M6Deps,
  M6ExportInput,
  M6Input,
  M6NormalizedAdoptInput,
  M6NormalizedInputReviewRefCounts,
  M6NormalizedInspectInput,
  M6Product,
  M6Quadrant,
} from './types.js';

export type NormalizedM6Input = M6NormalizedInspectInput | M6NormalizedAdoptInput | M6ExportInput;

const ACTION_KEYS = {
  inspect: {
    allowed: [
      'action',
      'product_id',
      'product',
      'v1_selling_points',
      'e1_positive_terms',
      'e1_negative_terms',
      'review_ref_counts',
    ],
    required: [
      'action',
      'product_id',
      'product',
      'v1_selling_points',
      'e1_positive_terms',
      'e1_negative_terms',
    ],
  },
  adopt_v2_b: {
    allowed: [
      'action',
      'product_id',
      'product',
      'v1_selling_points',
      'e1_positive_terms',
      'e1_negative_terms',
      'review_ref_counts',
      'adopted_benefit_terms',
      'approved_by',
    ],
    required: [
      'action',
      'product_id',
      'product',
      'v1_selling_points',
      'e1_positive_terms',
      'e1_negative_terms',
      'adopted_benefit_terms',
    ],
  },
  export_proposal: {
    allowed: ['action', 'product_id', 'product', 'approved_by'],
    required: ['action', 'product_id', 'product'],
  },
} as const;
const PRODUCT_KEYS = [
  'product_id',
  'days_since_launch',
  'prior_m_score',
  'prior_quadrant',
  'review_stats',
  'ops_snapshot',
] as const;
const REVIEW_STATS_KEYS = ['valid_review_count', 'valid_positive_count', 'defect_return_rate'] as const;
const OPS_SNAPSHOT_KEYS = [
  'sell_through_rate',
  'avg_discount',
  'gross_margin_rate',
  'weeks_of_supply',
] as const;
const QUADRANTS = new Set(['Q1', 'Q2', 'Q3', 'Q4']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function invalid(path: string, requirement: string): never {
  throw new M6KernelError('M6_INPUT_INVALID', `${path} ${requirement}`);
}

function assertKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  required: readonly string[],
  path: string,
): void {
  const allowedSet = new Set<string>(allowed);
  const unknown = Object.keys(record).find((key) => !allowedSet.has(key));
  if (unknown !== undefined) invalid(`${path}.${unknown}`, '不在该动作的规格键集内');
  for (const key of required) {
    if (!Object.hasOwn(record, key) || record[key] === undefined) {
      invalid(`${path}.${key}`, '是必填项');
    }
  }
}

function requireNonBlankString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(path, '必须是非空白字符串');
  }
  return value;
}

function requireFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return invalid(path, '必须是有限数字');
  }
  return value;
}

function requireInteger(value: unknown, path: string, minimum: number, maximum?: number): number {
  const number = requireFiniteNumber(value, path);
  if (!Number.isInteger(number) || number < minimum || (maximum !== undefined && number > maximum)) {
    return invalid(path, `必须是 [${minimum}, ${maximum ?? '∞'}] 内的整数`);
  }
  return number;
}

function requireRate(value: unknown, path: string): number {
  const number = requireFiniteNumber(value, path);
  if (number < 0 || number > 1) invalid(path, '必须是 [0, 1] 内的有限数字');
  return number;
}

function validateProduct(value: unknown, productId: string): M6Product {
  if (!isPlainObject(value)) return invalid('input.product', '必须是普通对象');
  assertKeys(value, PRODUCT_KEYS, PRODUCT_KEYS, 'input.product');
  if (value.product_id !== productId) {
    invalid('input.product.product_id', '必须与 input.product_id 一致');
  }
  const days = requireInteger(value.days_since_launch, 'input.product.days_since_launch', 0);
  const mScore = requireInteger(value.prior_m_score, 'input.product.prior_m_score', 0, 100);
  if (typeof value.prior_quadrant !== 'string' || !QUADRANTS.has(value.prior_quadrant)) {
    return invalid('input.product.prior_quadrant', '必须是 Q1、Q2、Q3 或 Q4');
  }
  const quadrant = value.prior_quadrant as M6Quadrant;
  const highQuadrant = quadrant === 'Q1' || quadrant === 'Q2';
  if ((mScore >= M3_RULES.quadrantCutoffs.m) !== highQuadrant) {
    invalid('input.product.prior_quadrant', '必须与 prior_m_score 按 M3 象限分界一致');
  }
  if (!isPlainObject(value.review_stats)) {
    return invalid('input.product.review_stats', '必须是普通对象');
  }
  assertKeys(value.review_stats, REVIEW_STATS_KEYS, REVIEW_STATS_KEYS, 'input.product.review_stats');
  const validReviewCount = requireInteger(
    value.review_stats.valid_review_count,
    'input.product.review_stats.valid_review_count',
    0,
  );
  const validPositiveCount = requireInteger(
    value.review_stats.valid_positive_count,
    'input.product.review_stats.valid_positive_count',
    0,
  );
  if (validPositiveCount > validReviewCount) {
    invalid('input.product.review_stats.valid_positive_count', '不得大于 valid_review_count');
  }
  const defectReturnRate = requireRate(
    value.review_stats.defect_return_rate,
    'input.product.review_stats.defect_return_rate',
  );
  if (!isPlainObject(value.ops_snapshot)) {
    return invalid('input.product.ops_snapshot', '必须是普通对象');
  }
  assertKeys(value.ops_snapshot, OPS_SNAPSHOT_KEYS, OPS_SNAPSHOT_KEYS, 'input.product.ops_snapshot');
  const sellThroughRate = requireRate(
    value.ops_snapshot.sell_through_rate,
    'input.product.ops_snapshot.sell_through_rate',
  );
  const avgDiscount = requireRate(value.ops_snapshot.avg_discount, 'input.product.ops_snapshot.avg_discount');
  const grossMarginRate = requireRate(
    value.ops_snapshot.gross_margin_rate,
    'input.product.ops_snapshot.gross_margin_rate',
  );
  const weeksOfSupply = requireFiniteNumber(
    value.ops_snapshot.weeks_of_supply,
    'input.product.ops_snapshot.weeks_of_supply',
  );
  if (weeksOfSupply < 0) invalid('input.product.ops_snapshot.weeks_of_supply', '必须大于等于 0');
  return Object.freeze({
    product_id: productId,
    days_since_launch: days,
    prior_m_score: mScore,
    prior_quadrant: quadrant,
    review_stats: Object.freeze({
      valid_review_count: validReviewCount,
      valid_positive_count: validPositiveCount,
      defect_return_rate: defectReturnRate,
    }),
    ops_snapshot: Object.freeze({
      sell_through_rate: sellThroughRate,
      avg_discount: avgDiscount,
      gross_margin_rate: grossMarginRate,
      weeks_of_supply: weeksOfSupply,
    }),
  });
}

function normalizeTerms(value: unknown, path: string, unique: boolean): readonly string[] {
  if (!Array.isArray(value)) return invalid(path, '必须是字符串数组');
  const terms = value.map((term, index) => {
    if (typeof term !== 'string' || term.trim() === '') {
      return invalid(`${path}[${index}]`, '必须是非空白字符串');
    }
    return term.trim();
  });
  if (unique && new Set(terms).size !== terms.length) {
    invalid(path, '去首尾空白后不得重复');
  }
  return Object.freeze(terms);
}

function normalizeRefCounts(
  value: unknown,
  terms: readonly string[],
  validReviewCount: number,
): M6NormalizedInputReviewRefCounts {
  if (value !== undefined && !isPlainObject(value)) {
    return invalid('input.review_ref_counts', '必须是普通对象');
  }
  const allowed = new Set(terms);
  const counts = new Map<string, number>();
  for (const [term, count] of Object.entries(value ?? {})) {
    if (!allowed.has(term)) invalid(`input.review_ref_counts.${term}`, '必须是正向或负向词的 trim 后原文');
    counts.set(term, requireInteger(count, `input.review_ref_counts.${term}`, 0, validReviewCount));
  }
  return counts;
}

function requireApprovedBy(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new M6KernelError(
      'M6_REVIEWER_REQUIRED',
      'input.approved_by 必须是非空白字符串，升级或导出必须经人工确认',
    );
  }
  return value;
}

export function validateM6Input(input: M6Input): NormalizedM6Input {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  const action = input.action;
  if (action !== 'inspect' && action !== 'adopt_v2_b' && action !== 'export_proposal') {
    return invalid('input.action', '必须是 inspect、adopt_v2_b 或 export_proposal');
  }
  const keys = ACTION_KEYS[action];
  assertKeys(input, keys.allowed, keys.required, 'input');
  const productId = requireNonBlankString(input.product_id, 'input.product_id');
  const product = validateProduct(input.product, productId);
  if (action === 'export_proposal') {
    return Object.freeze({
      action,
      product_id: productId,
      product,
      approved_by: requireApprovedBy(input.approved_by),
    });
  }
  const v1SellingPoints = normalizeTerms(input.v1_selling_points, 'input.v1_selling_points', false);
  const positiveTerms = normalizeTerms(input.e1_positive_terms, 'input.e1_positive_terms', true);
  const negativeTerms = normalizeTerms(input.e1_negative_terms, 'input.e1_negative_terms', true);
  const positiveSet = new Set(positiveTerms);
  if (negativeTerms.some((term) => positiveSet.has(term))) {
    invalid('input.e1_negative_terms', '不得与正向词在去首尾空白后重复');
  }
  const reviewRefCounts = normalizeRefCounts(
    input.review_ref_counts,
    [...positiveTerms, ...negativeTerms],
    product.review_stats.valid_review_count,
  );
  const common = {
    product_id: productId,
    product,
    v1_selling_points: v1SellingPoints,
    e1_positive_terms: positiveTerms,
    e1_negative_terms: negativeTerms,
    review_ref_counts: reviewRefCounts,
  };
  if (action === 'inspect') return Object.freeze({ action, ...common });
  const adoptedBenefitTerms = normalizeTerms(
    input.adopted_benefit_terms,
    'input.adopted_benefit_terms',
    true,
  );
  if (adoptedBenefitTerms.length === 0) {
    invalid('input.adopted_benefit_terms', '必须是非空字符串数组');
  }
  return Object.freeze({
    action,
    ...common,
    adopted_benefit_terms: adoptedBenefitTerms,
    approved_by: requireApprovedBy(input.approved_by),
  });
}

export function validateM6Deps(deps: M6Deps): void {
  if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) {
    throw new M6KernelError('M6_STORE_REQUIRED', 'deps.store 是必需的 Runtime Store');
  }
  const store = deps.store as unknown;
  if (store === null || typeof store !== 'object') {
    throw new M6KernelError('M6_STORE_REQUIRED', 'deps.store 是必需的 Runtime Store');
  }
  const candidate = store as Record<string, unknown>;
  if (['list', 'insert', 'update', 'transaction'].some((key) => typeof candidate[key] !== 'function')) {
    throw new M6KernelError('M6_STORE_REQUIRED', 'deps.store 必须提供 Runtime Store 读写与事务能力');
  }
  for (const key of ['now', 'nextEvolutionId', 'nextProposalBatchId'] as const) {
    if (deps[key] !== undefined && typeof deps[key] !== 'function') {
      invalid(`deps.${key}`, '必须是函数');
    }
  }
}
