/**
 * 上游 7 工具 handler（分段 A3；spec §16.1/§16.2 统一 handler 契约）。
 *
 * 错误约定（MCP 与 CLI 共用，分段 B/C 依赖）：
 * - 成功：`{ ok:true, output: <Provider 输出对象>, structuredContent: output }`
 *   （上游工具 `output === structuredContent`，§16.2 上游分支）；
 * - Provider 抛 `UpstreamReadonlyError`：就地转
 *   `{ ok:false, output: { error: { code, message } } }`，**不携带 `structuredContent`**
 *   （spec §16.1/R1：错误载荷只经 MCP `content[0].text` / CLI `--json` 承载）；
 * - 其它异常不在此层吞掉，交由 `server.ts` 统一兜底为 `TOOL_INTERNAL_ERROR`。
 *
 * 入参校验分工：低层 `Server` 不按 `inputSchema` 校验入参，本层只做「原样下传」，
 * 由 Provider 的守卫统一 Fail-Closed（未知实体 / 非法取值 / 写意图），避免出现两份校验口径。
 */
import { RECALL_DOA_VALIDATE_SHACL_INPUT_SCHEMA } from '../schemas/recall.js';
import { UPSTREAM_TOOL_SCHEMAS } from '../schemas/upstream.js';
import { createRecallUpstreamTools } from './recall-tools.js';
import { UpstreamReadonlyError } from './security.js';
import type { UpstreamToolName } from '../schemas/upstream.js';
import type {
  AudiencePortraitQuery,
  BenefitVocabQuery,
  ChannelFabeOrderQuery,
  ListAssetsQuery,
  ProductFabeQuery,
  ShaclValidationQuery,
  StoreStockQuery,
  UpstreamReadonlyProvider,
} from './provider.js';
import type { ToolDefinition, ToolHandler, ToolInvocationResult } from '../server.js';
import type { QualificationProfileLoader } from './recall-monthly.js';

type ToolArgs = Readonly<Record<string, unknown>>;

/** 入参原样下传：类型形参只是编译期视图，语义校验一律由 Provider 守卫负责。 */
function asQuery<T>(args: ToolArgs): T {
  return args as unknown as T;
}

/**
 * 统一的结果约定：成功原样返回（`output === structuredContent`）；
 * `UpstreamReadonlyError` 就地转 `ok:false` 错误对象，且不带 `structuredContent`（R1）。
 */
function invoke(operation: () => unknown): ToolInvocationResult {
  try {
    const output = operation();
    return { ok: true, output, structuredContent: output };
  } catch (error) {
    if (error instanceof UpstreamReadonlyError) {
      return { ok: false, output: { error: { code: error.code, message: error.message } } };
    }
    throw error;
  }
}

function createHandlers(
  provider: UpstreamReadonlyProvider,
): Readonly<Record<UpstreamToolName, ToolHandler>> {
  return Object.freeze({
    dda_list_assets: (args) => invoke(() => provider.listAssets(asQuery<ListAssetsQuery>(args))),
    dda_get_audience_portrait: (args) =>
      invoke(() => provider.getAudiencePortrait(asQuery<AudiencePortraitQuery>(args))),
    dda_get_product_fabe_and_ops: (args) =>
      invoke(() => provider.getProductFabeAndOps(asQuery<ProductFabeQuery>(args))),
    dda_get_store_stock_snapshot: (args) =>
      invoke(() => provider.getStoreStockSnapshot(asQuery<StoreStockQuery>(args))),
    dka_lookup_benefit_vocab: (args) =>
      invoke(() => provider.lookupBenefitVocab(asQuery<BenefitVocabQuery>(args))),
    doa_get_channel_fabe_order: (args) =>
      invoke(() => provider.getChannelFabeOrder(asQuery<ChannelFabeOrderQuery>(args))),
    doa_validate_shacl: (args) =>
      invoke(() => provider.validateShacl(asQuery<ShaclValidationQuery>(args))),
  });
}

export interface CreateUpstreamToolsOptions {
  readonly includeRecall?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly profileLoader?: QualificationProfileLoader;
}

/**
 * 以 A1 单一真源构造工具定义；默认保留原 7 工具（保护 `ao-host` 与 M1–M7 测试），
 * 传入 `includeRecall: true` 时扩展 `doa_validate_shacl` Shape 枚举并追加 2 个召回上游工具。
 */
export function createUpstreamTools(
  provider: UpstreamReadonlyProvider,
  options: CreateUpstreamToolsOptions = {},
): readonly ToolDefinition[] {
  const handlers = createHandlers(provider);
  const includeRecall = options.includeRecall === true;
  const tools = UPSTREAM_TOOL_SCHEMAS.map((schema) =>
    Object.freeze({
      name: schema.name,
      description: schema.description,
      inputSchema:
        includeRecall && schema.name === 'doa_validate_shacl'
          ? RECALL_DOA_VALIDATE_SHACL_INPUT_SCHEMA
          : schema.inputSchema,
      outputSchema: schema.outputSchema,
      handler: handlers[schema.name],
    } satisfies ToolDefinition),
  );
  if (!includeRecall) {
    return Object.freeze(tools);
  }
  const recallTools = createRecallUpstreamTools(provider, options.env ?? {}, {
    ...(options.profileLoader === undefined ? {} : { profileLoader: options.profileLoader }),
  });
  return Object.freeze([...tools, ...recallTools]);
}