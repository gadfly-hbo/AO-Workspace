import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UPSTREAM_TOOL_SCHEMA_BY_NAME } from '../schemas/upstream.js';
import { SYNTHETIC_DDA_CONTRACT, validateDdaContract } from './contract.js';
import { UPSTREAM_READONLY_METHODS } from './provider.js';
import { UpstreamReadonlyError } from './security.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';
import type {
  AudiencePortraitQuery,
  BenefitVocabQuery,
  ChannelCode,
  ChannelFabeOrderQuery,
  DdaContractSummary,
  ListAssetsQuery,
  ProductFabeQuery,
  ShaclShapeId,
  ShaclValidationQuery,
  StoreStockQuery,
} from './provider.js';
import type { JsonSchema, UpstreamToolName } from '../schemas/upstream.js';
import type { UpstreamReadonlyErrorCode } from './security.js';

// ---------------------------------------------------------------------------
// 通用断言工具
// ---------------------------------------------------------------------------

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorOf(fn: () => unknown): UpstreamReadonlyError {
  try {
    fn();
  } catch (error) {
    if (error instanceof UpstreamReadonlyError) return error;
    throw error;
  }
  throw new Error('期望抛出 UpstreamReadonlyError');
}

function errorCodeOf(fn: () => unknown): UpstreamReadonlyErrorCode {
  return errorOf(fn).code;
}

function matchesSchemaType(value: unknown, type: JsonSchema['type']): boolean {
  if (type === undefined) return true;
  const candidates: readonly string[] = typeof type === 'string' ? [type] : type;
  return candidates.some((candidate) => {
    switch (candidate) {
      case 'object':
        return isJsonObject(value);
      case 'array':
        return Array.isArray(value);
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' && Number.isFinite(value);
      case 'integer':
        return typeof value === 'number' && Number.isInteger(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'null':
        return value === null;
      default:
        return false;
    }
  });
}

/** 按 A1 单一真源 Schema 逐条检查输出（type / required / enum / const / items / range / format）。 */
function collectSchemaViolations(value: unknown, schema: JsonSchema, path: string): string[] {
  const violations: string[] = [];
  if (!matchesSchemaType(value, schema.type)) {
    violations.push(
      `${path}: 类型不符，期望 ${JSON.stringify(schema.type)}，实际 ${JSON.stringify(value)}`,
    );
    return violations;
  }
  if (schema.const !== undefined && value !== schema.const) {
    violations.push(`${path}: 常量不符，期望 ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    violations.push(`${path}: 取值不在 enum 内 ${JSON.stringify(value)}`);
  }
  if (isJsonObject(value) && schema.type === 'object') {
    for (const key of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        violations.push(`${path}: 缺少必填键 ${key}`);
      }
    }
    for (const [key, propertySchema] of Object.entries(schema.properties ?? {})) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        violations.push(...collectSchemaViolations(value[key], propertySchema, `${path}/${key}`));
      }
    }
    const additional = schema.additionalProperties;
    if (isJsonObject(additional)) {
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties ?? {}, key)) {
          violations.push(...collectSchemaViolations(value[key], additional, `${path}/${key}`));
        }
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      violations.push(...collectSchemaViolations(item, schema.items as JsonSchema, `${path}[${index}]`));
    });
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      violations.push(`${path}: 小于 minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      violations.push(`${path}: 大于 maximum ${schema.maximum}`);
    }
  }
  if (typeof value === 'string' && schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    violations.push(`${path}: 不是 date 格式 ${value}`);
  }
  return violations;
}

/** 输出不得携带 Schema 未声明的键（面向已声明 properties 的封闭对象）。 */
function collectUnexpectedKeys(value: unknown, schema: JsonSchema, path: string): string[] {
  const unexpected: string[] = [];
  if (isJsonObject(value) && schema.type === 'object') {
    const properties = schema.properties ?? {};
    for (const key of Object.keys(value)) {
      const propertySchema = properties[key];
      if (propertySchema !== undefined) {
        unexpected.push(...collectUnexpectedKeys(value[key], propertySchema, `${path}/${key}`));
        continue;
      }
      if (schema.properties !== undefined && schema.additionalProperties === undefined) {
        unexpected.push(`${path}/${key}: 输出含 Schema 未声明键`);
      } else if (isJsonObject(schema.additionalProperties)) {
        unexpected.push(...collectUnexpectedKeys(value[key], schema.additionalProperties, `${path}/${key}`));
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      unexpected.push(
        ...collectUnexpectedKeys(item, schema.items as JsonSchema, `${path}[${index}]`),
      );
    });
  }
  return unexpected;
}

function expectConformsToOutputSchema(tool: UpstreamToolName, output: unknown): void {
  const { outputSchema } = UPSTREAM_TOOL_SCHEMA_BY_NAME[tool];
  expect(collectSchemaViolations(output, outputSchema, '$')).toEqual([]);
  expect(collectUnexpectedKeys(output, outputSchema, '$')).toEqual([]);
}

function expectDeepFrozen(value: unknown, path = '$'): void {
  if (value === null || typeof value !== 'object') return;
  expect(Object.isFrozen(value), `${path} 未冻结`).toBe(true);
  for (const key of Object.keys(value)) {
    expectDeepFrozen((value as Record<string, unknown>)[key], `${path}.${key}`);
  }
}

function writeIntent<T extends object>(query: T): T {
  return { ...query, write: true } as T;
}

// ---------------------------------------------------------------------------
// 与 MOCK-01~MOCK-07 对齐的期望值（测试内独立转写，不导入 ao-core fixtures）
// ---------------------------------------------------------------------------

/** MOCK-02 / MOCK-03 / MOCK-06 / MOCK-07 覆盖的合成商品 id 全集（分段 B hydration 复用）。 */
const PRODUCT_IDS = Object.freeze([
  'PROD-SYN-26Q4-001',
  'PROD-SYN-26Q4-002',
  'PROD-SYN-26Q4-011',
  'PROD-SYN-26Q4-012',
  'PROD-SYN-26Q4-013',
  'PROD-SYN-26Q4-014',
  'PROD-SYN-26Q4-201',
  'PROD-SYN-26Q4-202',
  'PROD-SYN-26Q4-203',
  'PROD-SYN-26Q4-301',
  'PROD-SYN-26Q4-302',
  'PROD-SYN-26Q4-303',
]);

const CHANNEL_CODES: readonly ChannelCode[] = Object.freeze([
  'douyin_short_video',
  'douyin_live',
  'tmall_jd_pdp',
  'private_domain_1v1',
  'offline_store',
]);

/** MOCK-05 `fabe_slot_order_by_channel` 逐字复述（规范槽位记号）。 */
const EXPECTED_SLOT_ORDER: Readonly<Record<ChannelCode, readonly string[]>> = Object.freeze({
  douyin_short_video: ['B', 'E', 'F/A', 'P'],
  douyin_live: ['B', 'E', 'F/A', 'P'],
  tmall_jd_pdp: ['F', 'A', 'B', 'E'],
  private_domain_1v1: ['B', 'A', 'E', 'P'],
  offline_store: ['B', 'F/A', 'E', 'P'],
});

/** 高摩擦（`pls_s2_friction >= 60`）时猫京详情页 E 前置（MOCK-05 `high_friction_override`）。 */
const EXPECTED_HIGH_FRICTION_SLOT_ORDER: readonly string[] = Object.freeze(['E', 'F', 'A', 'B']);

const EXPECTED_EVIDENCE_PRIORITY: Readonly<Record<ChannelCode, readonly string[]>> = Object.freeze({
  douyin_short_video: ['live_demo_checklist', 'E1_top_positive', 'E0_physical_inference'],
  douyin_live: ['host_live_test', 'E1_top_positive', 'E0_continuation_proof'],
  tmall_jd_pdp: ['E1_top_positive', 'E0_physical_inference', 'live_demo_checklist'],
  private_domain_1v1: ['peer_buyer_feedback', 'repurchase_history', 'E0_continuation_proof'],
  offline_store: ['fitting_mirror_effect', 'fabric_touch_guide'],
});

const OPS_METRIC_KEYS = Object.freeze([
  'size_completeness_rate',
  'gross_margin_rate',
  'sell_through_rate',
  'avg_discount',
  'cost_multiplier',
] as const);

const SHOP_STOCK_SHOP_IDS = Object.freeze([
  'SHOP-SYN-KM-01',
  'SHOP-SYN-CD-02',
  'SHOP-SYN-GZ-04',
  'SHOP-SYN-SZ-05',
]);

function summaryWithTable(table: string): DdaContractSummary {
  const base = validateDdaContract(SYNTHETIC_DDA_CONTRACT);
  const first = base.assets[0];
  if (first === undefined) throw new Error('合成契约缺少资产');
  return { ...base, assets: [{ ...first, table }, ...base.assets.slice(1)] };
}

// ---------------------------------------------------------------------------
// 构造与只读接口面
// ---------------------------------------------------------------------------

describe('createSyntheticUpstreamProvider：契约、只读接口面与构造守卫（spec §5.2 / §5.3 / §5.4）', () => {
  it('默认契约由 A1 内置合成契约样本派生，与 validateDdaContract 结果一致', () => {
    const provider = createSyntheticUpstreamProvider();
    const expected = validateDdaContract(SYNTHETIC_DDA_CONTRACT);
    expect(provider.contract).toEqual(expected);
    expect(provider.contract.read_only).toBe(true);
    expect(provider.contract.contract_id).toBe('domain-data-contract');
    expect(provider.contract.version).toBe('1.0.1');
    expect(provider.contract.assets).toHaveLength(18);
    expect(provider.contract.incremental_gaps).toEqual([
      'product_fabe_knowledge',
      'product_review_summary',
      'channel_promo_snapshot',
      'audience_platform_coverage',
      'audience_store_radius',
    ]);
    expect(provider.contract.non_public_tables).toHaveLength(10);
    expectDeepFrozen(provider.contract);
  });

  it('Provider 只暴露 contract + 7 个只读方法，且自身冻结', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(Object.isFrozen(provider)).toBe(true);
    expect(Object.keys(provider).sort()).toEqual([...UPSTREAM_READONLY_METHODS, 'contract'].sort());
  });

  it('注入的契约若含 ods_* / meta_* 公开资产即 Fail-Closed', () => {
    expect(errorCodeOf(() => createSyntheticUpstreamProvider({ contract: summaryWithTable('ods_product_style_raw') }))).toBe(
      'UPSTREAM_NON_PUBLIC_TABLE_DENIED',
    );
    expect(errorCodeOf(() => createSyntheticUpstreamProvider({ contract: summaryWithTable('Meta_ingest_batch') }))).toBe(
      'UPSTREAM_NON_PUBLIC_TABLE_DENIED',
    );
  });

  it('注入的契约非只读或公共资产与非公开表重叠即 Fail-Closed', () => {
    const base = validateDdaContract(SYNTHETIC_DDA_CONTRACT);
    expect(
      errorCodeOf(() =>
        createSyntheticUpstreamProvider({
          contract: { ...base, read_only: false as unknown as true },
        }),
      ),
    ).toBe('DDA_CONTRACT_NOT_READ_ONLY');
    const first = base.assets[0];
    if (first === undefined) throw new Error('合成契约缺少资产');
    expect(
      errorCodeOf(() =>
        createSyntheticUpstreamProvider({
          contract: { ...base, non_public_tables: [...base.non_public_tables, first.table] },
        }),
      ),
    ).toBe('DDA_CONTRACT_TABLE_OVERLAP');
  });

  it('注入合法契约摘要时以其为准（可替换 Provider 契约来源）', () => {
    const injected = validateDdaContract(SYNTHETIC_DDA_CONTRACT);
    const provider = createSyntheticUpstreamProvider({ contract: injected });
    expect(provider.contract).toEqual(injected);
    expectDeepFrozen(provider.contract);
  });

  it('7 个方法入口均拒绝显式写意图（Fail-Closed，零上游数据外泄）', () => {
    const provider = createSyntheticUpstreamProvider();
    const denials = [
      () => provider.listAssets(writeIntent<ListAssetsQuery>({ domain: 'all' })),
      () =>
        provider.getAudiencePortrait(
          writeIntent<AudiencePortraitQuery>({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' }),
        ),
      () => provider.getProductFabeAndOps(writeIntent<ProductFabeQuery>({ product_id: 'PROD-SYN-26Q4-001' })),
      () => provider.getStoreStockSnapshot(writeIntent<StoreStockQuery>({ product_id: 'PROD-SYN-26Q4-303' })),
      () => provider.lookupBenefitVocab(writeIntent<BenefitVocabQuery>({ pls_p2_role: '职场通勤·基础' })),
      () => provider.getChannelFabeOrder(writeIntent<ChannelFabeOrderQuery>({ channel_code: 'douyin_live' })),
      () =>
        provider.validateShacl(
          writeIntent<ShaclValidationQuery>({ shape_id: 'AudiencePLS', payload: {} }),
        ),
    ];
    for (const denial of denials) {
      expect(errorCodeOf(denial)).toBe('UPSTREAM_WRITE_DENIED');
    }
    expect(
      errorCodeOf(() =>
        provider.getStoreStockSnapshot({
          product_id: 'PROD-SYN-26Q4-303',
          sql: 'delete from dim_product_style',
        } as unknown as StoreStockQuery),
      ),
    ).toBe('UPSTREAM_WRITE_DENIED');
  });
});

// ---------------------------------------------------------------------------
// 1. dda_list_assets
// ---------------------------------------------------------------------------

describe('dda_list_assets：公开资产清单與 5 项增量缺口（spec §2.4-1）', () => {
  it('默认返回全部 18 项公开资产、5 项缺口，且符合 §2.4-1 outputSchema', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.listAssets({});
    expectConformsToOutputSchema('dda_list_assets', output);
    expect(output.read_only).toBe(true);
    expect(output.contract_id).toBe('domain-data-contract');
    expect(output.assets).toHaveLength(18);
    expect(output.incremental_gaps).toEqual([
      'product_fabe_knowledge',
      'product_review_summary',
      'channel_promo_snapshot',
      'audience_platform_coverage',
      'audience_store_radius',
    ]);
    expect(output.assets.map((asset) => asset.asset_id)).toContain('product_style');
    expect(output.assets.map((asset) => asset.asset_id)).toContain('audience_portrait_fact');
    expectDeepFrozen(output);
  });

  it('assets 绝不含 ods_* / meta_* 表，non_public_tables 永不外泄', () => {
    const provider = createSyntheticUpstreamProvider();
    for (const domain of ['all', 'product', 'channel', 'audience'] as const) {
      const output = provider.listAssets({ domain });
      for (const asset of output.assets) {
        expect(asset.table.startsWith('ods_'), `泄露 ODS 表 ${asset.table}`).toBe(false);
        expect(asset.table.startsWith('meta_'), `泄露元数据表 ${asset.table}`).toBe(false);
      }
      const serialized = JSON.stringify(output);
      for (const table of provider.contract.non_public_tables) {
        expect(serialized.includes(table), `输出泄露非公开表 ${table}`).toBe(false);
      }
    }
  });

  it('按 domain 收窄资产清单，但增量缺口始终为契约级 5 项（不隐藏缺口）', () => {
    const provider = createSyntheticUpstreamProvider();
    const product = provider.listAssets({ domain: 'product' });
    expect(product.assets).toHaveLength(5);
    expect(product.assets.every((asset) => asset.domain === 'product')).toBe(true);
    expect(product.incremental_gaps).toEqual([
      'product_fabe_knowledge',
      'product_review_summary',
      'channel_promo_snapshot',
      'audience_platform_coverage',
      'audience_store_radius',
    ]);

    const channel = provider.listAssets({ domain: 'channel' });
    expect(channel.assets).toHaveLength(4);
    expect(channel.incremental_gaps).toHaveLength(5);

    const audience = provider.listAssets({ domain: 'audience' });
    expect(audience.assets).toHaveLength(9);
    expect(audience.incremental_gaps).toEqual(provider.contract.incremental_gaps);

    const all = provider.listAssets({ domain: 'all' });
    expect(all.assets).toHaveLength(18);
    expect(all.incremental_gaps).toHaveLength(5);
  });

  it('include_incremental_status=false 不得伪造零缺口（必填字段如实返回）', () => {
    const provider = createSyntheticUpstreamProvider();
    const withoutStatus = provider.listAssets({ include_incremental_status: false });
    expectConformsToOutputSchema('dda_list_assets', withoutStatus);
    expect(withoutStatus.incremental_gaps).toEqual([
      'product_fabe_knowledge',
      'product_review_summary',
      'channel_promo_snapshot',
      'audience_platform_coverage',
      'audience_store_radius',
    ]);
    expect(withoutStatus.assets).toHaveLength(18);
  });

  it('非法 domain 输入 Fail-Closed 拒绝', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() => provider.listAssets({ domain: 'ods' as unknown as 'all' })),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });
});

// ---------------------------------------------------------------------------
// 2. dda_get_audience_portrait
// ---------------------------------------------------------------------------

describe('dda_get_audience_portrait：MOCK-01 画像与 MOCK-07 UV（spec §2.4-2）', () => {
  it('店铺 SHOP-SYN-KM-01 三平台画像与 MOCK-01 逐字段一致', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.getAudiencePortrait({
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
    });
    expectConformsToOutputSchema('dda_get_audience_portrait', output);
    expect(output.entity_type).toBe('shop');
    expect(output.entity_id).toBe('SHOP-SYN-KM-01');
    expect(output.entity_name).toBe('合成·昆明南屏街一店');
    expect(output.platforms_available).toEqual(['tmall', 'douyin', 'jd']);
    expect(output.portraits_by_platform).toEqual({
      tmall: {
        age_le30: 0.2,
        age_31_40: 0.45,
        age_ge41: 0.35,
        female_ratio: 0.72,
        ios_ratio: 0.38,
        top1_province: '云南',
        top1_province_ratio: 0.21,
        top_tags: ['通勤极简', '婚庆备货', '品质先锋'],
      },
      douyin: {
        age_le30: 0.22,
        age_31_40: 0.44,
        age_ge41: 0.34,
        female_ratio: 0.75,
        ios_ratio: 0.42,
        top1_province: '云南',
        top1_province_ratio: 0.23,
        top_tags: ['孕产', '轻户外', '国货新品'],
      },
      jd: {
        age_le30: 0.19,
        age_31_40: 0.46,
        age_ge41: 0.35,
        female_ratio: 0.7,
        ios_ratio: 0.4,
        top1_province: '云南',
        top1_province_ratio: 0.2,
        top_tags: ['未婚', '品质先锋', '高净值'],
      },
    });
    expect('distinct_buyer_uv' in output).toBe(false);
    expectDeepFrozen(output);
  });

  it('渠道账号 ACC-SYN-DY-003 仅抖音一平台（MOCK-01 proxy 态来源）', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.getAudiencePortrait({
      entity_type: 'channel_account',
      entity_id: 'ACC-SYN-DY-003',
    });
    expect(output.entity_name).toBe('合成·抖音官旗直播间账号');
    expect(output.platforms_available).toEqual(['douyin']);
    expect(output.portraits_by_platform.douyin).toMatchObject({
      female_ratio: 0.81,
      ios_ratio: 0.52,
      top1_province: '广东',
      top1_province_ratio: 0.17,
    });
    expect(Object.keys(output.portraits_by_platform)).toEqual(['douyin']);
  });

  it('商品画像仅在 entity_type=product 时给出 distinct_buyer_uv（MOCK-07）', () => {
    const provider = createSyntheticUpstreamProvider();
    const eligible = provider.getAudiencePortrait({
      entity_type: 'product',
      entity_id: 'PROD-SYN-26Q4-303',
    });
    expectConformsToOutputSchema('dda_get_audience_portrait', eligible);
    expect(eligible.entity_type).toBe('product');
    expect(eligible.entity_name).toBe('合成·雾蓝轻薄排骨羽绒服');
    expect(eligible.distinct_buyer_uv).toBe(2650);
    expect(eligible.platforms_available).toEqual(['douyin']);
    expect(eligible.portraits_by_platform.douyin).toEqual({
      age_le30: 0.31,
      age_31_40: 0.47,
      age_ge41: 0.22,
      female_ratio: 0.74,
      ios_ratio: 0.42,
      top1_province: '广东',
      top1_province_ratio: 0.18,
      top_tags: ['通勤极简', '轻户外', '品质先锋'],
    });

    const insufficient = provider.getAudiencePortrait({
      entity_type: 'product',
      entity_id: 'PROD-SYN-26Q4-302',
    });
    expectConformsToOutputSchema('dda_get_audience_portrait', insufficient);
    expect(insufficient.distinct_buyer_uv).toBe(1420);
    // MOCK-07 只钉 UV、未钉平台画像：合成集不编造平台画像。
    expect(insufficient.platforms_available).toEqual([]);
    expect(insufficient.portraits_by_platform).toEqual({});
  });

  it('seed 与 sensitive 视图差异确定：seed 掩码绝对值 UV 与平台标签，比例保持一致', () => {
    const provider = createSyntheticUpstreamProvider();
    const sensitive = provider.getAudiencePortrait({
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      view_mode: 'sensitive',
    });
    const seed = provider.getAudiencePortrait({
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      view_mode: 'seed',
    });
    expectConformsToOutputSchema('dda_get_audience_portrait', seed);
    const sensitiveTmall = sensitive.portraits_by_platform.tmall;
    const seedTmall = seed.portraits_by_platform.tmall;
    expect(sensitiveTmall).toBeDefined();
    expect(seedTmall).toBeDefined();
    expect(seedTmall?.top_tags).toBeUndefined();
    expect('top_tags' in (seedTmall ?? {})).toBe(false);
    expect(seedTmall?.age_le30).toBe(sensitiveTmall?.age_le30);
    expect(seedTmall?.female_ratio).toBe(sensitiveTmall?.female_ratio);
    expect(seedTmall?.top1_province).toBe(sensitiveTmall?.top1_province);
    for (const platform of seed.platforms_available) {
      expect('top_tags' in (seed.portraits_by_platform[platform] ?? {})).toBe(false);
    }

    const productSensitive = provider.getAudiencePortrait({
      entity_type: 'product',
      entity_id: 'PROD-SYN-26Q4-303',
    });
    const productSeed = provider.getAudiencePortrait({
      entity_type: 'product',
      entity_id: 'PROD-SYN-26Q4-303',
      view_mode: 'seed',
    });
    expect(productSensitive.distinct_buyer_uv).toBe(2650);
    expect(productSeed.distinct_buyer_uv).toBeNull();
    expectConformsToOutputSchema('dda_get_audience_portrait', productSeed);
  });

  it('未知实体与非合成集实体 Fail-Closed not_found，零编造', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() =>
        provider.getAudiencePortrait({ entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    // SHOP-SYN-SZ-05 存在于 MOCK-07 候选集，但合成上游未钉其平台画像：不编造。
    expect(
      errorCodeOf(() =>
        provider.getAudiencePortrait({ entity_type: 'shop', entity_id: 'SHOP-SYN-SZ-05' }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    // 类型与实体不匹配：商品 id 当成店铺查询同样 not_found。
    expect(
      errorCodeOf(() =>
        provider.getAudiencePortrait({ entity_type: 'shop', entity_id: 'PROD-SYN-26Q4-001' }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    const error = errorOf(() =>
      provider.getAudiencePortrait({ entity_type: 'product', entity_id: 'PROD-SYN-26Q4-001' }),
    );
    expect(error.code).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(error.message).toContain('合成上游无此实体');
  });

  it('非法 entity_type / 空白 entity_id / 非法 view_mode 输入 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() =>
        provider.getAudiencePortrait({
          entity_type: 'ods_table' as unknown as 'shop',
          entity_id: 'SHOP-SYN-KM-01',
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() => provider.getAudiencePortrait({ entity_type: 'shop', entity_id: '   ' })),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.getAudiencePortrait({
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          view_mode: 'raw' as unknown as 'seed',
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });
});

// ---------------------------------------------------------------------------
// 3. dda_get_product_fabe_and_ops
// ---------------------------------------------------------------------------

describe('dda_get_product_fabe_and_ops：MOCK 对齐的 F/A/卖点/评价/经营快照（spec §2.4-3）', () => {
  it('PROD-SYN-26Q4-001 与 MOCK-02 逐字段一致，缺失倍率诚实暴露', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-001' });
    expectConformsToOutputSchema('dda_get_product_fabe_and_ops', output);
    expect(output.product_id).toBe('PROD-SYN-26Q4-001');
    expect(output.skc_id).toBe('SKC-SYN-26Q4-001-BLK');
    expect(output.product_name).toBe('合成·轻暖三防极简短款羽绒服');
    expect(output.product_season).toBe('26Q4');
    expect(output.batch_code).toBe('BATCH-SYN-26Q4-001');
    expect(output.lifecycle_stage).toBe('icebreak');
    expect(output.tag_price).toBe(899);
    expect(output.is_continuation).toBe(true);
    expect(output.pattern_code).toBe('PTN-SYN-25Q4-017');
    expect(output.objective_attrs).toEqual({
      fabric: '合成·高密防风聚酯纤维',
      fill: '合成·90%白鸭绒',
      silhouette: '短款直筒',
      weight_gram: '186',
      care: '可机洗',
    });
    expect(output.selling_points).toEqual(['合成·轻量不压身', '合成·三防易打理']);
    expect(output.review_stats).toEqual({
      days_since_launch: 6,
      valid_review_count: 12,
      valid_positive_count: 11,
      defect_return_rate: 0.04,
    });
    expect(output.ops_snapshot).toEqual({
      size_completeness_rate: 0.72,
      gross_margin_rate: 0.51,
      sell_through_rate: 0.18,
      avg_discount: 0.86,
      cost_multiplier: null,
    });
    expect(output.source_gaps).toEqual([
      'cost_multiplier_missing',
      'pre_launch_physical_qc_missing',
      'pre_launch_amateur_photo_missing',
    ]);
    expectDeepFrozen(output);
  });

  it('MOCK-03 / MOCK-06 的齐码率与评价汇总对齐', () => {
    const provider = createSyntheticUpstreamProvider();
    const q1 = provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-011' });
    expect(q1.product_name).toBe('合成·轻暖三防极简短款羽绒服');
    expect(q1.lifecycle_stage).toBe('icebreak');
    expect(q1.tag_price).toBe(899);
    expect(q1.ops_snapshot.size_completeness_rate).toBe(0.45);

    const preLaunch = provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-012' });
    expect(preLaunch.lifecycle_stage).toBe('pre_launch');
    expect(preLaunch.tag_price).toBe(1099);
    expect(preLaunch.ops_snapshot.size_completeness_rate).toBeNull();

    const m6 = provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-203' });
    expect(m6.product_name).toBe('合成·雾蓝轻薄排骨羽绒服');
    expect(m6.tag_price).toBe(699);
    expect(m6.review_stats).toEqual({
      days_since_launch: 25,
      valid_review_count: 45,
      valid_positive_count: 38,
      defect_return_rate: 0.07,
    });
    expect(m6.ops_snapshot).toMatchObject({
      gross_margin_rate: 0.53,
      sell_through_rate: 0.28,
      avg_discount: 0.86,
    });
  });

  it('全部 12 款合成商品符合 Schema，且每个 null 指标都有对应 source_gaps 说明（双向）', () => {
    const provider = createSyntheticUpstreamProvider();
    for (const productId of PRODUCT_IDS) {
      const output = provider.getProductFabeAndOps({ product_id: productId });
      expectConformsToOutputSchema('dda_get_product_fabe_and_ops', output);
      expect(output.product_id).toBe(productId);
      expect(output.product_name ?? '').toContain('合成');
      expect(output.source_gaps).toContain('cost_multiplier_missing');

      const reviewGap = output.source_gaps.includes('review_stats_missing');
      expect(reviewGap, `${productId} review_stats 与缺口标记不一致`).toBe(
        output.review_stats === undefined,
      );
      const sellingGap = output.source_gaps.includes('selling_points_missing');
      expect(sellingGap, `${productId} selling_points 与缺口标记不一致`).toBe(
        output.selling_points === undefined,
      );
      for (const metric of OPS_METRIC_KEYS) {
        expect(
          Object.prototype.hasOwnProperty.call(output.ops_snapshot, metric),
          `${productId} ops_snapshot 缺少 ${metric} 键（缺口需显式 null）`,
        ).toBe(true);
        const value = output.ops_snapshot[metric];
        const gapDeclared = output.source_gaps.includes(`${metric}_missing`);
        expect(gapDeclared, `${productId} 的 ${metric} 与缺口标记不一致`).toBe(value === null);
      }
    }
  });

  it('include_reviews_sample=true 如实声明样本不可用，不编造评价原文', () => {
    const provider = createSyntheticUpstreamProvider();
    const plain = provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-001' });
    expect(plain.source_gaps).not.toContain('review_samples_not_available');
    const withSample = provider.getProductFabeAndOps({
      product_id: 'PROD-SYN-26Q4-001',
      include_reviews_sample: true,
    });
    expectConformsToOutputSchema('dda_get_product_fabe_and_ops', withSample);
    expect(withSample.source_gaps).toContain('review_samples_not_available');
    expect(withSample.review_stats).toEqual(plain.review_stats);
    expectDeepFrozen(withSample);
  });

  it('skc_id 过滤：命中返回，未登记的 SKC 或未登记 SKC 明细的款 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    const hit = provider.getProductFabeAndOps({
      product_id: 'PROD-SYN-26Q4-001',
      skc_id: 'SKC-SYN-26Q4-001-BLK',
    });
    expect(hit.skc_id).toBe('SKC-SYN-26Q4-001-BLK');
    const nullSkc = provider.getProductFabeAndOps({
      product_id: 'PROD-SYN-26Q4-001',
      skc_id: null,
    });
    expect(nullSkc.skc_id).toBe('SKC-SYN-26Q4-001-BLK');
    expect(
      errorCodeOf(() =>
        provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-001', skc_id: 'SKC-SYN-UNKNOWN' }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(
      errorCodeOf(() =>
        provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-011', skc_id: 'SKC-SYN-26Q4-011' }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
  });

  it('未知商品 Fail-Closed not_found，返回零编造数据', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() => provider.getProductFabeAndOps({ product_id: 'PROD-SYN-UNKNOWN-404' })),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(errorCodeOf(() => provider.getProductFabeAndOps({ product_id: '' }))).toBe(
      'UPSTREAM_INPUT_INVALID',
    );
  });
});

// ---------------------------------------------------------------------------
// 4. dda_get_store_stock_snapshot
// ---------------------------------------------------------------------------

describe('dda_get_store_stock_snapshot：MOCK-07 门店库存与齐码（spec §2.4-4）', () => {
  it('PROD-SYN-26Q4-303 四门店库存与 MOCK-07 逐字段一致', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.getStoreStockSnapshot({ product_id: 'PROD-SYN-26Q4-303' });
    expectConformsToOutputSchema('dda_get_store_stock_snapshot', output);
    expect(output.product_id).toBe('PROD-SYN-26Q4-303');
    expect(output.snapshot_date).toBe('2026-12-07');
    expect(output.store_stocks).toEqual([
      {
        shop_id: 'SHOP-SYN-KM-01',
        shop_name: '合成·昆明南屏街一店',
        available_stock_qty: 96,
        in_stock_sizes: 8,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-CD-02',
        shop_name: '合成·成都春熙路二店',
        available_stock_qty: 12,
        in_stock_sizes: 5,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-GZ-04',
        shop_name: '合成·广州天河四店',
        available_stock_qty: 40,
        in_stock_sizes: 6,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-SZ-05',
        shop_name: '合成·苏州观前街五店',
        available_stock_qty: 25,
        in_stock_sizes: 7,
        total_sizes: 9,
      },
    ]);
    expectDeepFrozen(output);
  });

  it('shop_ids 过滤按快照顺序返回命中门店；请求未登记门店即 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    const filtered = provider.getStoreStockSnapshot({
      product_id: 'PROD-SYN-26Q4-303',
      shop_ids: ['SHOP-SYN-SZ-05', 'SHOP-SYN-CD-02'],
    });
    expect(filtered.store_stocks.map((entry) => entry.shop_id)).toEqual([
      'SHOP-SYN-CD-02',
      'SHOP-SYN-SZ-05',
    ]);
    expectConformsToOutputSchema('dda_get_store_stock_snapshot', filtered);

    expect(
      errorCodeOf(() =>
        provider.getStoreStockSnapshot({
          product_id: 'PROD-SYN-26Q4-303',
          shop_ids: ['SHOP-SYN-UNKNOWN-77'],
        }),
      ),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');

    expect(
      errorCodeOf(() =>
        provider.getStoreStockSnapshot({
          product_id: 'PROD-SYN-26Q4-303',
          shop_ids: 'SHOP-SYN-KM-01' as unknown as readonly string[],
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.getStoreStockSnapshot({
          product_id: 'PROD-SYN-26Q4-303',
          shop_ids: ['  '],
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });

  it('无库存快照的商品与未知商品 Fail-Closed，不返回空数组伪装零库存', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() => provider.getStoreStockSnapshot({ product_id: 'PROD-SYN-26Q4-001' })),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(
      errorCodeOf(() => provider.getStoreStockSnapshot({ product_id: 'PROD-SYN-UNKNOWN-404' })),
    ).toBe('UPSTREAM_ENTITY_NOT_FOUND');
  });

  it('门店 id 全集与 MOCK-01 / MOCK-07 对齐（分段 B 复用）', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.getStoreStockSnapshot({ product_id: 'PROD-SYN-26Q4-303' });
    expect(output.store_stocks.map((entry) => entry.shop_id)).toEqual(SHOP_STOCK_SHOP_IDS);
  });
});

// ---------------------------------------------------------------------------
// 5. dka_lookup_benefit_vocab
// ---------------------------------------------------------------------------

describe('dka_lookup_benefit_vocab：MOCK-05 利益翻译词表（spec §2.4-5）', () => {
  it('按 pls_p2_role 命中带双锚点的词条，且模板与 MOCK-05 选词一致', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.lookupBenefitVocab({ pls_p2_role: '备婚孕产·中腰' });
    expectConformsToOutputSchema('dka_lookup_benefit_vocab', output);
    expect(output.dka_version).toBe('1.0.0');
    expect(output.entries).toHaveLength(2);
    const target = output.entries.find((entry) => entry.entry_id === 'DKA-ENTRY-SYN-0014-01');
    expect(target).toBeDefined();
    expect(target?.benefit_rule_id).toBe('DKA-B-SYN-2026-0014');
    expect(target?.pls_p2_role).toBe('备婚孕产·中腰');
    expect(target?.translated_b_templates).toEqual(['合成·不勒小腹好打理，孕期产后通勤都能穿']);
    expect(target?.provenance_case).toContain('合成');
    expectDeepFrozen(output);
  });

  it('词条只暴露 §2.4-5 声明的 5 个字段（过滤字段不回显）', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.lookupBenefitVocab({ pls_p2_role: '职场通勤·基础' });
    expect(output.entries).toHaveLength(1);
    const entry = output.entries[0];
    expect(entry).toBeDefined();
    expect(Object.keys(entry ?? {}).sort()).toEqual([
      'benefit_rule_id',
      'entry_id',
      'pls_p2_role',
      'provenance_case',
      'translated_b_templates',
    ]);
    expect(entry?.benefit_rule_id).toBe('DKA-B-SYN-2026-0015');
    expect(entry?.translated_b_templates).toEqual(['合成·一衣三季通勤叠穿不臃肿']);
  });

  it('pls_l_focus / claim_a_pattern 作为可选收窄条件', () => {
    const provider = createSyntheticUpstreamProvider();
    const byFocus = provider.lookupBenefitVocab({
      pls_p2_role: '备婚孕产·中腰',
      pls_l_focus: '居家育儿',
    });
    expect(byFocus.entries.map((entry) => entry.entry_id)).toEqual(['DKA-ENTRY-SYN-0016-01']);

    const byPattern = provider.lookupBenefitVocab({
      pls_p2_role: '备婚孕产·中腰',
      claim_a_pattern: '可机洗',
    });
    expect(byPattern.entries.map((entry) => entry.entry_id)).toEqual(['DKA-ENTRY-SYN-0016-01']);

    const noMatch = provider.lookupBenefitVocab({
      pls_p2_role: '备婚孕产·中腰',
      pls_l_focus: '不存在的圈层',
    });
    expect(noMatch.entries).toEqual([]);
    expectConformsToOutputSchema('dka_lookup_benefit_vocab', noMatch);
  });

  it('未命中的角色返回空词条（显式空态），不编造替代模板', () => {
    const provider = createSyntheticUpstreamProvider();
    const output = provider.lookupBenefitVocab({ pls_p2_role: '颜值尝鲜·高腰' });
    expect(output.entries).toEqual([]);
    expectConformsToOutputSchema('dka_lookup_benefit_vocab', output);
  });

  it('缺少或空白 pls_p2_role 输入 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(errorCodeOf(() => provider.lookupBenefitVocab({ pls_p2_role: '  ' }))).toBe(
      'UPSTREAM_INPUT_INVALID',
    );
    expect(
      errorCodeOf(() =>
        provider.lookupBenefitVocab({ pls_p2_role: undefined as unknown as string }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });
});

// ---------------------------------------------------------------------------
// 6. doa_get_channel_fabe_order
// ---------------------------------------------------------------------------

describe('doa_get_channel_fabe_order：5 渠道槽位序与高摩擦覆盖（spec §2.4-6）', () => {
  it('5 渠道槽位序与证据优先级与 MOCK-05 契约一致', () => {
    const provider = createSyntheticUpstreamProvider();
    for (const channel of CHANNEL_CODES) {
      const output = provider.getChannelFabeOrder({ channel_code: channel });
      expectConformsToOutputSchema('doa_get_channel_fabe_order', output);
      expect(output.contract_id).toBe('doa-channel-fabe-assembly-sequence');
      expect(output.schema_version).toBe('1.0.0');
      expect(output.channel_code).toBe(channel);
      expect(output.slot_order).toEqual(EXPECTED_SLOT_ORDER[channel]);
      expect(output.evidence_priority).toEqual(EXPECTED_EVIDENCE_PRIORITY[channel]);
      expect(output.high_friction_override_applied).toBe(false);
      expectDeepFrozen(output);
    }
  });

  it('猫京详情页摩擦 >= 60 时 E 前置并标记覆盖；< 60 不覆盖', () => {
    const provider = createSyntheticUpstreamProvider();
    const high = provider.getChannelFabeOrder({
      channel_code: 'tmall_jd_pdp',
      pls_s2_friction: 60,
    });
    expect(high.high_friction_override_applied).toBe(true);
    expect(high.slot_order).toEqual(EXPECTED_HIGH_FRICTION_SLOT_ORDER);
    expectConformsToOutputSchema('doa_get_channel_fabe_order', high);

    const boundary = provider.getChannelFabeOrder({
      channel_code: 'tmall_jd_pdp',
      pls_s2_friction: 59.9,
    });
    expect(boundary.high_friction_override_applied).toBe(false);
    expect(boundary.slot_order).toEqual(EXPECTED_SLOT_ORDER.tmall_jd_pdp);

    const friction = provider.getChannelFabeOrder({
      channel_code: 'tmall_jd_pdp',
      pls_s2_friction: 66,
    });
    expect(friction.high_friction_override_applied).toBe(true);
    expect(friction.slot_order).toEqual(['E', 'F', 'A', 'B']);
  });

  it('高摩擦覆盖只作用于猫京详情页，其它渠道槽位序不变', () => {
    const provider = createSyntheticUpstreamProvider();
    for (const channel of CHANNEL_CODES) {
      if (channel === 'tmall_jd_pdp') continue;
      const output = provider.getChannelFabeOrder({ channel_code: channel, pls_s2_friction: 90 });
      expect(output.high_friction_override_applied).toBe(false);
      expect(output.slot_order).toEqual(EXPECTED_SLOT_ORDER[channel]);
    }
  });

  it('非法渠道与越界摩擦值 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() =>
        provider.getChannelFabeOrder({ channel_code: 'wechat_moments' as unknown as ChannelCode }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.getChannelFabeOrder({ channel_code: 'tmall_jd_pdp', pls_s2_friction: 101 }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.getChannelFabeOrder({ channel_code: 'tmall_jd_pdp', pls_s2_friction: -1 }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.getChannelFabeOrder({
          channel_code: 'tmall_jd_pdp',
          pls_s2_friction: Number.NaN,
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });
});

// ---------------------------------------------------------------------------
// 7. doa_validate_shacl
// ---------------------------------------------------------------------------

const AUDIENCE_PLS_PAYLOAD: Readonly<Record<string, unknown>> = Object.freeze({
  entity_type: 'shop',
  entity_id: 'SHOP-SYN-KM-01',
  pls_code: 'P[职场通勤·基础]×L[通勤极简·品质先锋]×S[正价礼赠·私域导购]',
  platforms_available: ['tmall', 'douyin', 'jd'],
});

const PRODUCT_FABE_PAYLOAD: Readonly<Record<string, unknown>> = Object.freeze({
  product_id: 'PROD-SYN-26Q4-001',
  F: ['合成·高密防风聚酯纤维', '合成·90%白鸭绒', '合成·短款直筒版型'],
  A: ['合成·比上代轻 18 克', '合成·同价位少见的可机洗'],
  lifecycle_stage: 'icebreak',
});

/** MOCK-05 合法 Manifest（测试内独立转写）。 */
const CONTENT_WORK_ORDER_PAYLOAD: Readonly<Record<string, unknown>> = Object.freeze({
  work_order_code: 'CG-2605-00001',
  product_id: 'PROD-SYN-26Q4-001',
  skc_id: 'SKC-SYN-26Q4-001-BLK',
  target_entity_type: 'channel_account',
  target_entity_id: 'ACC-SYN-DY-003',
  lifecycle_stage: 'icebreak',
  channel_code: 'douyin_live',
  pls_code: 'P[备婚孕产·中腰]×L[潮流实用·国货新品]×S[7-9折用券·抖音直播]',
  selected_benefit_id: 'DKA-B-SYN-2026-0014',
  evidence_track: 'E0',
  evidence_refs: ['APPR-SYN-E0-26Q4-001'],
  prompt_discount_floor: 0.7,
  fabe_sequence_contract: 'doa-channel-fabe-assembly-sequence#douyin_live@1.0.0',
  traceability: {
    dda_contract_version: '1.0.0',
    dda_snapshot_id: 'SNAP-SYN-20261207-01',
    doa_contract_version: '1.0.0',
    ao_rule_version: '1.0.0',
    external_model_version: 'N/A',
  },
});

describe('doa_validate_shacl：3 个 DOA 形状的必填关系校验（spec §2.4-7）', () => {
  it('合规 payload 返回 conforms=true 且 violations 为空', () => {
    const provider = createSyntheticUpstreamProvider();
    const cases: readonly (readonly [ShaclShapeId, Readonly<Record<string, unknown>>])[] =
      Object.freeze([
        ['AudiencePLS', AUDIENCE_PLS_PAYLOAD],
        ['ProductFABE', PRODUCT_FABE_PAYLOAD],
        ['ContentWorkOrder', CONTENT_WORK_ORDER_PAYLOAD],
      ]);
    for (const [shapeId, payload] of cases) {
      const output = provider.validateShacl({ shape_id: shapeId, payload });
      expectConformsToOutputSchema('doa_validate_shacl', output);
      expect(output.conforms).toBe(true);
      expect(output.violations).toEqual([]);
      expect(output.doa_contract_version).toBe('1.0.0');
      expectDeepFrozen(output);
    }
  });

  it('AudiencePLS：缺必填字段与非法实体类型给出 Violation', () => {
    const provider = createSyntheticUpstreamProvider();
    const missing = provider.validateShacl({
      shape_id: 'AudiencePLS',
      payload: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        platforms_available: ['tmall', 'douyin', 'jd'],
      },
    });
    expect(missing.conforms).toBe(false);
    expect(missing.violations.map((violation) => violation.path)).toEqual(['/pls_code']);
    expect(missing.violations[0]?.severity).toBe('Violation');

    const wrongType = provider.validateShacl({
      shape_id: 'AudiencePLS',
      payload: { ...AUDIENCE_PLS_PAYLOAD, entity_type: 'product' },
    });
    expect(wrongType.conforms).toBe(false);
    expect(wrongType.violations.map((violation) => violation.path)).toEqual(['/entity_type']);
    expectConformsToOutputSchema('doa_validate_shacl', wrongType);

    const badPlatform = provider.validateShacl({
      shape_id: 'AudiencePLS',
      payload: { ...AUDIENCE_PLS_PAYLOAD, platforms_available: ['tmall', 'wechat'] },
    });
    expect(badPlatform.conforms).toBe(false);
    expect(badPlatform.violations.map((violation) => violation.path)).toEqual([
      '/platforms_available',
    ]);

    const blankCode = provider.validateShacl({
      shape_id: 'AudiencePLS',
      payload: { ...AUDIENCE_PLS_PAYLOAD, pls_code: '   ' },
    });
    expect(blankCode.conforms).toBe(false);
    expect(blankCode.violations.map((violation) => violation.path)).toEqual(['/pls_code']);
  });

  it('ProductFABE：F / A 的结构约束被校验', () => {
    const provider = createSyntheticUpstreamProvider();
    const emptyF = provider.validateShacl({
      shape_id: 'ProductFABE',
      payload: { ...PRODUCT_FABE_PAYLOAD, F: [] },
    });
    expect(emptyF.conforms).toBe(false);
    expect(emptyF.violations.map((violation) => violation.path)).toEqual(['/F']);

    const wrongF = provider.validateShacl({
      shape_id: 'ProductFABE',
      payload: { ...PRODUCT_FABE_PAYLOAD, F: '合成·高密防风聚酯纤维' },
    });
    expect(wrongF.conforms).toBe(false);
    expect(wrongF.violations.map((violation) => violation.path)).toEqual(['/F']);

    const badLifecycle = provider.validateShacl({
      shape_id: 'ProductFABE',
      payload: { ...PRODUCT_FABE_PAYLOAD, lifecycle_stage: 'discount' },
    });
    expect(badLifecycle.violations.map((violation) => violation.path)).toEqual([
      '/lifecycle_stage',
    ]);

    const blankItem = provider.validateShacl({
      shape_id: 'ProductFABE',
      payload: { ...PRODUCT_FABE_PAYLOAD, A: ['合成·比上代轻 18 克', '  '] },
    });
    expect(blankItem.conforms).toBe(false);
    expect(blankItem.violations.map((violation) => violation.path)).toEqual(['/A']);
  });

  it('ContentWorkOrder：短码格式、渠道枚举与 traceability 必填关系被校验', () => {
    const provider = createSyntheticUpstreamProvider();
    const badCode = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, work_order_code: 'CG-2605' },
    });
    expect(badCode.conforms).toBe(false);
    expect(badCode.violations.map((violation) => violation.path)).toEqual(['/work_order_code']);

    const badChannel = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, channel_code: 'wechat_moments' },
    });
    expect(badChannel.violations.map((violation) => violation.path)).toEqual(['/channel_code']);

    const missingTraceability = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, traceability: undefined },
    });
    expect(missingTraceability.violations.map((violation) => violation.path)).toEqual([
      '/traceability',
    ]);

    const missingTraceField = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: {
        ...CONTENT_WORK_ORDER_PAYLOAD,
        traceability: {
          dda_contract_version: '1.0.0',
          dda_snapshot_id: 'SNAP-SYN-20261207-01',
          ao_rule_version: '1.0.0',
          external_model_version: 'N/A',
        },
      },
    });
    expect(missingTraceField.violations.map((violation) => violation.path)).toEqual([
      '/traceability/doa_contract_version',
    ]);

    const wrongTraceabilityType = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, traceability: 'SNAP-SYN-20261207-01' },
    });
    expect(wrongTraceabilityType.conforms).toBe(false);
    expect(wrongTraceabilityType.violations.map((violation) => violation.path)).toEqual([
      '/traceability',
    ]);

    const wrongFloorType = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, prompt_discount_floor: '0.7' },
    });
    expect(wrongFloorType.conforms).toBe(false);
    expect(wrongFloorType.violations.map((violation) => violation.path)).toEqual([
      '/prompt_discount_floor',
    ]);

    const negativeFloor = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, prompt_discount_floor: -0.1 },
    });
    expect(negativeFloor.conforms).toBe(false);
    expect(negativeFloor.violations.map((violation) => violation.path)).toEqual([
      '/prompt_discount_floor',
    ]);
  });

  it('DOA 形状不承载 AO 阈值：折率 0.65 与低 UV 类数值仍 conforms', () => {
    const provider = createSyntheticUpstreamProvider();
    const lowDiscount = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, prompt_discount_floor: 0.65 },
    });
    expect(lowDiscount.conforms).toBe(true);
    expect(lowDiscount.violations).toEqual([]);

    const outOfRange = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: { ...CONTENT_WORK_ORDER_PAYLOAD, prompt_discount_floor: 1.4 },
    });
    expect(outOfRange.conforms).toBe(false);
    expect(outOfRange.violations.map((violation) => violation.path)).toEqual([
      '/prompt_discount_floor',
    ]);
  });

  it('conforms 与 violations 严格互补，severity 落在 Schema 枚举内', () => {
    const provider = createSyntheticUpstreamProvider();
    const broken = provider.validateShacl({
      shape_id: 'ContentWorkOrder',
      payload: {
        work_order_code: 'CG-2605-00001',
        channel_code: 'wechat_moments',
        prompt_discount_floor: 2,
      },
    });
    expect(broken.conforms).toBe(broken.violations.length === 0);
    expect(broken.violations.length).toBeGreaterThan(0);
    for (const violation of broken.violations) {
      expect(['Violation', 'Warning']).toContain(violation.severity);
      expect(violation.message).not.toBe('');
    }
    expectConformsToOutputSchema('doa_validate_shacl', broken);
  });

  it('未知形状与非对象 payload 输入 Fail-Closed', () => {
    const provider = createSyntheticUpstreamProvider();
    expect(
      errorCodeOf(() =>
        provider.validateShacl({
          shape_id: 'ChannelRule' as unknown as ShaclShapeId,
          payload: {},
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.validateShacl({
          shape_id: 'AudiencePLS',
          payload: [] as unknown as Readonly<Record<string, unknown>>,
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
    expect(
      errorCodeOf(() =>
        provider.validateShacl({
          shape_id: 'AudiencePLS',
          payload: undefined as unknown as Readonly<Record<string, unknown>>,
        }),
      ),
    ).toBe('UPSTREAM_INPUT_INVALID');
  });
});

// ---------------------------------------------------------------------------
// 综合：只读 / 合成 / 无硬编码路径
// ---------------------------------------------------------------------------

describe('综合约束：零非公开表泄露、全员合成、无硬编码本机路径（spec §5.4 / §7 / §8）', () => {
  it('7 个工具的正常返回中均不含 ods_* / meta_* 残留', () => {
    const provider = createSyntheticUpstreamProvider();
    const outputs: readonly unknown[] = Object.freeze([
      provider.listAssets({}),
      provider.getAudiencePortrait({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' }),
      provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-001' }),
      provider.getStoreStockSnapshot({ product_id: 'PROD-SYN-26Q4-303' }),
      provider.lookupBenefitVocab({ pls_p2_role: '备婚孕产·中腰' }),
      provider.getChannelFabeOrder({ channel_code: 'offline_store' }),
      provider.validateShacl({ shape_id: 'AudiencePLS', payload: AUDIENCE_PLS_PAYLOAD }),
    ]);
    for (const output of outputs) {
      const serialized = JSON.stringify(output);
      expect(serialized).not.toContain('"ods_');
      expect(serialized).not.toContain('"meta_');
    }
  });

  it('业务实体 id / 名称 / 文案均带合成标记，避免误读为真实数据', () => {
    const provider = createSyntheticUpstreamProvider();
    for (const productId of PRODUCT_IDS) {
      const record = provider.getProductFabeAndOps({ product_id: productId });
      expect(record.product_id).toContain('-SYN-');
      expect(record.product_name ?? '').toContain('合成');
    }
    const shop = provider.getAudiencePortrait({
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
    });
    expect(shop.entity_name).toContain('合成');
    const vocab = provider.lookupBenefitVocab({ pls_p2_role: '备婚孕产·中腰' });
    for (const entry of vocab.entries) {
      expect(entry.benefit_rule_id).toContain('-SYN-');
      expect(entry.entry_id).toContain('-SYN-');
      expect(entry.provenance_case).toContain('合成');
      for (const template of entry.translated_b_templates) {
        expect(template).toContain('合成');
      }
    }
  });

  it('A2 源码不含硬编码本机绝对路径、不引用任何数据文件', () => {
    const upstreamDir = fileURLToPath(new URL('.', import.meta.url));
    // 运行期拼接，避免断言文本自身成为新的字面量出现处。
    const localMarkers: readonly string[] = Object.freeze([
      ['', 'Users', ''].join('/'),
      ['', 'home', ''].join('/'),
      ['', 'private', ''].join('/'),
    ]);
    const forbiddenSuffixes: readonly string[] = Object.freeze([
      'db',
      'sqlite',
      'duckdb',
      'wal',
      'shm',
      'csv',
      'sql',
      'parquet',
    ]);

    function collectSources(dir: string): string[] {
      const collected: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          collected.push(...collectSources(full));
        } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
          collected.push(full);
        }
      }
      return collected;
    }

    const dataDir = join(upstreamDir, 'data');
    expect(existsSync(dataDir), 'A2 合成数据目录 packages/ao-mcp/src/upstream/data 不存在').toBe(
      true,
    );
    const sources = Object.freeze([
      join(upstreamDir, 'synthetic.ts'),
      ...(existsSync(dataDir) ? collectSources(dataDir) : []),
    ]);
    expect(sources.length).toBeGreaterThan(1);
    for (const file of sources) {
      const text = readFileSync(file, 'utf8');
      for (const marker of localMarkers) {
        expect(text.includes(marker), `${file} 含硬编码本机路径 ${marker}`).toBe(false);
      }
      for (const suffix of forbiddenSuffixes) {
        expect(text.includes(`.${suffix}`), `${file} 引用了数据文件后缀 .${suffix}`).toBe(false);
      }
    }
  });
});