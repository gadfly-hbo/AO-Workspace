import { M2_RULES } from './rules.js';
import type {
  M2ProductCard,
  M2ProductCardValidation,
  M2ProductCardViolation,
  M2ProductCardViolationCode,
} from './types.js';

const LIFECYCLE_STAGES = new Set(['pre_launch', 'icebreak', 'scale', 'clearance']);
const OPS_RATIOS = [
  'size_completeness_rate',
  'gross_margin_rate',
  'sell_through_rate',
  'avg_discount',
] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function nonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function validateProductFabeCard(product: M2ProductCard): M2ProductCardValidation {
  const card: Record<string, unknown> = isPlainObject(product) ? product : {};
  const violations: M2ProductCardViolation[] = [];
  const add = (field: string, code: M2ProductCardViolationCode, message: string): void => {
    violations.push(Object.freeze({ field, code, message }));
  };

  if (!nonBlank(card.product_id)) {
    add('product_id', 'FABE_PRODUCT_ID_INVALID', '商品标识 product_id 必须是非空白字符串');
  }
  if (card.skc_id !== undefined && card.skc_id !== null && !nonBlank(card.skc_id)) {
    add('skc_id', 'FABE_SKC_ID_INVALID', '款色标识 skc_id 缺省或为 null 以外的值必须是非空白字符串');
  }
  if (typeof card.lifecycle_stage !== 'string' || !LIFECYCLE_STAGES.has(card.lifecycle_stage)) {
    add('lifecycle_stage', 'FABE_LIFECYCLE_INVALID', '生命周期 lifecycle_stage 必须是规定的四个阶段之一');
  }
  if (
    typeof card.tag_price !== 'number' ||
    !Number.isFinite(card.tag_price) ||
    card.tag_price <= 0
  ) {
    add('tag_price', 'FABE_TAG_PRICE_INVALID', '吊牌价 tag_price 必须是大于 0 的有限数字');
  }
  if (!nonBlank(card.product_season)) {
    add('product_season', 'FABE_SEASON_INVALID', '商品年季 product_season 必须是非空白字符串');
  }
  if (!nonBlank(card.batch_code)) {
    add('batch_code', 'FABE_BATCH_INVALID', '商品批次 batch_code 必须是非空白字符串');
  }
  if (typeof card.is_continuation !== 'boolean') {
    add(
      'is_continuation',
      'FABE_CONTINUATION_PATTERN_MISSING',
      '延续款标记 is_continuation 必须是布尔值',
    );
  }
  if (card.is_continuation === true && !nonBlank(card.pattern_code)) {
    add(
      'pattern_code',
      'FABE_CONTINUATION_PATTERN_MISSING',
      '延续款必须提供非空白版单号 pattern_code 作为自证依据',
    );
  }

  if (!isPlainObject(card.objective_attrs) || Object.keys(card.objective_attrs).length === 0) {
    add('objective_attrs', 'FABE_F_EMPTY', '客观属性 objective_attrs 必须是至少含一项的普通对象');
  } else {
    for (const [key, value] of Object.entries(card.objective_attrs)) {
      if (key.trim() === '') {
        add('objective_attrs', 'FABE_F_ATTR_INVALID', '客观属性 objective_attrs 的键不能为空白');
      } else if (!nonBlank(value)) {
        add(
          `objective_attrs.${key}`,
          'FABE_F_ATTR_INVALID',
          `客观属性 objective_attrs.${key} 的值必须是非空白字符串`,
        );
      }
    }
  }

  const reviewStats = isPlainObject(card.review_stats) ? card.review_stats : {};
  if (!isPlainObject(card.review_stats)) {
    add('review_stats', 'FABE_REVIEW_STATS_INVALID', '评价统计 review_stats 必须是普通对象');
  }
  for (const key of ['days_since_launch', 'valid_review_count', 'valid_positive_count'] as const) {
    if (!nonNegativeInteger(reviewStats[key])) {
      add(
        `review_stats.${key}`,
        'FABE_REVIEW_STATS_INVALID',
        `评价统计 review_stats.${key} 必须是非负整数`,
      );
    }
  }
  if (
    typeof reviewStats.valid_review_count === 'number' &&
    Number.isFinite(reviewStats.valid_review_count) &&
    typeof reviewStats.valid_positive_count === 'number' &&
    Number.isFinite(reviewStats.valid_positive_count) &&
    reviewStats.valid_positive_count > reviewStats.valid_review_count
  ) {
    add(
      'review_stats.valid_positive_count',
      'FABE_REVIEW_STATS_INVALID',
      '有效好评数 valid_positive_count 不能大于有效评价数 valid_review_count',
    );
  }

  const opsSnapshot = isPlainObject(card.ops_snapshot) ? card.ops_snapshot : {};
  if (!isPlainObject(card.ops_snapshot)) {
    add('ops_snapshot', 'FABE_OPS_SNAPSHOT_INVALID', '经营快照 ops_snapshot 必须是普通对象');
  }
  for (const key of OPS_RATIOS) {
    const value = opsSnapshot[key];
    if (
      value !== null &&
      (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)
    ) {
      add(
        `ops_snapshot.${key}`,
        'FABE_OPS_SNAPSHOT_INVALID',
        `经营快照比率 ops_snapshot.${key} 必须是 [0, 1] 内的有限数字或 null`,
      );
    }
  }
  const costMultiplier = opsSnapshot.cost_multiplier;
  if (
    costMultiplier !== undefined &&
    costMultiplier !== null &&
    (typeof costMultiplier !== 'number' ||
      !Number.isFinite(costMultiplier) ||
      costMultiplier <= 0)
  ) {
    add(
      'ops_snapshot.cost_multiplier',
      'FABE_OPS_SNAPSHOT_INVALID',
      '货品倍率 cost_multiplier 必须是大于 0 的有限数字或 null',
    );
  }

  const reviewCount = reviewStats.valid_review_count;
  const e1Ready =
    typeof reviewCount === 'number' && reviewCount >= M2_RULES.e1ReadyMinReviewCount;
  const hasCostMultiplier = costMultiplier !== undefined && costMultiplier !== null;
  return Object.freeze({
    valid: violations.length === 0,
    violations: Object.freeze(violations),
    badge_stage: e1Ready ? 'V2_E1_READY' : 'V1_E0_ONLY',
    evidence_track: e1Ready ? 'E1' : 'E0',
    e1_ready: e1Ready,
    discount_floor_applied: hasCostMultiplier ? null : M2_RULES.newProductDiscountFloor,
    cost_multiplier_source: hasCostMultiplier
      ? 'dda_cost_multiplier'
      : 'config_plane_default_floor',
  });
}
