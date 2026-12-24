/**
 * 运行态 5 个召回工具 handler（R2 / Issue #36）：
 * - `ao_recall_origin_matrix`
 * - `ao_recall_dormant_pool`
 * - `ao_recall_anomaly_review`（仅 `list`，无任何审批或阈值修改动作）
 * - `ao_recall_issue_batch`（仅 `preview` / `issue` / `export`，无 `approve`）
 * - `ao_recall_review_batch`
 *
 * 所有返回前均校验无 `member_key` / 手机号泄露（I5）；不暴露任何人类签核写入路径（I1/I3）。
 */
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  RecallKernelError,
  RuntimeStoreError,
  assertAllowlistedMetrics,
  assertC02PreviewParams,
  assertDailyStoreScope,
  assertNoPiiPayload,
  assertSnapshotQuality,
  buildDormantPool,
  buildOriginMatrix,
  canonicalJson,
  createTraceability,
  evaluateAnomalyCandidates,
  exportRecallBatch,
  isRecall002Binding,
  isRecall002C02PreviewBinding,
  isDailyExternalKnowledgeWindowActive,
  isHistoricalDailyBatchSourceCompatible,
  isRecall002DailyBinding,
  issueRecallBatch,
  previewRecallBatch,
  reviewRecallBatch,
  sha256Hex,
  shiftMonth,
  successEnvelope,
} from '@ao/core';
import type {
  AoEnvelope,
  BatchSegmentSpec,
  DormantBucketSummary,
  ExportBatchData,
  OriginMatrixRow,
  RecallBucket,
  RecallStore,
  StoredBatchRecord,
  ReviewBatchData,
  UpstreamRef,
} from '@ao/core';
import { RECALL_RUNTIME_TOOL_SCHEMAS } from '../schemas/recall.js';
import type { RecallRuntimeToolName } from '../schemas/recall.js';
import type { ToolDefinition, ToolHandler, ToolInvocationResult } from '../server.js';
import { RuntimeToolError } from './hydrate.js';
import {
  AO_RECALL_DELIVERY_DIR_ENV,
  exportRecallDeliveryPack,
  exportReviewDeliveryPackForInitialCommitDetailed,
  prepareRecallDiagnosisHtmlReport,
  resolveRecallDeliveryDir,
  recomputeSummaryDigest,
} from './recall-delivery.js';
import type { DeliveryOriginRowSummary } from './recall-delivery.js';
import { buildDiagnosisPlainConclusions } from './recall-report-html.js';
import {
  buildStrataOutcomesForReview,
  createSyntheticRecallBundleSource,
} from './recall-bundles.js';
import type { RecallBundleSource } from './recall-bundles.js';
import {
  AO_DUCKDB_PYTHON_ENV,
  createParquetRecallAdapter,
  resolveSnapshotsDir,
} from './recall-parquet-adapter.js';
import { MONTHLY_UNSUPPORTED } from '../upstream/contract.js';
import { MONTHLY_PACKAGE, analysisBasisDisclosure, equalGaps, identityGapFor, monthlyAllowsAction, monthlyAllowsSyntheticAction, monthlyAllowsTool } from '../upstream/recall-monthly.js';
import { loadRuntimeQualificationProfile } from '../upstream/recall-daily-formal.js';
import { isSyntheticProfileEvidenceValid } from '../upstream/synthetic-evidence.js';
import type { QualificationProfileLoader, SyntheticFullFlowAction } from '../upstream/recall-monthly.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';
import { redactRecallModelText, sanitizeRecallModelResult } from './recall-model-projection.js';
export { redactRecallModelText, sanitizeRecallModelResult, sanitizeRecallModelValue } from './recall-model-projection.js';
import {
  RecallDoaGateError,
  resolveDoaShaclContext,
  validateAnomalyReviewWithDoa,
  validateBatchActionWithDoa,
  validateDeliveryManifestWithDoa,
  validateDormantPoolWithDoa,
  validateOriginMatrixWithDoa,
  validateReviewBatchWithDoa,
} from './recall-doa-gate.js';
import type { RecallDoaShaclContext } from './recall-doa-gate.js';
import type { RuntimeToolContext } from './tools.js';

export interface RecallRuntimeToolsContext {
  readonly runtimeContext: RuntimeToolContext;
  readonly getRecallStore: () => RecallStore;
  readonly recallBundleSource?: RecallBundleSource;
  readonly recallAdapter?: RecallParquetAdapter;
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** 仅测试构建/日常召回入口注入；生产入口默认固定资格加载器。 */
  readonly profileLoader?: QualificationProfileLoader;
  readonly reportAggregateCache?: ReportAggregateCache;
}

export interface ReportAggregateCacheEntry {
  readonly originPublicData: unknown;
  readonly originDoaValidation: unknown;
  readonly dormantPublicData: unknown;
  readonly dormantDoaValidation: unknown;
}

/** 验收受控进程内报告聚合缓存：只存同范围聚合，不存随机编号/链接/HTML/会员行。 */
export interface ReportAggregateCache {
  get(key: string): ReportAggregateCacheEntry | undefined;
  set(key: string, value: ReportAggregateCacheEntry): void;
  clear(): void;
}

const REPORT_DOA_EXCLUDED_FIELDS = new Set([
  'report_id', 'report_html_path', 'report_html_sha256', 'report_url',
]);
const REPORT_ID_PHONE_RE = /(?<!\d)\d{11}(?!\d)/;

/** 报告编号重抽避开 DOA 11 位数字/手机号模式；仅影响系统随机编号，不改变业务字段 PII 拦截。 */
export function createReportId(generate: () => string = () => randomBytes(8).toString('hex')): string {
  let value = generate();
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (/^[0-9a-f]{16}$/.test(value) && !REPORT_ID_PHONE_RE.test(`RPT-${value}`)) return `RPT-${value}`;
    value = generate();
  }
  throw new RuntimeToolError('RUNTIME_INPUT_INVALID', '报告编号生成失败：重抽次数耗尽');
}

/** 报告随机编号/链接/HTML 摘要不进入 PII 形状扫描，避免随机十六进制触发手机号误报。 */
export function reportManifestForDoaValidation(
  manifest: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(Object.entries(manifest).filter(([key]) => !REPORT_DOA_EXCLUDED_FIELDS.has(key)));
}

export function createReportAggregateCache(): ReportAggregateCache {
  const store = new Map<string, ReportAggregateCacheEntry>();
  return {
    get(key) { return store.get(key); },
    set(key, value) { store.set(key, value); },
    clear() { store.clear(); },
  };
}

type ToolArgs = Readonly<Record<string, unknown>>;

const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/i;
const DECISION_BASE_URL_ENV = 'AO_RECALL_DECISION_BASE_URL';
const DEFAULT_DECISION_BASE_URL = 'http://127.0.0.1:18799';

function resolveDecisionBaseUrl(
  env: Readonly<Record<string, string | undefined>>,
  strictDaily = false,
): string {
  const raw = env[DECISION_BASE_URL_ENV];
  if (raw === undefined || raw.trim() === '') {
    if (strictDaily) invalid(`${DECISION_BASE_URL_ENV} 未显式配置，禁止回退默认正式服务`);
    return DEFAULT_DECISION_BASE_URL;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    invalid(`${DECISION_BASE_URL_ENV} 格式无效：必须是 http://127.0.0.1:<port>`);
  }
  if (
    parsed.protocol !== 'http:' ||
    parsed.hostname !== '127.0.0.1' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    (parsed.pathname !== '/' && parsed.pathname !== '')
  ) {
    invalid(`${DECISION_BASE_URL_ENV} 必须严格为本机回环 http://127.0.0.1[:port]`);
  }
  if (strictDaily && parsed.port === '') {
    invalid(`${DECISION_BASE_URL_ENV} 必须显式指定非正式回环端口`);
  }
  if (strictDaily && parsed.port === '18799') {
    invalid(`${DECISION_BASE_URL_ENV} 禁止指向正式 18799 服务`);
  }
  return parsed.origin;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(message: string): never {
  throw new RuntimeToolError('RUNTIME_INPUT_INVALID', message);
}

function notFound(message: string): never {
  throw new RuntimeToolError('RUNTIME_ENTITY_NOT_FOUND', message);
}

function requireNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    invalid(`${field} 必须是非空字符串`);
  }
  return value.trim();
}

function optionalStringArray(value: unknown, field: string): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || v.trim() === '')) {
    invalid(`${field} 必须是非空字符串数组`);
  }
  return value.map((v) => (v as string).trim());
}

function optionalStoreCodes(value: unknown): readonly string[] | undefined {
  const codes = optionalStringArray(value, 'store_codes');
  if (codes === undefined) return undefined;
  if (codes.length === 0) invalid('store_codes 不能为空数组；如为全店分析请省略该参数');
  return [...new Set(codes)];
}

function assertNoRecallPiiOutput(envelope: AoEnvelope): void {
  assertNoPiiPayload(envelope, 'recall_mcp_output');
  const serialized = JSON.stringify(envelope);
  if (MEMBER_KEY_RE.test(serialized) || serialized.includes('"member_key"')) {
    throw new RecallKernelError(
      'PII_LEAK_BLOCKED',
      '召回 MCP 输出不得包含 member_key 会员行标识（I5 硬锁）',
    );
  }
}

function sanitizeErrorMessage(message: string): string {
  const placeholder = '[HEX64]';
  const hexMatches: string[] = [];
  const withHexTokens = message.replace(
    /(?<!mk_)(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi,
    (m) => {
      hexMatches.push(m);
      return `${placeholder}${String(hexMatches.length - 1)}__`;
    },
  );
  const redacted = withHexTokens
    .replace(/mk_[0-9a-f]{64}/gi, '[REDACTED_KEY]')
    .replace(/(?<![\d.])1[3-9]\d{9}(?!\d)/g, '[REDACTED_PHONE]')
    .replace(/(?<!\d)1[3-9]\d[-.\s]\d{4}[-.\s]\d{4}(?!\d)/g, '[REDACTED_PHONE]');
  return redacted.replace(/\[HEX64\](\d+)__/g, (_, idx) => hexMatches[Number(idx)] ?? '');
}

function invokeRecall(fn: () => ToolInvocationResult): ToolInvocationResult {
  try {
    return fn();
  } catch (error) {
    if (error instanceof RecallKernelError) {
      return {
        ok: false,
        output: {
          error: {
            code: error.code,
            message: sanitizeErrorMessage(error.message),
            recovery_action: error.recovery_action,
            ...(error.diagnostics ? { diagnostics: error.diagnostics } : {}),
          },
        },
      };
    }
    if (error instanceof RecallDoaGateError) {
      return {
        ok: false,
        output: {
          error: {
            code: error.code,
            message: sanitizeErrorMessage(error.message),
            ...(error.violations
              ? { diagnostics: { shape_id: error.shapeId, violations: error.violations } }
              : {}),
          },
        },
      };
    }
    if (error instanceof RuntimeToolError || error instanceof RuntimeStoreError) {
      return { ok: false, output: { error: { code: error.code, message: sanitizeErrorMessage(error.message) } } };
    }
    throw error;
  }
}

function envelopeOutput(envelope: AoEnvelope): ToolInvocationResult {
  assertNoRecallPiiOutput(envelope);
  return { ok: true, output: envelope, structuredContent: envelope.data };
}

function parseSegments(raw: unknown): readonly BatchSegmentSpec[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    invalid('segments 必须是非空分组数组');
  }
  return raw.map((item, idx) => {
    if (!isRecord(item)) invalid(`segments[${String(idx)}] 必须是对象`);
    const storeCode = requireNonEmptyString(item['store_code'], `segments[${String(idx)}].store_code`);
    const bucket = item['bucket'];
    if (bucket !== 'B1' && bucket !== 'B2' && bucket !== 'B3' && bucket !== 'B4') {
      invalid(`segments[${String(idx)}].bucket 必须是 B1 / B2 / B3 / B4`);
    }
    const tier = item['activity_tier'];
    if (tier !== 'high_freq_active' && tier !== 'other_member' && tier !== 'all') {
      invalid(`segments[${String(idx)}].activity_tier 必须是 high_freq_active / other_member / all`);
    }
    return { store_code: storeCode, bucket, activity_tier: tier };
  });
}

function parseUpstreamRef(raw: unknown): UpstreamRef | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) invalid('upstream_ref 必须是对象');
  const taskCode = requireNonEmptyString(raw['taskCode'], 'upstream_ref.taskCode');
  const handoffSequence = raw['handoffSequence'];
  const briefVersion = raw['briefVersion'];
  if (typeof handoffSequence !== 'number' || !Number.isInteger(handoffSequence) || handoffSequence < 1) {
    invalid('upstream_ref.handoffSequence 必须是正整数');
  }
  if (typeof briefVersion !== 'number' || !Number.isInteger(briefVersion) || briefVersion < 1) {
    invalid('upstream_ref.briefVersion 必须是正整数');
  }
  const handoffId = raw['handoffId'];
  if (handoffId !== undefined && (typeof handoffId !== 'string' || handoffId.trim() === '')) {
    invalid('upstream_ref.handoffId 必须是非空字符串');
  }
  return {
    taskCode,
    handoffSequence,
    briefVersion,
    ...(typeof handoffId === 'string' ? { handoffId: handoffId.trim() } : {}),
  };
}

interface LocalGateCustody {
  readonly gate_token: string;
  readonly seed: string;
  readonly snapshot_id: string;
  readonly stat_month: string;
  readonly expires_at_ms: number;
  batch_id: string | null;
}

export function createRecallRuntimeTools(
  ctx: RecallRuntimeToolsContext,
): readonly ToolDefinition[] {
  const bundles = ctx.recallBundleSource ?? createSyntheticRecallBundleSource();
  const nowOpts = ctx.runtimeContext.now === undefined ? {} : { now: ctx.runtimeContext.now };
  const env = ctx.env ?? {};
  // 进程内私有凭据托管：真实 gate_token 与 seed 永不经模型往返，也不可被可转发引用替代。
  const sessionGateCustody = new Map<string, LocalGateCustody>();
  const traceFor = (snapshotId: string, doaCtx: RecallDoaShaclContext) => {
    const snapshot = doaCtx.snapshot;
    if (!snapshot || snapshot.snapshot_id !== snapshotId) invalid('追踪缺少快照证据');
    const identity = {
      dda_snapshot_id: snapshotId, dda_contract_version: snapshot.dda_contract_version,
      doa_contract_version: doaCtx.monthly?.receipt.doa_contract_version ?? doaCtx.contractVersion,
    };
    const input = ctx.runtimeContext.traceability;
    for (const key of Object.keys(identity) as (keyof typeof identity)[]) {
      if (input?.[key] !== undefined && input[key] !== identity[key]) invalid('外部追踪与选用身份冲突');
    }
    const synthetic = doaCtx.monthly?.syntheticTest;
    if (synthetic !== undefined &&
        input?.synthetic_test_binding !== undefined &&
        canonicalJson(input.synthetic_test_binding) !== canonicalJson(synthetic)) {
      invalid('外部追踪与合成测试绑定冲突');
    }
    const daily = doaCtx.monthly?.dailyGrant;
    if (daily !== undefined &&
        input?.daily_binding !== undefined &&
        canonicalJson(input.daily_binding) !== canonicalJson(daily)) {
      invalid('外部追踪与日常正式资格绑定冲突');
    }
    const c02 = doaCtx.monthly?.c02PreviewGrant;
    if (c02 !== undefined &&
        input?.c02_preview_binding !== undefined &&
        canonicalJson(input.c02_preview_binding) !== canonicalJson(c02)) {
      invalid('外部追踪与 C02 隔离预览资格绑定冲突');
    }
    return {
      ao_rule_version: '1.0.0', external_model_version: 'N/A', ...input, ...identity,
      ...(synthetic === undefined ? {} : { synthetic_test_binding: synthetic }),
      ...(daily === undefined ? {} : { daily_binding: daily }),
      ...(c02 === undefined ? {} : { c02_preview_binding: c02 }),
    };
  };
  const isMonthlyConfigured = (): boolean => {
    let monthlyConfigured = env['DDA_CONTRACT_PATH'] !== undefined;
    if (!monthlyConfigured) {
      try {
        const snapshotsDir = resolveSnapshotsDir(env);
        monthlyConfigured = snapshotsDir !== null && existsSync(join(snapshotsDir, MONTHLY_PACKAGE, 'manifest.json'));
      } catch {
        monthlyConfigured = true;
      }
    }
    return monthlyConfigured;
  };
  const profileFor = (): ReturnType<QualificationProfileLoader> =>
    ctx.profileLoader !== undefined
      ? ctx.profileLoader(env)
      : loadRuntimeQualificationProfile(env, nowForChecks());
  const nowForChecks = (): Date =>
    (ctx.runtimeContext.now === undefined ? new Date() : ctx.runtimeContext.now());
  const assertDailyProfileContext = (profile: ReturnType<QualificationProfileLoader>, now: Date): void => {
    const daily = profile.dailyGrant;
    if (daily === undefined) return;
    if (profile.receipt.status !== 'daily_formal_granted' ||
        !isRecall002DailyBinding(daily, { snapshotId: MONTHLY_PACKAGE, now }) ||
        daily.allowed_tools.length !== profile.allowedTools.length ||
        !daily.allowed_tools.every((tool) => profile.allowedTools.includes(tool))) {
      invalid('002 日常正式资格无效或已失效');
    }
    if (daily.term_type === 'until_revoked' &&
        !isDailyExternalKnowledgeWindowActive(profile.externalKnowledgeWindow, now)) {
      invalid('外部 DKA/DOA 知识锚点有效期已到期，长期资格仍有效但阻断受影响在线业务（需 DAPM 协调上游）');
    }
  };
  const assertC02ProfileContext = (profile: ReturnType<QualificationProfileLoader>, now: Date): void => {
    const c02 = profile.c02PreviewGrant;
    if (c02 === undefined) return;
    if (profile.receipt.status !== 'c02_isolated_preview_granted' ||
        profile.receipt.candidate_use !== 'c02_isolated_preview_granted' ||
        profile.receipt.daily_use !== false ||
        !isRecall002C02PreviewBinding(c02, { snapshotId: MONTHLY_PACKAGE, now }) ||
        c02.allowed_tools.length !== profile.allowedTools.length ||
        !c02.allowed_tools.every((tool) => profile.allowedTools.includes(tool))) {
      invalid('C02 专用隔离预览资格无效或已失效');
    }
  };
  const assertSyntheticSources = (profile: ReturnType<QualificationProfileLoader>): void => {
    const now = nowForChecks();
    if (profile.dailyGrant !== undefined) assertDailyProfileContext(profile, now);
    if (profile.c02PreviewGrant !== undefined) assertC02ProfileContext(profile, now);
    if (profile.syntheticTest === undefined) {
      if (profile.receipt.candidate_use === 'synthetic_test_only') {
        invalid('002 合成测试身份绑定无效或缺失');
      }
      return;
    }
    if (!isSyntheticProfileEvidenceValid(profile, env, { now })) {
      invalid('002 合成测试来源证据不一致或已失效');
    }
  };
  const assertReadAction = (tool: string, action: 'read' | 'diagnosis_report' = 'read'): void => {
    if (ctx.profileLoader === undefined && !isMonthlyConfigured()) return;
    const profile = profileFor();
    const now = nowForChecks();
    if (!monthlyAllowsTool(profile, tool, now)) invalid(`002 日常候选未获准该只读用途或业务操作：${tool}`);
    if (profile.c02PreviewGrant !== undefined) {
      assertC02ProfileContext(profile, now);
      if (!monthlyAllowsAction(profile, action, now)) invalid(`C02 专用隔离预览资格未获准动作：${action}`);
    } else if (profile.dailyGrant !== undefined) {
      assertDailyProfileContext(profile, now);
      if (!monthlyAllowsAction(profile, action, now)) invalid(`002 日常正式资格未获准动作：${action}`);
    } else if (profile.syntheticTest !== undefined &&
        !monthlyAllowsSyntheticAction(profile, action === 'diagnosis_report' ? 'read' : action, now)) {
      invalid(`002 合成测试用途未获准动作：${action}`);
    }
    assertSyntheticSources(profile);
  };
  const assertWriteAction = (tool: string, action: SyntheticFullFlowAction): void => {
    if (ctx.profileLoader === undefined && !isMonthlyConfigured()) return;
    const profile = profileFor();
    const now = nowForChecks();
    if (!monthlyAllowsTool(profile, tool, now)) invalid(`002 日常候选未获准该只读用途或业务操作：${tool}`);
    if (profile.c02PreviewGrant !== undefined) {
      assertC02ProfileContext(profile, now);
      if (!monthlyAllowsAction(profile, action, now)) invalid(`C02 专用隔离预览资格未获准动作：${action}`);
    } else if (profile.dailyGrant !== undefined) {
      assertDailyProfileContext(profile, now);
      if (!monthlyAllowsAction(profile, action, now)) invalid(`002 日常正式资格未获准动作：${action}`);
    } else if (profile.syntheticTest === undefined || !monthlyAllowsSyntheticAction(profile, action, now)) {
      invalid(`002 合成测试用途未获准动作：${action}`);
    }
    assertSyntheticSources(profile);
  };
  const assertBatchPurposeBeforeStore = (tool: string, action: SyntheticFullFlowAction): void => {
    if (ctx.profileLoader !== undefined) return;
    if (!isMonthlyConfigured()) return;
    const now = nowForChecks();
    let profile: ReturnType<QualificationProfileLoader>;
    try {
      profile = loadRuntimeQualificationProfile(env, now);
    } catch {
      invalid('002 仅批次号请求缺少有效月度资格');
    }
    if (!monthlyAllowsTool(profile, tool, now)) {
      invalid(`002 日常候选未获准该只读用途或业务操作：${tool}`);
    }
    if (profile.dailyGrant !== undefined) {
      assertDailyProfileContext(profile, now);
      if (!monthlyAllowsAction(profile, action, now)) invalid(`002 日常正式资格未获准动作：${action}`);
    } else if (profile.syntheticTest !== undefined && !monthlyAllowsSyntheticAction(profile, action, now)) {
      invalid(`002 合成测试用途未获准动作：${action}`);
    }
  };

  let lazyAdapter: RecallParquetAdapter | null | undefined;
  const getParquetAdapter = (): RecallParquetAdapter | null => {
    if (ctx.recallAdapter !== undefined) return ctx.recallAdapter;
    if (lazyAdapter !== undefined) return lazyAdapter;
    const snapshotsDir = resolveSnapshotsDir(env);
    if (snapshotsDir === null) {
      lazyAdapter = null;
      return null;
    }
    const pyBin = env[AO_DUCKDB_PYTHON_ENV];
    lazyAdapter = createParquetRecallAdapter({
      snapshotsDir, env,
      ...(pyBin ? { pythonBin: pyBin } : {}),
      ...(ctx.profileLoader === undefined ? {} : { profileLoader: ctx.profileLoader }),
    });
    return lazyAdapter;
  };

  const bindSnapshot = (id: string, tool: string) => {
    const monthlyTarget = id.toUpperCase() === MONTHLY_PACKAGE;
    if (monthlyTarget) {
      const currentProfile = profileFor();
      if (!monthlyAllowsTool(currentProfile, tool, nowForChecks())) {
        invalid(`002 日常候选未获准该只读用途或业务操作：${tool}`);
      }
    }
    const base = resolveDoaShaclContext(env);
    const adapter = getParquetAdapter();
    if (adapter && !adapter.hasSnapshot(id)) notFound('指定目录中没有该快照');
    if (!adapter && env['DDA_CONTRACT_PATH'] !== undefined) invalid('已配置契约，禁止回退合成快照');
    const meta = adapter?.readManifest(id);
    const snapshot = adapter ? meta?.snapshot : bundles.getSnapshotBundle(id)?.snapshot;
    if (!snapshot || snapshot.snapshot_id !== id || id === 'SNAP-202611-003') notFound('未找到匹配的月度快照');
    assertSnapshotQuality(snapshot);
    const monthly = meta?.monthly;
    if (monthlyTarget) {
      const syntheticTestTrust = monthly?.receipt.candidate_use === 'synthetic_test_only';
      const acceptanceTrust = monthly?.receipt.status === 'temporary_acceptance_only' &&
        monthly.receipt.candidate_use === 'temporary_acceptance_only' &&
        monthly.acceptance !== undefined;
      const dailyTrust = monthly?.receipt.status === 'daily_formal_granted' &&
        monthly.dailyGrant !== undefined;
      const c02Trust = monthly?.receipt.status === 'c02_isolated_preview_granted' &&
        monthly.c02PreviewGrant !== undefined;
      if (!monthly || (base.source !== 'real' && !syntheticTestTrust && !acceptanceTrust && !dailyTrust && !c02Trust)) {
        invalid('月度 002 缺少有效的来源或契约凭据');
      }
      if (!monthlyAllowsTool(monthly, tool, nowForChecks())) invalid(`002 日常候选未获准该只读用途或业务操作：${tool}`);
      if (monthly.c02PreviewGrant !== undefined) {
        const now = nowForChecks();
        assertC02ProfileContext(monthly, now);
        if (!isRecall002C02PreviewBinding(monthly.c02PreviewGrant, { snapshotId: id, now }) ||
            snapshot.c02_preview_binding === undefined ||
            canonicalJson(snapshot.c02_preview_binding) !== canonicalJson(monthly.c02PreviewGrant)) {
          invalid('C02 专用隔离预览身份绑定无效或缺失');
        }
        const excludedDigest = sha256Hex(canonicalJson([...ctx.getRecallStore().getExcludedMemberKeys()].sort()));
        if (excludedDigest !== monthly.c02PreviewGrant.exclusion_decisions_digest) {
          invalid('C02 隔离预览排除依据与绑定不符');
        }
      }
      if (monthly.dailyGrant !== undefined) {
        const now = nowForChecks();
        assertDailyProfileContext(monthly, now);
        if (!isRecall002DailyBinding(monthly.dailyGrant, { snapshotId: id, now }) ||
            snapshot.daily_binding === undefined ||
            canonicalJson(snapshot.daily_binding) !== canonicalJson(monthly.dailyGrant)) {
          invalid('002 日常正式资格身份绑定无效或缺失');
        }
        const excludedDigest = sha256Hex(canonicalJson([...ctx.getRecallStore().getExcludedMemberKeys()].sort()));
        if (excludedDigest !== monthly.dailyGrant.exclusion_decisions_digest) {
          invalid('002 日常正式资格排除依据缺失或与绑定不符');
        }
      }
      if (monthly.receipt.candidate_use === 'synthetic_test_only') {
        const now = nowForChecks();
        if (!isRecall002Binding(monthly.syntheticTest, { snapshotId: id, now }) ||
            snapshot.synthetic_test_binding === undefined ||
            canonicalJson(snapshot.synthetic_test_binding) !== canonicalJson(monthly.syntheticTest)) {
          invalid('002 合成测试身份绑定无效或缺失');
        }
        const excludedDigest = sha256Hex(canonicalJson([...ctx.getRecallStore().getExcludedMemberKeys()].sort()));
        if (excludedDigest !== monthly.syntheticTest.decisions_digest) {
          invalid('002 合成测试排除依据缺失或与绑定不符');
        }
      }
      try {
        const proof = profileFor();
        if (JSON.stringify(proof) !== JSON.stringify(monthly) ||
            base.contractVersion !== proof.receipt.base_contract_version ||
            snapshot.dda_contract_version !== proof.receipt.dda_contract_version ||
            snapshot.coverage_min_month !== proof.snapshot.coverage_min_month ||
            snapshot.coverage_max_month !== proof.snapshot.coverage_max_month ||
            !equalGaps(snapshot.declared_gaps, proof.receipt.declared_gaps)) throw new Error();
        if (proof.syntheticTest !== undefined) {
          const nowProof = nowForChecks();
          if (!isSyntheticProfileEvidenceValid(proof, env, { now: nowProof })) throw new Error();
        }
        if (proof.dailyGrant !== undefined) {
          const nowProof = nowForChecks();
          assertDailyProfileContext(proof, nowProof);
        }
        if (proof.c02PreviewGrant !== undefined) {
          const nowProof = nowForChecks();
          assertC02ProfileContext(proof, nowProof);
        }
      } catch {
        invalid('月度快照和当前契约证据不一致');
      }
    } else if (monthly || snapshot.dda_contract_version !== '1.1.0' ||
        !equalGaps(snapshot.declared_gaps, MONTHLY_UNSUPPORTED)) {
      throw new RecallDoaGateError('未经核验的月度契约或缺口');
    }
    const bound = { ...base, snapshot, ...(monthly ? { monthly } : {}),
      ...(meta?.unmatchedGeoStoreCount === undefined ? {} : { unmatchedGeoStoreCount: meta.unmatchedGeoStoreCount }) };
    traceFor(id, bound);
    return bound;
  };

  const bindBatch = (batch: StoredBatchRecord, tool: string, historyOnly = false) => {
    const bound = bindSnapshot(batch.snapshot_id, tool);
    const prior = batch.traceability;
    if (!historyOnly && recomputeSummaryDigest(batch) !== batch.summary_digest) {
      throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '批次摘要指纹已变化，禁止重算或写出');
    }
    const expectedDoaVersion = bound.monthly?.receipt.doa_contract_version ?? bound.contractVersion;
    if (prior.dda_snapshot_id !== batch.snapshot_id ||
        prior.dda_contract_version !== bound.snapshot.dda_contract_version ||
        prior.doa_contract_version !== expectedDoaVersion) {
      invalid('历史批次与当前身份不符，禁止重算或写出');
    }
    const priorSynthetic = prior.synthetic_test_binding;
    const currentSynthetic = bound.monthly?.syntheticTest;
    if ((priorSynthetic !== undefined || currentSynthetic !== undefined) &&
        (priorSynthetic === undefined || currentSynthetic === undefined ||
          canonicalJson(priorSynthetic) !== canonicalJson(currentSynthetic))) {
      invalid('合成批次与当前合成身份不符，禁止重算或写出');
    }
    const priorDaily = prior.daily_binding;
    const currentDaily = bound.monthly?.dailyGrant;
    if (priorDaily !== undefined || currentDaily !== undefined) {
      if (priorDaily === undefined || currentDaily === undefined ||
          !isHistoricalDailyBatchSourceCompatible(priorDaily, currentDaily, {
            snapshotId: batch.snapshot_id, batchCreatedAt: batch.created_at, now: nowForChecks(),
          })) {
        invalid('002 日常正式批次与当前正式资格不符，禁止重算或写出');
      }
    }
    return bound;
  };

  interface OriginQueryResult {
    readonly publicData: {
      readonly dda_contract_version: string;
      readonly declared_gaps: readonly string[];
      readonly data_readiness: string;
      readonly rows: readonly {
        readonly analysis_month: string;
        readonly start_month: string;
        readonly matrix_status: string;
        readonly total_members: number;
        readonly identity_check: string;
        readonly sources: readonly { readonly category: string; readonly count: number; readonly share: number }[];
        readonly pending_count: number;
        readonly identity_gap?: { readonly policy_id: string; readonly policy_sha256: string };
        readonly reserved_month_cells: Readonly<Record<string, number | null>>;
      }[];
    };
    readonly doaValidation: ReturnType<typeof validateOriginMatrixWithDoa>;
    readonly traceability: ReturnType<typeof createTraceability>;
  }

  const executeOriginMatrixQuery = (params: {
    readonly snapshotId: string;
    readonly startMode: 'fixed' | 'rolling';
    readonly startMonth?: string;
    readonly rollingMonths?: number;
    readonly analysisMonths: readonly string[];
    readonly storeCodes?: readonly string[];
    readonly requestedMetrics?: readonly string[];
    readonly doaCtx: RecallDoaShaclContext;
  }): { readonly ok: true; readonly value: OriginQueryResult } | { readonly ok: false; readonly output: AoEnvelope } => {
    const adapter = getParquetAdapter();
    if (adapter !== null) {
      if (!adapter.hasSnapshot(params.snapshotId)) notFound(`未找到召回快照：${params.snapshotId}`);
      const excluded = [...ctx.getRecallStore().getExcludedMemberKeys()];
      const rawData = adapter.queryOriginMatrix({
        snapshotId: params.snapshotId,
        startMode: params.startMode,
        ...(params.startMonth === undefined ? {} : { startMonth: params.startMonth }),
        ...(params.rollingMonths === undefined ? {} : { rollingMonths: params.rollingMonths }),
        analysisMonths: params.analysisMonths,
        ...(storeCodesOption(params.storeCodes)),
        ...(params.requestedMetrics === undefined ? {} : { requestedMetrics: params.requestedMetrics }),
        excludedMemberKeys: excluded,
      });
      const disclosure = analysisBasisDisclosure(params.doaCtx.monthly);
      const data = {
        ...rawData,
        ...(disclosure === undefined ? {} : { snapshot_basis_disclosure: disclosure }),
      } as typeof rawData & { snapshot_basis_disclosure?: string };
      const payloadObj = data as unknown as Record<string, unknown>;
      const lock = !params.storeCodes?.length && excluded.length === 0
        ? identityGapFor(env, params.doaCtx.monthly) : undefined;
      for (const row of data.rows) {
        const applies = lock?.triples.some(([t]) => t === row.analysis_month);
        if (applies ? row.identity_gap?.policy_id !== lock?.id || row.identity_gap?.policy_sha256 !== lock?.sha256
          : row.identity_gap !== undefined) {
          throw new RecallDoaGateError('来源断档凭据不匹配');
        }
      }
      const doaValidation = validateOriginMatrixWithDoa(payloadObj, params.doaCtx);
      return {
        ok: true,
        value: {
          publicData: data,
          doaValidation,
          traceability: createTraceability(traceFor(params.snapshotId, params.doaCtx), nowOpts),
        },
      };
    }

    const bundle = bundles.getSnapshotBundle(params.snapshotId);
    if (bundle === null) notFound(`未找到召回快照：${params.snapshotId}`);
    const envResult = buildOriginMatrix(
      {
        snapshot: bundle.snapshot,
        start_mode: params.startMode,
        ...(params.startMonth === undefined ? {} : { start_month: params.startMonth }),
        ...(params.rollingMonths === undefined ? {} : { rolling_months: params.rollingMonths }),
        analysis_months: params.analysisMonths,
        ...(params.storeCodes === undefined ? {} : { store_codes: params.storeCodes }),
        members: bundle.members,
        ...(params.requestedMetrics === undefined ? {} : { requested_metrics: params.requestedMetrics }),
      },
      {
        traceability: traceFor(params.snapshotId, params.doaCtx),
        ...nowOpts,
      },
    );
    if (!envResult.ok) {
      return { ok: false, output: envResult };
    }
    const publicData = {
      dda_contract_version: envResult.data.dda_contract_version,
      declared_gaps: envResult.data.declared_gaps,
      data_readiness: envResult.data.data_readiness,
      ...(analysisBasisDisclosure(params.doaCtx.monthly) === undefined
        ? {}
        : { snapshot_basis_disclosure: analysisBasisDisclosure(params.doaCtx.monthly) }),
      rows: envResult.data.rows.map((row: OriginMatrixRow) => ({
        analysis_month: row.analysis_month,
        start_month: row.start_month,
        matrix_status: row.matrix_status,
        total_members: row.total_members,
        identity_check: row.identity_check,
        sources: row.sources.filter((s) => s.count > 0),
        pending_count: row.assignments.filter((a) => a.origin_type === 'pending_verification').length,
        reserved_month_cells: row.reserved_month_cells,
      })),
    };
    const doaValidation = validateOriginMatrixWithDoa(publicData, params.doaCtx, envResult.data.rows);
    return {
      ok: true,
      value: {
        publicData,
        doaValidation,
        traceability: envResult.traceability,
      },
    };
  };

  const storeCodesOption = (storeCodes: readonly string[] | undefined) =>
    storeCodes === undefined ? {} : { storeCodes };

  interface DormantQueryResult {
    readonly publicData: {
      readonly dda_contract_version: string;
      readonly declared_gaps: readonly string[];
      readonly stat_month: string;
      readonly data_readiness: string;
      readonly total_members: number;
      readonly pending_review_count: number;
      readonly tier_counts: Readonly<{ readonly high_freq_active: number; readonly other_member: number }>;
      readonly pools: readonly DormantBucketSummary[];
      readonly critical_warning_summary: readonly {
        readonly store_code: string | null;
        readonly r_months: number;
        readonly current_bucket: RecallBucket;
        readonly next_bucket: RecallBucket;
        readonly member_count: number;
      }[];
    };
    readonly doaValidation: ReturnType<typeof validateDormantPoolWithDoa>;
    readonly traceability: ReturnType<typeof createTraceability>;
  }

  const executeDormantPoolQuery = (params: {
    readonly snapshotId: string;
    readonly statMonth: string;
    readonly storeCodes?: readonly string[];
    readonly excludeUnconfirmedCandidates?: boolean;
    readonly requestedMetrics?: readonly string[];
    readonly doaCtx: RecallDoaShaclContext;
  }): { readonly ok: true; readonly value: DormantQueryResult } | { readonly ok: false; readonly output: AoEnvelope } => {
    const store = ctx.getRecallStore();
    const adapter = getParquetAdapter();
    if (adapter !== null) {
      if (!adapter.hasSnapshot(params.snapshotId)) notFound(`未找到召回快照：${params.snapshotId}`);
      const rulingMap = store.getEffectiveAnomalyStatusMap();
      const confirmedOrExcluded = [...rulingMap.entries()]
        .filter(([, status]) => status !== 'revoked')
        .map(([k]) => k);
      const rawData = adapter.queryDormantPool({
        snapshotId: params.snapshotId,
        statMonth: params.statMonth,
        ...(params.storeCodes === undefined ? {} : { storeCodes: params.storeCodes }),
        ...(params.excludeUnconfirmedCandidates === undefined
          ? {}
          : { excludeUnconfirmedCandidates: params.excludeUnconfirmedCandidates }),
        ...(params.requestedMetrics === undefined ? {} : { requestedMetrics: params.requestedMetrics }),
        excludedMemberKeys: [...store.getExcludedMemberKeys()],
        anomalyThreshold: store.getAnomalyThreshold(),
        confirmedOrExcludedAnomalyKeys: confirmedOrExcluded,
        ...(params.snapshotId === MONTHLY_PACKAGE ? { asOfStoreAttribution: true } : {}),
      });
      const disclosure = analysisBasisDisclosure(params.doaCtx.monthly);
      const data = {
        ...rawData,
        ...(disclosure === undefined ? {} : { snapshot_basis_disclosure: disclosure }),
      } as typeof rawData & { snapshot_basis_disclosure?: string };
      const payloadObj = data as unknown as Record<string, unknown>;
      const doaValidation = validateDormantPoolWithDoa(payloadObj, params.doaCtx);
      return {
        ok: true,
        value: {
          publicData: data,
          doaValidation,
          traceability: createTraceability(traceFor(params.snapshotId, params.doaCtx), nowOpts),
        },
      };
    }

    const bundle = bundles.getSnapshotBundle(params.snapshotId);
    if (bundle === null) notFound(`未找到召回快照：${params.snapshotId}`);
    const envResult = buildDormantPool(
      {
        snapshot: bundle.snapshot,
        stat_month: params.statMonth,
        ...(params.storeCodes === undefined ? {} : { store_codes: params.storeCodes }),
        members: bundle.members,
        ...(params.excludeUnconfirmedCandidates === undefined
          ? {}
          : { exclude_unconfirmed_candidates: params.excludeUnconfirmedCandidates }),
        ...(params.requestedMetrics === undefined ? {} : { requested_metrics: params.requestedMetrics }),
      },
      {
        traceability: traceFor(params.snapshotId, params.doaCtx),
        store,
        ...nowOpts,
      },
    );
    if (!envResult.ok) {
      return { ok: false, output: envResult };
    }
    const tierCounts = { high_freq_active: 0, other_member: 0 };
    for (const a of envResult.data.assignments) {
      tierCounts[a.activity_tier] += 1;
    }
    const warningMap = new Map<
      string,
      { store_code: string | null; r_months: number; current_bucket: RecallBucket; next_bucket: RecallBucket; member_count: number }
    >();
    for (const w of envResult.data.critical_warnings) {
      const key = `${w.latest_store_code ?? 'UNKNOWN'}::${String(w.r_months)}::${w.current_bucket}`;
      const prev = warningMap.get(key);
      if (prev) {
        prev.member_count += 1;
      } else {
        warningMap.set(key, {
          store_code: w.latest_store_code,
          r_months: w.r_months,
          current_bucket: w.current_bucket,
          next_bucket: w.next_bucket,
          member_count: 1,
        });
      }
    }
    const publicData = {
      dda_contract_version: envResult.data.dda_contract_version,
      declared_gaps: envResult.data.declared_gaps,
      stat_month: envResult.data.stat_month,
      ...(analysisBasisDisclosure(params.doaCtx.monthly) === undefined
        ? {}
        : { snapshot_basis_disclosure: analysisBasisDisclosure(params.doaCtx.monthly) }),
      data_readiness: envResult.data.data_readiness,
      total_members: envResult.data.assignments.length,
      pending_review_count: envResult.data.pending_review_count,
      tier_counts: tierCounts,
      pools: envResult.data.pools,
      critical_warning_summary: [...warningMap.values()],
    };
    const doaValidation = validateDormantPoolWithDoa(publicData, params.doaCtx);
    return {
      ok: true,
      value: {
        publicData,
        doaValidation,
        traceability: envResult.traceability,
      },
    };
  };

  const buildThresholdAudit = (
    store: RecallStore,
    dkaDefault: number,
    activeThreshold: number,
  ) => {
    const audit = store.getAnomalyThresholdAudit?.() ?? null;
    if (audit === null) {
      return {
        source: 'dka_default' as const,
        dka_default_value: dkaDefault,
        actual_value: activeThreshold,
        config_version: null,
        updated_at: null,
      };
    }
    return {
      source: 'runtime_config' as const,
      dka_default_value: audit.dka_default_value,
      actual_value: audit.actual_value,
      config_version: audit.config_version,
      updated_at: audit.updated_at,
    };
  };

  const executeAnomalySummaryQuery = (params: {
    readonly snapshotId: string;
    readonly statMonth: string;
    readonly storeCodes?: readonly string[];
    readonly doaCtx: RecallDoaShaclContext;
  }) => {
    const store = ctx.getRecallStore();
    const adapter = getParquetAdapter();
    if (adapter !== null) {
      if (!adapter.hasSnapshot(params.snapshotId)) notFound(`未找到召回快照：${params.snapshotId}`);
      const meta = adapter.readManifest(params.snapshotId);
      const data = adapter.queryAnomalyCandidates({
        snapshotId: params.snapshotId,
        statMonth: params.statMonth,
        ...(params.storeCodes === undefined ? {} : { storeCodes: params.storeCodes }),
        anomalyThreshold: store.getAnomalyThreshold(),
        rulingStatuses: Object.fromEntries(store.getEffectiveAnomalyStatusMap()),
      });
      return {
        dda_contract_version: meta.snapshot.dda_contract_version,
        declared_gaps: [...meta.snapshot.declared_gaps],
        stat_month: data.stat_month,
        ruling_mode: 'conservative_default_no_exclusion',
        dka_default_threshold: data.dka_default_threshold,
        active_threshold: data.active_threshold,
        threshold_audit: buildThresholdAudit(store, data.dka_default_threshold, data.active_threshold),
        total_candidates: data.total_candidates,
        candidates_by_store: data.candidates_by_store,
        status_counts: data.status_counts,
      };
    }

    const bundle = bundles.getSnapshotBundle(params.snapshotId);
    if (bundle === null) notFound(`未找到召回快照：${params.snapshotId}`);
    assertSnapshotQuality(bundle.snapshot);
    const evalResult = evaluateAnomalyCandidates(
      {
        stat_month: params.statMonth,
        members: bundle.members,
      },
      { store },
    );
    const allowedStores = params.storeCodes === undefined ? null : new Set(params.storeCodes);
    const filteredCandidates =
      allowedStores === null
        ? evalResult.candidates
        : evalResult.candidates.filter(
            (c) => c.latest_store_code !== null && allowedStores.has(c.latest_store_code),
          );
    const byStore = new Map<string, number>();
    const statusCounts: Record<string, number> = {
      candidate: 0,
      excluded: 0,
      kept: 0,
      revoked: 0,
    };
    for (const c of filteredCandidates) {
      const code = c.latest_store_code ?? 'UNKNOWN';
      byStore.set(code, (byStore.get(code) ?? 0) + 1);
      statusCounts[c.status] = (statusCounts[c.status] ?? 0) + 1;
    }
    return {
      dda_contract_version: bundle.snapshot.dda_contract_version,
      declared_gaps: [...bundle.snapshot.declared_gaps],
      stat_month: evalResult.stat_month,
      ruling_mode: 'conservative_default_no_exclusion',
      dka_default_threshold: evalResult.dka_default_threshold,
      active_threshold: evalResult.threshold,
      threshold_audit: buildThresholdAudit(store, evalResult.dka_default_threshold, evalResult.threshold),
      total_candidates: filteredCandidates.length,
      candidates_by_store: [...byStore.entries()].map(([store_code, count]) => ({
        store_code,
        count,
      })),
      status_counts: statusCounts,
    };
  };

  const handlers: Readonly<Record<RecallRuntimeToolName, ToolHandler>> = Object.freeze({
    ao_recall_origin_matrix: (args: ToolArgs) =>
      invokeRecall(() => {
        for (const key of Object.keys(args)) {
          if (!['snapshot_id', 'start_mode', 'start_month', 'rolling_months', 'analysis_months',
            'store_codes', 'requested_metrics'].includes(key)) {
            invalid(`ao_recall_origin_matrix 不支持参数：${key}`);
          }
        }
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        assertReadAction('ao_recall_origin_matrix');
        const doaCtx = bindSnapshot(snapshotId, 'ao_recall_origin_matrix');
        const startMode = args['start_mode'];
        if (startMode !== 'fixed' && startMode !== 'rolling') {
          invalid('start_mode 必须是 fixed 或 rolling');
        }
        const analysisMonths = optionalStringArray(args['analysis_months'], 'analysis_months');
        if (!analysisMonths || analysisMonths.length === 0) {
          invalid('analysis_months 必须是非空月份数组');
        }
        const storeCodes = optionalStoreCodes(args['store_codes']);
        assertDailyStoreScope(doaCtx.monthly?.dailyGrant, storeCodes);
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

        assertAllowlistedMetrics(requestedMetrics, doaCtx.snapshot.declared_gaps);
        const res = executeOriginMatrixQuery({
          snapshotId,
          startMode,
          ...(typeof args['start_month'] === 'string' ? { startMonth: args['start_month'].trim() } : {}),
          ...(typeof args['rolling_months'] === 'number' ? { rollingMonths: args['rolling_months'] } : {}),
          analysisMonths,
          ...(storeCodes === undefined ? {} : { storeCodes }),
          ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
          doaCtx,
        });
        if (!res.ok) return { ok: false, output: res.output };
        return envelopeOutput(
          successEnvelope(
            {
              ...res.value.publicData,
              doa_validation: res.value.doaValidation,
            },
            res.value.traceability,
          ),
        );
      }),

    ao_recall_dormant_pool: (args: ToolArgs) =>
      invokeRecall(() => {
        for (const key of Object.keys(args)) {
          if (!['snapshot_id', 'stat_month', 'store_codes', 'exclude_unconfirmed_candidates',
            'requested_metrics'].includes(key)) {
            invalid(`ao_recall_dormant_pool 不支持参数：${key}`);
          }
        }
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        assertReadAction('ao_recall_dormant_pool');
        const doaCtx = bindSnapshot(snapshotId, 'ao_recall_dormant_pool');
        const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
        const storeCodes = optionalStoreCodes(args['store_codes']);
        assertDailyStoreScope(doaCtx.monthly?.dailyGrant, storeCodes);
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');
        assertAllowlistedMetrics(requestedMetrics, doaCtx.snapshot.declared_gaps);
        const res = executeDormantPoolQuery({
          snapshotId,
          statMonth,
          ...(storeCodes === undefined ? {} : { storeCodes }),
          ...(typeof args['exclude_unconfirmed_candidates'] === 'boolean'
            ? { excludeUnconfirmedCandidates: args['exclude_unconfirmed_candidates'] }
            : {}),
          ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
          doaCtx,
        });
        if (!res.ok) return { ok: false, output: res.output };
        return envelopeOutput(
          successEnvelope(
            {
              ...res.value.publicData,
              doa_validation: res.value.doaValidation,
            },
            res.value.traceability,
          ),
        );
      }),

    ao_recall_anomaly_review: (args: ToolArgs) =>
      invokeRecall(() => {
        const action = args['action'] === undefined ? 'list' : args['action'];
        if (action !== 'list') {
          invalid('ao_recall_anomaly_review 一期仅允许 action="list"（严禁确认/保留/撤销/修改阈值）');
        }
        for (const key of Object.keys(args)) {
          if (!['action', 'snapshot_id', 'stat_month', 'store_codes'].includes(key)) {
            invalid(`ao_recall_anomaly_review 不支持参数：${key}（严禁强制剔除或修改裁定）`);
          }
        }
        if (ctx.profileLoader !== undefined) {
          assertWriteAction('ao_recall_anomaly_review', 'anomaly_list');
        }
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        const doaCtx = bindSnapshot(snapshotId, 'ao_recall_anomaly_review');
        const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
        const storeCodes = optionalStoreCodes(args['store_codes']);
        assertDailyStoreScope(doaCtx.monthly?.dailyGrant, storeCodes);
        const publicData = executeAnomalySummaryQuery({
          snapshotId,
          statMonth,
          ...(storeCodes === undefined ? {} : { storeCodes }),
          doaCtx,
        });
        const doaValidation = validateAnomalyReviewWithDoa(publicData, doaCtx);
        return envelopeOutput(
          successEnvelope(
            {
              ...publicData,
              doa_validation: doaValidation,
            },
            createTraceability(traceFor(snapshotId, doaCtx), nowOpts),
          ),
        );
      }),

    ao_recall_issue_batch: (args: ToolArgs) =>
      invokeRecall(() => {
        const action = args['action'];
        if (action !== 'preview' && action !== 'issue' && action !== 'export') {
          invalid('action 必须是 preview / issue / export 之一（approve 已从 MCP 硬移除）');
        }
        const actionKey: SyntheticFullFlowAction = action === 'preview'
          ? 'batch_preview' : action === 'issue' ? 'batch_issue' : 'batch_export';
        if (ctx.profileLoader !== undefined) {
          assertWriteAction('ao_recall_issue_batch', actionKey);
        } else {
          assertBatchPurposeBeforeStore('ao_recall_issue_batch', actionKey);
        }

        if (action === 'preview') {
          const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
          const doaCtx = bindSnapshot(snapshotId, 'ao_recall_issue_batch');
          const isDailyMode = doaCtx.monthly?.dailyGrant !== undefined;
          if (isDailyMode && args['seed'] !== undefined) {
            invalid('002 日常模式禁止经模型传入 seed；随机分组种子仅由 AO 本机进程生成与托管');
          }
          const store = ctx.getRecallStore();
          const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
          const segments = parseSegments(args['segments']);
          const c02Grant = doaCtx.monthly?.c02PreviewGrant;
          if (c02Grant !== undefined) {
            const effectiveHoldout = typeof args['holdout_ratio'] === 'number' ? args['holdout_ratio'] : 0.2;
            assertC02PreviewParams(c02Grant, statMonth, effectiveHoldout, segments);
          } else {
            assertDailyStoreScope(doaCtx.monthly?.dailyGrant, segments.map((segment) => segment.store_code));
          }
          const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

          const adapter = getParquetAdapter();
          const snapshotMeta = doaCtx.snapshot;
          const maxObservationMonth =
            c02Grant !== undefined
              ? c02Grant.max_observation_month
              : snapshotId === MONTHLY_PACKAGE
                ? statMonth
                : undefined;
          let segmentMembers;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
            segmentMembers = adapter.fetchSegmentMembers({
              snapshotId,
              storeCodes: [...new Set(segments.map((s) => s.store_code))],
              ...(maxObservationMonth === undefined ? {} : { maxObservationMonth }),
            });
          } else {
            const bundle = bundles.getSnapshotBundle(snapshotId);
            if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
            segmentMembers = bundle.members;
          }
          const result = previewRecallBatch(
            {
              snapshot: snapshotMeta,
              stat_month: statMonth,
              ...(typeof args['seed'] === 'string' && args['seed'].trim() !== ''
                ? { seed: args['seed'].trim() }
                : {}),
              ...(typeof args['holdout_ratio'] === 'number' ? { holdout_ratio: args['holdout_ratio'] } : {}),
              segments,
              members: segmentMembers,
              ...(requestedMetrics === undefined ? {} : { requested_metrics: requestedMetrics }),
              ...(typeof args['ttl_seconds'] === 'number' ? { ttl_seconds: args['ttl_seconds'] } : {}),
            },
            {
              traceability: traceFor(snapshotId, doaCtx),
              store,
              ...nowOpts,
            },
          );
          if (!result.ok) {
            return { ok: false, output: result };
          }
          const isDailyModeForCustody = doaCtx.monthly?.dailyGrant !== undefined;
          if (isDailyModeForCustody) {
            sessionGateCustody.set(result.data.run_id, {
              gate_token: result.data.gate_token,
              seed: result.data.seed,
              snapshot_id: snapshotId,
              stat_month: statMonth,
              expires_at_ms: Date.parse(result.data.expires_at),
              batch_id: null,
            });
          }
          const publicData = result.data as unknown as Record<string, unknown>;
          const doaValidation = validateBatchActionWithDoa(publicData, doaCtx);
          return envelopeOutput(
            successEnvelope(
              {
                ...result.data,
                ...(isDailyModeForCustody
                  ? {
                      credential_custody: 'local_process_session',
                      list_purpose: 'operational_candidate_list',
                      contact_eligibility_assessed: false,
                    }
                  : {}),
                doa_validation: doaValidation,
              },
              result.traceability,
            ),
          );
        }

        if (action === 'issue') {
          const decisionBaseUrl = resolveDecisionBaseUrl(env);
          const runId = requireNonEmptyString(args['run_id'], 'run_id');
          const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
          const doaCtx = bindSnapshot(snapshotId, 'ao_recall_issue_batch');
          const store = ctx.getRecallStore();
          const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
          const isDailyMode = doaCtx.monthly?.dailyGrant !== undefined;
          let gateToken: string;
          let seed: string;
          let custodyEntry: LocalGateCustody | undefined;
          if (isDailyMode) {
            if (args['gate_token'] !== undefined) {
              invalid('002 日常模式禁止经模型传入 gate_token；凭证仅由 AO 本机进程托管');
            }
            if (args['seed'] !== undefined) {
              invalid('002 日常模式禁止经模型传入 seed；随机分组种子仅由 AO 本机进程生成与托管');
            }
            custodyEntry = sessionGateCustody.get(runId);
            if (!custodyEntry) {
              throw new RecallKernelError(
                'GATE_TOKEN_INVALID',
                '当前 AO 本机进程未托管该 run_id 的有效预览凭证（可能发生进程重启或跨会话转发），禁止继续建批；若原流程已建批将完整保全，请停核确认，重新预览无法恢复旧批次。',
                { diagnostics: { run_id: runId } },
              );
            }
            if (custodyEntry.batch_id !== null) {
              throw new RecallKernelError(
                'GATE_TOKEN_INVALID',
                '该 run_id 已完成建批，禁止重复建批或重复交付；已建批次已完整保全，请停核确认，重新预览无法恢复旧批次。',
                { diagnostics: { run_id: runId } },
              );
            }
            if (custodyEntry.snapshot_id !== snapshotId || custodyEntry.stat_month !== statMonth) {
              throw new RecallKernelError(
                'GATE_TOKEN_INVALID',
                '该 run_id 的预览参数与当前建批请求不一致，拒绝建批。',
                { diagnostics: { run_id: runId } },
              );
            }
            if (nowForChecks().getTime() > custodyEntry.expires_at_ms) {
              throw new RecallKernelError(
                'GATE_TOKEN_INVALID',
                '该 run_id 的预览凭证已超过实际有效截止时刻，禁止继续建批；已建批次（如有）完整保全，请停核确认，重新预览无法恢复旧批次。',
                { diagnostics: { run_id: runId } },
              );
            }
            gateToken = custodyEntry.gate_token;
            seed = custodyEntry.seed;
          } else {
            gateToken = requireNonEmptyString(args['gate_token'], 'gate_token');
            seed = requireNonEmptyString(args['seed'], 'seed');
          }
          const segments = parseSegments(args['segments']);
          assertDailyStoreScope(doaCtx.monthly?.dailyGrant, segments.map((segment) => segment.store_code));
          const upstreamRef = parseUpstreamRef(args['upstream_ref']);

          const adapter = getParquetAdapter();
          const snapshotMeta = doaCtx.snapshot;
          const maxObservationMonth = snapshotId === MONTHLY_PACKAGE ? statMonth : undefined;
          let segmentMembers;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
            segmentMembers = adapter.fetchSegmentMembers({
              snapshotId,
              storeCodes: [...new Set(segments.map((s) => s.store_code))],
              ...(maxObservationMonth === undefined ? {} : { maxObservationMonth }),
            });
          } else {
            const bundle = bundles.getSnapshotBundle(snapshotId);
            if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
            segmentMembers = bundle.members;
          }
          const result = issueRecallBatch(
            {
              run_id: runId,
              gate_token: gateToken,
              snapshot: snapshotMeta,
              stat_month: statMonth,
              seed,
              ...(typeof args['holdout_ratio'] === 'number' ? { holdout_ratio: args['holdout_ratio'] } : {}),
              segments,
              members: segmentMembers,
              ...(upstreamRef === undefined ? {} : { upstream_ref: upstreamRef }),
            },
            {
              traceability: traceFor(snapshotId, doaCtx),
              store,
              ...nowOpts,
            },
          );
          if (!result.ok) {
            return { ok: false, output: result };
          }
          if (custodyEntry !== undefined) {
            custodyEntry.batch_id = result.data.batch_id;
          }
          const enrichedData = {
            ...result.data,
            decision_url: `${decisionBaseUrl}${result.data.decision_url_path}`,
            decision_nav_url: `${decisionBaseUrl}/batches/${encodeURIComponent(result.data.batch_id)}`,
            ...(isDailyMode
              ? {
                  credential_custody: 'local_process_session',
                  list_purpose: 'operational_candidate_list',
                  contact_eligibility_assessed: false,
                }
              : {}),
          };
          const doaValidation = validateBatchActionWithDoa(
            enrichedData as unknown as Record<string, unknown>,
            doaCtx,
          );
          const enriched = successEnvelope(
            {
              ...enrichedData,
              doa_validation: doaValidation,
            },
            result.traceability,
          );
          return envelopeOutput(enriched);
        }

        // action === 'export'
        assertBatchPurposeBeforeStore('ao_recall_issue_batch', 'batch_export');
        const store = ctx.getRecallStore();
        const runId = requireNonEmptyString(args['run_id'], 'run_id');
        const batchId = requireNonEmptyString(args['batch_id'], 'batch_id');
        const storedBatch = store.getBatch(batchId);
        if (!storedBatch) notFound('未找到召回批次');
        const isDailyExport = storedBatch.traceability.daily_binding !== undefined;
        let gateToken: string;
        if (isDailyExport) {
          if (args['gate_token'] !== undefined) {
            invalid('002 日常模式禁止经模型传入 gate_token；凭证仅由 AO 本机进程托管');
          }
          const custody = sessionGateCustody.get(runId);
          if (!custody || custody.batch_id !== batchId) {
            throw new RecallKernelError(
              'GATE_TOKEN_INVALID',
              '当前 AO 本机进程未托管该批次的有效预览凭证（可能发生进程重启或跨会话转发）。已建批次已完整保全，请停核确认；禁止自动重建批次或重复交付，重新预览无法恢复旧批次。',
              { diagnostics: { run_id: runId } },
            );
          }
          if (nowForChecks().getTime() > custody.expires_at_ms) {
            throw new RecallKernelError(
              'GATE_TOKEN_INVALID',
              '该批次预览凭证已超过实际有效截止时刻。已建批次已完整保全，请停核确认；禁止自动重建批次或重复交付，重新预览无法恢复旧批次。',
              { diagnostics: { run_id: runId } },
            );
          }
          gateToken = custody.gate_token;
        } else {
          gateToken = requireNonEmptyString(args['gate_token'], 'gate_token');
        }
        const batchDkaEntryVersions = (storedBatch.traceability.synthetic_test_binding ??
          storedBatch.traceability.daily_binding)?.dka_anchors
          .map((a) => `${a.entry_id}+${a.version}`)
          .join(',');
        const requestedDkaEntryVersions = typeof args['dka_entry_versions'] === 'string' && args['dka_entry_versions'].trim() !== ''
          ? args['dka_entry_versions'].trim()
          : undefined;
        if (batchDkaEntryVersions !== undefined && requestedDkaEntryVersions !== undefined &&
            requestedDkaEntryVersions !== batchDkaEntryVersions) {
          invalid('DKA 版本与已核批次锚点不一致');
        }
        const dkaEntryVersions = batchDkaEntryVersions ?? requestedDkaEntryVersions ??
          '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1,14-03+v0.2';
        const skillVersion =
          typeof args['skill_version'] === 'string' && args['skill_version'].trim() !== ''
            ? args['skill_version'].trim()
            : '0.1.0';

        const deliveryEnvSet = Boolean(env[AO_RECALL_DELIVERY_DIR_ENV]?.trim());
        const wantDelivery =
          args['include_delivery_pack'] === true ||
          (args['include_delivery_pack'] !== false && deliveryEnvSet);
        if (wantDelivery) {
          // 提前校验目录物理隔离，避免写入导出请求后再因目录冲突失败
          resolveRecallDeliveryDir(env);
        }

        const doaCtx = bindBatch(storedBatch, 'ao_recall_issue_batch');
        assertDailyStoreScope(doaCtx.monthly?.dailyGrant,
          storedBatch.work_orders.map((workOrder) => workOrder.store_code));
        let originRows: DeliveryOriginRowSummary[] = [];
        if (wantDelivery) {
          const snapBundle = bundles.getSnapshotBundle(storedBatch.snapshot_id);
          if (snapBundle !== null) {
            const originEnv = buildOriginMatrix(
              {
                snapshot: snapBundle.snapshot,
                start_mode: 'rolling',
                rolling_months: 3,
                analysis_months: [storedBatch.stat_month],
                members: snapBundle.members,
              },
              {
                traceability: traceFor(storedBatch.snapshot_id, doaCtx),
                ...nowOpts,
              },
            );
            if (originEnv.ok) {
              originRows = originEnv.data.rows.map((r) => ({
                analysis_month: r.analysis_month,
                start_month: r.start_month,
                matrix_status: r.matrix_status,
                total_members: r.total_members,
                sources: r.sources.filter((s) => s.count > 0),
              }));
            }
          }
          // 写出导出请求前先完成交付资格、报告/清单与 PII 全量预检。
          exportRecallDeliveryPack({
            batch_id: batchId,
            store,
            env,
            snapshot: doaCtx.snapshot,
            doaContext: doaCtx,
            exportFiles: [],
            dkaEntryVersions,
            skillVersion,
            originRows,
            validateOnly: true,
            now: nowForChecks(),
          });
        }

        let result: ReturnType<typeof exportRecallBatch> | null = null;
        let deliveryPack: ReturnType<typeof exportRecallDeliveryPack> | undefined;
        let exportDoaValidation: ReturnType<typeof validateBatchActionWithDoa> | undefined;
        const removeDeliveryPack = (pack: ReturnType<typeof exportRecallDeliveryPack>): void => {
          for (const path of [pack.report_path, pack.report_html_path, pack.manifest_path]) {
            try { rmSync(path, { force: true }); } catch { /* ignore */ }
          }
        };
        try {
          result = exportRecallBatch(
            {
              run_id: runId,
              gate_token: gateToken,
              batch_id: batchId,
              dka_entry_versions: dkaEntryVersions,
              skill_version: skillVersion,
            },
            {
              traceability: traceFor(storedBatch.snapshot_id, doaCtx),
              store,
              env,
              ...nowOpts,
              ...(wantDelivery ? {
                beforeExportCommit: (stagedData: ExportBatchData) => {
                  const pack = exportRecallDeliveryPack({
                    batch_id: batchId,
                    store,
                    env,
                    snapshot: doaCtx.snapshot,
                    doaContext: doaCtx,
                    exportFiles: stagedData.export_files,
                    dkaEntryVersions,
                    skillVersion,
                    now: nowForChecks(),
                    originRows,
                  });
                  deliveryPack = pack;
                  try {
                    exportDoaValidation = validateBatchActionWithDoa(
                      { ...stagedData } as unknown as Record<string, unknown>,
                      doaCtx,
                    );
                    return () => {
                      if (deliveryPack === pack) deliveryPack = undefined;
                      removeDeliveryPack(pack);
                    };
                  } catch (error) {
                    deliveryPack = undefined;
                    removeDeliveryPack(pack);
                    throw error;
                  }
                },
              } : {}),
            },
          );
          if (!result.ok) {
            return { ok: false, output: result };
          }
        } catch (error) {
          if (result?.ok) {
            for (const file of result.data.export_files) {
              try { rmSync(dirname(file.path), { recursive: true, force: true }); } catch { /* ignore */ }
            }
            if (deliveryPack) removeDeliveryPack(deliveryPack);
          }
          throw error;
        }

        const exportPayload = deliveryPack
          ? { ...result.data, delivery_pack: deliveryPack }
          : { ...result.data };
        if (isDailyExport) {
          sessionGateCustody.delete(runId);
        }
        // 交付包自身已通过交付清单 DOA/PII 门禁；动作载荷校验不把生成结果中的摘要回执重复当作适配器证据。
        const doaValidation = exportDoaValidation ?? validateBatchActionWithDoa(
          { ...result.data } as unknown as Record<string, unknown>,
          doaCtx,
        );
        const outEnvelope = successEnvelope(
          {
            ...exportPayload,
            doa_validation: doaValidation,
          },
          result.traceability,
        );
        return envelopeOutput(outEnvelope);
      }),

    ao_recall_review_batch: (args: ToolArgs) =>
      invokeRecall(() => {
        const action = args['action'] === undefined ? 'run' : args['action'];
        if (action !== 'run' && action !== 'get') {
          invalid('ao_recall_review_batch 的 action 仅支持 "run" 或 "get"');
        }
        const batchId = requireNonEmptyString(args['batch_id'], 'batch_id');
        const upstreamRef = parseUpstreamRef(args['upstream_ref']);
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

        const includePack = args['include_delivery_pack'] === true;
        const requiredActions: SyntheticFullFlowAction[] = action === 'get'
          ? (includePack ? ['review_get', 'review_delivery_pack'] : ['review_get'])
          : (includePack ? ['review_run', 'review_delivery_pack'] : ['review_run']);
        if (ctx.profileLoader !== undefined) {
          assertWriteAction('ao_recall_review_batch', requiredActions[0]!);
          const currentProfile = profileFor();
          const reviewNow = nowForChecks();
          if (currentProfile.dailyGrant !== undefined) {
            assertDailyProfileContext(currentProfile, reviewNow);
            if (requiredActions.some((a) => !monthlyAllowsAction(currentProfile, a, reviewNow))) {
              invalid(`002 日常正式资格未获准动作：${requiredActions.join(',')}`);
            }
          } else if (currentProfile.syntheticTest === undefined ||
              requiredActions.some((a) => !monthlyAllowsSyntheticAction(currentProfile, a, reviewNow))) {
            invalid(`002 合成测试用途未获准动作：${requiredActions.join(',')}`);
          }
        }
        assertBatchPurposeBeforeStore('ao_recall_review_batch', requiredActions[0]!);
        const store = ctx.getRecallStore();
        const batch = store.getBatch(batchId);
        if (batch === null) notFound(`未找到召回批次：${batchId}`);

        const issueCtx = bindBatch(batch, 'ao_recall_review_batch', action === 'get' && args['include_delivery_pack'] !== true);
        assertDailyStoreScope(issueCtx.monthly?.dailyGrant,
          batch.strata.map((stratum) => stratum.store_code));
        let doaCtx: ReturnType<typeof bindSnapshot>;
        let reviewData: ReviewBatchData;
        let deliveryPack: ReturnType<typeof exportRecallDeliveryPack> | undefined;
        if (action === 'get') {
          const locked = store.getReview(batchId);
          if (locked === null) {
            notFound(`批次 ${batchId} 尚未执行次月复盘，无已锁定结果可查`);
          }
          if (args['review_snapshot_id'] !== undefined) {
            const reqSnap = requireNonEmptyString(args['review_snapshot_id'], 'review_snapshot_id');
            if (reqSnap !== locked.review_snapshot_id) {
              throw new RecallKernelError(
                'RECALL_REVIEW_LOCKED',
                `批次 ${batchId} 的次月复盘已锁定于快照 ${locked.review_snapshot_id}，不允许切换快照 ${reqSnap} 覆盖或重算`,
                {
                  diagnostics: {
                    batch_id: batchId,
                    locked_review_snapshot_id: locked.review_snapshot_id,
                    requested_review_snapshot_id: reqSnap,
                  },
                },
              );
            }
          }
          if (requestedMetrics !== undefined) {
            assertAllowlistedMetrics(requestedMetrics, locked.declared_gaps);
          }
          doaCtx = bindSnapshot(locked.review_snapshot_id, 'ao_recall_review_batch');
          reviewData = locked;
        } else {
          const reviewSnapshotId = requireNonEmptyString(
            args['review_snapshot_id'],
            'review_snapshot_id',
          );
          const adapter = getParquetAdapter();
          doaCtx = bindSnapshot(reviewSnapshotId, 'ao_recall_review_batch');
          const reviewSnapshotMeta = doaCtx.snapshot;
          let strataOutcomes;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(reviewSnapshotId)) {
              notFound(`未找到复盘快照：${reviewSnapshotId}`);
            }
            const observationMonth = shiftMonth(batch.stat_month, 1);
            strataOutcomes =
              reviewSnapshotMeta.coverage_max_month < observationMonth
                ? batch.strata.map((s) => ({
                    store_code: s.store_code,
                    bucket: s.bucket,
                    treatment_count: s.treatment_count,
                    control_count: s.control_count,
                    treatment_returned: 0,
                    control_returned: 0,
                    historical_p0: batch.traceability.daily_binding !== undefined ? null : 0.1,
                  }))
                : adapter.queryReviewStrataOutcomes({
                    reviewSnapshotId,
                    issueSnapshotId: batch.snapshot_id,
                    statMonth: batch.stat_month,
                    observationMonth,
                    strata: batch.strata,
                    treatmentMemberKeys: batch.treatment_member_keys,
                    controlMemberKeys: batch.control_member_keys,
                    treatmentByStore: batch.treatment_by_store,
                  });
          } else {
            const reviewBundle = bundles.getSnapshotBundle(reviewSnapshotId);
            if (reviewBundle === null) notFound(`未找到复盘快照：${reviewSnapshotId}`);
            strataOutcomes = buildStrataOutcomesForReview(
              batch.strata,
              reviewSnapshotId,
              bundles,
            );
          }

          const includeReviewPack = args['include_delivery_pack'] === true;
          const result = reviewRecallBatch(
            {
              batch_id: batch.batch_id,
              issue_snapshot_id: batch.snapshot_id,
              review_snapshot: reviewSnapshotMeta,
              stat_month: batch.stat_month,
              strata_outcomes: strataOutcomes,
              ...(requestedMetrics === undefined ? {} : { requested_metrics: requestedMetrics }),
            },
            {
              traceability: traceFor(reviewSnapshotId, doaCtx),
              store,
              ...nowOpts,
              beforeReviewCommit: (stagedReview: ReviewBatchData) => {
                validateReviewBatchWithDoa({ ...stagedReview } as unknown as Record<string, unknown>, doaCtx);
                if (!includeReviewPack) return;
                const detailed = exportReviewDeliveryPackForInitialCommitDetailed({
                  batch_id: batch.batch_id,
                  store,
                  env,
                  snapshot: issueCtx.snapshot,
                  doaContext: issueCtx,
                  reviewData: stagedReview,
                  now: nowForChecks(),
                  ...(upstreamRef === undefined ? {} : { upstreamRefOverride: upstreamRef }),
                });
                const pack = detailed.pack;
                deliveryPack = pack;
                return () => {
                  if (deliveryPack === pack) deliveryPack = undefined;
                  for (const path of detailed.created_paths) {
                    try { rmSync(path, { force: true }); } catch { /* ignore */ }
                  }
                };
              },
            },
          );
          if (!result.ok) {
            return { ok: false, output: result };
          }
          reviewData = result.data;
        }

        if (action === 'get') {
          validateReviewBatchWithDoa({ ...reviewData }, doaCtx);
          if (args['include_delivery_pack'] === true) {
            deliveryPack = exportRecallDeliveryPack({
              batch_id: batch.batch_id,
              store,
              env,
              snapshot: issueCtx.snapshot,
              doaContext: issueCtx,
              reviewData,
              now: nowForChecks(),
              ...(upstreamRef === undefined ? {} : { upstreamRefOverride: upstreamRef }),
            });
          }
        }

        const reviewPayload = deliveryPack
          ? { ...reviewData, delivery_pack: deliveryPack }
          : { ...reviewData };
        const doaValidation = validateReviewBatchWithDoa(
          { ...reviewData } as unknown as Record<string, unknown>,
          doaCtx,
        );
        const outEnvelope = successEnvelope(
          {
            ...reviewPayload,
            doa_validation: doaValidation,
          },
          createTraceability(traceFor(reviewData.review_snapshot_id, doaCtx), nowOpts),
        );
        return envelopeOutput(outEnvelope);
      }),

    ao_recall_diagnosis_report: (args: ToolArgs) =>
      invokeRecall(() => {
        const allowedKeys = new Set([
          'snapshot_id',
          'stat_month',
          'start_mode',
          'start_month',
          'rolling_months',
          'store_codes',
          'requested_metrics',
        ]);
        for (const key of Object.keys(args)) {
          if (!allowedKeys.has(key)) {
            invalid(`ao_recall_diagnosis_report 不支持参数：${key}`);
          }
        }
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        assertReadAction('ao_recall_diagnosis_report', 'diagnosis_report');
        const doaCtx = bindSnapshot(snapshotId, 'ao_recall_diagnosis_report');
        const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
        const startModeRaw = args['start_mode'] === undefined ? 'fixed' : args['start_mode'];
        if (startModeRaw !== 'fixed' && startModeRaw !== 'rolling') {
          invalid('start_mode 必须是 fixed 或 rolling');
        }
        const startMonth =
          typeof args['start_month'] === 'string' && args['start_month'].trim() !== ''
            ? args['start_month'].trim()
            : startModeRaw === 'fixed'
              ? statMonth
              : undefined;
        const rollingMonths =
          typeof args['rolling_months'] === 'number' ? args['rolling_months'] : undefined;
        const storeCodes = optionalStoreCodes(args['store_codes']);
        assertDailyStoreScope(doaCtx.monthly?.dailyGrant, storeCodes);
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');
        // 范围文字只能从服务端已核筛选范围生成：省略 store_codes 才是全店，筛选范围由标准门店编码校验决定。
        const scopeLabel = storeCodes === undefined ? '全网门店' : `已选 ${String(storeCodes.length)} 家门店`;
        const unmatchedGeoStoreCount = doaCtx.unmatchedGeoStoreCount ?? 0;

        const reportCacheKey = ctx.reportAggregateCache === undefined ||
            doaCtx.monthly?.acceptance === undefined
          ? null
          : JSON.stringify([
              doaCtx.monthly.acceptance.permit_sha256,
              doaCtx.monthly.acceptance.window_id,
              doaCtx.monthly.acceptance.run_id,
              doaCtx.snapshot?.snapshot_id ?? snapshotId,
              doaCtx.monthly.snapshot.manifest_sha256,
              snapshotId,
              statMonth,
              startModeRaw,
              startMonth ?? null,
              rollingMonths ?? null,
              storeCodes ?? null,
              requestedMetrics ?? null,
            ]);
        const cachedAggregate = reportCacheKey === null
          ? undefined
          : ctx.reportAggregateCache?.get(reportCacheKey);
        const originRes = cachedAggregate === undefined
          ? executeOriginMatrixQuery({
              snapshotId,
              startMode: startModeRaw,
              ...(startMonth === undefined ? {} : { startMonth }),
              ...(rollingMonths === undefined ? {} : { rollingMonths }),
              analysisMonths: [statMonth],
              ...(storeCodes === undefined ? {} : { storeCodes }),
              ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
              doaCtx,
            })
          : {
              ok: true as const,
              value: {
                publicData: cachedAggregate.originPublicData as OriginQueryResult['publicData'],
                doaValidation: cachedAggregate.originDoaValidation as OriginQueryResult['doaValidation'],
                traceability: createTraceability(traceFor(snapshotId, doaCtx), nowOpts),
              },
            };
        if (!originRes.ok) return { ok: false, output: originRes.output };

        const dormantRes = cachedAggregate === undefined
          ? executeDormantPoolQuery({
              snapshotId,
              statMonth,
              ...(storeCodes === undefined ? {} : { storeCodes }),
              ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
              doaCtx,
            })
          : {
              ok: true as const,
              value: {
                publicData: cachedAggregate.dormantPublicData as DormantQueryResult['publicData'],
                doaValidation: cachedAggregate.dormantDoaValidation as DormantQueryResult['doaValidation'],
                traceability: createTraceability(traceFor(snapshotId, doaCtx), nowOpts),
              },
            };
        if (!dormantRes.ok) return { ok: false, output: dormantRes.output };
        if (cachedAggregate === undefined && reportCacheKey !== null && ctx.reportAggregateCache !== undefined) {
          ctx.reportAggregateCache.set(reportCacheKey, {
            originPublicData: originRes.value.publicData,
            originDoaValidation: originRes.value.doaValidation,
            dormantPublicData: dormantRes.value.publicData,
            dormantDoaValidation: dormantRes.value.doaValidation,
          });
        }

        const anomalyData = doaCtx.monthly ? null : executeAnomalySummaryQuery({
          snapshotId,
          statMonth,
          ...(storeCodes === undefined ? {} : { storeCodes }),
          doaCtx,
        });

        const row = originRes.value.publicData.rows[0];
        const pureNew = row?.sources.find((s) => s.category === 'pure_new')?.count ?? 0;
        const activeTotal = row?.total_members ?? 0;
        const pendingOrigin = row?.pending_count ?? 0;
        const returningOld = Math.max(0, activeTotal - pureNew - pendingOrigin);

        const l2 = dormantRes.value.publicData;
        const reportHash = sha256Hex(
          JSON.stringify({
            snapshotId,
            statMonth,
            startMode: startModeRaw,
            startMonth: row?.start_month ?? startMonth ?? statMonth,
            rollingMonths: rollingMonths ?? null,
            storeCodes: storeCodes ?? null,
            scopeLabel,
            unmatchedGeoStoreCount,
          }),
        ).slice(0, 8);
        // 每次调用生成与月份、门店和查询参数无关的随机别名；参数摘要只保留在报告内部追溯。
        const reportId = createReportId();

        const readiness = doaCtx.monthly && (originRes.value.publicData.data_readiness !== 'full' ||
          pendingOrigin > 0 || l2.pending_review_count > 0) ? 'degraded' : l2.data_readiness;
        const disclosureText = analysisBasisDisclosure(doaCtx.monthly);
        const reportInput = {
          report_id: reportId,
          report_trace_digest: reportHash,
          snapshot_id: snapshotId,
          stat_month: statMonth,
          start_month: row?.start_month ?? startMonth ?? statMonth,
          scope_label: scopeLabel,
          store_count: null,
          unmatched_geo_store_count: unmatchedGeoStoreCount,
          active_total_members: activeTotal,
          pure_new_count: pureNew,
          returning_old_count: returningOld,
          pending_origin_count: pendingOrigin,
          pool_total_members: l2.total_members,
          pool_pending_review_count: l2.pending_review_count,
          tier_counts: l2.tier_counts,
          pools: l2.pools,
          critical_warning_summary: l2.critical_warning_summary,
          verification_only: !!doaCtx.monthly,
          ...(disclosureText === undefined ? {} : { snapshot_basis_disclosure: disclosureText }),
          ...(row?.identity_gap ? { identity_gap: row.identity_gap } : {}),
          anomaly_total_candidates: anomalyData?.total_candidates ?? null,
          anomaly_threshold: anomalyData?.active_threshold ?? null,
          dda_contract_version: l2.dda_contract_version,
          ...(doaCtx.monthly
            ? {
                snapshot_contract_version: doaCtx.monthly.receipt.snapshot_contract_version,
                processing_version: doaCtx.monthly.receipt.processing_version,
              }
            : {}),
          doa_contract_version: dormantRes.value.doaValidation.doa_contract_version,
          doa_shacl_validated: dormantRes.value.doaValidation.doa_shacl_validated,
          doa_shacl_source: dormantRes.value.doaValidation.doa_shacl_source,
          data_readiness: readiness,
        };
        const conclusions = buildDiagnosisPlainConclusions(reportInput);
        const strictDaily = ctx.profileLoader !== undefined;
        const { result: htmlResult, save } = prepareRecallDiagnosisHtmlReport({
          ...reportInput,
          env,
          ...(strictDaily ? { strictDecisionOrigin: true } : {}),
        });

        const basePayload = {
          report_id: reportId,
          stat_month: statMonth,
          scope_label: scopeLabel,
          headline_summary: conclusions.headline_summary,
          ...(row?.identity_gap ? { identity_gap: row.identity_gap } : {}),
          action_suggestions: conclusions.action_suggestions,
          active_total_members: activeTotal,
          returning_old_count: returningOld,
          pure_new_count: pureNew,
          pool_total_members: l2.total_members,
          pool_pending_review_count: l2.pending_review_count,
          ...(doaCtx.monthly ? { data_readiness: readiness, pending_origin_count: pendingOrigin } : {}),
          pools: l2.pools,
          critical_warning_summary: l2.critical_warning_summary,
          report_html_path: htmlResult.report_html_path,
          report_html_sha256: htmlResult.report_html_sha256,
          report_url: htmlResult.report_url,
          ...(disclosureText === undefined ? {} : { snapshot_basis_disclosure: disclosureText }),
          dda_contract_version: l2.dda_contract_version,
          declared_gaps: l2.declared_gaps,
        };
        const manifestDoa = validateDeliveryManifestWithDoa(
          ctx.reportAggregateCache === undefined ? basePayload : reportManifestForDoaValidation(basePayload),
          doaCtx,
        );
        const combinedDoa = {
          ...dormantRes.value.doaValidation,
          doa_shapes_checked: [
            ...new Set([
              ...originRes.value.doaValidation.doa_shapes_checked,
              ...dormantRes.value.doaValidation.doa_shapes_checked,
              ...manifestDoa.doa_shapes_checked,
            ]),
          ],
        };
        const output = envelopeOutput(
          successEnvelope(
            {
              ...basePayload,
              doa_validation: combinedDoa,
            },
            dormantRes.value.traceability,
          ),
        );
        save();
        return output;
      }),
  });

  const allTools = RECALL_RUNTIME_TOOL_SCHEMAS.map((schema) =>
    Object.freeze({
      name: schema.name,
      description: schema.description,
      inputSchema: schema.inputSchema,
      handler: handlers[schema.name],
    } satisfies ToolDefinition),
  );
  if (ctx.profileLoader === undefined) return Object.freeze(allTools);
  return Object.freeze(allTools.map((tool) => Object.freeze({
    ...tool,
    handler: async (args: ToolArgs): Promise<ToolInvocationResult> => {
      try {
        const result = await tool.handler(args);
        return sanitizeRecallModelResult(result, tool.name);
      } catch (error) {
        return {
          ok: false,
          output: {
            error: {
              code: 'TOOL_INTERNAL_ERROR',
              message: redactRecallModelText(error instanceof Error ? error.message : String(error)),
            },
          },
        };
      }
    },
  })));
}
