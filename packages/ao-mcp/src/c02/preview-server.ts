/**
 * G03-WB-01/002-C02 方案 A 专用隔离预览 MCP 服务器。
 *
 * - 与正式日常、合成与旧 A/B 验收入口完全隔离。
 * - 仅开放 dda_get_member_snapshot_meta、dka_get_recall_rules、ao_recall_issue_batch（限 preview）。
 * - 首次读包前原子独占消费（c02-consumption-state.json），仅准一次预览与一次隔离库凭证写入。
 * - 返回输出彻底剥离 gate_token 明文与门店明文编码，仅保留脱敏聚合与校验摘要。
 * - 任何退出均关闭本次单次权限，不支持断点重跑或复用。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  C02_ALLOWED_TOOLS,
  C02_RUNTIME_DB_PATH_ENV,
  C02_STATE_ROOT_DEFAULT,
  C02_TRUST_ROOT_DEFAULT,
  PINNED_C02_TRUSTED_ISSUERS,
  RecallKernelError,
  assertC02ConsumptionActive,
  assertC02PreviewParams,
  claimC02SingleExecution,
  closeC02Execution,
  computeC02DbPathSha256,
  openRecallStore,
  recordC02PreviewCompleted,
  recordC02PreviewStart,
  sha256Hex,
} from '@ao/core';
import type { BatchSegmentSpec, LoadedC02Qualification, PinnedC02IssuerKey, RecallStore } from '@ao/core';
import { createMcpServer } from '../server.js';
import type { ToolDefinition, ToolInvocationResult } from '../server.js';
import { createSyntheticRuntimeBundleSource } from '../runtime/bundles.js';
import { createRecallRuntimeTools } from '../runtime/recall-tools.js';
import type { RecallParquetAdapter } from '../runtime/recall-parquet-adapter.js';
import { createRecallUpstreamTools } from '../upstream/recall-tools.js';
import { createUpstreamReadonlyProviderFromEnv } from '../upstream/server.js';
import type { UpstreamReadonlyProvider } from '../upstream/provider.js';
import { loadC02IsolatedPreviewProfileWithContext } from '../upstream/recall-c02-preview.js';

export const RECALL_C02_PREVIEW_SERVER_NAME = 'recall-c02-preview-mcp';
export const RECALL_C02_PREVIEW_SERVER_VERSION = '0.1.0';

const ALLOWED_TOOL_SET = new Set<string>(C02_ALLOWED_TOOLS);
const HIDDEN_DENY_TOOLS = [
  'dda_search_stores',
  'ao_recall_origin_matrix',
  'ao_recall_dormant_pool',
  'ao_recall_diagnosis_report',
  'ao_recall_anomaly_review',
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

function assertEmptyIsolatedDb(dbPath: string): void {
  if (!existsSync(dbPath)) return;
  const st = lstatSync(dbPath);
  if (!st.isFile() || st.isSymbolicLink()) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离运行库必须是普通文件，禁止符号链接');
  }
  if (st.nlink > 1) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离运行库不得为硬链接');
  }
  if (st.size === 0) return;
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
        throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离运行库必须为空库，检测到已有记录');
      }
    }
  } finally {
    db.close();
  }
}

function readIsolatedDbTableCounts(dbPath: string): Readonly<Record<string, number>> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON');
    const counts: Record<string, number> = {};
    for (const table of [
      'ao_recall_gate_token',
      'ao_recall_batch',
      'ao_recall_approval',
      'ao_recall_review',
      'ao_recall_anomaly_ruling',
    ]) {
      const exists = db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
      ).get(table);
      if (!exists) {
        counts[table] = 0;
        continue;
      }
      const row = db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number | bigint };
      counts[table] = Number(row.n);
    }
    return Object.freeze(counts);
  } finally {
    db.close();
  }
}

function assertCleanC02Env(env: Readonly<Record<string, string | undefined>>): string {
  for (const forbidden of [
    'AO_RECALL_EXPORT_DIR',
    'AO_RECALL_HMAC_KEY_PATH',
    'AO_RECALL_DELIVERY_DIR',
  ]) {
    if ((env[forbidden] ?? '').trim() !== '') {
      throw new RecallKernelError('RECALL_INPUT_INVALID', `C02 隔离预览环境禁止配置 ${forbidden}`);
    }
  }
  const decisionUrl = (env['AO_RECALL_DECISION_BASE_URL'] ?? '').trim();
  if (decisionUrl.includes('18799')) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离预览禁止引用正式 18799 服务');
  }
  for (const reqKey of ['DDA_CONTRACT_PATH', 'DOA_ROOT', 'DKA_ROOT', 'AO_RECALL_SNAPSHOTS_DIR']) {
    if ((env[reqKey] ?? '').trim() === '') {
      throw new RecallKernelError('RECALL_INPUT_INVALID', `C02 隔离预览必须配置 ${reqKey}`);
    }
  }
  // 校验路径格式与与通用/历史库隔离
  computeC02DbPathSha256(env);
  const dbPath = (env[C02_RUNTIME_DB_PATH_ENV] ?? '').trim();
  const genericDb = (env['AO_RUNTIME_DB_PATH'] ?? '').trim();
  if (genericDb !== '' && isSamePhysicalFile(genericDb, dbPath)) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离库不得与通用库相同');
  }
  assertEmptyIsolatedDb(dbPath);
  return dbPath;
}

function hiddenDenyTool(name: string): ToolDefinition {
  return {
    name,
    description: 'C02 专用隔离预览未授权该工具',
    inputSchema: { type: 'object', additionalProperties: true },
    handler: (): ToolInvocationResult => ({
      ok: false,
      output: {
        error: {
          code: 'RECALL_INPUT_INVALID',
          message: `C02 专用隔离预览拒绝调用未授权工具：${name}`,
          recovery_action: 'STOP_AND_DISCLOSE_CAPABILITY_GAPS',
        },
      },
    }),
  };
}

function sanitizeC02PreviewOutput(
  raw: ToolInvocationResult,
  dbCounts: Readonly<Record<string, number>>,
): ToolInvocationResult {
  if (!raw.ok || typeof raw.output !== 'object' || raw.output === null) return raw;
  const envelope = raw.output as Record<string, unknown>;
  const data = (envelope['data'] ?? {}) as Record<string, unknown>;
  const strataRaw = Array.isArray(data['strata']) ? data['strata'] : [];
  const strata = strataRaw.map((item) => {
    const s = (item ?? {}) as Record<string, unknown>;
    const sc = typeof s['store_code'] === 'string' ? s['store_code'] : '';
    return {
      store_code_sha256: sha256Hex(sc),
      bucket: s['bucket'],
      eligible_count: s['eligible_count'],
      treatment_count: s['treatment_count'],
      control_count: s['control_count'],
      no_lift: s['no_lift'],
    };
  });
  const sanitizedData = {
    work_order_id: 'G03-WB-01/002-C02',
    list_purpose: 'operational_candidate_list',
    contact_eligibility_assessed: false,
    run_id: data['run_id'],
    gate_token_redacted: true,
    expires_at: data['expires_at'],
    stat_month: data['stat_month'],
    max_observation_month: '2026-10',
    seed: data['seed'],
    holdout_ratio: data['holdout_ratio'],
    summary_digest: data['summary_digest'],
    strata,
    total_treatment_count: data['total_treatment_count'],
    total_control_count: data['total_control_count'],
    data_readiness: data['data_readiness'],
    dda_contract_version: data['dda_contract_version'],
    declared_gaps: data['declared_gaps'],
    doa_validation: data['doa_validation'],
    isolated_db_row_counts: dbCounts,
  };
  return {
    ok: true,
    output: {
      ok: true,
      data: sanitizedData,
      traceability: envelope['traceability'],
    },
    structuredContent: sanitizedData,
  };
}

export interface RecallC02PreviewServerOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly trustRootDir?: string;
  readonly stateRootDir?: string;
  readonly runtimeRootDir?: string;
  readonly now?: () => Date;
  readonly provider?: UpstreamReadonlyProvider;
  readonly recallAdapter?: RecallParquetAdapter;
  /** 仅限隔离合成测试代码注入测试签发公钥；真实 bin 永不传入此参数。 */
  readonly pinnedIssuers?: readonly PinnedC02IssuerKey[];
}

export interface RecallC02PreviewServer {
  readonly server: Server;
  readonly qualification: LoadedC02Qualification;
  readonly close: (exitStatus?: string) => Promise<void>;
}

export function createRecallC02PreviewServer(
  options: RecallC02PreviewServerOptions = {},
): RecallC02PreviewServer {
  const env = options.env ?? process.env;
  const nowFn = options.now ?? (() => new Date());
  const trustRootDir = options.trustRootDir ?? C02_TRUST_ROOT_DEFAULT;
  const stateRootDir = options.stateRootDir ?? C02_STATE_ROOT_DEFAULT;
  const pinnedIssuers = options.pinnedIssuers ?? PINNED_C02_TRUSTED_ISSUERS;

  const dbPath = assertCleanC02Env(env);
  const loadOpts = {
    trustRootDir,
    stateRootDir,
    ...(options.runtimeRootDir === undefined ? {} : { runtimeRootDir: options.runtimeRootDir }),
    pinnedIssuers,
    now: nowFn(),
  };

  // 先做无副作用资格核验（不读真实 002 快照），通过后再原子占用唯一机会。
  const preCheck = loadC02IsolatedPreviewProfileWithContext(env, {
    ...loadOpts,
    verifySnapshotFiles: false,
  });
  claimC02SingleExecution(preCheck.qualification, nowFn());

  let qualification: LoadedC02Qualification = preCheck.qualification;
  let initialProfile;
  try {
    // 原子占用后才执行包含真实 002 快照完整性校验的完整加载。
    const loaded = loadC02IsolatedPreviewProfileWithContext(env, {
      ...loadOpts,
      verifySnapshotFiles: true,
    });
    qualification = loaded.qualification;
    initialProfile = loaded.profile;
    assertC02ConsumptionActive(qualification);
  } catch (error) {
    try { closeC02Execution(qualification, 'closed_init_failed', nowFn()); } catch { /* preserve original error */ }
    throw error;
  }

  let recallStore: RecallStore | null = null;
  let closed = false;

  const getRecallStore = (): RecallStore => {
    if (recallStore === null) {
      recallStore = openRecallStore(dbPath);
    }
    return recallStore;
  };

  const liveProfileLoader = (targetEnv: Readonly<Record<string, string | undefined>>) => {
    const fresh = loadC02IsolatedPreviewProfileWithContext(targetEnv, {
      trustRootDir,
      stateRootDir,
      ...(options.runtimeRootDir === undefined ? {} : { runtimeRootDir: options.runtimeRootDir }),
      pinnedIssuers,
      now: nowFn(),
      verifySnapshotFiles: false,
    });
    if (fresh.qualification.qualificationSha256 !== qualification.qualificationSha256) {
      throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 资格文件在运行期内发生漂移');
    }
    assertC02ConsumptionActive(fresh.qualification);
    return fresh.profile;
  };

  const provider = options.provider ?? createUpstreamReadonlyProviderFromEnv(env);
  const upstreamTools = createRecallUpstreamTools(provider, env, {
    profileLoader: liveProfileLoader,
  }).filter((tool) => ALLOWED_TOOL_SET.has(tool.name));

  const runtimeTools = createRecallRuntimeTools({
    runtimeContext: {
      bundleSource: createSyntheticRuntimeBundleSource(),
      getStore: () => {
        throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离预览禁止打开通用运行库');
      },
      now: nowFn,
    },
    getRecallStore,
    ...(options.recallAdapter === undefined ? {} : { recallAdapter: options.recallAdapter }),
    env,
    profileLoader: liveProfileLoader,
  }).filter((tool) => ALLOWED_TOOL_SET.has(tool.name));

  const guardedTools: ToolDefinition[] = [...upstreamTools, ...runtimeTools].map((tool) =>
    Object.freeze({
      ...tool,
      handler: async (args: Readonly<Record<string, unknown>>): Promise<ToolInvocationResult> => {
        try {
          if (closed) {
            return {
              ok: false,
              output: { error: { code: 'RECALL_INPUT_INVALID', message: 'C02 单次执行已关闭' } },
            };
          }
          liveProfileLoader(env);
          if (tool.name !== 'ao_recall_issue_batch') {
            const res = await tool.handler(args);
            liveProfileLoader(env);
            return res;
          }
          // ao_recall_issue_batch 严格限于一次 preview
          if (args['action'] !== 'preview') {
            return {
              ok: false,
              output: {
                error: {
                  code: 'RECALL_INPUT_INVALID',
                  message: 'C02 专用隔离预览仅允许 action=preview，拒绝 issue/export 及任何写入',
                  recovery_action: 'STOP_AND_DISCLOSE_CAPABILITY_GAPS',
                },
              },
            };
          }
          const statMonth = typeof args['stat_month'] === 'string' ? args['stat_month'].trim() : '';
          const holdoutRatio = typeof args['holdout_ratio'] === 'number' ? args['holdout_ratio'] : 0.2;
          const segments = Array.isArray(args['segments']) ? (args['segments'] as BatchSegmentSpec[]) : [];
          assertC02PreviewParams(initialProfile.c02PreviewGrant!, statMonth, holdoutRatio, segments);

          // 预占唯一预览次数（失败或崩溃亦不可重跑）
          recordC02PreviewStart(qualification, nowFn());
          const rawRes = await tool.handler(args);
          if (!rawRes.ok) {
            return rawRes;
          }
          const counts = readIsolatedDbTableCounts(dbPath);
          if (counts['ao_recall_gate_token'] !== 1 ||
              counts['ao_recall_batch'] !== 0 ||
              counts['ao_recall_approval'] !== 0 ||
              counts['ao_recall_review'] !== 0 ||
              counts['ao_recall_anomaly_ruling'] !== 0) {
            throw new RecallKernelError('RECALL_INPUT_INVALID', 'C02 隔离库写入计数越界');
          }
          recordC02PreviewCompleted(qualification, nowFn());
          return sanitizeC02PreviewOutput(rawRes, counts);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'C02 隔离预览执行失败';
          return {
            ok: false,
            output: {
              error: {
                code: error instanceof RecallKernelError ? error.code : 'RECALL_INPUT_INVALID',
                message,
              },
            },
          };
        }
      },
    }),
  );

  const server = createMcpServer({
    name: RECALL_C02_PREVIEW_SERVER_NAME,
    version: RECALL_C02_PREVIEW_SERVER_VERSION,
    instructions:
      'G03-WB-01/002-C02 专用一次性隔离预览端：仅注册 dda_get_member_snapshot_meta、dka_get_recall_rules、ao_recall_issue_batch（限 action=preview、2026-10、B2、all、0.20）。严格截期不读 11 月观察，不暴露 gate_token 或门店/会员明文；退出即永久关闭。',
    tools: guardedTools,
    hiddenTools: HIDDEN_DENY_TOOLS.map((name) => hiddenDenyTool(name)),
  });

  const close = async (exitStatus = 'closed'): Promise<void> => {
    if (closed) return;
    closed = true;
    try {
      await server.close();
    } finally {
      const current = recallStore;
      recallStore = null;
      current?.close();
      try { closeC02Execution(qualification, exitStatus, nowFn()); } catch { /* ignore already closed */ }
    }
  };

  return Object.freeze({ server, qualification, close });
}
