/**
 * 日常只读候选：专用召回运行端 MCP（只注册 3 项召回只读工具）。
 * 使用独立召回运行库，不共享通用 8 工具库；越界召回写/历史工具列入隐藏拒绝层。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openRecallStore } from '@ao/core';
import type { RecallStore } from '@ao/core';
import { createMcpServer } from '../server.js';
import type { ToolDefinition, ToolInvocationResult } from '../server.js';
import { createSyntheticRuntimeBundleSource } from './bundles.js';
import { createRecallRuntimeTools } from './recall-tools.js';
import { resolveDecisionLoopbackOrigin } from './recall-delivery.js';
import { loadMonthlyProfile, monthlyAllowsTool } from '../upstream/recall-monthly.js';
import type { QualificationProfileLoader } from '../upstream/recall-monthly.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';

export const RECALL_RUNTIME_MCP_SERVER_NAME = 'recall-runtime-mcp';
export const RECALL_RUNTIME_MCP_SERVER_VERSION = '0.1.0';
export const AO_RECALL_RUNTIME_DB_PATH_ENV = 'AO_RECALL_RUNTIME_DB_PATH';
const DAILY_RUNTIME_TOOL_NAMES = new Set([
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_diagnosis_report',
]);
const OUT_OF_SCOPE_RECALL_TOOLS = [
  'ao_recall_anomaly_review',
  'ao_recall_issue_batch',
  'ao_recall_review_batch',
] as const;

function canonicalPath(path: string): string {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}

function isSamePhysicalFile(a: string, b: string): boolean {
  if (canonicalPath(a) === canonicalPath(b)) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  const sa = statSync(a, { bigint: true });
  const sb = statSync(b, { bigint: true });
  return sa.dev === sb.dev && sa.ino === sb.ino;
}

/** 只读检查库内用户表行数，拒绝带入已有业务状态；不读取任何业务行内容。 */
function assertRecallStoreIsEmpty(dbPath: string): void {
  if (!existsSync(dbPath) || statSync(dbPath).size === 0) return;
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON');
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    ).all() as Array<{ name: string }>;
    for (const { name } of tables) {
      const quoted = name.replaceAll('"', '""');
      const row = db.prepare(`SELECT COUNT(*) AS n FROM "${quoted}"`).get() as { n: number | bigint };
      if (Number(row.n) > 0) {
        throw new Error('召回专用运行库必须为空库或另行批准的等价只读源，检测到已有业务状态');
      }
    }
  } finally {
    db.close();
  }
}

export interface RecallDailyRuntimeServerOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly profileLoader?: QualificationProfileLoader;
  readonly getRecallStore?: () => RecallStore;
  readonly recallAdapter?: RecallParquetAdapter;
  readonly now?: () => Date;
  readonly verifyPreview?: boolean;
}

export interface RecallDailyRuntimeServer {
  readonly server: Server;
  readonly close: () => Promise<void>;
}

function hiddenDenyTool(name: string): ToolDefinition {
  return {
    name,
    description: '日常只读候选未授权使用该召回操作',
    inputSchema: { type: 'object', additionalProperties: true },
    handler: (): ToolInvocationResult => ({
      ok: false,
      output: {
        error: {
          code: 'RECALL_INPUT_INVALID',
          message: `日常只读候选未授权使用 ${name}（异常列表、批次、签发、审批、导出、历史读取、复盘写入与补导均关闭）`,
          recovery_action: 'STOP_AND_DISCLOSE_CAPABILITY_GAPS',
        },
      },
    }),
  };
}

export async function createRecallDailyRuntimeServer(
  options: RecallDailyRuntimeServerOptions = {},
): Promise<RecallDailyRuntimeServer> {
  const env = options.env ?? process.env;
  const injectedProfile = options.profileLoader !== undefined;
  if (!injectedProfile) {
    const recallDb = (env[AO_RECALL_RUNTIME_DB_PATH_ENV] ?? '').trim();
    if (recallDb === '') {
      throw new Error(`日常召回运行端必须显式配置 ${AO_RECALL_RUNTIME_DB_PATH_ENV}（独立召回空库）`);
    }
    const genericDb = (env['AO_RUNTIME_DB_PATH'] ?? '').trim();
    if (genericDb !== '' && isSamePhysicalFile(genericDb, recallDb)) {
      throw new Error('召回专用运行库不得与通用 AO_RUNTIME_DB_PATH 指向同一文件（含链接/硬链接）');
    }
    assertRecallStoreIsEmpty(recallDb);
    if ((env['AO_RECALL_EXPORT_DIR'] ?? '').trim() !== '' ||
        (env['AO_RECALL_HMAC_KEY_PATH'] ?? '').trim() !== '') {
      throw new Error('日常召回运行端不得注入正式导出目录或 HMAC 密钥路径');
    }
    if ((env['DDA_CONTRACT_PATH'] ?? '').trim() === '' ||
        (env['DOA_ROOT'] ?? '').trim() === '' || (env['DKA_ROOT'] ?? '').trim() === '') {
      throw new Error('日常召回运行端必须同时配置 DDA_CONTRACT_PATH、DOA_ROOT 与 DKA_ROOT');
    }
  }
  const profileLoader = options.profileLoader ?? loadMonthlyProfile;
  const profile = profileLoader(env);
  if (options.verifyPreview !== false) {
    const origin = resolveDecisionLoopbackOrigin(env, { requireExplicit: true, forbidFormalPort: true });
    let health: Record<string, unknown>;
    try {
      const res = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`health status ${String(res.status)}`);
      health = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new Error('日常召回预览健康检查失败；拒绝连接或回退到旧服务');
    }
    if (health['ok'] !== true || health['service'] !== 'ao-recall-decision' ||
        health['read_only_preview'] !== true) {
      throw new Error('日常召回预览服务未处于显式只读模式');
    }
  }
  if (!injectedProfile && !monthlyAllowsTool(profile, 'ao_recall_origin_matrix')) {
    // 候选 effective_tools 为空：服务可启动做静态校验，但所有工具调用将受控拒绝。
  }
  let recallStore: RecallStore | null = null;
  let closed = false;
  const getRecallStore = options.getRecallStore ?? (() => {
    if (recallStore === null) {
      recallStore = openRecallStore(env[AO_RECALL_RUNTIME_DB_PATH_ENV]);
    }
    return recallStore;
  });
  const context = {
    runtimeContext: {
      bundleSource: createSyntheticRuntimeBundleSource(),
      getStore: () => {
        throw new Error('召回专用运行端不得打开通用运行库');
      },
      ...(options.now === undefined ? {} : { now: options.now }),
    },
    getRecallStore,
    ...(options.recallAdapter === undefined ? {} : { recallAdapter: options.recallAdapter }),
    env,
    profileLoader,
  };
  const allTools = createRecallRuntimeTools(context).filter((t) => DAILY_RUNTIME_TOOL_NAMES.has(t.name));
  const hiddenTools = OUT_OF_SCOPE_RECALL_TOOLS.map((name) => hiddenDenyTool(name));
  const server = createMcpServer({
    name: RECALL_RUNTIME_MCP_SERVER_NAME,
    version: RECALL_RUNTIME_MCP_SERVER_VERSION,
    instructions: 'AO 日常只读候选召回运行端：仅注册 ao_recall_origin_matrix、ao_recall_dormant_pool、ao_recall_diagnosis_report；写/审批/导出/历史/复盘工具不可发现且直接调用受控拒绝。输出仅白名单聚合与统一口径披露；报告优先本机展示，若回显则每次独立随机别名与无凭据回环链接，别名与月份/门店/参数无关；禁止本机路径、凭据、会员明细、原始日志及未获批细分进入模型。',
    tools: allTools,
    hiddenTools,
  });
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await server.close();
    } finally {
      const current = recallStore;
      recallStore = null;
      current?.close();
    }
  };
  return Object.freeze({ server, close });
}
