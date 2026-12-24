/**
 * 日常只读候选：专用召回上游 MCP（只注册 3 项召回上游工具）。
 * 生产入口只用真实资格加载器；测试信任根只能通过显式注入 profileLoader 的测试入口使用。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { createMcpServer } from '../server.js';
import { createUpstreamReadonlyProviderFromEnv } from './server.js';
import type { UpstreamEnv } from './server.js';
import { createRecallUpstreamTools } from './recall-tools.js';
import { loadMonthlyProfile, monthlyAllowsTool } from './recall-monthly.js';
import type { QualificationProfileLoader } from './recall-monthly.js';
import type { UpstreamReadonlyProvider } from './provider.js';

export const RECALL_UPSTREAM_MCP_SERVER_NAME = 'recall-upstream-mcp';
export const RECALL_UPSTREAM_MCP_SERVER_VERSION = '0.1.0';

export interface RecallDailyUpstreamServerOptions {
  readonly env?: UpstreamEnv;
  readonly provider?: UpstreamReadonlyProvider;
  readonly profileLoader?: QualificationProfileLoader;
}

export function createRecallDailyUpstreamServer(
  options: RecallDailyUpstreamServerOptions = {},
): Server {
  const env = options.env ?? process.env;
  const injectedProfile = options.profileLoader !== undefined;
  if (!injectedProfile) {
    if ((env['DDA_CONTRACT_PATH'] ?? '').trim() === '') {
      throw new Error('日常召回上游必须配置 DDA_CONTRACT_PATH，禁止回退合成契约');
    }
    if ((env['DOA_ROOT'] ?? '').trim() === '' || (env['DKA_ROOT'] ?? '').trim() === '') {
      throw new Error('日常召回上游必须同时配置 DOA_ROOT 与 DKA_ROOT');
    }
  }
  const profileLoader = options.profileLoader ?? loadMonthlyProfile;
  const profile = profileLoader(env);
  if (!injectedProfile && !monthlyAllowsTool(profile, 'dda_get_member_snapshot_meta')) {
    // 候选 effective_tools 为空时预期拒绝；启动只验证资格，不改变成功响应语义。
    // 具体调用会在工具 handler 中返回受控拒绝。
  }
  const provider = options.provider ?? createUpstreamReadonlyProviderFromEnv(env);
  const tools = createRecallUpstreamTools(provider, env, { profileLoader });
  return createMcpServer({
    name: RECALL_UPSTREAM_MCP_SERVER_NAME,
    version: RECALL_UPSTREAM_MCP_SERVER_VERSION,
    instructions: 'AO 日常只读候选召回上游：仅注册 dda_get_member_snapshot_meta、dka_get_recall_rules、dda_search_stores；无写路径，不返回真实明细或本地路径。查店每页最多 10 家，使用 offset/next_offset 分页，未匹配停问；DKA 规则摘录单次最多 4000 字；仅返回白名单字段与聚合，未获批小群体细分隐藏。',
    tools,
  });
}
