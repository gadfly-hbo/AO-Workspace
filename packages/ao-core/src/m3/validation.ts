import type { M2ProductCard } from '../m2/index.js';
import { M3KernelError } from './errors.js';
import type {
  M3Audience,
  M3CrossPlatformScores,
  M3Deps,
  M3Direction,
  M3EntityType,
  M3FMatch,
  M3GateStatus,
  M3Input,
  M3Motivation,
  M3PushTarget,
} from './types.js';

const INPUT_KEYS = [
  'direction',
  'entity_type',
  'entity_id',
  'product_id',
  'product',
  'audience',
  'motivation',
  'proposed_discount',
  'push_target',
  'q4_override_reason',
  'operator_id',
] as const;
const MOTIVATION_KEYS = ['f_match', 'selling_point_match', 'e1_positive_match'] as const;
const F_MATCH_KEYS = ['L1', 'L2', 'L3', 'P2'] as const;
const DIRECTIONS = new Set(['person_to_product', 'product_to_person']);
const ENTITY_TYPES = new Set(['shop', 'channel_account']);
const GATE_STATUSES = new Set(['full', 'degraded', 'proxy', 'unsupported']);
const PUSH_TARGETS = new Set(['none', 'M4', 'M5']);

export interface NormalizedM3Input {
  readonly direction: M3Direction;
  readonly entity_type: M3EntityType;
  readonly entity_id: string;
  readonly product_id: string;
  readonly product: M2ProductCard;
  readonly audience: M3Audience;
  readonly motivation: M3Motivation;
  readonly proposed_discount: number;
  readonly push_target: M3PushTarget;
  readonly q4_override_reason: string | null;
  readonly operator_id: string | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function invalid(path: string, requirement: string): never {
  throw new M3KernelError('M3_INPUT_INVALID', `${path} ${requirement}`);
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

function requireScore(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    return invalid(path, '必须是 [0, 100] 内的有限数字');
  }
  return value;
}

function requireDiscount(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0.1 ||
    value > 1 ||
    Math.abs(value * 100 - Math.round(value * 100)) > 1e-9
  ) {
    return invalid('input.proposed_discount', '必须是 [0.1, 1.0] 内至多两位小数的有限数字');
  }
  return value;
}

function normalizeFMatch(value: unknown): M3FMatch {
  if (!isPlainObject(value)) return invalid('input.motivation.f_match', '必须是普通对象');
  assertOnlyKeys(value, F_MATCH_KEYS, 'input.motivation.f_match');
  return {
    L1: requireScore(value.L1, 'input.motivation.f_match.L1'),
    L2: requireScore(value.L2, 'input.motivation.f_match.L2'),
    L3: requireScore(value.L3, 'input.motivation.f_match.L3'),
    P2: requireScore(value.P2, 'input.motivation.f_match.P2'),
  };
}

function normalizeMotivation(value: unknown): M3Motivation {
  if (!isPlainObject(value)) return invalid('input.motivation', '必须是普通对象');
  assertOnlyKeys(value, MOTIVATION_KEYS, 'input.motivation');
  const sellingPoint = value.selling_point_match;
  const e1Positive = value.e1_positive_match;
  return {
    f_match: normalizeFMatch(value.f_match),
    ...(sellingPoint === undefined
      ? {}
      : {
          selling_point_match: requireScore(
            sellingPoint,
            'input.motivation.selling_point_match',
          ),
        }),
    ...(e1Positive === undefined
      ? {}
      : {
          e1_positive_match: requireScore(e1Positive, 'input.motivation.e1_positive_match'),
        }),
  };
}

export function validateM3Input(input: M3Input): NormalizedM3Input {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  assertOnlyKeys(input, INPUT_KEYS, 'input');

  if (typeof input.direction !== 'string' || !DIRECTIONS.has(input.direction)) {
    return invalid('input.direction', '必须是 person_to_product 或 product_to_person');
  }
  if (typeof input.entity_type !== 'string' || !ENTITY_TYPES.has(input.entity_type)) {
    return invalid('input.entity_type', '必须是 shop 或 channel_account');
  }
  const entityId = requireNonBlankString(input.entity_id, 'input.entity_id');
  const productId = requireNonBlankString(input.product_id, 'input.product_id');
  if (!isPlainObject(input.product)) return invalid('input.product', '必须是普通对象');
  if (input.product.product_id !== productId) {
    return invalid('input.product.product_id', '必须与 input.product_id 一致');
  }

  if (!isPlainObject(input.audience)) return invalid('input.audience', '必须是普通对象');
  if (
    typeof input.audience.gate_status !== 'string' ||
    !GATE_STATUSES.has(input.audience.gate_status)
  ) {
    return invalid('input.audience.gate_status', '必须是 full / degraded / proxy / unsupported');
  }
  if (typeof input.audience.allow_enter_m3 !== 'boolean') {
    return invalid('input.audience.allow_enter_m3', '必须是布尔值');
  }

  const proposedDiscount =
    input.proposed_discount === undefined ? 1 : requireDiscount(input.proposed_discount);
  const pushTarget = input.push_target === undefined ? 'none' : input.push_target;
  if (typeof pushTarget !== 'string' || !PUSH_TARGETS.has(pushTarget)) {
    return invalid('input.push_target', '必须是 none / M4 / M5');
  }
  const reason = input.q4_override_reason ?? null;
  if (reason !== null && typeof reason !== 'string') {
    return invalid('input.q4_override_reason', '必须是字符串或 null');
  }
  const operatorId =
    input.operator_id === undefined
      ? null
      : requireNonBlankString(input.operator_id, 'input.operator_id');

  return {
    direction: input.direction as M3Direction,
    entity_type: input.entity_type as M3EntityType,
    entity_id: entityId,
    product_id: productId,
    product: input.product as M2ProductCard,
    audience: {
      gate_status: input.audience.gate_status as M3GateStatus,
      allow_enter_m3: input.audience.allow_enter_m3,
      cross_platform_scores: input.audience.cross_platform_scores,
    },
    motivation: normalizeMotivation(input.motivation),
    proposed_discount: proposedDiscount,
    push_target: pushTarget as M3PushTarget,
    q4_override_reason: reason,
    operator_id: operatorId,
  };
}

export function validateM3Deps(deps: M3Deps): void {
  if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) {
    invalid('deps', '必须是对象');
  }
  if (deps.now !== undefined && typeof deps.now !== 'function') {
    invalid('deps.now', '必须是返回 Date 的函数');
  }
  if (deps.nextOverrideId !== undefined && typeof deps.nextOverrideId !== 'function') {
    invalid('deps.nextOverrideId', '必须是返回字符串的函数');
  }
  if (deps.store !== undefined && (deps.store === null || typeof deps.store !== 'object')) {
    invalid('deps.store', '必须是 RuntimeStore');
  }
}

export function requireAudienceScores(audience: M3Audience): M3CrossPlatformScores {
  const scores = audience.cross_platform_scores;
  if (!isPlainObject(scores)) {
    throw new M3KernelError(
      'M3_AUDIENCE_SCORES_UNAVAILABLE',
      'cross_platform_scores 为 null 或不是对象，无法取得 M3 所需融合分',
    );
  }
  const sP3 = scores.s_p3;
  const sS2Friction = scores.s_s2_friction;
  if (
    typeof sP3 !== 'number' ||
    !Number.isFinite(sP3) ||
    sP3 < 0 ||
    sP3 > 100 ||
    typeof sS2Friction !== 'number' ||
    !Number.isFinite(sS2Friction) ||
    sS2Friction < 0 ||
    sS2Friction > 100
  ) {
    throw new M3KernelError(
      'M3_AUDIENCE_SCORES_UNAVAILABLE',
      'cross_platform_scores.s_p3 / s_s2_friction 必须是 [0, 100] 内的有限数字',
    );
  }
  return { s_p3: sP3, s_s2_friction: sS2Friction };
}

export function assertLifecycleAndFeatureRules(input: NormalizedM3Input, e1Ready: boolean): void {
  const preLaunch = input.product.lifecycle_stage === 'pre_launch';
  if (preLaunch) {
    if (
      input.motivation.selling_point_match !== undefined ||
      input.motivation.e1_positive_match !== undefined ||
      input.product.review_stats.valid_review_count !== 0
    ) {
      throw new M3KernelError(
        'M3_INPUT_INVALID',
        'pre_launch 商品禁止传入卖点 / E1 分量，且 valid_review_count 必须为 0',
      );
    }
    return;
  }
  if (!e1Ready && input.motivation.e1_positive_match !== undefined) {
    throw new M3KernelError(
      'M3_INPUT_INVALID',
      'E1 未就绪（valid_review_count < 30）时禁止传入 e1_positive_match',
    );
  }
  if (input.product.ops_snapshot.size_completeness_rate === null) {
    throw new M3KernelError(
      'M3_SIZE_RATE_REQUIRED',
      '已上市商品必须提供 ops_snapshot.size_completeness_rate',
    );
  }
}
