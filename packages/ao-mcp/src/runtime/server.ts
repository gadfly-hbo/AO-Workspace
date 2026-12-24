/**
 * `ao-runtime-mcp` 装配（分段 B2；spec §6 / §8 / §16.2）。
 *
 * - 工具集来自 `createRuntimeTools(ctx)`，Schema 一律指向 §2.5 单一真源；
 * - **共享运行态库**：8 个工具共用唯一 `AO_RUNTIME_DB_PATH` 运行态库；库在首次需要时
 *   惰性打开（`openSharedRuntimeStore`），同一 server 生命周期内复用同一实例，
 *   `close()` 时释放。缺 `AO_RUNTIME_DB_PATH` 时由 ao-core 抛 `RuntimeStoreError`
 *   （如 `AO_RUNTIME_DB_PATH_MISSING`），绝不回落默认路径；
 * - 默认输入束为合成输入束（D2），默认外部模型为 Fail-Closed 桩（D3）；
 * - `env` 缺省读取 `process.env`（AO-P2-03：路径只经环境变量注入，源码无硬编码本机路径）。
 */
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { RUNTIME_DB_PATH_ENV, openRecallStore } from '@ao/core';
import type { M7ExternalPortraitProvider, RecallStore, RuntimeStore } from '@ao/core';
import { createMcpServer } from '../server.js';
import { createSyntheticRuntimeBundleSource } from './bundles.js';
import type { RuntimeBundleSource } from './bundles.js';
import type { RecallBundleSource } from './recall-bundles.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';
import type { QualificationProfileLoader } from '../upstream/recall-monthly.js';
import { openSharedRuntimeStore } from './deps.js';
import type {
  RuntimeIdGenerators,
  RuntimeStoreEnv,
  RuntimeTraceabilityOptions,
} from './deps.js';
import { createRuntimeTools } from './tools.js';
import type { RuntimeToolContext } from './tools.js';

export const AO_RUNTIME_MCP_SERVER_NAME = 'ao-runtime-mcp';

/** 与 `packages/ao-mcp/package.json` 的 `version` 一致（有漂移断言守门）。 */
export const AO_RUNTIME_MCP_SERVER_VERSION = '0.1.0';

const AO_RUNTIME_INSTRUCTIONS =
  'AO 运行态 MCP：8 个 ao_* 工具直接调用 @ao/core，共享 AO_RUNTIME_DB_PATH 运行态存储；' +
  '返回统一信封（ok/data/error/traceability），Fail-Closed 与模块错误经 isError + content 传达。';

export interface AoRuntimeServerOptions {
  /** 输入束来源；缺省为合成输入束（spec §6.2 / D2）。 */
  readonly bundleSource?: RuntimeBundleSource;
  /** 注入环境变量视图；缺省读 `process.env`。 */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** 可注入时钟：固定时间获得可重放结果；缺省 `() => new Date()`（内核缺省）。 */
  readonly now?: () => Date;
  /** M7 路径 A 外部模型适配器；缺省 Fail-Closed 桩（D3 / NG-4）。注入真实适配器时须同时
   * 在 `traceability.external_model_version` 声明其版本（内核校验响应版本一致）。 */
  readonly externalModel?: M7ExternalPortraitProvider;
  /** 确定性 id 生成器；缺省由 `createRuntimeIdGenerators()` 提供。 */
  readonly idGenerators?: RuntimeIdGenerators;
  /** 覆盖溯源输入（默认合成契约 / 快照标识）。 */
  readonly traceability?: RuntimeTraceabilityOptions;
  /** 是否注册 5 个召回运行态工具（默认 false 不扰动 M1–M7 / ao-host）。 */
  readonly includeRecall?: boolean;
  /** 召回合成输入束（可选覆盖）。 */
  readonly recallBundleSource?: RecallBundleSource;
  /** 真实 DDA Parquet 只读适配器（R5 / Issue #39 可选注入）。 */
  readonly recallAdapter?: RecallParquetAdapter;
  /** 仅测试入口显式注入；不得经环境变量/日常配置启用。 */
  readonly recallProfileLoader?: QualificationProfileLoader;
}

export interface AoRuntimeServer {
  readonly server: Server;
  /** 关闭 MCP Server 与共享运行态库（幂等）。关闭后 MCP transport 已断开，服务不再可用。 */
  readonly close: () => Promise<void>;
}

/**
 * 装配 `ao-runtime-mcp`：共享运行态库惰性打开且只打开一次，
 * `close()` 同时关闭 MCP Server 与库（测试 / bin 退出路径复用）。
 */
export function createAoRuntimeServer(
  options: AoRuntimeServerOptions = {},
): AoRuntimeServer {
  const env: RuntimeStoreEnv = options.env ?? process.env;
  let store: RuntimeStore | null = null;
  let recallStore: RecallStore | null = null;
  let closed = false;

  const getStore = (): RuntimeStore => {
    if (store === null) {
      store = openSharedRuntimeStore(env);
    }
    return store;
  };

  const getRecallStore = (): RecallStore => {
    if (recallStore === null) {
      recallStore = openRecallStore(env[RUNTIME_DB_PATH_ENV]);
    }
    return recallStore;
  };

  const context: RuntimeToolContext = {
    bundleSource: options.bundleSource ?? createSyntheticRuntimeBundleSource(),
    getStore,
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.externalModel === undefined ? {} : { externalModel: options.externalModel }),
    ...(options.idGenerators === undefined ? {} : { idGenerators: options.idGenerators }),
    ...(options.traceability === undefined ? {} : { traceability: options.traceability }),
  };

  const server = createMcpServer({
    name: AO_RUNTIME_MCP_SERVER_NAME,
    version: AO_RUNTIME_MCP_SERVER_VERSION,
    instructions: AO_RUNTIME_INSTRUCTIONS,
    tools: createRuntimeTools(context, {
      ...(options.includeRecall === undefined ? {} : { includeRecall: options.includeRecall }),
      getRecallStore,
      ...(options.recallBundleSource === undefined
        ? {}
        : { recallBundleSource: options.recallBundleSource }),
      ...(options.recallAdapter === undefined ? {} : { recallAdapter: options.recallAdapter }),
      ...(options.recallProfileLoader === undefined ? {} : { profileLoader: options.recallProfileLoader }),
      env,
    }),
  });

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await server.close();
    } finally {
      const current = store;
      const currentRecall = recallStore;
      store = null;
      recallStore = null;
      current?.close();
      currentRecall?.close();
    }
  };

  return Object.freeze({ server, close });
}