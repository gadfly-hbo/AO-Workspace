import { M1KernelError } from './errors.js';
import { M1_RULES } from './rules.js';
import type {
  M1Deps,
  M1EntityType,
  M1Input,
  M1Platform,
  M1Portrait,
  M1PortraitsByPlatform,
  M1ViewMode,
} from './types.js';

export interface M1NormalizedInput {
  readonly entity_type: M1EntityType;
  readonly entity_id: string;
  readonly portraits_by_platform: M1PortraitsByPlatform;
  readonly pls?: NonNullable<M1Input['pls']>;
  readonly view_mode: M1ViewMode;
  readonly persist_snapshot: boolean;
  readonly assessed_by: string | null;
}

function invalid(path: string, reason: string): never {
  throw new M1KernelError('M1_INPUT_INVALID', `${path} ${reason}`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

function nonBlankString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(path, '必须是非空白字符串');
  }
  return value;
}

function ratio(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    invalid(path, '必须是 [0, 1] 内的有限数字');
  }
  return value;
}

function nonNegativeNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    invalid(path, '必须是大于等于 0 的有限数字');
  }
  return value;
}

function optionalBlock(
  parent: Record<string, unknown>,
  key: string,
  path: string,
): Record<string, unknown> | undefined {
  const value = parent[key];
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) invalid(`${path}.${key}`, '必须是普通对象');
  return value;
}

function validateRatioGroup(
  block: Record<string, unknown>,
  keys: readonly string[],
  path: string,
  requireUnitSum: boolean,
): void {
  const values = keys.map((key) => ratio(block[key], `${path}.${key}`));
  if (requireUnitSum && Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) > 1e-6) {
    invalid(path, `${keys.join('、')} 的和必须等于 1（容差 1e-6）`);
  }
}

function validatePlsFeatures(features: Record<string, unknown>, path: string): void {
  for (const key of Object.keys(features)) {
    if (!(M1_RULES.platforms as readonly string[]).includes(key)) {
      invalid(`${path}.${key}`, '不是支持的平台；仅允许 tmall、douyin、jd');
    }
  }

  const jd = optionalBlock(features, 'jd', path);
  if (jd !== undefined) {
    const p3 = optionalBlock(jd, 'p3', `${path}.jd`);
    if (p3 !== undefined) {
      validateRatioGroup(p3, ['very_high', 'high', 'mid', 'low'], `${path}.jd.p3`, true);
      if (p3.house_tgi !== undefined) {
        nonNegativeNumber(p3.house_tgi, `${path}.jd.p3.house_tgi`);
      }
      if (p3.plus_tgi !== undefined) {
        nonNegativeNumber(p3.plus_tgi, `${path}.jd.p3.plus_tgi`);
      }
    }
    const s1 = optionalBlock(jd, 's1', `${path}.jd`);
    if (s1 !== undefined) {
      validateRatioGroup(
        s1,
        ['promo_extreme_or_high', 'promo_mid'],
        `${path}.jd.s1`,
        false,
      );
      nonNegativeNumber(s1.coupon_modifier, `${path}.jd.s1.coupon_modifier`);
    }
    const s2 = optionalBlock(jd, 's2', `${path}.jd`);
    if (s2 !== undefined) {
      validateRatioGroup(
        s2,
        ['review_extreme', 'review_high', 'review_mid', 'impulse_ratio'],
        `${path}.jd.s2`,
        false,
      );
      nonNegativeNumber(s2.impulse_tgi, `${path}.jd.s2.impulse_tgi`);
    }
  }

  const tmall = optionalBlock(features, 'tmall', path);
  if (tmall !== undefined) {
    const p3 = optionalBlock(tmall, 'p3', `${path}.tmall`);
    if (p3 !== undefined) {
      validateRatioGroup(p3, ['l1', 'l2', 'l3', 'l4', 'l5'], `${path}.tmall.p3`, true);
    }
    const s1 = optionalBlock(tmall, 's1', `${path}.tmall`);
    if (s1 !== undefined) {
      validateRatioGroup(s1, ['discount_high', 'discount_mid'], `${path}.tmall.s1`, false);
    }
  }

  const douyin = optionalBlock(features, 'douyin', path);
  if (douyin !== undefined) {
    const p3 = optionalBlock(douyin, 'p3', `${path}.douyin`);
    if (p3 !== undefined) {
      validateRatioGroup(
        p3,
        ['high', 'mid', 'low', 'annual_spend_over_1000'],
        `${path}.douyin.p3`,
        false,
      );
      const layerSum = ['high', 'mid', 'low'].reduce(
        (sum, key) => sum + (p3[key] as number),
        0,
      );
      if (Math.abs(layerSum - 1) > 1e-6) {
        invalid(`${path}.douyin.p3`, 'high、mid、low 的和必须等于 1（容差 1e-6）');
      }
    }
  }
}

function validatePlsGenes(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) invalid(path, '必须是基因数组');
  const seen = new Set<string>();
  const categoryByDrawerLabel = new Map<string, string>();
  for (const [index, candidate] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    if (!isPlainObject(candidate)) invalid(itemPath, '必须是普通对象');
    if (!(M1_RULES.drawers as readonly string[]).includes(candidate.drawer as string)) {
      invalid(`${itemPath}.drawer`, '不是支持的九大抽屉');
    }
    if (!(M1_RULES.platforms as readonly string[]).includes(candidate.platform as string)) {
      invalid(`${itemPath}.platform`, '不是支持的平台');
    }
    if (candidate.category !== 'static' && candidate.category !== 'transaction') {
      invalid(`${itemPath}.category`, '必须是 static 或 transaction');
    }
    const label = nonBlankString(candidate.label, `${itemPath}.label`);
    ratio(candidate.ratio, `${itemPath}.ratio`);
    nonNegativeNumber(candidate.tgi, `${itemPath}.tgi`);
    const duplicateKey = JSON.stringify([candidate.drawer, candidate.platform, label]);
    if (seen.has(duplicateKey)) {
      invalid(itemPath, 'drawer + platform + label 不得重复');
    }
    seen.add(duplicateKey);
    const categoryKey = JSON.stringify([candidate.drawer, label]);
    const previousCategory = categoryByDrawerLabel.get(categoryKey);
    if (previousCategory !== undefined && previousCategory !== candidate.category) {
      invalid(path, `同一 drawer + label 跨平台的 category 必须一致，标签「${label}」存在类别冲突`);
    }
    categoryByDrawerLabel.set(categoryKey, candidate.category);
  }
}

function validatePls(value: unknown): NonNullable<M1Input['pls']> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) invalid('input.pls', '必须是普通对象');
  for (const key of Object.keys(value)) {
    if (key !== 'seed' && key !== 'sensitive') {
      invalid(`input.pls.${key}`, '不是支持的水位；仅允许 seed、sensitive');
    }
  }
  for (const mode of ['seed', 'sensitive'] as const) {
    const path = `input.pls.${mode}`;
    const pack = optionalBlock(value, mode, 'input.pls');
    if (pack === undefined) continue;
    const features = optionalBlock(pack, 'features', path);
    if (features !== undefined) validatePlsFeatures(features, `${path}.features`);
    validatePlsGenes(pack.genes, `${path}.genes`);
  }
  return value as NonNullable<M1Input['pls']>;
}

export function validateM1Input(input: unknown): M1NormalizedInput {
  if (!isPlainObject(input)) invalid('input', '必须是普通对象');
  if (input.entity_type !== 'shop' && input.entity_type !== 'channel_account') {
    invalid('input.entity_type', '必须是 shop 或 channel_account');
  }
  const entityId = nonBlankString(input.entity_id, 'input.entity_id');
  if (!isPlainObject(input.portraits_by_platform)) {
    invalid('input.portraits_by_platform', '必须是普通对象');
  }

  const portraits: Partial<Record<M1Platform, M1Portrait>> = {};
  for (const key of Object.keys(input.portraits_by_platform)) {
    if (!(M1_RULES.platforms as readonly string[]).includes(key)) {
      invalid(`input.portraits_by_platform.${key}`, '不是支持的平台；仅允许 tmall、douyin、jd');
    }
  }

  for (const platform of M1_RULES.platforms) {
    if (!Object.hasOwn(input.portraits_by_platform, platform)) continue;
    const path = `input.portraits_by_platform.${platform}`;
    const candidate = input.portraits_by_platform[platform];
    if (!isPlainObject(candidate)) invalid(path, '必须是普通对象');
    const ageLe30 = ratio(candidate.age_le30, `${path}.age_le30`);
    const age3140 = ratio(candidate.age_31_40, `${path}.age_31_40`);
    const ageGe41 = ratio(candidate.age_ge41, `${path}.age_ge41`);
    const femaleRatio = ratio(candidate.female_ratio, `${path}.female_ratio`);
    const iosRatio = ratio(candidate.ios_ratio, `${path}.ios_ratio`);
    const top1ProvinceRatio = ratio(
      candidate.top1_province_ratio,
      `${path}.top1_province_ratio`,
    );
    const top1Province = nonBlankString(candidate.top1_province, `${path}.top1_province`);
    if (Math.abs(ageLe30 + age3140 + ageGe41 - 1) > 1e-6) {
      invalid(`${path}.age_le30`, '与 age_31_40、age_ge41 的和必须等于 1（容差 1e-6）');
    }
    let topTags: readonly string[] | undefined;
    if (candidate.top_tags !== undefined) {
      if (!Array.isArray(candidate.top_tags)) {
        invalid(`${path}.top_tags`, '必须是字符串数组');
      }
      topTags = candidate.top_tags.map((tag: unknown) => {
        if (typeof tag !== 'string') invalid(`${path}.top_tags`, '必须是字符串数组');
        return tag;
      });
    }
    portraits[platform] = {
      age_le30: ageLe30,
      age_31_40: age3140,
      age_ge41: ageGe41,
      female_ratio: femaleRatio,
      ios_ratio: iosRatio,
      top1_province: top1Province,
      top1_province_ratio: top1ProvinceRatio,
      ...(topTags === undefined ? {} : { top_tags: topTags }),
    };
  }

  if (
    input.view_mode !== undefined &&
    input.view_mode !== 'seed' &&
    input.view_mode !== 'sensitive'
  ) {
    invalid('input.view_mode', '必须是 seed 或 sensitive');
  }
  if (input.persist_snapshot !== undefined && typeof input.persist_snapshot !== 'boolean') {
    invalid('input.persist_snapshot', '必须是布尔值');
  }
  const assessedBy =
    input.assessed_by === undefined
      ? null
      : nonBlankString(input.assessed_by, 'input.assessed_by');
  const pls = validatePls(input.pls);

  return {
    entity_type: input.entity_type,
    entity_id: entityId,
    portraits_by_platform: portraits,
    ...(pls === undefined ? {} : { pls }),
    view_mode: input.view_mode ?? 'sensitive',
    persist_snapshot: input.persist_snapshot ?? true,
    assessed_by: assessedBy,
  };
}

export function validateM1Deps(
  deps: unknown,
  persistSnapshot: boolean,
): asserts deps is M1Deps {
  if (!isPlainObject(deps)) invalid('deps', '必须是普通对象');
  if (!isPlainObject(deps.traceability)) {
    invalid('deps.traceability', '必须是包含上游溯源字段的普通对象');
  }
  if (deps.now !== undefined && typeof deps.now !== 'function') {
    invalid('deps.now', '必须是返回 Date 的函数');
  }
  if (deps.nextAssessmentId !== undefined && typeof deps.nextAssessmentId !== 'function') {
    invalid('deps.nextAssessmentId', '必须是返回字符串的函数');
  }
  if (persistSnapshot && (deps.store === undefined || deps.store === null)) {
    throw new M1KernelError(
      'M1_STORE_REQUIRED',
      'deps.store 在 persist_snapshot=true 时必需',
    );
  }
}
