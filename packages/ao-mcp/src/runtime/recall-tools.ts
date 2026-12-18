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
import {
  RecallKernelError,
  RuntimeStoreError,
  assertAllowlistedMetrics,
  assertNoPiiPayload,
  assertSnapshotQuality,
  buildDormantPool,
  buildOriginMatrix,
  createTraceability,
  evaluateAnomalyCandidates,
  exportRecallBatch,
  issueRecallBatch,
  previewRecallBatch,
  reviewRecallBatch,
  shiftMonth,
  successEnvelope,
} from '@ao/core';
import type {
  AoEnvelope,
  BatchSegmentSpec,
  RecallStore,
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
  resolveRecallDeliveryDir,
} from './recall-delivery.js';
import type { DeliveryOriginRowSummary } from './recall-delivery.js';
import {
  buildStrataOutcomesForReview,
  createSyntheticRecallBundleSource,
} from './recall-bundles.js';
import type { RecallBundleSource } from './recall-bundles.js';
import {
  AO_DUCKDB_PYTHON_ENV,
  buildEnvelopeFromAdapterData,
  createParquetRecallAdapter,
  resolveSnapshotsDir,
} from './recall-parquet-adapter.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';
import {
  RecallDoaGateError,
  resolveDoaShaclContext,
  validateAnomalyReviewWithDoa,
  validateBatchActionWithDoa,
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
}

type ToolArgs = Readonly<Record<string, unknown>>;

const MEMBER_KEY_RE = /mk_[0-9a-f]{64}/i;
const DECISION_BASE_URL_ENV = 'AO_RECALL_DECISION_BASE_URL';
const DEFAULT_DECISION_BASE_URL = 'http://127.0.0.1:18799';

function resolveDecisionBaseUrl(env: Readonly<Record<string, string | undefined>>): string {
  const raw = env[DECISION_BASE_URL_ENV];
  if (raw === undefined || raw.trim() === '') {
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

export function createRecallRuntimeTools(
  ctx: RecallRuntimeToolsContext,
): readonly ToolDefinition[] {
  const bundles = ctx.recallBundleSource ?? createSyntheticRecallBundleSource();
  const traceabilityInput = {
    dda_contract_version: '1.1.0',
    dda_snapshot_id: 'SNAP-SYN-RECALL-2026-11',
    doa_contract_version: '0.2.0-draft',
    ao_rule_version: '1.0.0',
    external_model_version: 'N/A',
    ...(ctx.runtimeContext.traceability ?? {}),
  };
  const nowOpts = ctx.runtimeContext.now === undefined ? {} : { now: ctx.runtimeContext.now };
  const env = ctx.env ?? {};
  const traceFor = (snapshotId: string, doaCtx: RecallDoaShaclContext) => ({
    ...traceabilityInput,
    doa_contract_version:
      ctx.runtimeContext.traceability?.doa_contract_version ?? doaCtx.contractVersion,
    dda_snapshot_id: snapshotId,
  });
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
      snapshotsDir,
      ...(pyBin ? { pythonBin: pyBin } : {}),
    });
    return lazyAdapter;
  };

  const shouldUseAdapterForSnapshot = (snapshotId: string): RecallParquetAdapter | null => {
    const adapter = getParquetAdapter();
    if (adapter === null) return null;
    if (adapter.hasSnapshot(snapshotId)) return adapter;
    if (bundles.getSnapshotBundle(snapshotId) !== null) return null;
    return adapter;
  };

  const handlers: Readonly<Record<RecallRuntimeToolName, ToolHandler>> = Object.freeze({
    ao_recall_origin_matrix: (args: ToolArgs) =>
      invokeRecall(() => {
        const doaCtx = resolveDoaShaclContext(env);
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        const startMode = args['start_mode'];
        if (startMode !== 'fixed' && startMode !== 'rolling') {
          invalid('start_mode 必须是 fixed 或 rolling');
        }
        const analysisMonths = optionalStringArray(args['analysis_months'], 'analysis_months');
        if (!analysisMonths || analysisMonths.length === 0) {
          invalid('analysis_months 必须是非空月份数组');
        }
        const storeCodes = optionalStringArray(args['store_codes'], 'store_codes');
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

        const adapter = shouldUseAdapterForSnapshot(snapshotId);
        if (adapter !== null) {
          if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
          const excluded = [...ctx.getRecallStore().getExcludedMemberKeys()];
          const data = adapter.queryOriginMatrix({
            snapshotId,
            startMode,
            ...(typeof args['start_month'] === 'string' ? { startMonth: args['start_month'].trim() } : {}),
            ...(typeof args['rolling_months'] === 'number' ? { rollingMonths: args['rolling_months'] } : {}),
            analysisMonths,
            ...(storeCodes === undefined ? {} : { storeCodes }),
            ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
            excludedMemberKeys: excluded,
          });
          const payloadObj = data as unknown as Record<string, unknown>;
          const doaValidation = validateOriginMatrixWithDoa(payloadObj, doaCtx);
          return envelopeOutput(
            buildEnvelopeFromAdapterData(
              { ...payloadObj, doa_validation: doaValidation },
              traceFor(snapshotId, doaCtx),
              ctx.runtimeContext.now,
            ),
          );
        }

        const bundle = bundles.getSnapshotBundle(snapshotId);
        if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
        const envResult = buildOriginMatrix(
          {
            snapshot: bundle.snapshot,
            start_mode: startMode,
            ...(typeof args['start_month'] === 'string' ? { start_month: args['start_month'].trim() } : {}),
            ...(typeof args['rolling_months'] === 'number' ? { rolling_months: args['rolling_months'] } : {}),
            analysis_months: analysisMonths,
            ...(storeCodes === undefined ? {} : { store_codes: storeCodes }),
            members: bundle.members,
            ...(requestedMetrics === undefined ? {} : { requested_metrics: requestedMetrics }),
          },
          {
            traceability: traceFor(snapshotId, doaCtx),
            ...nowOpts,
          },
        );
        if (!envResult.ok) {
          return { ok: false, output: envResult };
        }
        // I5：剥离逐会员 assignments，只输出聚合 rows（且 JSON 省略 count=0 来源列）
        const publicData = {
          dda_contract_version: envResult.data.dda_contract_version,
          declared_gaps: envResult.data.declared_gaps,
          data_readiness: envResult.data.data_readiness,
          rows: envResult.data.rows.map((row) => ({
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
        const doaValidation = validateOriginMatrixWithDoa(publicData, doaCtx, envResult.data.rows);
        const sanitized = successEnvelope(
          {
            ...publicData,
            doa_validation: doaValidation,
          },
          envResult.traceability,
        );
        return envelopeOutput(sanitized);
      }),

    ao_recall_dormant_pool: (args: ToolArgs) =>
      invokeRecall(() => {
        const doaCtx = resolveDoaShaclContext(env);
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
        const storeCodes = optionalStringArray(args['store_codes'], 'store_codes');
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');
        const store = ctx.getRecallStore();

        const adapter = shouldUseAdapterForSnapshot(snapshotId);
        if (adapter !== null) {
          if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
          const rulingMap = store.getEffectiveAnomalyStatusMap();
          const confirmedOrExcluded = [...rulingMap.entries()]
            .filter(([, status]) => status !== 'revoked')
            .map(([k]) => k);
          const data = adapter.queryDormantPool({
            snapshotId,
            statMonth,
            ...(storeCodes === undefined ? {} : { storeCodes }),
            ...(typeof args['exclude_unconfirmed_candidates'] === 'boolean'
              ? { excludeUnconfirmedCandidates: args['exclude_unconfirmed_candidates'] }
              : {}),
            ...(requestedMetrics === undefined ? {} : { requestedMetrics }),
            excludedMemberKeys: [...store.getExcludedMemberKeys()],
            anomalyThreshold: store.getAnomalyThreshold(),
            confirmedOrExcludedAnomalyKeys: confirmedOrExcluded,
          });
          const payloadObj = data as unknown as Record<string, unknown>;
          const doaValidation = validateDormantPoolWithDoa(payloadObj, doaCtx);
          return envelopeOutput(
            buildEnvelopeFromAdapterData(
              { ...payloadObj, doa_validation: doaValidation },
              traceFor(snapshotId, doaCtx),
              ctx.runtimeContext.now,
            ),
          );
        }

        const bundle = bundles.getSnapshotBundle(snapshotId);
        if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
        const envResult = buildDormantPool(
          {
            snapshot: bundle.snapshot,
            stat_month: statMonth,
            ...(storeCodes === undefined ? {} : { store_codes: storeCodes }),
            members: bundle.members,
            ...(typeof args['exclude_unconfirmed_candidates'] === 'boolean'
              ? { exclude_unconfirmed_candidates: args['exclude_unconfirmed_candidates'] }
              : {}),
            ...(requestedMetrics === undefined ? {} : { requested_metrics: requestedMetrics }),
          },
          {
            traceability: traceFor(snapshotId, doaCtx),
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
          { store_code: string | null; r_months: number; current_bucket: string; next_bucket: string; member_count: number }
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
          data_readiness: envResult.data.data_readiness,
          total_members: envResult.data.assignments.length,
          pending_review_count: envResult.data.pending_review_count,
          tier_counts: tierCounts,
          pools: envResult.data.pools,
          critical_warning_summary: [...warningMap.values()],
        };
        const doaValidation = validateDormantPoolWithDoa(publicData, doaCtx);
        const sanitized = successEnvelope(
          {
            ...publicData,
            doa_validation: doaValidation,
          },
          envResult.traceability,
        );
        return envelopeOutput(sanitized);
      }),

    ao_recall_anomaly_review: (args: ToolArgs) =>
      invokeRecall(() => {
        const doaCtx = resolveDoaShaclContext(env);
        const action = args['action'] === undefined ? 'list' : args['action'];
        if (action !== 'list') {
          invalid('ao_recall_anomaly_review 一期仅允许 action="list"（严禁确认/保留/撤销/修改阈值）');
        }
        const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
        const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
        const storeCodes = optionalStringArray(args['store_codes'], 'store_codes');
        const store = ctx.getRecallStore();

        const adapter = shouldUseAdapterForSnapshot(snapshotId);
        if (adapter !== null) {
          if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
          const meta = adapter.readManifest(snapshotId);
          const data = adapter.queryAnomalyCandidates({
            snapshotId,
            statMonth,
            ...(storeCodes === undefined ? {} : { storeCodes }),
            anomalyThreshold: store.getAnomalyThreshold(),
            rulingStatuses: Object.fromEntries(store.getEffectiveAnomalyStatusMap()),
          });
          const publicData = {
            dda_contract_version: meta.snapshot.dda_contract_version,
            declared_gaps: [...meta.snapshot.declared_gaps],
            stat_month: data.stat_month,
            ruling_mode: 'conservative_default_no_exclusion',
            dka_default_threshold: data.dka_default_threshold,
            active_threshold: data.active_threshold,
            total_candidates: data.total_candidates,
            candidates_by_store: data.candidates_by_store,
            status_counts: data.status_counts,
          };
          const doaValidation = validateAnomalyReviewWithDoa(publicData, doaCtx);
          const sanitized = successEnvelope(
            {
              ...publicData,
              doa_validation: doaValidation,
            },
            createTraceability(traceFor(snapshotId, doaCtx), nowOpts),
          );
          return envelopeOutput(sanitized);
        }

        const bundle = bundles.getSnapshotBundle(snapshotId);
        if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
        assertSnapshotQuality(bundle.snapshot);
        const evalResult = evaluateAnomalyCandidates(
          {
            stat_month: statMonth,
            members: bundle.members,
          },
          {
            store,
          },
        );

        const allowedStores = storeCodes === undefined ? null : new Set(storeCodes);
        const filteredCandidates = allowedStores === null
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

        const publicData = {
          dda_contract_version: bundle.snapshot.dda_contract_version,
          declared_gaps: [...bundle.snapshot.declared_gaps],
          stat_month: evalResult.stat_month,
          ruling_mode: 'conservative_default_no_exclusion',
          dka_default_threshold: evalResult.dka_default_threshold,
          active_threshold: evalResult.threshold,
          total_candidates: filteredCandidates.length,
          candidates_by_store: [...byStore.entries()].map(([store_code, count]) => ({
            store_code,
            count,
          })),
          status_counts: statusCounts,
        };
        const doaValidation = validateAnomalyReviewWithDoa(publicData, doaCtx);
        const sanitized = successEnvelope(
          {
            ...publicData,
            doa_validation: doaValidation,
          },
          createTraceability(traceFor(snapshotId, doaCtx), nowOpts),
        );
        return envelopeOutput(sanitized);
      }),

    ao_recall_issue_batch: (args: ToolArgs) =>
      invokeRecall(() => {
        const doaCtx = resolveDoaShaclContext(env);
        const action = args['action'];
        if (action !== 'preview' && action !== 'issue' && action !== 'export') {
          invalid('action 必须是 preview / issue / export 之一（approve 已从 MCP 硬移除）');
        }
        const store = ctx.getRecallStore();

        if (action === 'preview') {
          const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
          const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
          const segments = parseSegments(args['segments']);
          const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

          const adapter = shouldUseAdapterForSnapshot(snapshotId);
          let snapshotMeta;
          let segmentMembers;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
            snapshotMeta = adapter.readManifest(snapshotId).snapshot;
            segmentMembers = adapter.fetchSegmentMembers({
              snapshotId,
              storeCodes: [...new Set(segments.map((s) => s.store_code))],
            });
          } else {
            const bundle = bundles.getSnapshotBundle(snapshotId);
            if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
            snapshotMeta = bundle.snapshot;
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
          const publicData = result.data as unknown as Record<string, unknown>;
          const doaValidation = validateBatchActionWithDoa(publicData, doaCtx);
          return envelopeOutput(
            successEnvelope(
              {
                ...result.data,
                doa_validation: doaValidation,
              },
              result.traceability,
            ),
          );
        }

        if (action === 'issue') {
          const decisionBaseUrl = resolveDecisionBaseUrl(env);
          const runId = requireNonEmptyString(args['run_id'], 'run_id');
          const gateToken = requireNonEmptyString(args['gate_token'], 'gate_token');
          const snapshotId = requireNonEmptyString(args['snapshot_id'], 'snapshot_id');
          const statMonth = requireNonEmptyString(args['stat_month'], 'stat_month');
          const seed = requireNonEmptyString(args['seed'], 'seed');
          const segments = parseSegments(args['segments']);
          const upstreamRef = parseUpstreamRef(args['upstream_ref']);

          const adapter = shouldUseAdapterForSnapshot(snapshotId);
          let snapshotMeta;
          let segmentMembers;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(snapshotId)) notFound(`未找到召回快照：${snapshotId}`);
            snapshotMeta = adapter.readManifest(snapshotId).snapshot;
            segmentMembers = adapter.fetchSegmentMembers({
              snapshotId,
              storeCodes: [...new Set(segments.map((s) => s.store_code))],
            });
          } else {
            const bundle = bundles.getSnapshotBundle(snapshotId);
            if (bundle === null) notFound(`未找到召回快照：${snapshotId}`);
            snapshotMeta = bundle.snapshot;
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
          const enrichedData = {
            ...result.data,
            decision_url: `${decisionBaseUrl}${result.data.decision_url_path}`,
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
        const runId = requireNonEmptyString(args['run_id'], 'run_id');
        const gateToken = requireNonEmptyString(args['gate_token'], 'gate_token');
        const batchId = requireNonEmptyString(args['batch_id'], 'batch_id');
        const dkaEntryVersions =
          typeof args['dka_entry_versions'] === 'string' && args['dka_entry_versions'].trim() !== ''
            ? args['dka_entry_versions'].trim()
            : '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1,14-03+v0.2';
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

        const storedBatch = store.getBatch(batchId);
        const result = exportRecallBatch(
          {
            run_id: runId,
            gate_token: gateToken,
            batch_id: batchId,
            dka_entry_versions: dkaEntryVersions,
            skill_version: skillVersion,
          },
          {
            traceability: traceFor(storedBatch?.snapshot_id ?? traceabilityInput.dda_snapshot_id, doaCtx),
            store,
            env,
            ...nowOpts,
          },
        );
        if (!result.ok) {
          return { ok: false, output: result };
        }

        let deliveryPack: ReturnType<typeof exportRecallDeliveryPack> | undefined;
        if (wantDelivery) {
          let originRows: DeliveryOriginRowSummary[] = [];
          if (storedBatch !== null) {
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
          }
          deliveryPack = exportRecallDeliveryPack({
            batch_id: batchId,
            store,
            env,
            exportFiles: result.data.export_files,
            dkaEntryVersions,
            skillVersion,
            originRows,
          });
        }

        const exportPayload = deliveryPack
          ? { ...result.data, delivery_pack: deliveryPack }
          : { ...result.data };
        const doaValidation = validateBatchActionWithDoa(
          exportPayload as unknown as Record<string, unknown>,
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
        const doaCtx = resolveDoaShaclContext(env);
        const action = args['action'] === undefined ? 'run' : args['action'];
        if (action !== 'run' && action !== 'get') {
          invalid('ao_recall_review_batch 的 action 仅支持 "run" 或 "get"');
        }
        const batchId = requireNonEmptyString(args['batch_id'], 'batch_id');
        const upstreamRef = parseUpstreamRef(args['upstream_ref']);
        const requestedMetrics = optionalStringArray(args['requested_metrics'], 'requested_metrics');

        const store = ctx.getRecallStore();
        const batch = store.getBatch(batchId);
        if (batch === null) notFound(`未找到召回批次：${batchId}`);

        let reviewData: ReviewBatchData;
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
          reviewData = locked;
        } else {
          const reviewSnapshotId = requireNonEmptyString(
            args['review_snapshot_id'],
            'review_snapshot_id',
          );
          const adapter = shouldUseAdapterForSnapshot(reviewSnapshotId);
          let reviewSnapshotMeta;
          let strataOutcomes;
          if (adapter !== null) {
            if (!adapter.hasSnapshot(reviewSnapshotId)) {
              notFound(`未找到复盘快照：${reviewSnapshotId}`);
            }
            reviewSnapshotMeta = adapter.readManifest(reviewSnapshotId).snapshot;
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
                    historical_p0: 0.1,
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
            reviewSnapshotMeta = reviewBundle.snapshot;
            strataOutcomes = buildStrataOutcomesForReview(
              batch.strata,
              reviewSnapshotId,
              bundles,
            );
          }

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
            },
          );
          if (!result.ok) {
            return { ok: false, output: result };
          }
          reviewData = result.data;
        }

        let deliveryPack: ReturnType<typeof exportRecallDeliveryPack> | undefined;
        if (args['include_delivery_pack'] === true) {
          deliveryPack = exportRecallDeliveryPack({
            batch_id: batch.batch_id,
            store,
            env,
            reviewData,
            ...(upstreamRef === undefined ? {} : { upstreamRefOverride: upstreamRef }),
          });
        }

        const reviewPayload = deliveryPack
          ? { ...reviewData, delivery_pack: deliveryPack }
          : { ...reviewData };
        const doaValidation = validateReviewBatchWithDoa(
          reviewPayload as unknown as Record<string, unknown>,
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
  });

  return Object.freeze(
    RECALL_RUNTIME_TOOL_SCHEMAS.map((schema) =>
      Object.freeze({
        name: schema.name,
        description: schema.description,
        inputSchema: schema.inputSchema,
        handler: handlers[schema.name],
      } satisfies ToolDefinition),
    ),
  );
}
