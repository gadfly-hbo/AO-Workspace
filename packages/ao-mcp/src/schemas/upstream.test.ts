import { describe, expect, it } from 'vitest';
import {
  DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA,
  DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA,
  DDA_GET_STORE_STOCK_SNAPSHOT_INPUT_SCHEMA,
  DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA,
  DDA_LIST_ASSETS_INPUT_SCHEMA,
  DDA_LIST_ASSETS_OUTPUT_SCHEMA,
  DKA_LOOKUP_BENEFIT_VOCAB_INPUT_SCHEMA,
  DKA_LOOKUP_BENEFIT_VOCAB_OUTPUT_SCHEMA,
  DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA,
  DOA_GET_CHANNEL_FABE_ORDER_OUTPUT_SCHEMA,
  DOA_VALIDATE_SHACL_INPUT_SCHEMA,
  DOA_VALIDATE_SHACL_OUTPUT_SCHEMA,
  UPSTREAM_TOOL_NAMES,
  UPSTREAM_TOOL_SCHEMAS,
  UPSTREAM_TOOL_SCHEMA_BY_NAME,
} from './upstream.js';
import type { JsonSchema, UpstreamToolName } from './upstream.js';

/**
 * 期望值按 v2 规格书 §2.4（`docs/prd/ao-workbench-v2-agent-spec.md` 行 197–487）独立转写，
 * 不复用实现中的对象引用，避免「同一份错误被复制两次」的自证。
 */
interface ExpectedTool {
  readonly description: string;
  readonly inputSchema: unknown;
  readonly outputSchema: unknown;
}

const EXPECTED_TOOLS: Readonly<Record<UpstreamToolName, ExpectedTool>> = {
  dda_list_assets: {
    description:
      '基于 DDA_CONTRACT_PATH 发现公开资产清单及 5 项增量资产就绪态，严禁返回 non_public_tables。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
  dda_get_audience_portrait: {
    description:
      '只读读取店铺、渠道账号或达标商品的三平台标准人群画像与基础指标（当 entity_type="product" 时同步返回 distinct_buyer_uv）。',
    inputSchema: {
      type: 'object',
      required: ['entity_type', 'entity_id'],
      properties: {
        entity_type: { type: 'string', enum: ['shop', 'channel_account', 'product'] },
        entity_id: { type: 'string' },
        view_mode: { type: 'string', enum: ['seed', 'sensitive'], default: 'sensitive' },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  dda_get_product_fabe_and_ops: {
    description:
      '只读拉取商品客观属性 F、吊牌价、卖点（增量 #1）、脱敏评价汇总（增量 #2）及款级经营/齐码快照（增量 #3），并诚实暴露源头缺口（如 cost_multiplier: null）。',
    inputSchema: {
      type: 'object',
      required: ['product_id'],
      properties: {
        product_id: { type: 'string' },
        skc_id: { type: ['string', 'null'] },
        include_reviews_sample: { type: 'boolean', default: false },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  dda_get_store_stock_snapshot: {
    description:
      '读取门店 × 款可用库存分布与分店尺码齐码数（DDA 增量 #5），供 M4 与 M7 路径 B 调拨使用。',
    inputSchema: {
      type: 'object',
      required: ['product_id'],
      properties: {
        product_id: { type: 'string' },
        shop_ids: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  dka_lookup_benefit_vocab: {
    description:
      '查询 DKA 热知识《人群 B 利益翻译词表》，返回带 entry_id 与 version 双锚点的结构化翻译模板。',
    inputSchema: {
      type: 'object',
      required: ['pls_p2_role'],
      properties: {
        pls_p2_role: { type: 'string' },
        pls_l_focus: { type: 'string' },
        claim_a_pattern: { type: 'string' },
      },
      additionalProperties: false,
    },
    outputSchema: {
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
    },
  },
  doa_get_channel_fabe_order: {
    description:
      '读取 DOA doa-channel-fabe-assembly-sequence 5 渠道声明式 YAML 契约，自动应用猫京详情页高摩擦（pls_s2_friction >= 60）证据前置规则。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
  doa_validate_shacl: {
    description: '调用 DOA SHACL 约束校验对象结构与必填关系，不承载任何 AO 专用权重或阈值。',
    inputSchema: {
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
    },
    outputSchema: {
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
    },
  },
};

const TOOL_ORDER: readonly UpstreamToolName[] = [
  'dda_list_assets',
  'dda_get_audience_portrait',
  'dda_get_product_fabe_and_ops',
  'dda_get_store_stock_snapshot',
  'dka_lookup_benefit_vocab',
  'doa_get_channel_fabe_order',
  'doa_validate_shacl',
];

function assertDeepFrozen(value: unknown, path: string): void {
  if (value === null || typeof value !== 'object') return;
  expect(Object.isFrozen(value), `${path} 未冻结`).toBe(true);
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertDeepFrozen(item, `${path}[${index}]`));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    assertDeepFrozen(child, `${path}.${key}`);
  }
}

function prop(schema: JsonSchema, name: string): JsonSchema {
  const found = schema.properties?.[name];
  if (found === undefined) throw new Error(`Schema 缺少属性：${name}`);
  return found;
}

function requiredOf(schema: JsonSchema): readonly string[] {
  const required = schema.required;
  if (required === undefined) throw new Error('Schema 缺少 required');
  return required;
}

function itemsOf(schema: JsonSchema): JsonSchema {
  const items = schema.items;
  if (items === undefined) throw new Error('Schema 缺少 items');
  return items;
}

describe('上游 7 工具 Schema 单一真源（AO-P2-01 / spec §2.4）', () => {
  it('工具名与顺序逐项对齐规格', () => {
    expect(UPSTREAM_TOOL_NAMES).toEqual(TOOL_ORDER);
    expect(UPSTREAM_TOOL_SCHEMAS.map((tool) => tool.name)).toEqual(TOOL_ORDER);
    expect(UPSTREAM_TOOL_SCHEMAS).toHaveLength(7);
    expect(UPSTREAM_TOOL_NAMES).toHaveLength(7);
  });

  it('工具清单与按名索引指向同一批冻结对象', () => {
    for (const tool of UPSTREAM_TOOL_SCHEMAS) {
      expect(UPSTREAM_TOOL_SCHEMA_BY_NAME[tool.name]).toBe(tool);
    }
    assertDeepFrozen(UPSTREAM_TOOL_NAMES, 'UPSTREAM_TOOL_NAMES');
    assertDeepFrozen(UPSTREAM_TOOL_SCHEMAS, 'UPSTREAM_TOOL_SCHEMAS');
    assertDeepFrozen(UPSTREAM_TOOL_SCHEMA_BY_NAME, 'UPSTREAM_TOOL_SCHEMA_BY_NAME');
  });

  for (const name of TOOL_ORDER) {
    describe(name, () => {
      const expected = EXPECTED_TOOLS[name];

      it('description / inputSchema / outputSchema 与规格逐字一致', () => {
        const entry = UPSTREAM_TOOL_SCHEMA_BY_NAME[name];
        expect(entry.name).toBe(name);
        expect(entry.description).toBe(expected.description);
        expect(entry.inputSchema).toEqual(expected.inputSchema);
        expect(entry.outputSchema).toEqual(expected.outputSchema);
      });

      it('Schema 深冻结（含嵌套对象与数组）', () => {
        assertDeepFrozen(UPSTREAM_TOOL_SCHEMA_BY_NAME[name], name);
      });
    });
  }

  describe('关键钉值', () => {
    it('dda_list_assets：入参封闭，输出 required 与只读常量钉死', () => {
      expect(DDA_LIST_ASSETS_INPUT_SCHEMA.additionalProperties).toBe(false);
      expect(prop(DDA_LIST_ASSETS_INPUT_SCHEMA, 'domain').enum).toEqual([
        'product',
        'channel',
        'audience',
        'all',
      ]);
      expect(prop(DDA_LIST_ASSETS_INPUT_SCHEMA, 'include_incremental_status').default).toBe(true);
      expect(requiredOf(DDA_LIST_ASSETS_OUTPUT_SCHEMA)).toEqual([
        'contract_id',
        'version',
        'read_only',
        'assets',
        'incremental_gaps',
      ]);
      expect(prop(DDA_LIST_ASSETS_OUTPUT_SCHEMA, 'read_only').const).toBe(true);
      const assetItem = itemsOf(prop(DDA_LIST_ASSETS_OUTPUT_SCHEMA, 'assets'));
      expect(requiredOf(assetItem)).toEqual(['asset_id', 'table', 'domain', 'kind', 'status']);
      expect(prop(assetItem, 'status').enum).toEqual([
        'available',
        'incremental_pending',
        'source_gap',
      ]);
    });

    it('dda_get_audience_portrait：入参必填与实体枚举钉死', () => {
      expect(requiredOf(DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA)).toEqual([
        'entity_type',
        'entity_id',
      ]);
      expect(prop(DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA, 'entity_type').enum).toEqual([
        'shop',
        'channel_account',
        'product',
      ]);
      expect(prop(DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA, 'view_mode').default).toBe('sensitive');
      expect(DDA_GET_AUDIENCE_PORTRAIT_INPUT_SCHEMA.additionalProperties).toBe(false);
    });

    it('dda_get_product_fabe_and_ops：skc_id 允许 null，lifecycle 四档钉死', () => {
      expect(requiredOf(DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA)).toEqual(['product_id']);
      expect(prop(DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA, 'skc_id').type).toEqual([
        'string',
        'null',
      ]);
      expect(
        prop(DDA_GET_PRODUCT_FABE_AND_OPS_INPUT_SCHEMA, 'include_reviews_sample').default,
      ).toBe(false);
    });

    it('dda_get_store_stock_snapshot：snapshot_date 为 date 格式，库存项必填钉死', () => {
      expect(requiredOf(DDA_GET_STORE_STOCK_SNAPSHOT_INPUT_SCHEMA)).toEqual(['product_id']);
      expect(DDA_GET_STORE_STOCK_SNAPSHOT_INPUT_SCHEMA.additionalProperties).toBe(false);
      expect(requiredOf(DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA)).toEqual([
        'product_id',
        'snapshot_date',
        'store_stocks',
      ]);
      expect(prop(DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA, 'snapshot_date').format).toBe('date');
      const stockItem = itemsOf(prop(DDA_GET_STORE_STOCK_SNAPSHOT_OUTPUT_SCHEMA, 'store_stocks'));
      expect(requiredOf(stockItem)).toEqual([
        'shop_id',
        'shop_name',
        'available_stock_qty',
        'in_stock_sizes',
        'total_sizes',
      ]);
    });

    it('dka_lookup_benefit_vocab：pls_p2_role 必填，词条双锚点必填', () => {
      expect(requiredOf(DKA_LOOKUP_BENEFIT_VOCAB_INPUT_SCHEMA)).toEqual(['pls_p2_role']);
      expect(DKA_LOOKUP_BENEFIT_VOCAB_INPUT_SCHEMA.additionalProperties).toBe(false);
      expect(requiredOf(DKA_LOOKUP_BENEFIT_VOCAB_OUTPUT_SCHEMA)).toEqual([
        'dka_version',
        'entries',
      ]);
      const entryItem = itemsOf(prop(DKA_LOOKUP_BENEFIT_VOCAB_OUTPUT_SCHEMA, 'entries'));
      expect(requiredOf(entryItem)).toEqual([
        'benefit_rule_id',
        'entry_id',
        'pls_p2_role',
        'translated_b_templates',
        'provenance_case',
      ]);
    });

    it('doa_get_channel_fabe_order：5 渠道枚举与摩擦度范围钉死', () => {
      expect(requiredOf(DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA)).toEqual(['channel_code']);
      expect(prop(DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA, 'channel_code').enum).toEqual([
        'douyin_short_video',
        'douyin_live',
        'tmall_jd_pdp',
        'private_domain_1v1',
        'offline_store',
      ]);
      const friction = prop(DOA_GET_CHANNEL_FABE_ORDER_INPUT_SCHEMA, 'pls_s2_friction');
      expect(friction.minimum).toBe(0);
      expect(friction.maximum).toBe(100);
      expect(requiredOf(DOA_GET_CHANNEL_FABE_ORDER_OUTPUT_SCHEMA)).toEqual([
        'contract_id',
        'schema_version',
        'channel_code',
        'slot_order',
        'evidence_priority',
      ]);
    });

    it('doa_validate_shacl：形状枚举与 violations 严重度钉死', () => {
      expect(requiredOf(DOA_VALIDATE_SHACL_INPUT_SCHEMA)).toEqual(['shape_id', 'payload']);
      expect(prop(DOA_VALIDATE_SHACL_INPUT_SCHEMA, 'shape_id').enum).toEqual([
        'AudiencePLS',
        'ProductFABE',
        'ContentWorkOrder',
      ]);
      expect(DOA_VALIDATE_SHACL_INPUT_SCHEMA.additionalProperties).toBe(false);
      expect(requiredOf(DOA_VALIDATE_SHACL_OUTPUT_SCHEMA)).toEqual([
        'conforms',
        'doa_contract_version',
        'violations',
      ]);
      const violationItem = itemsOf(prop(DOA_VALIDATE_SHACL_OUTPUT_SCHEMA, 'violations'));
      expect(requiredOf(violationItem)).toEqual(['path', 'message', 'severity']);
      expect(prop(violationItem, 'severity').enum).toEqual(['Violation', 'Warning']);
    });
  });
});