/**
 * G03-WB-01·002 A 阶段临时验收：专用召回运行端（仅 3 项只读运行工具）。
 * 与日常候选二进制分离；所有放行由签名临时许可、权威撤回、唯一运行占用与构建绑定驱动。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  ACCEPTANCE_TOOLS,
  AcceptanceGuardError,
  appendAcceptanceEvent,
  assertAcceptanceLiveState,
  buildAcceptancePythonGuard,
  claimAcceptanceRole,
  loadAcceptanceContext,
} from '@ao/core';
import type { AcceptanceContext, AcceptanceEnvironment } from '@ao/core';
import { openRecallStore } from '@ao/core';
import type { RecallStore } from '@ao/core';
import { createMcpServer } from '../server.js';
import type { ToolDefinition, ToolInvocationResult } from '../server.js';
import { createSyntheticRuntimeBundleSource } from '../runtime/bundles.js';
import { createRecallRuntimeTools, createReportAggregateCache } from '../runtime/recall-tools.js';
import type { ReportAggregateCache } from '../runtime/recall-tools.js';
import { ACCEPTANCE_PY_GUARD_ENV } from '../runtime/recall-parquet-adapter.js';
import type { RecallParquetAdapter } from '../runtime/recall-parquet-adapter.js';
import {
  assertAcceptancePreviewPortEnv,
  assertAcceptanceSourceEnvPaths,
  assertNoFormalExportEnv,
  assertSnapshotIdentities,
  assertRuntimeDeliveryEnv,
  createAcceptanceProfileLoader,
  verifyAcceptanceSnapshot,
  verifyAcceptanceSources,
} from './profile.js';

export const RECALL_ACCEPTANCE_RUNTIME_SERVER_NAME = 'recall-acceptance-runtime-mcp';
export const RECALL_ACCEPTANCE_RUNTIME_SERVER_VERSION = '0.1.0';

const ACCEPTANCE_RUNTIME_TOOLS = new Set<string>(ACCEPTANCE_TOOLS);
const OUT_OF_SCOPE_RECALL_TOOLS = [
  'ao_recall_anomaly_review',
  'ao_recall_issue_batch',
  'ao_recall_review_batch',
] as const;

function fail(message: string): never {
  throw new AcceptanceGuardError('ACCEPTANCE_SCOPE_INVALID', message);
}

function canonicalPath(path: string): string {
  try { return realpathSync.native(path); } catch { return resolve(path); }
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function isSamePhysicalFile(a: string, b: string): boolean {
  if (canonicalPath(a) === canonicalPath(b)) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  const sa = statSync(a, { bigint: true });
  const sb = statSync(b, { bigint: true });
  return sa.dev === sb.dev && sa.ino === sb.ino;
}

/** 只读检查库内用户表行数；拒绝任何已有业务状态的库，不放行正式/通用库。 */
function assertRecallStoreIsEmpty(dbPath: string): void {
  if (!existsSync(dbPath)) return;
  const st = lstatSync(dbPath);
  if (!st.isFile() || st.isSymbolicLink()) {
    fail('召回专用运行库必须为独立普通文件，禁止符号链接或目录');
  }
  if (st.nlink > 1) fail('召回专用运行库不得为硬链接');
  if (st.size === 0) return;
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
  } catch {
    fail('召回专用运行库无法以只读方式打开，拒绝继续');
  }
  try {
    db.exec('PRAGMA query_only = ON');
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    ).all() as Array<{ name: string }>;
    for (const { name } of tables) {
      const quoted = name.replaceAll('"', '""');
      const row = db.prepare(`SELECT COUNT(*) AS n FROM "${quoted}"`).get() as { n: number | bigint };
      if (Number(row.n) > 0) {
        fail('召回专用运行库必须为空库，检测到已有裁决或其他非空业务表');
      }
    }
  } finally {
    db.close();
  }
}

export interface AcceptanceRuntimePreconditions {
  readonly recallDbPath: string;
  readonly genericDbPath: string;
  readonly deliveryDir: string;
}

export function assertAcceptanceRuntimeDbAndPaths(
  permit: Parameters<typeof assertRuntimeDeliveryEnv>[0],
  env: AcceptanceEnvironment,
): AcceptanceRuntimePreconditions {
  assertNoFormalExportEnv(env);
  assertAcceptanceSourceEnvPaths(permit, env);
  const { evidenceRoot, deliveryDir } = assertRuntimeDeliveryEnv(permit, env);
  assertAcceptancePreviewPortEnv(permit, env);

  const recallDb = (env['AO_RECALL_RUNTIME_DB_PATH'] ?? '').trim();
  if (recallDb === '' || !isAbsolute(recallDb)) {
    fail('临时验收运行端必须显式配置 AO_RECALL_RUNTIME_DB_PATH 绝对路径（证据根内空白库）');
  }
  const genericDb = (env['AO_RUNTIME_DB_PATH'] ?? '').trim();
  if (genericDb === '' || !isAbsolute(genericDb)) {
    fail('临时验收运行端必须显式配置 AO_RUNTIME_DB_PATH 以核对与通用库的物理隔离');
  }
  if (isSamePhysicalFile(genericDb, recallDb)) {
    fail('召回专用运行库不得与通用 AO_RUNTIME_DB_PATH 指向同一文件（含同路径、软链接或硬链接）');
  }
  const recallCanonical = existsSync(recallDb)
    ? realpathSync.native(recallDb)
    : (existsSync(dirname(recallDb))
      ? join(realpathSync.native(dirname(recallDb)), basename(recallDb))
      : resolve(recallDb));
  if (!isInside(evidenceRoot, recallCanonical)) {
    fail('临时验收召回运行库必须位于许可绑定的证据根内');
  }
  assertRecallStoreIsEmpty(recallDb);
  return { recallDbPath: recallDb, genericDbPath: genericDb, deliveryDir };
}

export async function assertAcceptancePreviewHealth(
  permit: Parameters<typeof assertRuntimeDeliveryEnv>[0],
  env: AcceptanceEnvironment,
): Promise<void> {
  const { baseUrl } = assertAcceptancePreviewPortEnv(permit, env);
  let health: Record<string, unknown>;
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('health status');
    health = (await res.json()) as Record<string, unknown>;
  } catch {
    fail('临时验收预览健康检查失败；禁止连接或回退正式 18799 服务');
  }
  if (health['ok'] !== true || health['service'] !== 'ao-recall-decision' ||
      health['read_only_preview'] !== true) {
    fail('临时验收预览服务未处于显式只读模式或身份不符');
  }
}

function hiddenDenyTool(name: string): ToolDefinition {
  return {
    name,
    description: '临时验收未授权使用该召回操作',
    inputSchema: { type: 'object', additionalProperties: true },
    handler: (): ToolInvocationResult => ({
      ok: false,
      output: {
        error: {
          code: 'RECALL_INPUT_INVALID',
          message: `临时验收未授权使用 ${name}（异常列表、批次、签发、审批、导出、历史读取、复盘写入与补导均关闭）`,
          recovery_action: 'STOP_AND_DISCLOSE_CAPABILITY_GAPS',
        },
      },
    }),
  };
}


export interface RecallAcceptanceRuntimeServerOptions {
  readonly env?: AcceptanceEnvironment;
  readonly executablePath?: string;
  readonly now?: () => Date;
  readonly recallAdapter?: RecallParquetAdapter;
  readonly reportAggregateCache?: ReportAggregateCache;
}

export interface RecallAcceptanceRuntimeServer {
  readonly server: Server;
  readonly close: () => Promise<void>;
  readonly context: AcceptanceContext;
  readonly verifyFinalSnapshot: () => void;
  readonly checkSnapshotIdentity: () => void;
}

export async function createRecallAcceptanceRuntimeServer(
  options: RecallAcceptanceRuntimeServerOptions = {},
): Promise<RecallAcceptanceRuntimeServer> {
  const env = options.env ?? process.env;
  const executablePath = options.executablePath ?? process.argv[1] ?? '';
  const nowFn = options.now ?? (() => new Date());
  const context = loadAcceptanceContext({
    env,
    role: 'runtime',
    executablePath,
    now: nowFn(),
  });
  // 打开快照包前完成：来源静态核验、环境隔离、预览身份、空库检查、唯一运行原子占用。
  verifyAcceptanceSources(context.permit, env);
  const preconditions = assertAcceptanceRuntimeDbAndPaths(context.permit, env);
  if (options.recallAdapter === undefined) await assertAcceptancePreviewHealth(context.permit, env);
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

  const guardEnv: AcceptanceEnvironment = {
    ...env,
    [ACCEPTANCE_PY_GUARD_ENV]: buildAcceptancePythonGuard(context),
  };
  const profileLoader = createAcceptanceProfileLoader({
    env: guardEnv,
    role: 'runtime',
    executablePath,
    snapshotIdentities,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  profileLoader(guardEnv);

  let recallStore: RecallStore | null = null;
  let closed = false;
  const getRecallStore = (): RecallStore => {
    if (recallStore === null) {
      recallStore = openRecallStore(preconditions.recallDbPath);
    }
    return recallStore;
  };

  const runtimeContext = {
    bundleSource: createSyntheticRuntimeBundleSource(),
    getStore: () => {
      throw new Error('临时验收专用运行端不得打开通用运行库');
    },
    ...(options.now === undefined ? {} : { now: options.now }),
  };
  const reportAggregateCache = options.reportAggregateCache ?? createReportAggregateCache();
  const rawTools = createRecallRuntimeTools({
    runtimeContext,
    getRecallStore,
    ...(options.recallAdapter === undefined ? {} : { recallAdapter: options.recallAdapter }),
    env: guardEnv,
    profileLoader,
    reportAggregateCache,
  }).filter((tool) => ACCEPTANCE_RUNTIME_TOOLS.has(tool.name));
  const guardedTools = rawTools.map((tool) => Object.freeze({
    ...tool,
    handler: async (args: Readonly<Record<string, unknown>>): Promise<ToolInvocationResult> => {
      try {
        profileLoader(guardEnv);
        const result = await tool.handler(args);
        profileLoader(guardEnv);
        if (!result.ok) reportAggregateCache.clear();
        return result;
      } catch (error) {
        reportAggregateCache.clear();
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
              message: '临时验收运行端调用失败',
            },
          },
        };
      }
    },
  }));
  const hiddenTools = OUT_OF_SCOPE_RECALL_TOOLS.map((name) => hiddenDenyTool(name));
  const server = createMcpServer({
    name: RECALL_ACCEPTANCE_RUNTIME_SERVER_NAME,
    version: RECALL_ACCEPTANCE_RUNTIME_SERVER_VERSION,
    instructions:
      'AO 临时验收只读运行端（G03-WB-01·002）：仅注册 ao_recall_origin_matrix、ao_recall_dormant_pool、ao_recall_diagnosis_report；写/审批/导出/历史/复盘工具不可发现且直接调用受控拒绝。仅按许可内合成/真实只读范围运行，输出仅白名单聚合与统一口径披露；禁止本机路径、凭据、会员明细、原始日志及未获批细分进入模型。',
    tools: guardedTools,
    hiddenTools,
  });
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    reportAggregateCache.clear();
    try {
      await server.close();
    } finally {
      const current = recallStore;
      recallStore = null;
      current?.close();
    }
  };
  return Object.freeze({ server, close, context, verifyFinalSnapshot, checkSnapshotIdentity });
}
