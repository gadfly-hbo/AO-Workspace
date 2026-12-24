/**
 * `upstream-readonly-mcp` 装配（分段 A3）。
 *
 * - 默认合成 Provider：读取 `DDA_CONTRACT_PATH`（注入 env 或 `process.env`）校验并加载；
 *   未注入时使用**明确标注 synthetic** 的内置契约样本（spec §8 / D5）；
 * - Provider 可整体注入（真实 DDA / DKA / DOA 只读实现替换时零改动，spec §5.2）；
 * - 工具集来自 `createUpstreamTools(provider)`，Schema 一律指向 A1 单一真源。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { createMcpServer } from '../server.js';
import { DDA_CONTRACT_PATH_ENV, loadDdaContractFromPathValue } from './contract.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';
import { createUpstreamTools } from './tools.js';
import type { UpstreamReadonlyProvider } from './provider.js';
import type { QualificationProfileLoader } from './recall-monthly.js';

export const UPSTREAM_READONLY_MCP_SERVER_NAME = 'upstream-readonly-mcp';

/** 与 `packages/ao-mcp/package.json` 的 `version` 一致（有漂移断言守门）。 */
export const UPSTREAM_READONLY_MCP_SERVER_VERSION = '0.1.0';

const UPSTREAM_INSTRUCTIONS =
  'AO 上游只读 MCP：仅提供 DDA / DKA / DOA 共 7 个只读工具；拒绝 ods_* / meta_* 表与任何写上游请求。';

export interface UpstreamReadonlyServerOptions {
  /** 注入已构造的只读 Provider（优先于 env，测试与真实上游替换共用）。 */
  readonly provider?: UpstreamReadonlyProvider;
  /** 注入环境变量视图；缺省读 `process.env`。 */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** 是否注册召回试点工具（+2 上游工具与 DOA 4 新 Shape；默认 false 不扰动 M1–M7 / ao-host）。 */
  readonly includeRecall?: boolean;
  /** 仅测试入口显式注入；不得经环境变量/日常配置启用。 */
  readonly recallProfileLoader?: QualificationProfileLoader;
}

export type UpstreamEnv = Readonly<Record<string, string | undefined>>;

/**
 * 按 env 构造默认合成 Provider：`DDA_CONTRACT_PATH` 存在时校验该契约文件并以其为准；
 * 缺失时回退到内置合成契约样本（标注 synthetic）。契约校验失败即 Fail-Closed 抛错，
 * 绝不静默降级（spec §5.3 / §8）。
 */
export function createUpstreamReadonlyProviderFromEnv(
  env: UpstreamEnv,
): UpstreamReadonlyProvider {
  const contractPath = env[DDA_CONTRACT_PATH_ENV];
  if (contractPath === undefined) {
    return createSyntheticUpstreamProvider({ env });
  }
  const contract = loadDdaContractFromPathValue(contractPath);
  return createSyntheticUpstreamProvider({ contract, env });
}

export function createUpstreamReadonlyServer(
  options: UpstreamReadonlyServerOptions = {},
): Server {
  const env = options.env ?? process.env;
  const provider =
    options.provider ?? createUpstreamReadonlyProviderFromEnv(env);
  return createMcpServer({
    name: UPSTREAM_READONLY_MCP_SERVER_NAME,
    version: UPSTREAM_READONLY_MCP_SERVER_VERSION,
    instructions: UPSTREAM_INSTRUCTIONS,
    tools: createUpstreamTools(provider, {
      ...(options.includeRecall === undefined ? {} : { includeRecall: options.includeRecall }),
      ...(options.recallProfileLoader === undefined ? {} : { profileLoader: options.recallProfileLoader }),
      env,
    }),
  });
}