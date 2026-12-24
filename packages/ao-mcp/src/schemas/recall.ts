/**
 * 老客召回试点（R2–R6.3）MCP 工具 JSON Schema 单一真源 + DOA 7 Shape 扩展。
 *
 * 硬锁约定：
 * - I1：严禁暴露 approve / confirm / keep / revoke / set_threshold；
 * - I6：宿主无关（不含任何 workbuddy / aurora 专属字段）；
 * - 全部纯 JSON Schema 对象（不引入 zod），深冻结。
 */
import { ALL_SHACL_SHAPE_IDS } from '../upstream/provider.js';
import { deepFreeze } from './upstream.js';
import type { JsonSchema } from './upstream.js';

export const RECALL_UPSTREAM_TOOL_NAMES = Object.freeze([
  'dda_get_member_snapshot_meta',
  'dda_search_stores',
  'dka_get_recall_rules',
] as const);

export type RecallUpstreamToolName = (typeof RECALL_UPSTREAM_TOOL_NAMES)[number];

export const RECALL_RUNTIME_TOOL_NAMES = Object.freeze([
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_anomaly_review',
  'ao_recall_issue_batch',
  'ao_recall_review_batch',
  'ao_recall_diagnosis_report',
] as const);

export type RecallRuntimeToolName = (typeof RECALL_RUNTIME_TOOL_NAMES)[number];

export interface RecallToolSchema<Name extends string = string> {
  readonly name: Name;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly outputSchema?: JsonSchema;
}

/** 召回模式下为 `doa_validate_shacl` 扩展 4 个新 Shape 的输入 Schema。 */
export const RECALL_DOA_VALIDATE_SHACL_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['shape_id', 'payload'],
  properties: {
    shape_id: {
      type: 'string',
      enum: [...ALL_SHACL_SHAPE_IDS],
    },
    payload: { type: 'object' },
  },
  additionalProperties: false,
});

// ---------------------------------------------------------------------------
// 上游只读 +2
// ---------------------------------------------------------------------------

export const DDA_GET_MEMBER_SNAPSHOT_META_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {
    snapshot_id: { type: 'string' },
    include_quality_detail: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const DDA_GET_MEMBER_SNAPSHOT_META_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: [
    'contract_id',
    'dda_contract_version',
    'declared_gaps',
    'read_only',
    'snapshot_id',
    'published',
    'quality_passed',
    'coverage_min_month',
    'coverage_max_month',
    'assets_present',
    'source',
  ],
  properties: {
    contract_id: { type: 'string' },
    dda_contract_version: { type: 'string' },
    declared_gaps: { type: 'array', items: { type: 'string' } },
    read_only: { type: 'boolean', const: true },
    snapshot_id: { type: 'string' },
    published: { type: 'boolean' },
    quality_passed: { type: 'boolean' },
    coverage_min_month: { type: 'string' },
    coverage_max_month: { type: 'string' },
    assets_present: { type: 'array', items: { type: 'string' } },
    source: { type: 'string', enum: ['real', 'synthetic'] },
    quality_detail: { type: 'object' },
    snapshot_basis_disclosure: { type: 'string' },
  },
});

export const DDA_SEARCH_STORES_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {
    snapshot_id: { type: 'string', minLength: 1 },
    keyword: { type: 'string', minLength: 1, maxLength: 80 },
    province: { type: 'string', minLength: 1, maxLength: 40 },
    city: { type: 'string', minLength: 1, maxLength: 40 },
    region: { type: 'string', minLength: 1, maxLength: 40 },
    store_codes: {
      type: 'array',
      items: { type: 'string', minLength: 1 },
      maxItems: 200,
    },
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
    offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
  },
  additionalProperties: false,
});

export const DDA_SEARCH_STORES_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: [
    'contract_id',
    'dda_contract_version',
    'read_only',
    'snapshot_id',
    'source',
    'geo_match_mode',
    'dim_shop_present',
    'geo_unmatched_store_count',
    'manual_review_required',
    'match_notice',
    'total_matched',
    'returned_count',
    'offset',
    'next_offset',
    'truncated',
    'stores',
  ],
  properties: {
    contract_id: { type: 'string' },
    dda_contract_version: { type: 'string' },
    read_only: { type: 'boolean', const: true },
    snapshot_id: { type: 'string' },
    source: { type: 'string', enum: ['real', 'synthetic'] },
    geo_match_mode: { type: 'string', enum: ['standard_geo', 'name_keyword_fallback'] },
    dim_shop_present: { type: 'boolean' },
    geo_unmatched_store_count: { type: 'integer', minimum: 0 },
    manual_review_required: { type: 'boolean' },
    match_notice: { type: 'string' },
    total_matched: { type: 'integer' },
    returned_count: { type: 'integer' },
    offset: { type: 'integer', minimum: 0 },
    next_offset: { type: ['integer', 'null'], minimum: 0 },
    truncated: { type: 'boolean' },
    snapshot_basis_disclosure: { type: 'string' },
    stores: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'store_code',
          'store_name',
          'province',
          'city',
          'city_tier',
          'region',
          'store_status',
          'business_status',
          'member_count',
        ],
        properties: {
          store_code: { type: 'string' },
          store_name: { type: 'string' },
          province: { type: ['string', 'null'] },
          city: { type: ['string', 'null'] },
          city_tier: { type: ['string', 'null'] },
          region: { type: ['string', 'null'] },
          store_status: { type: ['string', 'null'] },
          business_status: { type: ['string', 'null'] },
          member_count: { type: 'integer' },
        },
      },
    },
  },
});

export const DKA_GET_RECALL_RULES_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {
    topic: {
      type: 'string',
      enum: ['all', 'origin_matrix', 'dormant_pool', 'anomaly_governance', 'review_eval', 'acceptance_cases'],
      default: 'all',
    },
    include_card_excerpt: {
      type: 'boolean',
      default: false,
    },
    section_query: {
      type: 'string',
      minLength: 1,
      maxLength: 120,
    },
    max_chars: {
      type: 'integer',
      minimum: 200,
      maximum: 16000,
      default: 4000,
    },
  },
  additionalProperties: false,
});

export const DKA_GET_RECALL_RULES_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['dka_tag', 'source', 'anchors', 'rules'],
  properties: {
    dka_tag: { type: 'string' },
    source: { type: 'string', enum: ['real', 'synthetic'] },
    anchors: {
      type: 'array',
      items: {
        type: 'object',
        required: ['entry_id', 'version', 'title', 'file'],
        properties: {
          entry_id: { type: 'string' },
          version: { type: 'string' },
          title: { type: 'string' },
          file: { type: 'string' },
        },
      },
    },
    rules: { type: 'object' },
    card_excerpts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['entry_id', 'version', 'title', 'file', 'section_heading', 'content', 'truncated'],
        properties: {
          entry_id: { type: 'string' },
          version: { type: 'string' },
          title: { type: 'string' },
          file: { type: 'string' },
          section_heading: { type: 'string' },
          content: { type: 'string' },
          truncated: { type: 'boolean' },
        },
      },
    },
    excerpt_meta: {
      type: 'object',
      required: [
        'source',
        'topic',
        'query',
        'matched_section_count',
        'returned_section_count',
        'total_chars',
        'max_chars',
        'truncated',
      ],
      properties: {
        source: { type: 'string', enum: ['real', 'synthetic'] },
        topic: { type: 'string' },
        query: { type: ['string', 'null'] },
        matched_section_count: { type: 'integer' },
        returned_section_count: { type: 'integer' },
        total_chars: { type: 'integer' },
        max_chars: { type: 'integer' },
        truncated: { type: 'boolean' },
      },
    },
  },
});

// ---------------------------------------------------------------------------
// 运行态 +5
// ---------------------------------------------------------------------------

export const AO_RECALL_ORIGIN_MATRIX_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['snapshot_id', 'start_mode', 'analysis_months'],
  properties: {
    snapshot_id: { type: 'string' },
    start_mode: { type: 'string', enum: ['fixed', 'rolling'] },
    start_month: { type: 'string' },
    rolling_months: { type: 'integer', minimum: 1 },
    analysis_months: { type: 'array', items: { type: 'string' } },
    store_codes: { type: 'array', minItems: 1, items: { type: 'string' } },
    requested_metrics: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: false,
});

export const AO_RECALL_DORMANT_POOL_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['snapshot_id', 'stat_month'],
  properties: {
    snapshot_id: { type: 'string' },
    stat_month: { type: 'string' },
    store_codes: { type: 'array', minItems: 1, items: { type: 'string' } },
    exclude_unconfirmed_candidates: { type: 'boolean', default: false },
    requested_metrics: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: false,
});

export const AO_RECALL_ANOMALY_REVIEW_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['snapshot_id', 'stat_month'],
  properties: {
    action: { type: 'string', enum: ['list'], default: 'list' },
    snapshot_id: { type: 'string' },
    stat_month: { type: 'string' },
    store_codes: { type: 'array', minItems: 1, items: { type: 'string' } },
  },
  additionalProperties: false,
});

const UPSTREAM_REF_SCHEMA: JsonSchema = {
  type: 'object',
  required: ['taskCode', 'handoffSequence', 'briefVersion'],
  properties: {
    taskCode: { type: 'string' },
    handoffSequence: { type: 'integer', minimum: 1 },
    briefVersion: { type: 'integer', minimum: 1 },
    handoffId: { type: 'string' },
  },
  additionalProperties: false,
};

export const AO_RECALL_ISSUE_BATCH_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['action'],
  properties: {
    action: { type: 'string', enum: ['preview', 'issue', 'export'] },
    snapshot_id: { type: 'string' },
    stat_month: { type: 'string' },
    seed: {
      type: 'string',
      description: '随机分组种子（仅旧非 002 兼容入口或受控测试使用；002 日常模式由 AO 本机进程托管，禁止模型传入）。',
    },
    holdout_ratio: { type: 'number', minimum: 0.2, maximum: 0.99 },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        required: ['store_code', 'bucket', 'activity_tier'],
        properties: {
          store_code: { type: 'string' },
          bucket: { type: 'string', enum: ['B1', 'B2', 'B3', 'B4'] },
          activity_tier: { type: 'string', enum: ['high_freq_active', 'other_member', 'all'] },
        },
        additionalProperties: false,
      },
    },
    requested_metrics: { type: 'array', items: { type: 'string' } },
    ttl_seconds: { type: 'integer', minimum: 1 },
    run_id: {
      type: 'string',
      description: '预览生成的批次运行编号（用于同会话关联 preview / issue / export，本身不构成独立授权凭证）。',
    },
    gate_token: {
      type: 'string',
      description: '仅旧非 002 兼容入口使用；002 日常模式凭证仅由 AO 本机进程托管，严禁模型或用户传入 gate_token。',
    },
    batch_id: {
      type: 'string',
      description: '已签发的召回批次编号（用于受控导出与无票据本机终审导航链接 decision_nav_url）。',
    },
    upstream_ref: UPSTREAM_REF_SCHEMA,
    dka_entry_versions: { type: 'string' },
    skill_version: { type: 'string' },
    include_delivery_pack: { type: 'boolean', default: true },
  },
  additionalProperties: false,
});

export const AO_RECALL_REVIEW_BATCH_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['batch_id'],
  properties: {
    action: { type: 'string', enum: ['run', 'get'], default: 'run' },
    batch_id: { type: 'string' },
    review_snapshot_id: { type: 'string' },
    requested_metrics: { type: 'array', items: { type: 'string' } },
    include_delivery_pack: { type: 'boolean', default: false },
    upstream_ref: UPSTREAM_REF_SCHEMA,
  },
  additionalProperties: false,
});

export const AO_RECALL_DIAGNOSIS_REPORT_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['snapshot_id', 'stat_month'],
  properties: {
    snapshot_id: { type: 'string' },
    stat_month: { type: 'string' },
    start_mode: { type: 'string', enum: ['fixed', 'rolling'], default: 'fixed' },
    start_month: { type: 'string' },
    rolling_months: { type: 'integer', minimum: 1, maximum: 60 },
    store_codes: { type: 'array', minItems: 1, items: { type: 'string' } },
    requested_metrics: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: false,
});

export const RECALL_UPSTREAM_TOOL_SCHEMAS: readonly RecallToolSchema<RecallUpstreamToolName>[] = Object.freeze([
  Object.freeze({
    name: 'dda_get_member_snapshot_meta' as const,
    description:
      '只读获取 DDA 老客召回月度活跃与会员档案快照元数据、质量就绪态及 declared_gaps，严禁返回会员行数据或手机号。',
    inputSchema: DDA_GET_MEMBER_SNAPSHOT_META_INPUT_SCHEMA,
    outputSchema: DDA_GET_MEMBER_SNAPSHOT_META_OUTPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'dda_search_stores' as const,
    description:
      '只读检索 DDA 快照中的门店编码、名称及标准省市维度（有 dim_shop.parquet 时按 standard_geo 精确过滤；缺失时自动以 dim_member_profile 聚合降级检索并标注 name_keyword_fallback 与人工复核提示），严禁返回 member_key 或手机号，用于替代直接读取本地 Parquet/DuckDB。',
    inputSchema: DDA_SEARCH_STORES_INPUT_SCHEMA,
    outputSchema: DDA_SEARCH_STORES_OUTPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'dka_get_recall_rules' as const,
    description:
      '只读读取 DKA member-recall-2026.12.14 召回规则卡片（4 锚点版本、D4 边界 R=24/25、两档分层与动态样本量口径；支持 include_card_excerpt 与 section_query 只读检索口径定义与边界说明原文摘录）。',
    inputSchema: DKA_GET_RECALL_RULES_INPUT_SCHEMA,
    outputSchema: DKA_GET_RECALL_RULES_OUTPUT_SCHEMA,
  }),
]);

export const RECALL_RUNTIME_TOOL_SCHEMAS: readonly RecallToolSchema<RecallRuntimeToolName>[] = Object.freeze([
  Object.freeze({
    name: 'ao_recall_origin_matrix' as const,
    description:
      '计算 L1 老客来源全周期矩阵（仅返回聚合人数与占比，省略 JSON 中 count=0 列，零 member_key 泄出）。',
    inputSchema: AO_RECALL_ORIGIN_MATRIX_INPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'ao_recall_dormant_pool' as const,
    description:
      '计算 L2 沉睡存量池（B0–B4 含 R=24->B3/R>=25->B4）、两档分层汇总与流失临界预警聚合统计（零 member_key 泄出）。',
    inputSchema: AO_RECALL_DORMANT_POOL_INPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'ao_recall_anomaly_review' as const,
    description:
      '只读查看高频异常号候选聚合统计（仅保留 list 动作；一期固定保守默认不剔除，无 confirm/keep/revoke/set_threshold 动作）。',
    inputSchema: AO_RECALL_ANOMALY_REVIEW_INPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'ao_recall_issue_batch' as const,
    description:
      'L3 批次预览、生成 RC- 草稿工单与导出受控导出请求/交付包（严格移除 approve；审批仅限本机终审页）。002 日常模式凭证由 AO 本机进程托管，issue/export 严禁模型或用户传入 gate_token，issue 返回无票据本机终审导航链接 decision_nav_url；仅旧非 002 兼容入口保留 run_id + gate_token 与 decision_url 兼容。',
    inputSchema: AO_RECALL_ISSUE_BATCH_INPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'ao_recall_review_batch' as const,
    description:
      'L4 次月复盘与实验组/对照组增量评估：action="run"（默认）执行并锁定复盘快照，返回回流人数、双比例检验显著性与动态样本分级；action="get" 只读查看已锁定结果并按需补出交付包。',
    inputSchema: AO_RECALL_REVIEW_BATCH_INPUT_SCHEMA,
  }),
  Object.freeze({
    name: 'ao_recall_diagnosis_report' as const,
    description:
      'L1+L2 门店会员经营诊断报告生成（仅接收查询参数，内部确定性计算新老客来源、沉睡结构与临界预警，输出白话结论与仓库外自包含 HTML 经营报告及本机预览 URL，零 PII 泄出）。',
    inputSchema: AO_RECALL_DIAGNOSIS_REPORT_INPUT_SCHEMA,
  }),
]);
