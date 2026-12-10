/**
 * 上游 7 个只读工具的 JSON Schema 单一真源。
 *
 * 逐字对齐 v2 规格书 §2.4（`docs/prd/ao-workbench-v2-agent-spec.md` 行 197–487）；
 * 任何字段（`type` / `enum` / `const` / `required` / `additionalProperties` / `default` /
 * `minimum` / `maximum` / `format` / `description`）都不得自行增删或改写。
 * Schema 为纯 JSON Schema 对象（不引入 zod），全部深冻结，避免运行期被改写。
 */

export interface JsonSchema {
  readonly type?: string | readonly string[];
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly required?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly additionalProperties?: boolean | JsonSchema;
  readonly items?: JsonSchema;
  readonly default?: unknown;
  readonly description?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly format?: string;
  readonly pattern?: string;
}

/** 递归冻结普通对象 / 数组并返回同一引用；非对象值原样返回。 */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/** 上游只读工具名，顺序与规格书 §2.4 的 1–7 一致。 */
export const UPSTREAM_TOOL_NAMES = Object.freeze([
  'dda_list_assets',
  'dda_get_audience_portrait',
  'dda_get_product_fabe_and_ops',
  'dda_get_store_stock_snapshot',
  'dka_lookup_benefit_vocab',
  'doa_get_channel_fabe_order',
  'doa_validate_shacl',
] as const);

export type UpstreamToolName = (typeof UPSTREAM_TOOL_NAMES)[number];

export interface UpstreamToolSchema {
  readonly name: UpstreamToolName;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly outputSchema: JsonSchema;
}

// ---------------------------------------------------------------------------
// 1. dda_list_assets（§2.4-1）
// ---------------------------------------------------------------------------
export const DDA_LIST_ASSETS_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {
    domain: {
      type: 'string',
      enum: ['product', 'channel', 'audience', 'all'],
      default: 'all',
    },
    include_incremental_status: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const DDA_LIST_ASSETS_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['contract_id', 'version', 'read_only', 'assets', 'incremental_gaps'],
  properties: {
    contract_id: { type: 'string' },
    version: { type: 'string' },
    read_only: { type: 'boolean', const: true },
    assets: {
      type: 'array',
      items: {
        type: 'object',
        required: ['asset_id', 'table', 'domain', 'kind', 'status'],
        properties: {
          asset_id: { type: 'string' },
          table: { type: 'string' },
          domain: { type: 'string' },
          kind: { type: 'string' },
          status: {
            type: 'string',
            enum: ['available', 'incremental_pending', 'source_gap'],
          },
        },
      },
    },
    incremental_gaps: { type: 'array', items: { type: 'string' } },
  },
});

// ---------------------------------------------------------------------------
// 2. dda_get_audience_portrait（§2.4-2）
// ---------------------------------------------------------------------------
export const DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['entity_type', 'entity_id'],
  properties: {
    entity_type: { type: 'string', enum: ['shop', 'channel_account', 'product'] },
    entity_id: { type: 'string' },
    view_mode: { type: 'string', enum: ['seed', 'sensitive'], default: 'sensitive' },
  },
  additionalProperties: false,
});

export const DDA_GET_AUDIENCE_PORTRAIT_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: [
    'entity_type',
    'entity_id',
    'entity_name',
    'platforms_available',
    'portraits_by_platform',
  ],
  properties: {
    entity_type: { type: 'string' },
    entity_id: { type: 'string' },
    entity_name: { type: 'string' },
    platforms_available: {
      type: 'array',
      items: { type: 'string', enum: ['tmall', 'douyin', 'jd'] },
    },
    distinct_buyer_uv: {
      type: ['integer', 'null'],
      description: '仅 entity_type=product 时返回',
    },
    portraits_by_platform: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        required: [
          'age_le30',
          'age_31_40',
          'age_ge41',
          'female_ratio',
          'ios_ratio',
          'top1_province',
          'top1_province_ratio',
        ],
        properties: {
          age_le30: { type: 'number' },
          age_31_40: { type: 'number' },
          age_ge41: { type: 'number' },
          female_ratio: { type: 'number' },
          ios_ratio: { type: 'number' },
          top1_province: { type: 'string' },
          top1_province_ratio: { type: 'number' },
          top_tags: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 3. dda_get_product_fabe_and_ops（§2.4-3）
// ---------------------------------------------------------------------------
export const DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id'],
  properties: {
    product_id: { type: 'string' },
    skc_id: { type: ['string', 'null'] },
    include_reviews_sample: { type: 'boolean', default: false },
  },
  additionalProperties: false,
});

export const DDA_GET_PRODUCT_FABE_AND_OPS_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: [
    'product_id',
    'lifecycle_stage',
    'tag_price',
    'objective_attrs',
    'ops_snapshot',
    'source_gaps',
  ],
  properties: {
    product_id: { type: 'string' },
    skc_id: { type: ['string', 'null'] },
    product_name: { type: 'string' },
    product_season: { type: 'string' },
    batch_code: { type: 'string' },
    lifecycle_stage: {
      type: 'string',
      enum: ['pre_launch', 'icebreak', 'scale', 'clearance'],
    },
    tag_price: { type: 'number' },
    is_continuation: { type: 'boolean' },
    pattern_code: { type: ['string', 'null'] },
    objective_attrs: { type: 'object' },
    selling_points: { type: 'array', items: { type: 'string' } },
    review_stats: {
      type: 'object',
      properties: {
        days_since_launch: { type: 'integer' },
        valid_review_count: { type: 'integer' },
        valid_positive_count: { type: 'integer' },
        defect_return_rate: { type: ['number', 'null'] },
      },
    },
    ops_snapshot: {
      type: 'object',
      properties: {
        size_completeness_rate: { type: ['number', 'null'] },
        gross_margin_rate: { type: ['number', 'null'] },
        sell_through_rate: { type: ['number', 'null'] },
        avg_discount: { type: ['number', 'null'] },
        cost_multiplier: { type: ['number', 'null'] },
      },
    },
    source_gaps: { type: 'array', items: { type: 'string' } },
  },
});

// ---------------------------------------------------------------------------
// 4. dda_get_store_stock_snapshot（§2.4-4）
// ---------------------------------------------------------------------------
export const DDA_GET_STORE_STOCK_SNAPSHOT_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id'],
  properties: {
    product_id: { type: 'string' },
    shop_ids: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: false,
});

export const DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['product_id', 'snapshot_date', 'store_stocks'],
  properties: {
    product_id: { type: 'string' },
    snapshot_date: { type: 'string', format: 'date' },
    store_stocks: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'shop_id',
          'shop_name',
          'available_stock_qty',
          'in_stock_sizes',
          'total_sizes',
        ],
        properties: {
          shop_id: { type: 'string' },
          shop_name: { type: 'string' },
          available_stock_qty: { type: 'integer' },
          in_stock_sizes: { type: 'integer' },
          total_sizes: { type: 'integer' },
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 5. dka_lookup_benefit_vocab（§2.4-5）
// ---------------------------------------------------------------------------
export const DKA_LOOKUP_BENEFIT_VOCAB_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['pls_p2_role'],
  properties: {
    pls_p2_role: { type: 'string' },
    pls_l_focus: { type: 'string' },
    claim_a_pattern: { type: 'string' },
  },
  additionalProperties: false,
});

export const DKA_LOOKUP_BENEFIT_VOCAB_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['dka_version', 'entries'],
  properties: {
    dka_version: { type: 'string' },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'benefit_rule_id',
          'entry_id',
          'pls_p2_role',
          'translated_b_templates',
          'provenance_case',
        ],
        properties: {
          benefit_rule_id: { type: 'string' },
          entry_id: { type: 'string' },
          pls_p2_role: { type: 'string' },
          translated_b_templates: { type: 'array', items: { type: 'string' } },
          provenance_case: { type: 'string' },
        },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 6. doa_get_channel_fabe_order（§2.4-6）
// ---------------------------------------------------------------------------
export const DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['channel_code'],
  properties: {
    channel_code: {
      type: 'string',
      enum: [
        'douyin_short_video',
        'douyin_live',
        'tmall_jd_pdp',
        'private_domain_1v1',
        'offline_store',
      ],
    },
    pls_s2_friction: { type: 'number', minimum: 0, maximum: 100 },
  },
  additionalProperties: false,
});

export const DOA_GET_CHANNEL_FABE_ORDER_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['contract_id', 'schema_version', 'channel_code', 'slot_order', 'evidence_priority'],
  properties: {
    contract_id: { type: 'string' },
    schema_version: { type: 'string' },
    channel_code: { type: 'string' },
    slot_order: { type: 'array', items: { type: 'string' } },
    evidence_priority: { type: 'array', items: { type: 'string' } },
    high_friction_override_applied: { type: 'boolean' },
  },
});

// ---------------------------------------------------------------------------
// 7. doa_validate_shacl（§2.4-7）
// ---------------------------------------------------------------------------
export const DOA_VALIDATE_SHACL_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['shape_id', 'payload'],
  properties: {
    shape_id: {
      type: 'string',
      enum: ['AudiencePLS', 'ProductFABE', 'ContentWorkOrder'],
    },
    payload: { type: 'object' },
  },
  additionalProperties: false,
});

export const DOA_VALIDATE_SHACL_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['conforms', 'doa_contract_version', 'violations'],
  properties: {
    conforms: { type: 'boolean' },
    doa_contract_version: { type: 'string' },
    violations: {
      type: 'array',
      items: {
        type: 'object',
        required: ['path', 'message', 'severity'],
        properties: {
          path: { type: 'string' },
          message: { type: 'string' },
          severity: { type: 'string', enum: ['Violation', 'Warning'] },
        },
      },
    },
  },
});

const DDA_LIST_ASSETS_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'dda_list_assets' as const,
  description:
    '基于 DDA_CONTRACT_PATH 发现公开资产清单及 5 项增量资产就绪态，严禁返回 non_public_tables。',
  inputSchema: DDA_LIST_ASSETS_INPUT_SCHEMA,
  outputSchema: DDA_LIST_ASSETS_OUTPUT_SCHEMA,
});

const DDA_GET_AUDIENCE_PORTRAIT_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'dda_get_audience_portrait' as const,
  description:
    '只读读取店铺、渠道账号或达标商品的三平台标准人群画像与基础指标（当 entity_type="product" 时同步返回 distinct_buyer_uv）。',
  inputSchema: DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA,
  outputSchema: DDA_GET_AUDIENCE_PORTRAIT_OUTPUT_SCHEMA,
});

const DDA_GET_PRODUCT_FABE_AND_OPS_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'dda_get_product_fabe_and_ops' as const,
  description:
    '只读拉取商品客观属性 F、吊牌价、卖点（增量 #1）、脱敏评价汇总（增量 #2）及款级经营/齐码快照（增量 #3），并诚实暴露源头缺口（如 cost_multiplier: null）。',
  inputSchema: DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA,
  outputSchema: DDA_GET_PRODUCT_FABE_AND_OPS_OUTPUT_SCHEMA,
});

const DDA_GET_STORE_STOCK_SNAPSHOT_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'dda_get_store_stock_snapshot' as const,
  description:
    '读取门店 × 款可用库存分布与分店尺码齐码数（DDA 增量 #5），供 M4 与 M7 路径 B 调拨使用。',
  inputSchema: DDA_GET_STORE_STOCK_SNAPSHOT_INPUT_SCHEMA,
  outputSchema: DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA,
});

const DKA_LOOKUP_BENEFIT_VOCAB_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'dka_lookup_benefit_vocab' as const,
  description:
    '查询 DKA 热知识《人群 B 利益翻译词表》，返回带 entry_id 与 version 双锚点的结构化翻译模板。',
  inputSchema: DKA_LOOKUP_BENEFIT_VOCAB_INPUT_SCHEMA,
  outputSchema: DKA_LOOKUP_BENEFIT_VOCAB_OUTPUT_SCHEMA,
});

const DOA_GET_CHANNEL_FABE_ORDER_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'doa_get_channel_fabe_order' as const,
  description:
    '读取 DOA doa-channel-fabe-assembly-sequence 5 渠道声明式 YAML 契约，自动应用猫京详情页高摩擦（pls_s2_friction >= 60）证据前置规则。',
  inputSchema: DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA,
  outputSchema: DOA_GET_CHANNEL_FABE_ORDER_OUTPUT_SCHEMA,
});

const DOA_VALIDATE_SHACL_TOOL: UpstreamToolSchema = Object.freeze({
  name: 'doa_validate_shacl' as const,
  description: '调用 DOA SHACL 约束校验对象结构与必填关系，不承载任何 AO 专用权重或阈值。',
  inputSchema: DOA_VALIDATE_SHACL_INPUT_SCHEMA,
  outputSchema: DOA_VALIDATE_SHACL_OUTPUT_SCHEMA,
});

/** 7 工具清单（顺序即规格 §2.4 的 1–7），供 tools/list 与 CLI 子命令注册共用。 */
export const UPSTREAM_TOOL_SCHEMAS: readonly UpstreamToolSchema[] = Object.freeze([
  DDA_LIST_ASSETS_TOOL,
  DDA_GET_AUDIENCE_PORTRAIT_TOOL,
  DDA_GET_PRODUCT_FABE_AND_OPS_TOOL,
  DDA_GET_STORE_STOCK_SNAPSHOT_TOOL,
  DKA_LOOKUP_BENEFIT_VOCAB_TOOL,
  DOA_GET_CHANNEL_FABE_ORDER_TOOL,
  DOA_VALIDATE_SHACL_TOOL,
]);

/** 按工具名索引的同一批对象（身份不变，避免第二份 Schema 漂移）。 */
export const UPSTREAM_TOOL_SCHEMA_BY_NAME: Readonly<
  Record<UpstreamToolName, UpstreamToolSchema>
> = Object.freeze({
  dda_list_assets: DDA_LIST_ASSETS_TOOL,
  dda_get_audience_portrait: DDA_GET_AUDIENCE_PORTRAIT_TOOL,
  dda_get_product_fabe_and_ops: DDA_GET_PRODUCT_FABE_AND_OPS_TOOL,
  dda_get_store_stock_snapshot: DDA_GET_STORE_STOCK_SNAPSHOT_TOOL,
  dka_lookup_benefit_vocab: DKA_LOOKUP_BENEFIT_VOCAB_TOOL,
  doa_get_channel_fabe_order: DOA_GET_CHANNEL_FABE_ORDER_TOOL,
  doa_validate_shacl: DOA_VALIDATE_SHACL_TOOL,
});