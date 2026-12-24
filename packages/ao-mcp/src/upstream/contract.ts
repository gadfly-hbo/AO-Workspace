/**
 * DDA 契约加载与本地校验（Fail-Closed，绝不降级返回）。
 *
 * 校验规则逐条对齐 Python 消费方检查 `src/ao_workspace/data_contract.py`
 * `verify_consumer_contract`，消费方要求取自 `contracts/dda-consumption-v1.json`
 * （`contract_id` / `supported_major=1` / `read_only` / 5 项必需资产）。
 * 契约路径由 `DDA_CONTRACT_PATH` 或显式参数注入；源码不含任何本机路径。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deepFreeze } from '../schemas/upstream.js';
import { UpstreamReadonlyError, isNonPublicTable } from './security.js';
import type { AssetStatus, DdaAssetSummary, DdaContractSummary } from './provider.js';

/** 唯一允许注入 DDA 契约文件路径的环境变量（spec §8）。 */
export const DDA_CONTRACT_PATH_ENV = 'DDA_CONTRACT_PATH';

/**
 * AO 消费方最低要求（`contracts/dda-consumption-v1.json` 的 TS 单一真源；
 * 契约文件本身是消费方声明，不在运行期再次读取仓库内文件）。
 */
export const DDA_CONSUMER_CONTRACT = Object.freeze({
  contract_id: 'domain-data-contract',
  supported_major: 1,
  required_access_read_only: true as const,
  required_assets: Object.freeze([
    'product_style',
    'product_attr_snapshot',
    'channel_account',
    'portrait_context',
    'audience_portrait_fact',
  ] as const),
});

/** DDA 发布的契约文件形态（只声明 AO 读取的字段）。 */
export interface DdaContractAsset {
  readonly asset_id: string;
  readonly table: string;
  readonly domain: string;
  readonly kind: string;
  readonly status?: string;
}

export interface DdaContractFile {
  readonly contract_id: string;
  readonly version: string;
  readonly status: string;
  readonly access: { readonly read_only: boolean };
  readonly assets: readonly DdaContractAsset[];
  readonly non_public_tables: readonly string[];
  readonly declared_gaps?: readonly string[];
  readonly synthetic?: true;
}

/** 契约读取只需要 `readFileSync`；测试注入替换，避免触碰真实文件系统。 */
export interface DdaContractFs {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

export interface DdaContractLoaderDeps {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fs?: DdaContractFs;
}

const DEFAULT_DDA_CONTRACT_FS: DdaContractFs = Object.freeze({
  readFileSync: (path: string, encoding: 'utf8'): string => readFileSync(path, encoding),
});

/**
 * 合成 DDA 契约样本（synthetic，不含任何真实业务数据）。
 *
 * - 公共资产 18 项：商品 5 / 渠道 4 / 人群 9，含 AO 必需的 5 个 `asset_id`；
 * - 5 项增量资产为 `incremental_pending` / `source_gap`，对应「5 项增量资产就绪态」；
 * - 10 张 `ods_*` / `meta_*` 表仅列入 `non_public_tables`，与公共表零交集、永不外泄。
 */
export const SYNTHETIC_DDA_CONTRACT: DdaContractFile = deepFreeze({
  contract_id: 'domain-data-contract',
  version: '1.0.1',
  status: 'active',
  access: { read_only: true },
  assets: [
    // 商品域 5 项
    {
      asset_id: 'product_style',
      table: 'dim_product_style',
      domain: 'product',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'product_attr_snapshot',
      table: 'dwd_product_attr_snapshot',
      domain: 'product',
      kind: 'snapshot',
      status: 'available',
    },
    {
      asset_id: 'product_fabe_knowledge',
      table: 'dwd_product_fabe_knowledge',
      domain: 'product',
      kind: 'detail',
      status: 'incremental_pending',
    },
    {
      asset_id: 'product_review_summary',
      table: 'dwd_product_review_summary',
      domain: 'product',
      kind: 'detail',
      status: 'incremental_pending',
    },
    {
      asset_id: 'product_ops_snapshot',
      table: 'dws_product_ops_snapshot',
      domain: 'product',
      kind: 'aggregate',
      status: 'available',
    },
    // 渠道域 4 项
    {
      asset_id: 'channel_account',
      table: 'dim_channel_account',
      domain: 'channel',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'channel_shop_link',
      table: 'dwd_channel_shop_link',
      domain: 'channel',
      kind: 'detail',
      status: 'available',
    },
    {
      asset_id: 'channel_calendar',
      table: 'dim_channel_calendar',
      domain: 'channel',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'channel_promo_snapshot',
      table: 'dws_channel_promo_snapshot',
      domain: 'channel',
      kind: 'aggregate',
      status: 'source_gap',
    },
    // 人群域 9 项
    {
      asset_id: 'portrait_context',
      table: 'dim_portrait_context',
      domain: 'audience',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'audience_portrait_fact',
      table: 'fact_audience_portrait',
      domain: 'audience',
      kind: 'fact',
      status: 'available',
    },
    {
      asset_id: 'audience_portrait_tag',
      table: 'dwd_audience_portrait_tag',
      domain: 'audience',
      kind: 'detail',
      status: 'available',
    },
    {
      asset_id: 'audience_crowd_definition',
      table: 'dim_audience_crowd_definition',
      domain: 'audience',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'audience_crowd_membership',
      table: 'fact_audience_crowd_membership',
      domain: 'audience',
      kind: 'fact',
      status: 'available',
    },
    {
      asset_id: 'audience_platform_coverage',
      table: 'dwd_audience_platform_coverage',
      domain: 'audience',
      kind: 'detail',
      status: 'incremental_pending',
    },
    {
      asset_id: 'audience_trade_preference',
      table: 'dwd_audience_trade_preference',
      domain: 'audience',
      kind: 'detail',
      status: 'available',
    },
    {
      asset_id: 'audience_price_band',
      table: 'dim_audience_price_band',
      domain: 'audience',
      kind: 'dimension',
      status: 'available',
    },
    {
      asset_id: 'audience_store_radius',
      table: 'fact_audience_store_radius',
      domain: 'audience',
      kind: 'fact',
      status: 'source_gap',
    },
  ],
  non_public_tables: [
    'ods_product_style_raw',
    'ods_product_attr_raw',
    'ods_channel_account_raw',
    'ods_audience_portrait_raw',
    'ods_audience_crowd_raw',
    'ods_channel_promo_raw',
    'meta_ingest_batch',
    'meta_ingest_source_registry',
    'meta_lineage_edge',
    'meta_quality_check_result',
  ],
  synthetic: true,
});

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAssetStatus(value: unknown): value is AssetStatus {
  return value === 'available' || value === 'incremental_pending' || value === 'source_gap';
}

function shapeError(message: string): UpstreamReadonlyError {
  return new UpstreamReadonlyError('DDA_CONTRACT_SHAPE_INVALID', `DDA 契约结构无效：${message}`);
}

interface ParsedContractVersion {
  readonly version: string;
  readonly major: number;
}

function parseContractVersion(version: unknown): ParsedContractVersion {
  if (typeof version !== 'string') {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_VERSION_INVALID',
      `DDA 契约版本格式无效：${JSON.stringify(version)}；应为形如 1.0.0 的语义化版本`,
    );
  }
  const majorSegment = version.split('.', 1)[0];
  if (majorSegment === undefined || !/^\d+$/.test(majorSegment)) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_VERSION_INVALID',
      `DDA 契约版本格式无效：${JSON.stringify(version)}；应为形如 1.0.0 的语义化版本`,
    );
  }
  return Object.freeze({ version, major: Number.parseInt(majorSegment, 10) });
}

function collectAssetRecords(assetsRaw: readonly unknown[]): readonly JsonObject[] {
  const records: JsonObject[] = [];
  assetsRaw.forEach((item, index) => {
    if (!isJsonObject(item)) {
      throw new UpstreamReadonlyError(
        'DDA_CONTRACT_ASSET_SHAPE_INVALID',
        `DDA 契约资产清单第 ${index + 1} 项不是对象`,
      );
    }
    records.push(item);
  });
  return records;
}

function collectAssetIds(records: readonly JsonObject[]): ReadonlySet<string> {
  const seen = new Set<string>();
  for (const record of records) {
    const assetId = record['asset_id'];
    if (typeof assetId !== 'string' || assetId.trim() === '') {
      throw new UpstreamReadonlyError(
        'DDA_CONTRACT_ASSET_ID_INVALID',
        `asset_id 缺失或非法：${JSON.stringify(assetId)}`,
      );
    }
    if (seen.has(assetId)) {
      throw new UpstreamReadonlyError(
        'DDA_CONTRACT_ASSET_ID_INVALID',
        `asset_id 重复：${assetId}`,
      );
    }
    seen.add(assetId);
  }
  return seen;
}

function collectTables(records: readonly JsonObject[]): readonly string[] {
  const tables: string[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    const table = record['table'];
    if (typeof table !== 'string' || table.trim() === '') {
      throw new UpstreamReadonlyError(
        'DDA_CONTRACT_TABLE_INVALID',
        `资产表名缺失或非法：${JSON.stringify(table)}`,
      );
    }
    if (seen.has(table)) {
      throw new UpstreamReadonlyError('DDA_CONTRACT_TABLE_INVALID', `资产表名重复：${table}`);
    }
    seen.add(table);
    tables.push(table);
  }
  return tables;
}

function collectNonPublicTables(raw: unknown): readonly string[] {
  if (raw === undefined) return Object.freeze([]);
  if (!Array.isArray(raw)) {
    throw shapeError('non_public_tables 必须是字符串数组');
  }
  const tables: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw shapeError('non_public_tables 必须是字符串数组');
    }
    tables.push(item);
  }
  return Object.freeze(tables);
}

function collectDeclaredGaps(raw: unknown): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw shapeError('declared_gaps 必须是字符串数组');
  }
  const gaps: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim() === '') {
      throw shapeError('declared_gaps 必须是字符串数组');
    }
    gaps.push(item);
  }
  return Object.freeze(gaps);
}

function buildAssetSummary(record: JsonObject): DdaAssetSummary {
  const assetId = record['asset_id'];
  const table = record['table'];
  const domain = record['domain'];
  const kind = record['kind'];
  // 真实 DDA 1.1.0 仅在根层声明 status="active"，逐资产项省略 status 时按 available 归一。
  const rawStatus = record['status'];
  const status = rawStatus === undefined ? 'available' : rawStatus;
  if (
    typeof assetId !== 'string' ||
    typeof table !== 'string' ||
    typeof domain !== 'string' ||
    typeof kind !== 'string'
  ) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_ASSET_SHAPE_INVALID',
      `资产 ${JSON.stringify(assetId)} 的 domain / kind 缺失或非法`,
    );
  }
  if (!isAssetStatus(status)) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_ASSET_STATUS_INVALID',
      `资产 ${assetId} 的 status 非法：${JSON.stringify(rawStatus)}；允许值 available / incremental_pending / source_gap`,
    );
  }
  return Object.freeze({ asset_id: assetId, table, domain, kind, status });
}

/**
 * 本地校验 DDA 契约；任一规则不满足即抛带 `code` 的 `UpstreamReadonlyError`。
 * 顺序对齐 Python 消费方检查：ID → 版本 → 状态 → 只读 → 资产清单 → 资产 ID →
 * 表名 → 必需资产 → ODS/元数据表 → 与非公开表交集。
 */
const MONTHLY_MIGRATIONS: Readonly<Record<string, string>> = {
  '1.1.0': '007', '1.2.0': '008', '1.2.1': '009', '1.2.2': '009', '1.2.3': '010',
  '1.3.0': '011', '1.3.1': '011',
};

// 订单语义为扁平字符串映射。与 Python 一样按键排序后取紧凑 UTF-8 JSON 摘要。
const ORDER_SEMANTICS: Readonly<Record<string, string>> = {
  '1.3.0': '72887f4b50b0362daf1fb7544c05dd1bd195ab0c04d99e71ca26c2bcbe6124ec',
  '1.3.1': '6e48dc871a04d1ff1b1933330b79526538aa37a565c66cfe36f00f0d5fe31073',
};

export const MONTHLY_UNSUPPORTED = Object.freeze(['transaction_amount', 'refund', 'coupon_redemption']);

function verifyMemberScope(raw: JsonObject, version: string, records: readonly JsonObject[], gaps?: readonly string[]): void {
  const member = raw['member_semantics'];
  if (!member && !records.some((item) => item['asset_id'] === 'fact_member_monthly_active' ||
      item['asset_id'] === 'dim_member_profile') && !version.startsWith('1.3.') && !version.startsWith('1.2.')) return;
  const orderVersion = Object.hasOwn(ORDER_SEMANTICS, version);
  const expected = orderVersion ? ['coupon_redemption', 'inventory_availability'] : MONTHLY_UNSUPPORTED;
  if (!gaps || gaps.length !== expected.length || !expected.every((item) => gaps.includes(item))) {
    throw shapeError('会员契约的原始缺口与版本不匹配');
  }
  const required = ['fact_member_monthly_active', 'dim_member_profile'];
  if (orderVersion) {
    required.push('fact_member_order_line');
    const order = raw['member_order_semantics'];
    if (!isJsonObject(order) || !['amount_rule', 'refund_rule'].every((key) =>
      typeof order[key] === 'string' && order[key].trim()) ||
      (version === '1.3.1' && (order['snapshot_kind'] !== 'member_order_fact' ||
        order['coverage_snapshot_id'] !== 'SNAP-202611-003'))) {
      throw shapeError('会员订单事实范围或快照不匹配');
    }
    const canonical = JSON.stringify(order, Object.keys(order).sort());
    if (createHash('sha256').update(canonical).digest('hex') !== ORDER_SEMANTICS[version]) {
      throw shapeError('订单事实口径或适用范围变更，须重新核验');
    }
  }
  if (!required.every((id) => records.some((item) => item['asset_id'] === id &&
      item['table'] === id && (item['status'] === undefined || item['status'] === 'available')))) {
    throw shapeError('会员资产缺失、不可用或表名不符');
  }
  // 旧通用合成样本没有包身份，不能用作实际月度选择。
  if (version === '1.1.0' && member === undefined && raw['synthetic'] === true) return;
  const id = ['1.1.0', '1.2.0', '1.2.1'].includes(version) ? 'SNAP-202611-001' : 'SNAP-202611-002';
  if (id === 'SNAP-202611-002' && !records.some((a) => a['asset_id'] === 'shop' &&
      a['table'] === 'dim_shop' && (a['status'] === undefined || a['status'] === 'available'))) {
    throw shapeError('002 缺少可用的门店维度');
  }
  if (!Object.hasOwn(MONTHLY_MIGRATIONS, version) || raw['schema_migration'] !== MONTHLY_MIGRATIONS[version] ||
      !isJsonObject(member) || member['coverage_snapshot_id'] !== id) {
    throw shapeError('月度契约、迁移与快照组合不在已核范围');
  }
}

export function validateDdaContract(raw: unknown): DdaContractSummary {
  if (!isJsonObject(raw)) {
    throw shapeError('契约必须是 JSON 对象');
  }
  if (raw['contract_id'] !== DDA_CONSUMER_CONTRACT.contract_id) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_ID_MISMATCH',
      `契约 ID 不兼容：期望 ${DDA_CONSUMER_CONTRACT.contract_id}，实际 ${JSON.stringify(raw['contract_id'])}`,
    );
  }
  const parsedVersion = parseContractVersion(raw['version']);
  if (parsedVersion.major !== DDA_CONSUMER_CONTRACT.supported_major) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_MAJOR_UNSUPPORTED',
      `AO 支持主版本 ${DDA_CONSUMER_CONTRACT.supported_major}，实际为 ${parsedVersion.major}`,
    );
  }
  if (raw['status'] !== 'active') {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_NOT_ACTIVE',
      `契约不是 active 状态：${JSON.stringify(raw['status'])}`,
    );
  }
  const access = raw['access'];
  if (
    !isJsonObject(access) ||
    access['read_only'] !== DDA_CONSUMER_CONTRACT.required_access_read_only
  ) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_NOT_READ_ONLY',
      'AO 只接受只读数据契约（access.read_only 必须为 true）',
    );
  }
  const assetsRaw = raw['assets'];
  if (!Array.isArray(assetsRaw) || assetsRaw.length === 0) {
    throw new UpstreamReadonlyError('DDA_CONTRACT_ASSETS_MISSING', '契约缺少资产清单');
  }
  const records = collectAssetRecords(assetsRaw);
  const assetIds = collectAssetIds(records);
  const tables = collectTables(records);

  const missing = DDA_CONSUMER_CONTRACT.required_assets
    .filter((required) => !assetIds.has(required))
    .sort();
  if (missing.length > 0) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_REQUIRED_ASSET_MISSING',
      `缺少 AO 必需资产：${missing.join(', ')}`,
    );
  }

  const nonPublicTable = tables.find((table) => isNonPublicTable(table));
  if (nonPublicTable !== undefined) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_PUBLIC_TABLE_DENIED',
      `AO 不消费 ODS 或接入元数据表：${nonPublicTable}`,
    );
  }

  const nonPublic = collectNonPublicTables(raw['non_public_tables']);
  const nonPublicSet = new Set(nonPublic);
  const overlap = tables.filter((table) => nonPublicSet.has(table));
  if (overlap.length > 0) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_TABLE_OVERLAP',
      `公共资产与非公开表存在交集：${overlap.join(', ')}`,
    );
  }

  const declaredGaps = collectDeclaredGaps(raw['declared_gaps']);
  const assets = Object.freeze(records.map((record) => buildAssetSummary(record)));
  verifyMemberScope(raw, parsedVersion.version, records, declaredGaps);
  const incrementalGaps = Object.freeze(
    assets.filter((asset) => asset.status !== 'available').map((asset) => asset.asset_id),
  );
  const summary: DdaContractSummary = Object.freeze({
    contract_id: DDA_CONSUMER_CONTRACT.contract_id,
    version: parsedVersion.version,
    read_only: true as const,
    assets,
    incremental_gaps: incrementalGaps,
    non_public_tables: nonPublic,
    ...(declaredGaps === undefined ? {} : { declared_gaps: declaredGaps }),
  });
  return summary;
}

/** 解析契约 JSON 文本并校验；无效 JSON 与语义不符分别 Fail-Closed。 */
export function parseDdaContract(text: string): DdaContractSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_JSON_INVALID',
      'DDA 契约文件不是合法 JSON；AO 拒绝降级处理，请检查契约文件内容',
      { cause: error },
    );
  }
  return validateDdaContract(parsed);
}

/** 读取指定路径的契约文件并校验；读取失败即 Fail-Closed。 */
export function loadDdaContractFromPath(
  path: string,
  deps: Pick<DdaContractLoaderDeps, 'fs'> = {},
): DdaContractSummary {
  const fs = deps.fs ?? DEFAULT_DDA_CONTRACT_FS;
  let text: string;
  try {
    text = fs.readFileSync(path, 'utf8');
  } catch (error) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_FILE_UNREADABLE',
      `无法读取 DDA 契约文件：${path}；路径必须由环境变量 ${DDA_CONTRACT_PATH_ENV} 或显式参数注入`,
      { cause: error },
    );
  }
  return parseDdaContract(text);
}

/** 解析一条已注入的契约路径值：缺失 / 空白均 Fail-Closed，不静默使用默认契约。 */
export function loadDdaContractFromPathValue(
  rawPath: string | undefined,
  deps: Pick<DdaContractLoaderDeps, 'fs'> = {},
): DdaContractSummary {
  if (rawPath === undefined) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_PATH_MISSING',
      `环境变量 ${DDA_CONTRACT_PATH_ENV} 未设置；DDA 契约路径必须由该变量或显式参数注入`,
    );
  }
  const trimmed = rawPath.trim();
  if (trimmed === '') {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_PATH_BLANK',
      `环境变量 ${DDA_CONTRACT_PATH_ENV} 为空白；必须给出契约文件路径（实际收到 ${JSON.stringify(rawPath)}）`,
    );
  }
  return loadDdaContractFromPath(trimmed, deps);
}

/** 从注入的 env（默认 `process.env`）读取 `DDA_CONTRACT_PATH` 并加载契约。 */
export function loadDdaContractFromEnv(deps: DdaContractLoaderDeps = {}): DdaContractSummary {
  const env = deps.env ?? process.env;
  return loadDdaContractFromPathValue(env[DDA_CONTRACT_PATH_ENV], deps);
}