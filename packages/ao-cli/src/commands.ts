/**
 * `ao` CLI 命令表：15 个工具 ↔ 子命令 / 旗标映射的**单一真源**（spec §7 / §16.3）。
 *
 * 设计约束：
 * - 每个工具恰好一条命令（`<group> <command>`），工具名与 `@ao/mcp` 的 15 工具单一真源一致；
 * - 每条命令的旗标逐项覆盖对应 `inputSchema` 的全部属性（`arg` 即 Schema 属性名），
 *   既不遗漏也不多余——覆盖率在建表时断言，不允许「静默少一个参数」；
 * - `requiredArgs` 直接取自 `inputSchema.required`（缺必填即 CLI 参数错误）；
 * - 用户可见旗标以冻结规格 §2.3「对等 CLI 命令」列的规范短名为准
 *   （如 `--pls-role` → `pls_p2_role`、`--view` → `view_mode`、`--q4-reason` → `q4_override_reason`），
 *   其余旗标由 Schema 属性名按 kebab-case 派生；
 * - 全表深冻结：运行期不可被改写。
 */
import {
  RECALL_RUNTIME_TOOL_SCHEMAS,
  RECALL_UPSTREAM_TOOL_SCHEMAS,
  RUNTIME_TOOL_SCHEMA_BY_NAME,
  UPSTREAM_TOOL_SCHEMA_BY_NAME,
} from '@ao/mcp';
import type {
  RecallRuntimeToolName,
  RecallUpstreamToolName,
  RuntimeToolName,
  UpstreamToolName,
} from '@ao/mcp';

export type CliServer = 'upstream' | 'runtime';

/** 旗标取值类型：字符串 / 数字 / 布尔（出现即 true）/ 逗号列表 / JSON 文件载荷。 */
export type CliFlagKind = 'string' | 'number' | 'boolean' | 'list' | 'json-file';

export interface CliFlagSpec {
  /** 用户可见旗标（含 `--`），取自 §2.3 规范短名或 Schema 属性名的 kebab-case。 */
  readonly flag: string;
  /** 对应 `inputSchema` 属性名。 */
  readonly arg: string;
  readonly kind: CliFlagKind;
}

export interface CliCommandSpec {
  readonly group: string;
  readonly command: string;
  readonly tool: string;
  readonly server: CliServer;
  /** 非 `--json` 模式下的运营白话摘要（克制、单行）。 */
  readonly summary: string;
  readonly flags: readonly CliFlagSpec[];
  /** 派生自 `inputSchema.required` 的必填参数（Schema 属性名）。 */
  readonly requiredArgs: readonly string[];
}

/** `inputSchema` 的结构视图（上游 / 运行态 Schema 均满足）。 */
export interface InputSchemaView {
  readonly required?: readonly string[];
  readonly properties?: Readonly<Record<string, unknown>>;
}

function stringFlag(flag: string, arg: string): CliFlagSpec {
  return { flag: `--${flag}`, arg, kind: 'string' };
}

function numberFlag(flag: string, arg: string): CliFlagSpec {
  return { flag: `--${flag}`, arg, kind: 'number' };
}

function booleanFlag(flag: string, arg: string): CliFlagSpec {
  return { flag: `--${flag}`, arg, kind: 'boolean' };
}

function listFlag(flag: string, arg: string): CliFlagSpec {
  return { flag: `--${flag}`, arg, kind: 'list' };
}

function jsonFileFlag(flag: string, arg: string): CliFlagSpec {
  return { flag: `--${flag}`, arg, kind: 'json-file' };
}

export interface CommandSeed<Tool extends string> {
  readonly group: string;
  readonly command: string;
  readonly tool: Tool;
  readonly summary: string;
  readonly flags: readonly CliFlagSpec[];
}

/**
 * 建表即断言：旗标与 Schema 属性一一对应、必填属性均有旗标、旗标不重复。
 * 任何遗漏都是编程错误，在此 Fail-Fast，而不是运行到某条命令才暴露。
 */
export function buildCommand(
  server: CliServer,
  seed: CommandSeed<string>,
  inputSchema: InputSchemaView,
): CliCommandSpec {
  const properties = Object.keys(inputSchema.properties ?? {});
  const flagArgs = seed.flags.map((flag) => flag.arg);
  if (new Set(flagArgs).size !== flagArgs.length) {
    throw new Error(`CLI 命令 ${seed.group} ${seed.command} 存在重复旗标参数`);
  }
  const missing = properties.filter((property) => !flagArgs.includes(property));
  if (missing.length > 0) {
    throw new Error(`CLI 命令 ${seed.group} ${seed.command} 缺少旗标：${missing.join(', ')}`);
  }
  const extraneous = flagArgs.filter((arg) => !properties.includes(arg));
  if (extraneous.length > 0) {
    throw new Error(`CLI 命令 ${seed.group} ${seed.command} 旗标指向不存在的属性：${extraneous.join(', ')}`);
  }
  const requiredArgs = Object.freeze([...(inputSchema.required ?? [])]);
  const requiredWithoutFlag = requiredArgs.filter((arg) => !flagArgs.includes(arg));
  if (requiredWithoutFlag.length > 0) {
    throw new Error(`CLI 命令 ${seed.group} ${seed.command} 必填属性缺少旗标：${requiredWithoutFlag.join(', ')}`);
  }
  return Object.freeze({
    group: seed.group,
    command: seed.command,
    tool: seed.tool,
    server,
    summary: seed.summary,
    flags: Object.freeze(seed.flags.map((flag) => Object.freeze({ ...flag }))),
    requiredArgs,
  });
}

type UpstreamCommandSeed = CommandSeed<UpstreamToolName>;
type RuntimeCommandSeed = CommandSeed<RuntimeToolName>;

const UPSTREAM_COMMAND_SEEDS: readonly UpstreamCommandSeed[] = [
  {
    group: 'dda',
    command: 'list-assets',
    tool: 'dda_list_assets',
    summary: '已读取上游公开数据资产清单。',
    flags: [
      stringFlag('domain', 'domain'),
      booleanFlag('include-incremental-status', 'include_incremental_status'),
    ],
  },
  {
    group: 'dda',
    command: 'portrait',
    tool: 'dda_get_audience_portrait',
    summary: '已读取人群画像（只读）。',
    flags: [
      stringFlag('entity-type', 'entity_type'),
      stringFlag('entity-id', 'entity_id'),
      stringFlag('view', 'view_mode'),
    ],
  },
  {
    group: 'dda',
    command: 'product',
    tool: 'dda_get_product_fabe_and_ops',
    summary: '已读取商品客观属性与经营快照。',
    flags: [
      stringFlag('product-id', 'product_id'),
      stringFlag('skc-id', 'skc_id'),
      booleanFlag('include-reviews-sample', 'include_reviews_sample'),
    ],
  },
  {
    group: 'dda',
    command: 'store-stock',
    tool: 'dda_get_store_stock_snapshot',
    summary: '已读取门店库存与齐码快照。',
    flags: [
      stringFlag('product-id', 'product_id'),
      listFlag('shop-ids', 'shop_ids'),
    ],
  },
  {
    group: 'dka',
    command: 'benefit-vocab',
    tool: 'dka_lookup_benefit_vocab',
    summary: '已查询人群利益翻译词表。',
    flags: [
      stringFlag('pls-role', 'pls_p2_role'),
      stringFlag('pls-l-focus', 'pls_l_focus'),
      stringFlag('claim-a', 'claim_a_pattern'),
    ],
  },
  {
    group: 'doa',
    command: 'fabe-order',
    tool: 'doa_get_channel_fabe_order',
    summary: '已读取渠道 FABE 槽位顺序。',
    flags: [
      stringFlag('channel', 'channel_code'),
      numberFlag('pls-s2-friction', 'pls_s2_friction'),
    ],
  },
  {
    group: 'doa',
    command: 'validate',
    tool: 'doa_validate_shacl',
    summary: '已完成本体对象校验。',
    flags: [
      stringFlag('shape', 'shape_id'),
      jsonFileFlag('payload-file', 'payload'),
    ],
  },
];

const RUNTIME_COMMAND_SEEDS: readonly RuntimeCommandSeed[] = [
  {
    group: 'm1',
    command: 'check-pls',
    tool: 'ao_check_audience_and_pls',
    summary: '已完成人群安检与 PLS 融合评估。',
    flags: [
      stringFlag('entity-type', 'entity_type'),
      stringFlag('entity-id', 'entity_id'),
      listFlag('compare-entity-ids', 'compare_entity_ids'),
      stringFlag('view', 'view_mode'),
      booleanFlag('persist', 'persist_snapshot'),
    ],
  },
  {
    group: 'm2',
    command: 'e0',
    tool: 'ao_draft_and_approve_e0',
    summary: '已处理商品 E0 草稿与审批。',
    flags: [
      stringFlag('action', 'action'),
      stringFlag('product-id', 'product_id'),
      stringFlag('skc-id', 'skc_id'),
      stringFlag('approval-id', 'approval_id'),
      jsonFileFlag('draft-payload-file', 'draft_payload'),
      stringFlag('reviewer-id', 'reviewer_id'),
      stringFlag('review-note', 'review_note'),
    ],
  },
  {
    group: 'm3',
    command: 'eval-map',
    tool: 'ao_eval_map_and_push',
    summary: '已完成货渠匹配评估。',
    flags: [
      stringFlag('direction', 'direction'),
      stringFlag('entity-type', 'entity_type'),
      stringFlag('entity-id', 'entity_id'),
      stringFlag('product-id', 'product_id'),
      numberFlag('proposed-discount', 'proposed_discount'),
      stringFlag('push-target', 'push_target'),
      stringFlag('q4-reason', 'q4_override_reason'),
      stringFlag('operator-id', 'operator_id'),
    ],
  },
  {
    group: 'm4',
    command: 'optimize',
    tool: 'ao_optimize_assortment',
    summary: '已完成波段货盘体检与排品推演。',
    flags: [
      stringFlag('entity-type', 'entity_type'),
      stringFlag('entity-id', 'entity_id'),
      stringFlag('scene', 'scene'),
      numberFlag('target-slots', 'target_slots_k'),
      listFlag('candidates', 'candidate_product_ids'),
      booleanFlag('auto-replace-risks', 'auto_replace_risks'),
      booleanFlag('persist-plan', 'persist_plan'),
    ],
  },
  {
    group: 'm5',
    command: 'issue-workorder',
    tool: 'ao_issue_content_workorder',
    summary: '已校验并签发内容工单。',
    flags: [
      stringFlag('product-id', 'product_id'),
      stringFlag('skc-id', 'skc_id'),
      stringFlag('entity-type', 'target_entity_type'),
      stringFlag('entity-id', 'target_entity_id'),
      stringFlag('channel', 'channel_code'),
      stringFlag('benefit-id', 'selected_benefit_id'),
      stringFlag('benefit-text', 'selected_benefit_text'),
      numberFlag('discount', 'prompt_discount'),
      stringFlag('issued-by', 'issued_by'),
    ],
  },
  {
    group: 'm6',
    command: 'review-e1',
    tool: 'ao_review_e1_and_export_proposal',
    summary: '已完成 E1 口碑复盘与提案处理。',
    flags: [
      stringFlag('product-id', 'product_id'),
      stringFlag('action', 'action'),
      listFlag('adopted-terms', 'adopted_benefit_terms'),
      stringFlag('approved-by', 'approved_by'),
    ],
  },
  {
    group: 'm7',
    command: 'predict-alloc',
    tool: 'ao_predict_channel_allocation',
    summary: '已完成新品分货预测。',
    flags: [
      listFlag('product-ids', 'product_ids'),
      listFlag('candidate-entities', 'candidate_entity_ids'),
      booleanFlag('persist-ledger', 'persist_ledger'),
    ],
  },
  {
    group: 'm7',
    command: 'audit-transfer',
    tool: 'ao_audit_channel_transfer_and_eval',
    summary: '已完成在售货渠审计与偏差评估。',
    flags: [
      stringFlag('product-id', 'product_id'),
      stringFlag('action', 'action'),
      stringFlag('ledger-id', 'ledger_id'),
      stringFlag('decision-note', 'decision_note'),
      stringFlag('decided-by', 'decided_by'),
    ],
  },
];

const RECALL_UPSTREAM_SCHEMA_BY_NAME = Object.fromEntries(
  RECALL_UPSTREAM_TOOL_SCHEMAS.map((s) => [s.name, s]),
);
const RECALL_RUNTIME_SCHEMA_BY_NAME = Object.fromEntries(
  RECALL_RUNTIME_TOOL_SCHEMAS.map((s) => [s.name, s]),
);

const RECALL_UPSTREAM_COMMAND_SEEDS: readonly CommandSeed<RecallUpstreamToolName>[] = [
  {
    group: 'dda',
    command: 'member-meta',
    tool: 'dda_get_member_snapshot_meta',
    summary: '已读取老客召回快照元数据与能力缺口声明。',
    flags: [
      stringFlag('snapshot-id', 'snapshot_id'),
      booleanFlag('include-quality-detail', 'include_quality_detail'),
    ],
  },
  {
    group: 'dda',
    command: 'search-stores',
    tool: 'dda_search_stores',
    summary: '已只读检索 DDA 快照门店维度清单。',
    flags: [
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('keyword', 'keyword'),
      stringFlag('province', 'province'),
      stringFlag('city', 'city'),
      stringFlag('region', 'region'),
      listFlag('store-codes', 'store_codes'),
      numberFlag('limit', 'limit'),
    ],
  },
  {
    group: 'dka',
    command: 'recall-rules',
    tool: 'dka_get_recall_rules',
    summary: '已读取 DKA 老客召回规则卡片。',
    flags: [
      stringFlag('topic', 'topic'),
      booleanFlag('include-card-excerpt', 'include_card_excerpt'),
      stringFlag('section-query', 'section_query'),
      numberFlag('max-chars', 'max_chars'),
    ],
  },
];

const RECALL_RUNTIME_COMMAND_SEEDS: readonly CommandSeed<RecallRuntimeToolName>[] = [
  {
    group: 'recall',
    command: 'origin',
    tool: 'ao_recall_origin_matrix',
    summary: '已完成老客来源全周期矩阵统计。',
    flags: [
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('start-mode', 'start_mode'),
      stringFlag('start-month', 'start_month'),
      numberFlag('rolling-months', 'rolling_months'),
      listFlag('analysis-months', 'analysis_months'),
      listFlag('store-codes', 'store_codes'),
      listFlag('requested-metrics', 'requested_metrics'),
    ],
  },
  {
    group: 'recall',
    command: 'pool',
    tool: 'ao_recall_dormant_pool',
    summary: '已完成沉睡存量池与两档分层统计。',
    flags: [
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('stat-month', 'stat_month'),
      listFlag('store-codes', 'store_codes'),
      booleanFlag('exclude-unconfirmed-candidates', 'exclude_unconfirmed_candidates'),
      listFlag('requested-metrics', 'requested_metrics'),
    ],
  },
  {
    group: 'recall',
    command: 'anomaly',
    tool: 'ao_recall_anomaly_review',
    summary: '已查看高频异常候选号聚合统计。',
    flags: [
      stringFlag('action', 'action'),
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('stat-month', 'stat_month'),
      listFlag('store-codes', 'store_codes'),
    ],
  },
  {
    group: 'recall',
    command: 'batch',
    tool: 'ao_recall_issue_batch',
    summary: '已完成召回批次预览 / 签发草稿 / 受控导出处理。',
    flags: [
      stringFlag('action', 'action'),
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('stat-month', 'stat_month'),
      stringFlag('seed', 'seed'),
      numberFlag('holdout-ratio', 'holdout_ratio'),
      jsonFileFlag('segments-file', 'segments'),
      listFlag('requested-metrics', 'requested_metrics'),
      numberFlag('ttl-seconds', 'ttl_seconds'),
      stringFlag('run-id', 'run_id'),
      stringFlag('gate-token', 'gate_token'),
      stringFlag('batch-id', 'batch_id'),
      jsonFileFlag('upstream-ref-file', 'upstream_ref'),
      stringFlag('dka-entry-versions', 'dka_entry_versions'),
      stringFlag('skill-version', 'skill_version'),
      booleanFlag('include-delivery-pack', 'include_delivery_pack'),
    ],
  },
  {
    group: 'recall',
    command: 'review',
    tool: 'ao_recall_review_batch',
    summary: '已完成老客召回次月复盘与增量评估。',
    flags: [
      stringFlag('action', 'action'),
      stringFlag('batch-id', 'batch_id'),
      stringFlag('review-snapshot-id', 'review_snapshot_id'),
      listFlag('requested-metrics', 'requested_metrics'),
      booleanFlag('include-delivery-pack', 'include_delivery_pack'),
      jsonFileFlag('upstream-ref-file', 'upstream_ref'),
    ],
  },
  {
    group: 'recall',
    command: 'report',
    tool: 'ao_recall_diagnosis_report',
    summary: '已生成老客召回门店经营诊断 HTML 报告与白话结论。',
    flags: [
      stringFlag('snapshot-id', 'snapshot_id'),
      stringFlag('stat-month', 'stat_month'),
      stringFlag('start-mode', 'start_mode'),
      stringFlag('start-month', 'start_month'),
      numberFlag('rolling-months', 'rolling_months'),
      listFlag('store-codes', 'store_codes'),
      stringFlag('scope-label', 'scope_label'),
      numberFlag('unmatched-geo-store-count', 'unmatched_geo_store_count'),
      listFlag('requested-metrics', 'requested_metrics'),
    ],
  },
];

/** 15 条命令的单一真源：上游 7 + 运行态 8，顺序与规格 §2.3 矩阵一致。 */
export const CLI_COMMANDS: readonly CliCommandSpec[] = Object.freeze([
  ...UPSTREAM_COMMAND_SEEDS.map((seed) =>
    buildCommand('upstream', seed, UPSTREAM_TOOL_SCHEMA_BY_NAME[seed.tool].inputSchema),
  ),
  ...RUNTIME_COMMAND_SEEDS.map((seed) =>
    buildCommand('runtime', seed, RUNTIME_TOOL_SCHEMA_BY_NAME[seed.tool].inputSchema),
  ),
]);

/** 9 条召回试点 CLI 命令（上游 +3 / 运行态 +6，无审批动作）。 */
export const RECALL_CLI_COMMANDS: readonly CliCommandSpec[] = Object.freeze([
  ...RECALL_UPSTREAM_COMMAND_SEEDS.map((seed) =>
    buildCommand('upstream', seed, RECALL_UPSTREAM_SCHEMA_BY_NAME[seed.tool]!.inputSchema),
  ),
  ...RECALL_RUNTIME_COMMAND_SEEDS.map((seed) =>
    buildCommand('runtime', seed, RECALL_RUNTIME_SCHEMA_BY_NAME[seed.tool]!.inputSchema),
  ),
]);

/** 全量 24 条 CLI 命令（15 基础 + 9 召回试点）。 */
export const ALL_CLI_COMMANDS: readonly CliCommandSpec[] = Object.freeze([
  ...CLI_COMMANDS,
  ...RECALL_CLI_COMMANDS,
]);

/** 按 `<group> <command>` 查命令；未命中返回 `undefined`（由 CLI 层报参数错误）。 */
export function findCliCommand(group: string, command: string): CliCommandSpec | undefined {
  return ALL_CLI_COMMANDS.find((spec) => spec.group === group && spec.command === command);
}