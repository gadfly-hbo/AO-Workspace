import type { M2ProductCard } from '../m2/index.js';
import { M5KernelError } from './errors.js';
import { M5_RULES } from './rules.js';
import type {
  M5ChannelCode,
  M5Deps,
  M5EntityType,
  M5Input,
} from './types.js';

const INPUT_KEYS = [
  'product_id',
  'skc_id',
  'target_entity_type',
  'target_entity_id',
  'channel_code',
  'pls_code',
  'pls_s2_friction',
  'selected_benefit_id',
  'selected_benefit_text',
  'prompt_discount',
  'product',
  'e1_positive_terms',
  'parent_batch_id',
  'issued_by',
] as const;
const ENTITY_TYPES = new Set(['shop', 'channel_account']);
const CHANNEL_CODES = new Set(Object.keys(M5_RULES.fabeSlotOrderByChannel));

export interface NormalizedM5Input {
  readonly product_id: string;
  readonly skc_id: string | null;
  readonly target_entity_type: M5EntityType;
  readonly target_entity_id: string;
  readonly channel_code: M5ChannelCode;
  readonly pls_code: string;
  readonly pls_s2_friction: number | null;
  readonly selected_benefit_id: string;
  readonly selected_benefit_text: string;
  readonly prompt_discount: number;
  readonly product: M2ProductCard;
  readonly e1_positive_terms: readonly string[] | null;
  readonly parent_batch_id: string | null;
  readonly issued_by: string | null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function invalid(path: string, requirement: string): never {
  throw new M5KernelError('WO_INPUT_INVALID', `${path} ${requirement}`);
}

function assertOnlyKeys(record: Record<string, unknown>, path: string): void {
  const allowed = new Set<string>(INPUT_KEYS);
  const unknown = Object.keys(record).find((key) => !allowed.has(key));
  if (unknown !== undefined) invalid(`${path}.${unknown}`, '不在规格键集内；F / A 内容只能来自商品卡');
}

function requireNonBlankString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(path, '必须是非空白字符串');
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
    return invalid('input.prompt_discount', '必须是 [0.1, 1.0] 内至多两位小数的有限数字');
  }
  return value;
}

function normalizeFriction(value: unknown, channel: string): number | null {
  if (value === undefined) {
    if (channel === 'tmall_jd_pdp') {
      return invalid('input.pls_s2_friction', '猫京详情渠道必须提供 [0, 100] 内的有限数字');
    }
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    return invalid('input.pls_s2_friction', '必须是 [0, 100] 内的有限数字');
  }
  return value;
}

function normalizeTerms(value: unknown): readonly string[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return invalid('input.e1_positive_terms', '必须是字符串数组');
  for (const [index, term] of value.entries()) {
    if (typeof term !== 'string') {
      return invalid(`input.e1_positive_terms[${index}]`, '必须是字符串');
    }
  }
  return Object.freeze([...value]) as readonly string[];
}

function normalizeNullableString(value: unknown, path: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return invalid(path, '必须是字符串或 null');
  return value;
}

export function validateM5Input(input: M5Input): NormalizedM5Input {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  assertOnlyKeys(input, 'input');
  const productId = requireNonBlankString(input.product_id, 'input.product_id');
  const targetEntityId = requireNonBlankString(input.target_entity_id, 'input.target_entity_id');
  if (typeof input.target_entity_type !== 'string' || !ENTITY_TYPES.has(input.target_entity_type)) {
    return invalid('input.target_entity_type', '必须是 shop 或 channel_account');
  }
  if (typeof input.channel_code !== 'string' || !CHANNEL_CODES.has(input.channel_code)) {
    return invalid('input.channel_code', '必须是规格定义的 5 渠道之一');
  }
  const skcId = input.skc_id === undefined || input.skc_id === null
    ? null
    : requireNonBlankString(input.skc_id, 'input.skc_id');
  const product = input.product;
  if (isPlainObject(product)) {
    if (typeof product.product_id === 'string' && product.product_id !== productId) {
      return invalid('input.product_id', '必须与商品卡 product_id 一致');
    }
    if ((product.skc_id ?? null) !== skcId) {
      return invalid('input.skc_id', '缺省为 null，且必须与商品卡 skc_id 一致');
    }
  }
  const issuedBy = input.issued_by === undefined
    ? null
    : requireNonBlankString(input.issued_by, 'input.issued_by');
  return {
    product_id: productId,
    skc_id: skcId,
    target_entity_type: input.target_entity_type as M5EntityType,
    target_entity_id: targetEntityId,
    channel_code: input.channel_code as M5ChannelCode,
    pls_code: requireNonBlankString(input.pls_code, 'input.pls_code'),
    pls_s2_friction: normalizeFriction(input.pls_s2_friction, input.channel_code),
    selected_benefit_id: requireNonBlankString(
      input.selected_benefit_id,
      'input.selected_benefit_id',
    ),
    selected_benefit_text: requireNonBlankString(
      input.selected_benefit_text,
      'input.selected_benefit_text',
    ),
    prompt_discount: requireDiscount(input.prompt_discount),
    product,
    e1_positive_terms: normalizeTerms(input.e1_positive_terms),
    parent_batch_id: normalizeNullableString(input.parent_batch_id, 'input.parent_batch_id'),
    issued_by: issuedBy,
  };
}

export function validateM5Deps(deps: M5Deps): void {
  if (!isPlainObject(deps)) invalid('deps', '必须是普通对象');
  if (deps.store === undefined || deps.store === null) {
    throw new M5KernelError('WO_STORE_REQUIRED', 'M5 签发工单必须提供 deps.store');
  }
  if (typeof deps.store !== 'object') invalid('deps.store', '必须是 RuntimeStore');
  if (deps.now !== undefined && typeof deps.now !== 'function') {
    invalid('deps.now', '必须是返回 Date 的函数');
  }
}

export function assertSellingPoints(product: M2ProductCard): void {
  if (
    !Array.isArray(product.selling_points) ||
    product.selling_points.length === 0 ||
    product.selling_points.some((point) => typeof point !== 'string' || point.trim() === '')
  ) {
    invalid('input.product.selling_points', '必须是非空白字符串组成的非空数组，A 槽位不得编造');
  }
}

export function assertE0OptionalTerms(input: NormalizedM5Input): void {
  if (input.e1_positive_terms?.some((term) => term.trim() === '') === true) {
    invalid('input.e1_positive_terms', '提供时每项必须是非空白字符串');
  }
}
