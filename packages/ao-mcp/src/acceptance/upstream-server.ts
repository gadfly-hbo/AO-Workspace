/**
 * G03-WB-01·002 A 阶段临时验收：专用召回上游端（仅 3 项只读上游工具）。
 * 不注册通用/写工具；许可、撤回、占用、构建与快照绑定全部由签名临时许可驱动。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  AcceptanceGuardError,
  appendAcceptanceEvent,
  assertAcceptanceLiveState,
  buildAcceptancePythonGuard,
  claimAcceptanceRole,
  loadAcceptanceContext,
} from '@ao/core';
import type { AcceptanceContext, AcceptanceEnvironment } from '@ao/core';
import { createMcpServer } from '../server.js';
import type { ToolInvocationResult } from '../server.js';
import { createUpstreamReadonlyProviderFromEnv } from '../upstream/server.js';
import { ACCEPTANCE_PY_GUARD_ENV } from '../runtime/recall-parquet-adapter.js';
import { createRecallUpstreamTools } from '../upstream/recall-tools.js';
import { createStoreSearchCache } from '../upstream/dda-store-search.js';
import type { StoreSearchCache } from '../upstream/dda-store-search.js';
import type { UpstreamReadonlyProvider } from '../upstream/provider.js';
import {
  assertAcceptanceSourceEnvPaths,
  assertNoFormalExportEnv,
  assertSnapshotIdentities,
  createAcceptanceProfileLoader,
  verifyAcceptanceSnapshot,
  verifyAcceptanceSources,
} from './profile.js';

export const RECALL_ACCEPTANCE_UPSTREAM_SERVER_NAME = 'recall-acceptance-upstream-mcp';
export const RECALL_ACCEPTANCE_UPSTREAM_SERVER_VERSION = '0.1.0';

export interface RecallAcceptanceUpstreamServerOptions {
  readonly env?: AcceptanceEnvironment;
  readonly executablePath?: string;
  readonly now?: () => Date;
  readonly provider?: UpstreamReadonlyProvider;
  readonly storeSearchCache?: StoreSearchCache;
}

export interface RecallAcceptanceUpstreamServer {
  readonly server: Server;
  readonly close: () => Promise<void>;
  readonly context: AcceptanceContext;
  readonly verifyFinalSnapshot: () => void;
  readonly checkSnapshotIdentity: () => void;
}

export function createRecallAcceptanceUpstreamServer(
  options: RecallAcceptanceUpstreamServerOptions = {},
): RecallAcceptanceUpstreamServer {
  const env = options.env ?? process.env;
  const executablePath = options.executablePath ?? process.argv[1] ?? '';
  const nowFn = options.now ?? (() => new Date());
  const context = loadAcceptanceContext({
    env,
    role: 'upstream',
    executablePath,
    now: nowFn(),
  });
  assertNoFormalExportEnv(env);
  assertAcceptanceSourceEnvPaths(context.permit, env);
  verifyAcceptanceSources(context.permit, env);
  // 首次打开快照包前原子占用唯一运行并附着本端。
  claimAcceptanceRole(context, nowFn());
  const initialSnapshot = verifyAcceptanceSnapshot(context.permit, env, {
    fullTables: true,
    check: () => assertAcceptanceLiveState(context, nowFn()),
  });
  const snapshotIdentities = initialSnapshot.identities;
  let snapshotFinalized = false;
  const checkSnapshotIdentity = (): void => {
    assertSnapshotIdentities(context.permit, env, snapshotIdentities);
  };
  const verifyFinalSnapshot = (): void => {
    if (snapshotFinalized) return;
    if (nowFn().getTime() >= Date.parse(context.permit.valid_to)) {
      throw new AcceptanceGuardError('ACCEPTANCE_PERMIT_EXPIRED', '末次快照摘要核验前许可已到期');
    }
    verifyAcceptanceSnapshot(context.permit, env, {
      fullTables: true,
      expectedIdentities: snapshotIdentities,
      check: () => assertAcceptanceLiveState(context, nowFn()),
    });
    snapshotFinalized = true;
    appendAcceptanceEvent(context, 'snapshot_final_verified');
  };

  const guardEnv = {
    ...env,
    [ACCEPTANCE_PY_GUARD_ENV]: buildAcceptancePythonGuard(context),
  };
  const profileLoader = createAcceptanceProfileLoader({
    env: guardEnv,
    role: 'upstream',
    executablePath,
    snapshotIdentities,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  profileLoader(guardEnv);

  const provider = options.provider ?? createUpstreamReadonlyProviderFromEnv(guardEnv);
  type Tool = ReturnType<typeof createRecallUpstreamTools>[number];
  const storeSearchCache = options.storeSearchCache ?? createStoreSearchCache();
  const rawTools = createRecallUpstreamTools(provider, guardEnv, { profileLoader, storeSearchCache });
  const guardedTools = rawTools.map((tool: Tool) => Object.freeze({
    ...tool,
    handler: async (args: Readonly<Record<string, unknown>>): Promise<ToolInvocationResult> => {
      try {
        profileLoader(guardEnv);
        const result = await tool.handler(args);
        profileLoader(guardEnv);
        if (!result.ok) storeSearchCache.clear();
        return result;
      } catch (error) {
        storeSearchCache.clear();
        if (error instanceof AcceptanceGuardError) {
          return {
            ok: false,
            output: {
              error: {
                code: 'ACCEPTANCE_GUARD_STOPPED',
                message: '临时验收许可、撤回、占用或构建复核失败，已拒绝并停止本次调用',
              },
            },
          };
        }
        return {
          ok: false,
          output: {
            error: {
              code: 'TOOL_INTERNAL_ERROR',
              message: '临时验收上游调用失败',
            },
          },
        };
      }
    },
  }));
  const server = createMcpServer({
    name: RECALL_ACCEPTANCE_UPSTREAM_SERVER_NAME,
    version: RECALL_ACCEPTANCE_UPSTREAM_SERVER_VERSION,
    instructions:
      'AO 临时验收只读上游（G03-WB-01·002）：仅注册 dda_get_member_snapshot_meta、dka_get_recall_rules、dda_search_stores；无写路径，不返回真实明细或本地路径。查店每页最多 10 家，使用 offset/next_offset 分页，未匹配停问；DKA 规则摘录单次最多 4000 字；仅返回白名单字段与聚合，未获批小群体细分隐藏。',
    tools: guardedTools,
  });
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    storeSearchCache.clear();
    await server.close();
  };
  return Object.freeze({ server, close, context, verifyFinalSnapshot, checkSnapshotIdentity });
}
