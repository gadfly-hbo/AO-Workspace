import { randomUUID } from 'node:crypto';
import { M7KernelError } from './errors.js';
import type { M7KernelErrorCode } from './errors.js';
import { M7_RULES } from './rules.js';
import type {
  M7AuditDeps,
  M7AuditInput,
  M7CandidateEntity,
  M7ObservedPortraitInput,
  M7PortraitNumericVector,
  M7PortraitVector,
  M7PostLaunchStage,
  M7PredictDeps,
  M7PredictInput,
  M7PredictProduct,
  M7StoreMatch,
} from './types.js';

const INPUT_KEYS = ['products', 'candidate_entities', 'persist_ledger'] as const;
const ENTITY_KEYS = ['entity_id', 'portrait_vector'] as const;
const SCORE_DIMENSIONS = new Set(['s_p3_score', 's_s1_score', 's_fric_score']);

export interface ValidatedM7PredictInput {
  readonly products: readonly M7PredictProduct[];
  readonly candidate_entities: readonly M7CandidateEntity[];
  readonly persist_ledger: boolean;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

export function invalid(path: string, requirement: string, code: M7KernelErrorCode = 'M7_INPUT_INVALID'): never {
  throw new M7KernelError(code, `${path} ${requirement}`);
}

export function requireNonBlankString(
  value: unknown,
  path: string,
  code: M7KernelErrorCode = 'M7_INPUT_INVALID',
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(path, '必须是非空白字符串', code);
  }
  return value;
}

function requireFiniteNumber(
  value: unknown,
  path: string,
  code: M7KernelErrorCode = 'M7_INPUT_INVALID',
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return invalid(path, '必须是有限数字', code);
  }
  return value;
}

function assertKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  required: readonly string[],
  path: string,
): void {
  const allowedSet = new Set<string>(allowed);
  const unknown = Object.keys(record).find((key) => !allowedSet.has(key));
  if (unknown !== undefined) invalid(`${path}.${unknown}`, '不在规格键集内');
  for (const key of required) {
    if (!Object.hasOwn(record, key) || record[key] === undefined) invalid(`${path}.${key}`, '是必填项');
  }
}

export function normalizeNumericVector(
  value: unknown,
  path: string,
  code: M7KernelErrorCode,
  rejectUnknownKeys: boolean,
): M7PortraitNumericVector {
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象', code);
  if (rejectUnknownKeys) {
    assertKeys(value, M7_RULES.portraitDimensions, M7_RULES.portraitDimensions, path);
  }
  const numbers = {} as Record<(typeof M7_RULES.portraitDimensions)[number], number>;
  for (const key of M7_RULES.portraitDimensions) {
    const number = requireFiniteNumber(value[key], `${path}.${key}`, code);
    const maximum = SCORE_DIMENSIONS.has(key) ? 100 : 1;
    if (number < 0 || number > maximum) {
      invalid(`${path}.${key}`, `必须是 [0, ${maximum}] 内的有限数字`, code);
    }
    numbers[key] = number;
  }
  return Object.freeze({
    age_le30: numbers.age_le30,
    age_31_40: numbers.age_31_40,
    age_ge41: numbers.age_ge41,
    female_ratio: numbers.female_ratio,
    s_p3_score: numbers.s_p3_score,
    s_s1_score: numbers.s_s1_score,
    s_fric_score: numbers.s_fric_score,
  });
}

function normalizeProduct(value: unknown, index: number): M7PredictProduct {
  const path = `input.products[${index}]`;
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象');
  const productId = requireNonBlankString(value.product_id, `${path}.product_id`);
  const lifecycleStage = requireNonBlankString(value.lifecycle_stage, `${path}.lifecycle_stage`);
  if (lifecycleStage !== 'pre_launch') {
    throw new M7KernelError(
      'M7_PRODUCT_NOT_PRE_LAUNCH',
      `${path}.lifecycle_stage 必须为 pre_launch，禁止以上市后商品调用路径 A`,
    );
  }
  const tagPrice = requireFiniteNumber(value.tag_price, `${path}.tag_price`);
  if (tagPrice <= 0) invalid(`${path}.tag_price`, '必须大于 0');
  const productSeason = requireNonBlankString(value.product_season, `${path}.product_season`);
  if (!isPlainObject(value.objective_attrs)) {
    return invalid(`${path}.objective_attrs`, '必须是至少一项的普通对象');
  }
  const attributes = Object.entries(value.objective_attrs);
  if (attributes.length === 0) invalid(`${path}.objective_attrs`, '至少需要一项');
  const normalizedAttributes = attributes.map(([key, attribute]) => {
    if (key.trim() === '') invalid(`${path}.objective_attrs`, '属性键必须是非空白字符串');
    return [key, requireNonBlankString(attribute, `${path}.objective_attrs.${key}`)] as const;
  });
  let sellingPoints: readonly string[] | undefined;
  if (value.selling_points !== undefined) {
    if (!Array.isArray(value.selling_points)) invalid(`${path}.selling_points`, '必须是字符串数组');
    sellingPoints = Object.freeze(value.selling_points.map((point, pointIndex) =>
      requireNonBlankString(point, `${path}.selling_points[${pointIndex}]`)));
  }
  return Object.freeze({
    product_id: productId,
    lifecycle_stage: 'pre_launch',
    tag_price: tagPrice,
    product_season: productSeason,
    objective_attrs: Object.freeze(Object.fromEntries(normalizedAttributes)),
    ...(sellingPoints === undefined ? {} : { selling_points: sellingPoints }),
  });
}

function isZeroPortrait(vector: M7PortraitNumericVector): boolean {
  return M7_RULES.portraitDimensions.every((key) => vector[key] === 0);
}

function normalizeEntity(value: unknown, index: number): M7CandidateEntity {
  const path = `input.candidate_entities[${index}]`;
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象');
  assertKeys(value, ENTITY_KEYS, ENTITY_KEYS, path);
  const portraitVector = normalizeNumericVector(
    value.portrait_vector,
    `${path}.portrait_vector`,
    'M7_INPUT_INVALID',
    true,
  );
  if (isZeroPortrait(portraitVector)) invalid(`${path}.portrait_vector`, '7 维不得全为 0');
  return Object.freeze({
    entity_id: requireNonBlankString(value.entity_id, `${path}.entity_id`),
    portrait_vector: portraitVector,
  });
}

export function validateM7Input(input: M7PredictInput): ValidatedM7PredictInput {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  assertKeys(input, INPUT_KEYS, ['products', 'candidate_entities'], 'input');
  if (!Array.isArray(input.products) || input.products.length === 0) {
    return invalid('input.products', '必须是至少一项的数组');
  }
  if (!Array.isArray(input.candidate_entities) || input.candidate_entities.length === 0) {
    return invalid('input.candidate_entities', '必须是至少一项的数组');
  }
  if (input.persist_ledger !== undefined && typeof input.persist_ledger !== 'boolean') {
    invalid('input.persist_ledger', '必须是布尔值');
  }
  const products = input.products.map(normalizeProduct);
  const entities = input.candidate_entities.map(normalizeEntity);
  if (new Set(products.map((product) => product.product_id)).size !== products.length) {
    invalid('input.products', 'product_id 不得重复');
  }
  if (new Set(entities.map((entity) => entity.entity_id)).size !== entities.length) {
    invalid('input.candidate_entities', 'entity_id 不得重复');
  }
  return Object.freeze({
    products: Object.freeze(products),
    candidate_entities: Object.freeze(entities),
    persist_ledger: input.persist_ledger ?? true,
  });
}

export function validateM7Deps(deps: M7PredictDeps): number {
  if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) {
    throw new M7KernelError('M7_EXTERNAL_MODEL_REQUIRED', 'deps.externalModel 是必需的外部预测适配器');
  }
  const provider = deps.externalModel as unknown;
  if (
    provider === null ||
    (typeof provider !== 'object' && typeof provider !== 'function') ||
    typeof (provider as { readonly infer?: unknown }).infer !== 'function'
  ) {
    throw new M7KernelError('M7_EXTERNAL_MODEL_REQUIRED', 'deps.externalModel.infer 必须是函数');
  }
  if (!isPlainObject(deps.traceability)) invalid('deps.traceability', '必须是普通对象');
  for (const key of ['dda_contract_version', 'dda_snapshot_id', 'doa_contract_version'] as const) {
    requireNonBlankString(deps.traceability[key], `deps.traceability.${key}`);
  }
  if (deps.traceability.ao_rule_version !== undefined) {
    requireNonBlankString(deps.traceability.ao_rule_version, 'deps.traceability.ao_rule_version');
  }
  if (
    deps.traceability.external_model_version !== undefined &&
    deps.traceability.external_model_version !== null
  ) {
    requireNonBlankString(
      deps.traceability.external_model_version,
      'deps.traceability.external_model_version',
    );
  }
  for (const key of ['now', 'nextRequestId', 'nextLedgerId'] as const) {
    if (deps[key] !== undefined && typeof deps[key] !== 'function') {
      invalid(`deps.${key}`, '必须是函数');
    }
  }
  const timeoutMs = deps.timeoutMs ?? M7_RULES.externalModelTimeoutMs;
  requireFiniteNumber(timeoutMs, 'deps.timeoutMs');
  if (timeoutMs <= 0) invalid('deps.timeoutMs', '必须是正的有限数字');
  return timeoutMs;
}

export function validateM7Store(deps: M7PredictDeps, persistLedger: boolean): void {
  if (!persistLedger) return;
  const store = deps.store as unknown;
  if (store === null || typeof store !== 'object') {
    throw new M7KernelError('M7_STORE_REQUIRED', 'persist_ledger=true 时 deps.store 是必需的 Runtime Store');
  }
  const candidate = store as Record<string, unknown>;
  if (typeof candidate.insert !== 'function' || typeof candidate.transaction !== 'function') {
    throw new M7KernelError('M7_STORE_REQUIRED', 'deps.store 必须提供写入与同步事务能力');
  }
}

export function compareCodePoints(left: string, right: string): number {
  const a = Array.from(left);
  const b = Array.from(right);
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index]?.codePointAt(0) ?? 0) - (b[index]?.codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return a.length - b.length;
}

export function resolveNextLedgerId(deps: { readonly nextLedgerId?: () => string }): string {
  return requireNonBlankString(
    deps.nextLedgerId?.() ?? `LEDGER-${randomUUID()}`,
    'deps.nextLedgerId 返回值',
  );
}

export function resolveNextReportId(deps: { readonly nextReportId?: () => string }): string {
  return requireNonBlankString(
    deps.nextReportId?.() ?? `RPT-DEV-${randomUUID()}`,
    'deps.nextReportId 返回值',
  );
}

export function normalizePortraitVector(
  value: unknown,
  path: string,
  code: M7KernelErrorCode,
): M7PortraitVector {
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象', code);
  assertKeys(value, [...M7_RULES.portraitDimensions, 'top_l_genes'], [...M7_RULES.portraitDimensions, 'top_l_genes'], path);
  const genes = value.top_l_genes;
  if (!Array.isArray(genes) || genes.length < M7_RULES.deviation.topK) {
    return invalid(`${path}.top_l_genes`, `必须是至少 ${M7_RULES.deviation.topK} 项的非空白字符串数组`, code);
  }
  const topGenes = genes.map((gene, index) => requireNonBlankString(gene, `${path}.top_l_genes[${index}]`, code));
  if (new Set(topGenes).size !== topGenes.length) return invalid(`${path}.top_l_genes`, '基因不得重复', code);
  return Object.freeze({
    ...normalizeNumericVector(value, path, code, false),
    top_l_genes: Object.freeze(topGenes),
  });
}

const AUDIT_INPUT_KEYS = ['action', 'product_id', 'lifecycle_stage', 'distinct_buyer_uv', 'stores', 'observed_portrait'] as const;
const EXPORT_INPUT_KEYS = ['action', 'product_id', 'lifecycle_stage', 'distinct_buyer_uv', 'observed_portrait'] as const;
const DECISION_INPUT_KEYS = ['action', 'product_id', 'ledger_id', 'decided_by', 'decision_note'] as const;
const STORE_MATCH_KEYS = ['shop_id', 'match_score', 'available_stock_qty'] as const;
const OBSERVED_PORTRAIT_KEYS = ['snapshot_id', 'captured_at', 'vector'] as const;
const POST_LAUNCH_STAGES = new Set(['icebreak', 'scale', 'clearance']);

function requireNonNegativeInteger(value: unknown, path: string): number {
  const number = requireFiniteNumber(value, path);
  if (!Number.isInteger(number) || number < 0) return invalid(path, '必须是非负整数');
  return number;
}

function requirePostLaunchStage(value: unknown, path: string): M7PostLaunchStage {
  if (value === 'pre_launch') {
    throw new M7KernelError(
      'M7_PRODUCT_PRE_LAUNCH',
      `${path} 为 pre_launch：上架前新品只能走路径 A 预测分货`,
    );
  }
  if (typeof value !== 'string' || !POST_LAUNCH_STAGES.has(value)) {
    return invalid(path, '必须是 icebreak、scale 或 clearance');
  }
  return value as M7PostLaunchStage;
}

function normalizeObservedPortrait(value: unknown, path: string): M7ObservedPortraitInput {
  if (!isPlainObject(value)) return invalid(path, '必须是普通对象');
  assertKeys(value, OBSERVED_PORTRAIT_KEYS, OBSERVED_PORTRAIT_KEYS, path);
  const snapshotId = requireNonBlankString(value.snapshot_id, `${path}.snapshot_id`);
  const capturedAt = requireNonBlankString(value.captured_at, `${path}.captured_at`);
  if (Number.isNaN(Date.parse(capturedAt))) {
    return invalid(`${path}.captured_at`, '必须是 Date.parse 可解析的时间字符串');
  }
  return Object.freeze({
    snapshot_id: snapshotId,
    captured_at: capturedAt,
    vector: normalizePortraitVector(value.vector, `${path}.vector`, 'M7_INPUT_INVALID'),
  });
}

function normalizeStores(value: unknown, path: string): readonly M7StoreMatch[] {
  if (!Array.isArray(value) || value.length === 0) return invalid(path, '必须是至少一项的数组');
  const stores = value.map((entry, index): M7StoreMatch => {
    const entryPath = `${path}[${index}]`;
    if (!isPlainObject(entry)) return invalid(entryPath, '必须是普通对象');
    assertKeys(entry, STORE_MATCH_KEYS, STORE_MATCH_KEYS, entryPath);
    const matchScore = requireFiniteNumber(entry.match_score, `${entryPath}.match_score`);
    if (matchScore < 0 || matchScore > 100) {
      return invalid(`${entryPath}.match_score`, '必须是 [0, 100] 内的有限数字');
    }
    return Object.freeze({
      shop_id: requireNonBlankString(entry.shop_id, `${entryPath}.shop_id`),
      match_score: matchScore,
      available_stock_qty: requireNonNegativeInteger(entry.available_stock_qty, `${entryPath}.available_stock_qty`),
    });
  });
  const shopIds = stores.map((entry) => entry.shop_id);
  if (new Set(shopIds).size !== shopIds.length) return invalid(path, 'shop_id 不得重复');
  return Object.freeze(stores);
}

export type NormalizedM7AuditInput =
  | {
      readonly action: 'audit';
      readonly product_id: string;
      readonly buyer_uv: number;
      readonly lifecycle_stage: string | null;
      readonly stores: unknown;
      readonly observed_portrait: unknown;
    }
  | {
      readonly action: 'export_deviation';
      readonly product_id: string;
      readonly buyer_uv: number;
      readonly lifecycle_stage: M7PostLaunchStage;
      readonly observed_portrait: M7ObservedPortraitInput;
    }
  | (NormalizedM7DecisionFields & { readonly action: 'adopt' })
  | (NormalizedM7DecisionFields & { readonly action: 'reject' });

export interface NormalizedM7DecisionFields {
  readonly product_id: string;
  readonly ledger_id: string;
  readonly decided_by: string;
  readonly decision_note: string | null;
}

export function validateM7AuditInput(input: M7AuditInput): NormalizedM7AuditInput {
  if (!isPlainObject(input)) return invalid('input', '必须是普通对象');
  const action = input.action;
  if (action === 'audit') {
    assertKeys(input, AUDIT_INPUT_KEYS, ['action', 'product_id', 'distinct_buyer_uv'], 'input');
    const productId = requireNonBlankString(input.product_id, 'input.product_id');
    const buyerUv = requireNonNegativeInteger(input.distinct_buyer_uv, 'input.distinct_buyer_uv');
    const lifecycle = input.lifecycle_stage;
    return Object.freeze({
      action,
      product_id: productId,
      buyer_uv: buyerUv,
      lifecycle_stage: lifecycle === undefined
        ? null
        : requireNonBlankString(lifecycle, 'input.lifecycle_stage'),
      stores: input.stores,
      observed_portrait: input.observed_portrait,
    });
  }
  if (action === 'export_deviation') {
    assertKeys(
      input,
      EXPORT_INPUT_KEYS,
      ['action', 'product_id', 'lifecycle_stage', 'distinct_buyer_uv', 'observed_portrait'],
      'input',
    );
    const observedPortrait = normalizeObservedPortrait(input.observed_portrait, 'input.observed_portrait');
    return Object.freeze({
      action,
      product_id: requireNonBlankString(input.product_id, 'input.product_id'),
      buyer_uv: requireNonNegativeInteger(input.distinct_buyer_uv, 'input.distinct_buyer_uv'),
      lifecycle_stage: requirePostLaunchStage(input.lifecycle_stage, 'input.lifecycle_stage'),
      observed_portrait: observedPortrait,
    });
  }
  if (action === 'adopt' || action === 'reject') {
    assertKeys(input, DECISION_INPUT_KEYS, ['action', 'product_id', 'ledger_id'], 'input');
    const decidedBy = input.decided_by;
    if (typeof decidedBy !== 'string' || decidedBy.trim() === '') {
      throw new M7KernelError(
        'M7_DECIDER_REQUIRED',
        'input.decided_by 必须是非空白字符串，采纳或驳回必须由货盘运营逐条确认',
      );
    }
    const note = input.decision_note;
    const fields: NormalizedM7DecisionFields = Object.freeze({
      product_id: requireNonBlankString(input.product_id, 'input.product_id'),
      ledger_id: requireNonBlankString(input.ledger_id, 'input.ledger_id'),
      decided_by: decidedBy,
      decision_note: note === undefined || note === null ? null : requireNonBlankString(note, 'input.decision_note'),
    });
    return action === 'adopt'
      ? Object.freeze({ action: 'adopt', ...fields })
      : Object.freeze({ action: 'reject', ...fields });
  }
  return invalid('input.action', '必须是 audit、export_deviation、adopt 或 reject');
}

export interface NormalizedM7AuditPostGate {
  readonly product_id: string;
  readonly buyer_uv: number;
  readonly lifecycle_stage: M7PostLaunchStage;
  readonly stores: readonly M7StoreMatch[];
  readonly observed_portrait: M7ObservedPortraitInput;
}

export function validateM7AuditPostGate(
  normalized: Extract<NormalizedM7AuditInput, { readonly action: 'audit' }>,
): NormalizedM7AuditPostGate {
  if (normalized.lifecycle_stage === null) {
    invalid('input.lifecycle_stage', 'UV 达标时必填');
  }
  return Object.freeze({
    product_id: normalized.product_id,
    buyer_uv: normalized.buyer_uv,
    lifecycle_stage: requirePostLaunchStage(normalized.lifecycle_stage, 'input.lifecycle_stage'),
    stores: normalizeStores(normalized.stores, 'input.stores'),
    observed_portrait: normalizeObservedPortrait(normalized.observed_portrait, 'input.observed_portrait'),
  });
}

export function validateM7AuditDeps(deps: M7AuditDeps): void {
  if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) {
    throw new M7KernelError('M7_STORE_REQUIRED', 'deps.store 是必需的 Runtime Store');
  }
  const store = deps.store as unknown;
  if (
    store === null ||
    typeof store !== 'object' ||
    ['get', 'list', 'insert', 'update', 'transaction'].some(
      (key) => typeof (store as Record<string, unknown>)[key] !== 'function',
    )
  ) {
    throw new M7KernelError('M7_STORE_REQUIRED', 'deps.store 必须提供读写与同步事务能力');
  }
  if (!isPlainObject(deps.traceability)) invalid('deps.traceability', '必须是普通对象');
  for (const key of ['dda_contract_version', 'dda_snapshot_id', 'doa_contract_version'] as const) {
    requireNonBlankString(deps.traceability[key], `deps.traceability.${key}`);
  }
  for (const key of ['now', 'nextLedgerId', 'nextReportId'] as const) {
    if (deps[key] !== undefined && typeof deps[key] !== 'function') {
      invalid(`deps.${key}`, '必须是函数');
    }
  }
}
