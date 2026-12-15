/**
 * 默认合成上游只读 Provider（spec §5.2 / §5.3 / §5.4，分段 A2）。
 *
 * - 数据全部来自 `./data/**` 的合成字面量（无任何数据文件、无真实业务数据）；
 * - 只读安全：每个方法入口过写意图守卫（`assertReadOnly`），契约与返回表名过
 *   `ods_*` / `meta_*` 守卫（`assertReadableTable`），`non_public_tables` 永不外泄；
 * - 未知实体一律 Fail-Closed（`UPSTREAM_ENTITY_NOT_FOUND`），绝不返回 0 / 占位值；
 * - 所有输出深冻结（与 ao-core 的 `Object.freeze` 纪律一致），调用方无法改写。
 *
 * 视图口径（`view_mode`，合成集的确定性定义）：
 * - `sensitive`（默认）：返回完整画像，商品实体附 `distinct_buyer_uv` 绝对值；
 * - `seed`：破冰种子水位视角，只保留相对结构（年龄 / 性别 / iOS / Top1 省比例），
 *   将敏感绝对值 `distinct_buyer_uv` 掩码为 `null`，并逐平台略去人群标签 `top_tags`。
 *
 * 诚实缺口口径：
 * - `include_incremental_status=false` 不改变 `incremental_gaps`（该字段必填，
 *   不得因调用方偏好而伪造「零缺口」）；
 * - `include_reviews_sample=true` 时在 `source_gaps` 追加 `review_samples_not_available`
 *   （合成集只有评价汇总，不编造评价原文）；
 * - 无库存快照 / 无画像事实的实体按 not_found 处理，不返回空数组伪装「零库存」。
 */
import { deepFreeze } from '../schemas/upstream.js';
import {
  DOA_CONTRACT_VERSION,
  DOA_FABE_CONTRACT,
  DOA_SHACL_SHAPES,
  DKA_BENEFIT_VOCAB_ENTRIES,
  DKA_BENEFIT_VOCAB_VERSION,
  PRODUCT_FABE_CATALOG,
  PRODUCT_PORTRAITS,
  SHOP_AND_ACCOUNT_PORTRAITS,
  STORE_STOCK_SNAPSHOTS,
} from './data/index.js';
import { SYNTHETIC_DDA_CONTRACT, validateDdaContract } from './contract.js';
import { validateRecallShacl } from './doa-recall-shacl.js';
import { ALL_SHACL_SHAPE_IDS, CHANNEL_CODES, RECALL_SHACL_SHAPE_IDS } from './provider.js';
import { UpstreamReadonlyError, assertReadOnly, assertReadableTable } from './security.js';
import type { ShaclFieldSpec, ShaclShapeSpec, SyntheticTaggedPortrait } from './data/index.js';
import type { UpstreamAccessIntent } from './security.js';
import type {
  AudiencePortraitOutput,
  AudiencePortraitQuery,
  BenefitVocabEntry,
  BenefitVocabOutput,
  BenefitVocabQuery,
  ChannelFabeOrderOutput,
  ChannelFabeOrderQuery,
  ChannelCode,
  DdaContractSummary,
  DdaListAssetsOutput,
  ListAssetsQuery,
  PlatformPortrait,
  PortraitPlatform,
  ProductFabeAndOpsOutput,
  ProductFabeQuery,
  RecallShaclShapeId,
  ShaclShapeId,
  ShaclValidationOutput,
  ShaclValidationQuery,
  ShaclViolation,
  StoreStockEntry,
  StoreStockOutput,
  StoreStockQuery,
  UpstreamReadonlyProvider,
} from './provider.js';

export interface SyntheticUpstreamProviderOptions {
  /** 可注入已校验的 DDA 契约摘要；缺省时由内置合成契约样本派生（spec §5.3）。 */
  readonly contract?: DdaContractSummary;
  /** 可注入环境变量（用于读取可选 DOA_ROOT）。 */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

type ViewMode = 'seed' | 'sensitive';

const ASSET_DOMAINS: readonly string[] = Object.freeze(['product', 'channel', 'audience']);
const ENTITY_TYPES: readonly string[] = Object.freeze(['shop', 'channel_account', 'product']);
const VIEW_MODES: readonly string[] = Object.freeze(['seed', 'sensitive']);

const NOT_FOUND_PREFIX = '合成上游无此实体';

/** 合成集只提供评价汇总，不提供评价原文样本；请求样本时如实声明。 */
const REVIEW_SAMPLE_GAP = 'review_samples_not_available';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inputError(message: string): UpstreamReadonlyError {
  return new UpstreamReadonlyError('UPSTREAM_INPUT_INVALID', message);
}

function notFoundError(message: string): UpstreamReadonlyError {
  return new UpstreamReadonlyError('UPSTREAM_ENTITY_NOT_FOUND', message);
}

/**
 * 方法入口的写意图守卫：Provider 接口只暴露只读方法，这里对运行期浮现的
 * 显式写语义（`write` / `mutate` / 写模式 / 写语句）Fail-Closed 拒绝。
 */
function guardReadOnlyIntent(query: unknown): void {
  if (query === null || typeof query !== 'object') return;
  assertReadOnly(query as UpstreamAccessIntent);
}

function requireNonBlankString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw inputError(`${field} 必须是非空字符串；实际收到 ${JSON.stringify(value)}`);
  }
  return value.trim();
}

function normalizeOptionalText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed.toLowerCase();
}

/**
 * 构造期契约守卫（防御注入）：只读标志、`ods_*` / `meta_*` 表名与非公开表交集。
 * 与 A1 `validateDdaContract` 互补——校验器负责文件契约，这里保证 Provider 持有的契约安全。
 */
function guardContractSummary(summary: DdaContractSummary): DdaContractSummary {
  if (summary.read_only !== true) {
    throw new UpstreamReadonlyError(
      'DDA_CONTRACT_NOT_READ_ONLY',
      'AO 上游只读 Provider 只接受只读契约（read_only 必须为 true）',
    );
  }
  const nonPublic = new Set(summary.non_public_tables);
  const assets = summary.assets.map((asset) => {
    const table = assertReadableTable(asset.table);
    if (nonPublic.has(asset.table)) {
      throw new UpstreamReadonlyError(
        'DDA_CONTRACT_TABLE_OVERLAP',
        `公共资产与非公开表存在交集：${asset.table}`,
      );
    }
    return Object.freeze({ ...asset, table });
  });
  return deepFreeze({
    contract_id: summary.contract_id,
    version: summary.version,
    read_only: true as const,
    assets: Object.freeze(assets),
    incremental_gaps: Object.freeze([...summary.incremental_gaps]),
    non_public_tables: Object.freeze([...summary.non_public_tables]),
    ...(summary.declared_gaps === undefined
      ? {}
      : { declared_gaps: Object.freeze([...summary.declared_gaps]) }),
  });
}

interface PortraitSource {
  readonly platforms_available: readonly PortraitPlatform[];
  readonly portraits_by_platform: Readonly<
    Partial<Record<PortraitPlatform, SyntheticTaggedPortrait>>
  >;
}

/** 复制画像；`includeTags=false`（seed 视图）逐平台略去敏感人群标签。 */
function toPortrait(portrait: SyntheticTaggedPortrait, includeTags: boolean): PlatformPortrait {
  const base: PlatformPortrait = {
    age_le30: portrait.age_le30,
    age_31_40: portrait.age_31_40,
    age_ge41: portrait.age_ge41,
    female_ratio: portrait.female_ratio,
    ios_ratio: portrait.ios_ratio,
    top1_province: portrait.top1_province,
    top1_province_ratio: portrait.top1_province_ratio,
  };
  return includeTags ? { ...base, top_tags: Object.freeze([...portrait.top_tags]) } : base;
}

function buildPortraits(
  source: PortraitSource,
  viewMode: ViewMode,
): Readonly<Record<string, PlatformPortrait>> {
  const portraits: Record<string, PlatformPortrait> = {};
  for (const platform of source.platforms_available) {
    const portrait = source.portraits_by_platform[platform];
    if (portrait === undefined) continue;
    // 逐项冻结再冻结容器：否则已冻结的容器会让上层 deepFreeze 跳过对子项的递归。
    portraits[platform] = Object.freeze(toPortrait(portrait, viewMode === 'sensitive'));
  }
  return Object.freeze(portraits);
}

function checkShaclString(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  if (typeof value !== 'string' || value.trim() === '') {
    return [shaclViolation(path, `字段 ${field.path} 必须是非空字符串`)];
  }
  if (field.pattern !== undefined && !new RegExp(field.pattern).test(value)) {
    return [
      shaclViolation(path, `字段 ${field.path} 不符合格式 ${field.pattern}；实际 ${JSON.stringify(value)}`),
    ];
  }
  return [];
}

function checkShaclEnum(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  const allowed = field.enum_values ?? [];
  if (typeof value !== 'string' || !allowed.includes(value)) {
    return [
      shaclViolation(
        path,
        `字段 ${field.path} 必须是 ${allowed.join(' | ')} 之一；实际 ${JSON.stringify(value)}`,
      ),
    ];
  }
  return [];
}

function checkShaclStringArray(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  if (!Array.isArray(value)) {
    return [shaclViolation(path, `字段 ${field.path} 必须是字符串数组`)];
  }
  const minItems = field.min_items ?? 0;
  if (value.length < minItems) {
    return [shaclViolation(path, `字段 ${field.path} 至少需要 ${minItems} 项`)];
  }
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      return [shaclViolation(path, `字段 ${field.path} 的每一项必须是非空字符串`)];
    }
    if (field.item_enum !== undefined && !field.item_enum.includes(item)) {
      return [
        shaclViolation(
          path,
          `字段 ${field.path} 的取值 ${JSON.stringify(item)} 不在 ${field.item_enum.join(' | ')} 内`,
        ),
      ];
    }
  }
  return [];
}

function checkShaclNumber(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return [shaclViolation(path, `字段 ${field.path} 必须是有限数字`)];
  }
  if (field.minimum !== undefined && value < field.minimum) {
    return [shaclViolation(path, `字段 ${field.path} 不得小于 ${field.minimum}`)];
  }
  if (field.maximum !== undefined && value > field.maximum) {
    return [shaclViolation(path, `字段 ${field.path} 不得大于 ${field.maximum}`)];
  }
  return [];
}

function checkShaclObject(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  if (!isRecord(value)) {
    return [shaclViolation(path, `字段 ${field.path} 必须是对象`)];
  }
  const violations: ShaclViolation[] = [];
  for (const key of field.required_keys ?? []) {
    const nested = value[key];
    if (typeof nested !== 'string' || nested.trim() === '') {
      violations.push(
        shaclViolation(`${path}/${key}`, `缺少必填字段 ${field.path}.${key}（非空字符串）`),
      );
    }
  }
  return violations;
}

function shaclViolation(path: string, message: string): ShaclViolation {
  return Object.freeze({ path, message, severity: 'Violation' as const });
}

function checkShaclField(field: ShaclFieldSpec, value: unknown, path: string): ShaclViolation[] {
  if (value === undefined) {
    return [shaclViolation(path, `缺少必填字段 ${field.path}`)];
  }
  switch (field.kind) {
    case 'string':
      return checkShaclString(field, value, path);
    case 'string_enum':
      return checkShaclEnum(field, value, path);
    case 'string_array':
      return checkShaclStringArray(field, value, path);
    case 'number':
      return checkShaclNumber(field, value, path);
    case 'object':
      return checkShaclObject(field, value, path);
  }
}

function collectShaclViolations(
  shape: ShaclShapeSpec,
  payload: Readonly<Record<string, unknown>>,
): ShaclViolation[] {
  const violations: ShaclViolation[] = [];
  for (const field of shape.fields) {
    violations.push(...checkShaclField(field, payload[field.path], `/${field.path}`));
  }
  return violations;
}

/**
 * 创建默认合成上游只读 Provider（单例语义：每次调用返回独立冻结实例）。
 *
 * @param options 可注入已校验的 DDA 契约摘要；不提供时钟等可变依赖，因为所有输出
 *   均由黄金夹具钉定（例如库存快照日 `2026-12-07`），注入时钟反而破坏可重放性。
 */
export function createSyntheticUpstreamProvider(
  options: SyntheticUpstreamProviderOptions = {},
): UpstreamReadonlyProvider {
  const contract = guardContractSummary(
    options.contract ?? validateDdaContract(SYNTHETIC_DDA_CONTRACT),
  );

  const provider: UpstreamReadonlyProvider = {
    contract,

    listAssets(query: ListAssetsQuery): DdaListAssetsOutput {
      guardReadOnlyIntent(query);
      const domain = query.domain ?? 'all';
      if (domain !== 'all' && !ASSET_DOMAINS.includes(domain)) {
        throw inputError(
          `domain 必须是 all / ${ASSET_DOMAINS.join(' / ')} 之一；实际收到 ${JSON.stringify(domain)}`,
        );
      }
      const assets = contract.assets
        .filter((asset) => domain === 'all' || asset.domain === domain)
        .map((asset) =>
          Object.freeze({
            asset_id: asset.asset_id,
            table: assertReadableTable(asset.table),
            domain: asset.domain,
            kind: asset.kind,
            status: asset.status,
          }),
        );
      // 缺口属契约级事实（「5 项增量资产就绪态」），不随 domain 过滤而隐藏。
      const incrementalGaps = contract.assets
        .filter((asset) => asset.status !== 'available')
        .map((asset) => asset.asset_id);
      return deepFreeze({
        contract_id: contract.contract_id,
        version: contract.version,
        read_only: true as const,
        assets: Object.freeze(assets),
        incremental_gaps: Object.freeze(incrementalGaps),
      });
    },

    getAudiencePortrait(query: AudiencePortraitQuery): AudiencePortraitOutput {
      guardReadOnlyIntent(query);
      const entityId = requireNonBlankString(query.entity_id, 'entity_id');
      if (!ENTITY_TYPES.includes(query.entity_type)) {
        throw inputError(
          `entity_type 必须是 ${ENTITY_TYPES.join(' / ')} 之一；实际收到 ${JSON.stringify(query.entity_type)}`,
        );
      }
      const viewMode = query.view_mode ?? 'sensitive';
      if (!VIEW_MODES.includes(viewMode)) {
        throw inputError(
          `view_mode 必须是 seed / sensitive 之一；实际收到 ${JSON.stringify(viewMode)}`,
        );
      }
      const mode = viewMode as ViewMode;

      if (query.entity_type === 'product') {
        const product = PRODUCT_PORTRAITS.find((item) => item.product_id === entityId);
        if (product === undefined) {
          throw notFoundError(
            `${NOT_FOUND_PREFIX}：entity_type=product，entity_id=${entityId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
          );
        }
        return deepFreeze({
          entity_type: 'product',
          entity_id: product.product_id,
          entity_name: product.product_name,
          platforms_available: Object.freeze([...product.platforms_available]),
          portraits_by_platform: buildPortraits(product, mode),
          distinct_buyer_uv: mode === 'seed' ? null : product.distinct_buyer_uv,
        });
      }

      const entity = SHOP_AND_ACCOUNT_PORTRAITS.find(
        (item) => item.entity_type === query.entity_type && item.entity_id === entityId,
      );
      if (entity === undefined) {
        throw notFoundError(
          `${NOT_FOUND_PREFIX}：entity_type=${query.entity_type}，entity_id=${entityId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
        );
      }
      return deepFreeze({
        entity_type: entity.entity_type,
        entity_id: entity.entity_id,
        entity_name: entity.entity_name,
        platforms_available: Object.freeze([...entity.platforms_available]),
        portraits_by_platform: buildPortraits(entity, mode),
      });
    },

    getProductFabeAndOps(query: ProductFabeQuery): ProductFabeAndOpsOutput {
      guardReadOnlyIntent(query);
      const productId = requireNonBlankString(query.product_id, 'product_id');
      const record = PRODUCT_FABE_CATALOG.find((item) => item.product_id === productId);
      if (record === undefined) {
        throw notFoundError(
          `${NOT_FOUND_PREFIX}：product_id=${productId}；真实数据接入见 Phase 4 / 后置 Provider 替换`,
        );
      }
      if (query.skc_id !== undefined && query.skc_id !== null) {
        const skcId = requireNonBlankString(query.skc_id, 'skc_id');
        if (record.skc_id !== skcId) {
          throw notFoundError(
            `${NOT_FOUND_PREFIX}：product_id=${productId} 未登记 SKC ${skcId}；合成集不编造款内 SKC 明细`,
          );
        }
      }
      const sourceGaps = [...record.source_gaps];
      if (query.include_reviews_sample === true) {
        sourceGaps.push(REVIEW_SAMPLE_GAP);
      }
      return deepFreeze({ ...record, source_gaps: Object.freeze(sourceGaps) });
    },

    getStoreStockSnapshot(query: StoreStockQuery): StoreStockOutput {
      guardReadOnlyIntent(query);
      const productId = requireNonBlankString(query.product_id, 'product_id');
      const snapshot = STORE_STOCK_SNAPSHOTS.find((item) => item.product_id === productId);
      if (snapshot === undefined) {
        throw notFoundError(
          `${NOT_FOUND_PREFIX}：product_id=${productId} 无门店库存快照；不返回空数组伪装零库存`,
        );
      }
      let storeStocks: readonly StoreStockEntry[] = snapshot.store_stocks;
      if (query.shop_ids !== undefined) {
        if (!Array.isArray(query.shop_ids)) {
          throw inputError('shop_ids 必须是门店 id 字符串数组');
        }
        const requested = query.shop_ids.map((value) => requireNonBlankString(value, 'shop_ids[]'));
        const known = new Set(snapshot.store_stocks.map((entry) => entry.shop_id));
        const unknown = requested.filter((shopId) => !known.has(shopId));
        if (unknown.length > 0) {
          throw notFoundError(
            `${NOT_FOUND_PREFIX}：门店 ${unknown.join(', ')} 无该商品库存记录；合成集不编造门店库存`,
          );
        }
        const wanted = new Set(requested);
        storeStocks = snapshot.store_stocks.filter((entry) => wanted.has(entry.shop_id));
      }
      return deepFreeze({
        product_id: snapshot.product_id,
        snapshot_date: snapshot.snapshot_date,
        store_stocks: Object.freeze(storeStocks.map((entry) => Object.freeze({ ...entry }))),
      });
    },

    lookupBenefitVocab(query: BenefitVocabQuery): BenefitVocabOutput {
      guardReadOnlyIntent(query);
      const role = requireNonBlankString(query.pls_p2_role, 'pls_p2_role').toLowerCase();
      const focus = normalizeOptionalText(query.pls_l_focus);
      const pattern = normalizeOptionalText(query.claim_a_pattern);
      const entries: BenefitVocabEntry[] = DKA_BENEFIT_VOCAB_ENTRIES.filter(
        (entry) =>
          entry.pls_p2_role.toLowerCase() === role &&
          (focus === undefined || entry.pls_l_focus.toLowerCase().includes(focus)) &&
          (pattern === undefined || entry.claim_a_pattern.toLowerCase().includes(pattern)),
      ).map((entry) =>
        Object.freeze({
          benefit_rule_id: entry.benefit_rule_id,
          entry_id: entry.entry_id,
          pls_p2_role: entry.pls_p2_role,
          translated_b_templates: Object.freeze([...entry.translated_b_templates]),
          provenance_case: entry.provenance_case,
        }),
      );
      return deepFreeze({
        dka_version: DKA_BENEFIT_VOCAB_VERSION,
        entries: Object.freeze(entries),
      });
    },

    getChannelFabeOrder(query: ChannelFabeOrderQuery): ChannelFabeOrderOutput {
      guardReadOnlyIntent(query);
      if (!CHANNEL_CODES.includes(query.channel_code)) {
        throw inputError(
          `channel_code 必须是 ${CHANNEL_CODES.join(' / ')} 之一；实际收到 ${JSON.stringify(
            query.channel_code,
          )}`,
        );
      }
      const channelCode: ChannelCode = query.channel_code;
      const friction = query.pls_s2_friction;
      if (friction !== undefined) {
        if (typeof friction !== 'number' || !Number.isFinite(friction) || friction < 0 || friction > 100) {
          throw inputError(
            `pls_s2_friction 必须是 0–100 的有限数字；实际收到 ${JSON.stringify(friction)}`,
          );
        }
      }
      const rule = DOA_FABE_CONTRACT.channels[channelCode];
      const overrideApplied =
        channelCode === 'tmall_jd_pdp' &&
        friction !== undefined &&
        friction >= DOA_FABE_CONTRACT.high_friction_threshold;
      const slotOrder = overrideApplied
        ? DOA_FABE_CONTRACT.high_friction_slot_order
        : rule.slot_order;
      return deepFreeze({
        contract_id: DOA_FABE_CONTRACT.contract_id,
        schema_version: DOA_FABE_CONTRACT.schema_version,
        channel_code: channelCode,
        slot_order: Object.freeze([...slotOrder]),
        evidence_priority: Object.freeze([...rule.evidence_priority]),
        high_friction_override_applied: overrideApplied,
      });
    },

    validateShacl(query: ShaclValidationQuery): ShaclValidationOutput {
      guardReadOnlyIntent(query);
      if (!(ALL_SHACL_SHAPE_IDS as readonly string[]).includes(query.shape_id)) {
        throw inputError(
          `shape_id 必须是 ${ALL_SHACL_SHAPE_IDS.join(' / ')} 之一；实际收到 ${JSON.stringify(
            query.shape_id,
          )}`,
        );
      }
      if (!isRecord(query.payload)) {
        throw inputError('payload 必须是 JSON 对象（DOA 形状校验的输入）');
      }
      if ((RECALL_SHACL_SHAPE_IDS as readonly string[]).includes(query.shape_id)) {
        return validateRecallShacl(
          query.shape_id as RecallShaclShapeId,
          query.payload,
          options.env === undefined ? {} : { env: options.env },
        );
      }
      const shape = DOA_SHACL_SHAPES[query.shape_id as ShaclShapeId];
      const violations = collectShaclViolations(shape, query.payload);
      return deepFreeze({
        conforms: violations.length === 0,
        doa_contract_version: DOA_CONTRACT_VERSION,
        violations: Object.freeze(violations),
      });
    },
  };

  return Object.freeze(provider);
}