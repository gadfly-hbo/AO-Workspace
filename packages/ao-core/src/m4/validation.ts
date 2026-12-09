import type { M2LifecycleStage } from '../m2/index.js';
import { M4KernelError } from './errors.js';
import { M4_RULES } from './rules.js';
import type {
  M4Candidate,
  M4Deps,
  M4EntityType,
  M4Input,
  M4MapScores,
  M4Scene,
} from './types.js';

const INPUT_KEYS = [
  'entity_type',
  'entity_id',
  'scene',
  'target_slots_k',
  'candidates',
  'selected_product_ids',
  'season_batch_filter',
  'auto_replace_risks',
  'persist_plan',
  'created_by',
] as const;
const CANDIDATE_KEYS = [
  'product_id',
  'product_name',
  'tag_price',
  'lifecycle_stage',
  'is_hero',
  'size_completeness_rate',
  'valid_review_count',
  'e0_approved',
  'map_scores',
] as const;
const MAP_SCORE_KEYS = ['m_score', 'a_score'] as const;
const ENTITY_TYPES = new Set(['shop', 'channel_account']);
const SCENES = new Set(['store_normal', 'store_promo', 'live_normal', 'live_promo']);
const LIFECYCLE_STAGES = new Set(['pre_launch', 'icebreak', 'scale', 'clearance']);

export interface NormalizedM4Input {
  readonly entity_type: M4EntityType;
  readonly entity_id: string;
  readonly scene: M4Scene;
  readonly target_slots_k: number;
  readonly candidates: readonly M4Candidate[];
  /** null 仅表示缺省，由 R17 自动选款。 */
  readonly selected_product_ids: readonly string[] | null;
  readonly season_batch_filter: string | null;
  readonly auto_replace_risks: boolean;
  readonly persist_plan: boolean;
  readonly created_by: string | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function invalid(path: string, requirement: string): never {
  throw new M4KernelError('M4_INPUT_INVALID', `${path} ${requirement}`);
}

function assertOnlyKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
): void {
  const allowedSet = new Set(allowed);
  const unknown = Object.keys(record).find((key) => !allowedSet.has(key));
  if (unknown !== undefined) invalid(`${path}.${unknown}`, '不在规格键集内');
}

function requireNonBlankString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(path, '必须是非空白字符串');
  }
  return value;
}

function requireNullableString(value: unknown, path: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return invalid(path, '必须是字符串或 null');
  return value;
}

function requireBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') return invalid(path, '必须是布尔值');
  return value;
}

function requireMapScores(value: unknown, path: string): M4MapScores {
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象');
  assertOnlyKeys(value, MAP_SCORE_KEYS, path);
  const mScore = value.m_score;
  const aScore = value.a_score;
  if (
    typeof mScore !== 'number' ||
    !Number.isInteger(mScore) ||
    mScore < 0 ||
    mScore > 100
  ) {
    return invalid(`${path}.m_score`, '必须是 [0, 100] 内的整数');
  }
  if (
    typeof aScore !== 'number' ||
    !Number.isInteger(aScore) ||
    aScore < 0 ||
    aScore > 100
  ) {
    return invalid(`${path}.a_score`, '必须是 [0, 100] 内的整数');
  }
  return { m_score: mScore, a_score: aScore };
}

function normalizeCandidate(value: unknown, index: number): M4Candidate {
  const path = `input.candidates[${index}]`;
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象');
  assertOnlyKeys(value, CANDIDATE_KEYS, path);
  const productId = requireNonBlankString(value.product_id, `${path}.product_id`);
  const productName = value.product_name;
  if (typeof productName !== 'string' && productName !== null) {
    return invalid(`${path}.product_name`, '必须是字符串或 null');
  }
  const tagPrice = value.tag_price;
  if (typeof tagPrice !== 'number' || !Number.isFinite(tagPrice) || tagPrice <= 0) {
    return invalid(`${path}.tag_price`, '必须是大于 0 的有限数字');
  }
  const lifecycleStage = value.lifecycle_stage;
  if (typeof lifecycleStage !== 'string' || !LIFECYCLE_STAGES.has(lifecycleStage)) {
    return invalid(
      `${path}.lifecycle_stage`,
      '必须是 pre_launch / icebreak / scale / clearance',
    );
  }
  const preLaunch = lifecycleStage === 'pre_launch';
  const size = value.size_completeness_rate;
  if (preLaunch) {
    if (
      size !== null &&
      (typeof size !== 'number' || !Number.isFinite(size) || size < 0 || size > 1)
    ) {
      return invalid(`${path}.size_completeness_rate`, '未上市款必须是 [0, 1] 内的有限数字或 null');
    }
  } else if (
    typeof size !== 'number' ||
    !Number.isFinite(size) ||
    size < 0 ||
    size > 1
  ) {
    return invalid(`${path}.size_completeness_rate`, '非未上市款必须是 [0, 1] 内的有限数字');
  }
  const reviewCount = value.valid_review_count;
  if (typeof reviewCount !== 'number' || !Number.isInteger(reviewCount) || reviewCount < 0) {
    return invalid(`${path}.valid_review_count`, '必须是非负整数');
  }
  return {
    product_id: productId,
    product_name: productName,
    tag_price: tagPrice,
    lifecycle_stage: lifecycleStage as M2LifecycleStage,
    is_hero: requireBoolean(value.is_hero, `${path}.is_hero`),
    size_completeness_rate: size as number | null,
    valid_review_count: reviewCount,
    e0_approved: requireBoolean(value.e0_approved, `${path}.e0_approved`),
    map_scores: requireMapScores(value.map_scores, `${path}.map_scores`),
  };
}

function normalizeSelectedIds(
  value: unknown,
  candidateIds: ReadonlySet<string>,
  targetSlots: number,
): readonly string[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return invalid('input.selected_product_ids', '必须是字符串数组');
  if (value.length === 0) {
    return invalid(
      'input.selected_product_ids',
      '显式给出时必须含 1 至 K 个 ID；要从候选池自动选款请省略该入参',
    );
  }
  if (value.length > targetSlots) {
    return invalid('input.selected_product_ids', `长度不能超过 target_slots_k=${targetSlots}`);
  }
  const seen = new Set<string>();
  const selected = value.map((rawId, index) => {
    const productId = requireNonBlankString(rawId, `input.selected_product_ids[${index}]`);
    if (seen.has(productId)) {
      return invalid('input.selected_product_ids', `不得重复：${productId}`);
    }
    if (!candidateIds.has(productId)) {
      return invalid('input.selected_product_ids', `候选池中不存在 ${productId}`);
    }
    seen.add(productId);
    return productId;
  });
  return selected;
}

export function validateM4Input(input: M4Input): NormalizedM4Input {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  assertOnlyKeys(input, INPUT_KEYS, 'input');
  if (typeof input.entity_type !== 'string' || !ENTITY_TYPES.has(input.entity_type)) {
    return invalid('input.entity_type', '必须是 shop 或 channel_account');
  }
  const entityId = requireNonBlankString(input.entity_id, 'input.entity_id');
  if (typeof input.scene !== 'string' || !SCENES.has(input.scene)) {
    return invalid('input.scene', '必须是四种 M4 场景之一');
  }
  const targetSlots = input.target_slots_k;
  if (
    typeof targetSlots !== 'number' ||
    !Number.isInteger(targetSlots) ||
    targetSlots < 1 ||
    targetSlots > M4_RULES.maxTargetSlots
  ) {
    return invalid('input.target_slots_k', '必须是 1–200 内的整数');
  }
  if (!Array.isArray(input.candidates) || input.candidates.length < 1) {
    return invalid('input.candidates', '必须是至少含一款候选的数组');
  }
  const candidates = input.candidates.map((candidate, index) =>
    normalizeCandidate(candidate, index),
  );
  const candidateIds = new Set<string>();
  for (const candidate of candidates) {
    if (candidateIds.has(candidate.product_id)) {
      return invalid('input.candidates', `product_id 不得重复：${candidate.product_id}`);
    }
    candidateIds.add(candidate.product_id);
  }
  const autoReplace =
    input.auto_replace_risks === undefined
      ? false
      : requireBoolean(input.auto_replace_risks, 'input.auto_replace_risks');
  const persistPlan =
    input.persist_plan === undefined
      ? true
      : requireBoolean(input.persist_plan, 'input.persist_plan');
  return {
    entity_type: input.entity_type as M4EntityType,
    entity_id: entityId,
    scene: input.scene as M4Scene,
    target_slots_k: targetSlots,
    candidates,
    selected_product_ids: normalizeSelectedIds(
      input.selected_product_ids,
      candidateIds,
      targetSlots,
    ),
    season_batch_filter: requireNullableString(
      input.season_batch_filter,
      'input.season_batch_filter',
    ),
    auto_replace_risks: autoReplace,
    persist_plan: persistPlan,
    created_by: requireNullableString(input.created_by, 'input.created_by'),
  };
}

export function validateM4Deps(deps: M4Deps): void {
  if (!isPlainObject(deps)) invalid('deps', '必须是普通对象');
  if (deps.now !== undefined && typeof deps.now !== 'function') {
    invalid('deps.now', '必须是返回 Date 的函数');
  }
  if (deps.nextPlanId !== undefined && typeof deps.nextPlanId !== 'function') {
    invalid('deps.nextPlanId', '必须是返回字符串的函数');
  }
  if (deps.store !== undefined && (deps.store === null || typeof deps.store !== 'object')) {
    invalid('deps.store', '必须是 RuntimeStore');
  }
}
