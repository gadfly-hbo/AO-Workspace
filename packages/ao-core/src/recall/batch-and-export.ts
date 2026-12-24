import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createTraceability } from '../traceability.js';
import { buildDormantPool } from './dormant-pool.js';
import { RecallKernelError } from './errors.js';
import { isRecall002Binding } from './synthetic-test.js';
import { assertDailyStoreScope, isHistoricalDailyBatchSourceCompatible, isRecall002DailyBinding } from './daily-qualification.js';
import { assertC02PreviewParams, isRecall002C02PreviewBinding } from './c02-isolated-preview.js';
import {
  assertAllowlistedMetrics,
  assertMonthFormat,
  assertNoPiiPayload,
  assertSnapshotQuality,
  canonicalJson,
  hmacSha256Hex,
  recallUuid,
  resolveRecallExportDir,
  sha256Hex,
} from './guards.js';
import type { RecallStore } from './store.js';
import type {
  BatchSegmentSpec,
  BatchStratumSummary,
  ExportBatchData,
  ExportBatchInput,
  ExportedRequestFile,
  HumanDecisionInput,
  IssueBatchData,
  IssueBatchInput,
  PreviewBatchData,
  PreviewBatchInput,
  RecallApprovalRecord,
  RecallKernelDeps,
  RecallMemberRecord,
  RecallSnapshotMeta,
  RecallWorkOrderSummary,
  StoredBatchRecord,
  YearMonth,
} from './types.js';

const DEFAULT_GATE_TTL_SECONDS = 900;
const MIN_HOLDOUT_RATIO = 0.2;
const RECALL_RESTORE_SCHEMA_VERSION = 'recall-restore-request/1';
const RECALL_HMAC_KEY_ID = 'recall-hmac-v1';

interface ComputedAllocation {
  readonly params_digest: string;
  readonly summary_digest: string;
  readonly strata: readonly BatchStratumSummary[];
  readonly treatment_by_store: Readonly<Record<string, readonly string[]>>;
  readonly treatment_member_keys: readonly string[];
  readonly control_member_keys: readonly string[];
  readonly total_treatment_count: number;
  readonly total_control_count: number;
  readonly data_readiness: 'full' | 'degraded';
}

function computeAllocation(
  input: {
    readonly snapshot: RecallSnapshotMeta;
    readonly stat_month: YearMonth;
    readonly seed: string;
    readonly holdout_ratio: number;
    readonly segments: readonly BatchSegmentSpec[];
    readonly members: readonly RecallMemberRecord[];
  },
  deps: { readonly store: RecallStore; readonly traceability: RecallKernelDeps['traceability']; readonly now?: () => Date },
): ComputedAllocation {
  if (input.holdout_ratio < MIN_HOLDOUT_RATIO || input.holdout_ratio >= 1) {
    throw new RecallKernelError(
      'HOLDOUT_CONTACT_FORBIDDEN',
      `对照组比例不得低于 ${String(MIN_HOLDOUT_RATIO * 100)}% 或取消对照组`,
      { diagnostics: { holdout_ratio: input.holdout_ratio } },
    );
  }
  if (!input.segments || input.segments.length === 0) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'segments 圈选条件不能为空');
  }

  if (input.snapshot.snapshot_id !== deps.traceability.dda_snapshot_id ||
      input.snapshot.dda_contract_version !== deps.traceability.dda_contract_version) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '批次追踪与快照身份不符');
  }
  const isDailyOperationalList =
    input.snapshot.daily_binding !== undefined &&
    deps.traceability.daily_binding !== undefined &&
    input.snapshot.synthetic_test_binding === undefined &&
    deps.traceability.synthetic_test_binding === undefined &&
    input.snapshot.c02_preview_binding === undefined &&
    deps.traceability.c02_preview_binding === undefined;
  const isC02OperationalPreview =
    input.snapshot.c02_preview_binding !== undefined &&
    deps.traceability.c02_preview_binding !== undefined &&
    input.snapshot.daily_binding === undefined &&
    deps.traceability.daily_binding === undefined &&
    input.snapshot.synthetic_test_binding === undefined &&
    deps.traceability.synthetic_test_binding === undefined;
  const isOperationalCandidateList = isDailyOperationalList || isC02OperationalPreview;
  if (isC02OperationalPreview) {
    const maxObs = input.snapshot.c02_preview_binding!.max_observation_month;
    for (const member of input.members) {
      if (member.active_months.some((ym) => ym > maxObs)) {
        throw new RecallKernelError(
          'RECALL_INPUT_INVALID',
          `C02 隔离预览检测到超出观察上限 ${maxObs} 的活跃月份`,
        );
      }
    }
  }
  const selectionMembers = isOperationalCandidateList
    ? input.members
    : input.members.filter((m) => m.reachable === true);
  const poolEnv = buildDormantPool(
    {
      snapshot: input.snapshot,
      stat_month: input.stat_month,
      members: selectionMembers,
    },
    { store: deps.store, traceability: deps.traceability, ...(deps.now ? { now: deps.now } : {}) },
  );
  if (!poolEnv.ok) {
    throw new RecallKernelError('UPSTREAM_QUALITY_BLOCKED', '沉睡存量池计算失败');
  }

  const assignmentByKey = new Map(
    poolEnv.data.assignments.map((a) => [a.member_key, a]),
  );

  // 按门店 × 周期桶聚合命中成员（同会员命中多段规则时去重）
  const stratumBuckets = new Map<string, { store_code: string; bucket: BatchSegmentSpec['bucket']; keys: Set<string> }>();
  for (const seg of input.segments) {
    const stratumKey = `${seg.store_code}::${seg.bucket}`;
    let entry = stratumBuckets.get(stratumKey);
    if (entry === undefined) {
      entry = { store_code: seg.store_code, bucket: seg.bucket, keys: new Set() };
      stratumBuckets.set(stratumKey, entry);
    }
    for (const member of selectionMembers) {
      const a = assignmentByKey.get(member.member_key);
      if (a === undefined) continue;
      if (a.latest_store_code !== seg.store_code || a.bucket !== seg.bucket) continue;
      if (seg.activity_tier !== 'all' && a.activity_tier !== seg.activity_tier) continue;
      entry.keys.add(member.member_key);
    }
  }

  const strata: BatchStratumSummary[] = [];
  const treatmentByStoreMap = new Map<string, string[]>();
  const allTreatment: string[] = [];
  const allControl: string[] = [];

  const sortedStrata = [...stratumBuckets.values()].sort((a, b) =>
    a.store_code === b.store_code
      ? a.bucket.localeCompare(b.bucket)
      : a.store_code.localeCompare(b.store_code),
  );

  for (const stratum of sortedStrata) {
    const hashed = [...stratum.keys]
      .map((memberKey) => ({
        memberKey,
        hash: sha256Hex(`${input.seed}${memberKey}`),
      }))
      .sort((a, b) =>
        a.hash === b.hash
          ? a.memberKey < b.memberKey
            ? -1
            : a.memberKey > b.memberKey
              ? 1
              : 0
          : a.hash < b.hash
            ? -1
            : 1,
      );

    const n = hashed.length;
    const controlCount =
      n < 5 ? 0 : Math.min(n - 1, Math.ceil(n * input.holdout_ratio - 1e-12));
    const controlKeys = hashed.slice(0, controlCount).map((h) => h.memberKey);
    const treatmentKeys = hashed.slice(controlCount).map((h) => h.memberKey);

    allControl.push(...controlKeys);
    allTreatment.push(...treatmentKeys);

    const storeList = treatmentByStoreMap.get(stratum.store_code) ?? [];
    storeList.push(...treatmentKeys);
    treatmentByStoreMap.set(stratum.store_code, storeList);

    strata.push({
      store_code: stratum.store_code,
      bucket: stratum.bucket,
      eligible_count: n,
      treatment_count: treatmentKeys.length,
      control_count: controlKeys.length,
      no_lift: n < 5 || controlKeys.length === 0 || treatmentKeys.length === 0,
    });
  }

  const excludedSorted = [...deps.store.getExcludedMemberKeys()].sort();
  const normalizedMembers = [...input.members]
    .map((m) => ({
      member_key: m.member_key,
      active_months: [...m.active_months].sort(),
      first_order_date: m.first_order_date ?? null,
      latest_store_code: m.latest_store_code ?? null,
      monthly_stores: m.monthly_stores ?? null,
      ...(isOperationalCandidateList
        ? {
            selection_mode: 'operational_candidate_list',
            contact_eligibility_verified: false,
          }
        : { reachable: m.reachable ?? false }),
    }))
    .sort((a, b) => (a.member_key < b.member_key ? -1 : a.member_key > b.member_key ? 1 : 0));
  const members_digest = sha256Hex(canonicalJson(normalizedMembers));

  const params_digest = sha256Hex(
    canonicalJson({
      snapshot_id: input.snapshot.snapshot_id,
      dda_contract_version: input.snapshot.dda_contract_version,
      declared_gaps: [...input.snapshot.declared_gaps].sort(),
      doa_contract_version: deps.traceability.doa_contract_version,
      stat_month: input.stat_month,
      seed: input.seed,
      holdout_ratio: input.holdout_ratio,
      segments: input.segments,
      excluded_digest: sha256Hex(canonicalJson(excludedSorted)),
      members_digest,
    }),
  );

  const treatment_by_store: Record<string, readonly string[]> = {};
  for (const [storeCode, keys] of [...treatmentByStoreMap.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    treatment_by_store[storeCode] = [...keys].sort();
  }

  const sortedTreatment = [...allTreatment].sort();
  const sortedControl = [...allControl].sort();
  const total_treatment_count = sortedTreatment.length;
  const total_control_count = sortedControl.length;

  const summary_digest = sha256Hex(
    canonicalJson({
      params_digest,
      snapshot_id: input.snapshot.snapshot_id,
      stat_month: input.stat_month,
      dda_contract_version: input.snapshot.dda_contract_version,
      doa_contract_version: deps.traceability.doa_contract_version,
      strata,
      total_treatment_count,
      total_control_count,
      treatment_by_store,
      treatment_member_keys: sortedTreatment,
      control_member_keys: sortedControl,
    }),
  );

  return {
    params_digest,
    summary_digest,
    strata,
    treatment_by_store,
    treatment_member_keys: sortedTreatment,
    control_member_keys: sortedControl,
    total_treatment_count,
    total_control_count,
    data_readiness: poolEnv.data.data_readiness === 'degraded' ? 'degraded' : 'full',
  };
}

function assertDaily2xxConsistency(
  snapshot: RecallSnapshotMeta,
  traceability: RecallKernelDeps['traceability'],
  action: string,
  now: Date,
  storeCodes: readonly string[],
): boolean {
  const snapBinding = snapshot.daily_binding;
  const depBinding = traceability.daily_binding;
  if (snapBinding === undefined && depBinding === undefined) return false;
  if (!isRecall002DailyBinding(snapBinding, {
    snapshotId: snapshot.snapshot_id, now, requiredActions: [action],
  }) || !isRecall002DailyBinding(depBinding, {
    snapshotId: snapshot.snapshot_id, now, requiredActions: [action],
  }) || canonicalJson(snapBinding) !== canonicalJson(depBinding)) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '002 日常正式资格绑定缺失、失效或与批次不一致');
  }
  assertDailyStoreScope(snapBinding, storeCodes);
  return true;
}

function assertC02PreviewConsistency(
  snapshot: RecallSnapshotMeta,
  traceability: RecallKernelDeps['traceability'],
  now: Date,
  statMonth: string,
  holdoutRatio: number,
  segments: readonly BatchSegmentSpec[],
): boolean {
  const snapBinding = snapshot.c02_preview_binding;
  const depBinding = traceability.c02_preview_binding;
  if (snapBinding === undefined && depBinding === undefined) return false;
  if (snapshot.daily_binding !== undefined || traceability.daily_binding !== undefined ||
      snapshot.synthetic_test_binding !== undefined || traceability.synthetic_test_binding !== undefined) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', 'C02 专用隔离资格不得与日常或合成资格混用');
  }
  if (!isRecall002C02PreviewBinding(snapBinding, {
    snapshotId: snapshot.snapshot_id, now, requiredActions: ['batch_preview'],
  }) || !isRecall002C02PreviewBinding(depBinding, {
    snapshotId: snapshot.snapshot_id, now, requiredActions: ['batch_preview'],
  }) || canonicalJson(snapBinding) !== canonicalJson(depBinding)) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', 'C02 专用隔离预览资格绑定缺失、失效或不一致');
  }
  assertC02PreviewParams(snapBinding, statMonth, holdoutRatio, segments);
  return true;
}

export function previewRecallBatch(
  input: PreviewBatchInput,
  deps: RecallKernelDeps & { readonly store: RecallStore },
): AoEnvelope<PreviewBatchData> {
  assertNoPiiPayload(input, 'preview_batch_input');
  assertAllowlistedMetrics(input.requested_metrics, input.snapshot.declared_gaps);
  assertSnapshotQuality(input.snapshot);
  const previewNow = deps.now ? deps.now() : new Date();
  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  const seed = input.seed ?? recallUuid();
  const holdoutRatio = input.holdout_ratio ?? MIN_HOLDOUT_RATIO;
  const isC02 = assertC02PreviewConsistency(
    input.snapshot, deps.traceability, previewNow, statMonth, holdoutRatio, input.segments,
  );
  if (!isC02) {
    assertDaily2xxConsistency(input.snapshot, deps.traceability, 'batch_preview', previewNow,
      input.segments.map((segment) => segment.store_code));
  }
  const ttlSeconds = input.ttl_seconds ?? DEFAULT_GATE_TTL_SECONDS;
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'ttl_seconds 必须是正数');
  }

  const alloc = computeAllocation(
    {
      snapshot: input.snapshot,
      stat_month: statMonth,
      seed,
      holdout_ratio: holdoutRatio,
      segments: input.segments,
      members: input.members,
    },
    deps,
  );

  const nowDate = previewNow;
  const expiresAt = new Date(nowDate.getTime() + ttlSeconds * 1000).toISOString();
  const run_id = `RUN-${recallUuid()}`;
  const gate_token = `GATE-${recallUuid()}`;

  deps.store.createGateToken({
    gate_token,
    run_id,
    params_digest: alloc.params_digest,
    expires_at: expiresAt,
    stage: 'previewed',
    batch_id: null,
    created_at: nowDate.toISOString(),
  });

  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});
  const data: PreviewBatchData = {
    run_id,
    gate_token,
    expires_at: expiresAt,
    stat_month: statMonth,
    seed,
    holdout_ratio: holdoutRatio,
    summary_digest: alloc.summary_digest,
    strata: alloc.strata,
    total_treatment_count: alloc.total_treatment_count,
    total_control_count: alloc.total_control_count,
    data_readiness: alloc.data_readiness,
    dda_contract_version: input.snapshot.dda_contract_version,
    declared_gaps: [...input.snapshot.declared_gaps],
  };
  assertNoPiiPayload(data, 'preview_batch_data');
  return successEnvelope(data, traceability);
}

export function issueRecallBatch(
  input: IssueBatchInput,
  deps: RecallKernelDeps & { readonly store: RecallStore },
): AoEnvelope<IssueBatchData> {
  assertNoPiiPayload(input, 'issue_batch_input');
  assertSnapshotQuality(input.snapshot);
  const issueNow = deps.now ? deps.now() : new Date();
  if (input.snapshot.c02_preview_binding !== undefined ||
      deps.traceability.c02_preview_binding !== undefined) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', 'C02 专用隔离预览资格严禁签发业务批次');
  }
  assertDaily2xxConsistency(input.snapshot, deps.traceability, 'batch_issue', issueNow,
    input.segments.map((segment) => segment.store_code));
  const statMonth = assertMonthFormat(input.stat_month, 'stat_month');
  const nowDate = issueNow;

  const token = deps.store.getGateToken(input.gate_token);
  if (
    token === null ||
    token.run_id !== input.run_id ||
    token.stage !== 'previewed' ||
    nowDate.getTime() > Date.parse(token.expires_at)
  ) {
    throw new RecallKernelError(
      'GATE_TOKEN_INVALID',
      '门禁凭证无效、已过期或已使用，请重新执行 preview 获取有效凭证',
      { diagnostics: { run_id: input.run_id } },
    );
  }

  const holdoutRatio = input.holdout_ratio ?? MIN_HOLDOUT_RATIO;
  const alloc = computeAllocation(
    {
      snapshot: input.snapshot,
      stat_month: statMonth,
      seed: input.seed,
      holdout_ratio: holdoutRatio,
      segments: input.segments,
      members: input.members,
    },
    deps,
  );

  if (alloc.params_digest !== token.params_digest) {
    throw new RecallKernelError(
      'GATE_TOKEN_INVALID',
      'issue 入参摘要与上游 preview 门禁凭证不一致，已拒绝签发',
      { diagnostics: { run_id: input.run_id } },
    );
  }

  const yymm = `${statMonth.slice(2, 4)}${statMonth.slice(5, 7)}`;
  const uniqueStores = [...new Set(alloc.strata.map((s) => s.store_code))].sort();
  const work_orders: RecallWorkOrderSummary[] = uniqueStores.map((storeCode) => ({
    code: deps.store.nextRcWorkOrderCode(yymm),
    store_code: storeCode,
    status: 'draft',
    treatment_count: (alloc.treatment_by_store[storeCode] ?? []).length,
  }));

  const batch_id = `BATCH-${statMonth.replace('-', '')}-${recallUuid().slice(0, 8)}`;
  const approval_ticket = `TKT-${recallUuid()}`;
  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});

  const batchRecord: StoredBatchRecord = {
    batch_id,
    run_id: input.run_id,
    snapshot_id: input.snapshot.snapshot_id,
    stat_month: statMonth,
    seed: input.seed,
    holdout_ratio: holdoutRatio,
    params_digest: alloc.params_digest,
    summary_digest: alloc.summary_digest,
    status: 'draft',
    approval_ticket,
    strata: alloc.strata,
    work_orders,
    treatment_by_store: alloc.treatment_by_store,
    treatment_member_keys: alloc.treatment_member_keys,
    control_member_keys: alloc.control_member_keys,
    upstream_ref: input.upstream_ref ?? null,
    traceability,
    created_at: nowDate.toISOString(),
  };

  deps.store.saveBatch(batchRecord);
  deps.store.advanceGateToken(input.gate_token, 'issued', batch_id);

  const data: IssueBatchData = {
    run_id: input.run_id,
    batch_id,
    approval_ticket,
    decision_url_path: `/decisions/${approval_ticket}`,
    summary_digest: alloc.summary_digest,
    status: 'draft',
    strata: alloc.strata,
    work_orders,
    upstream_ref: input.upstream_ref ?? null,
    dda_contract_version: input.snapshot.dda_contract_version,
    declared_gaps: [...input.snapshot.declared_gaps],
  };
  assertNoPiiPayload(data, 'issue_batch_data');
  return successEnvelope(data, traceability);
}

/**
 * 独立人工签核写入通道（I3 物理隔离）：
 * 仅由 R3 终审页调用，绝不暴露给 Agent MCP 工具集。
 */
export function recordHumanBatchDecision(
  input: HumanDecisionInput,
  deps: {
    readonly store: RecallStore;
    readonly now?: () => Date;
    readonly currentDailyBinding?: import('./types.js').DailyRecallBinding;
  },
): RecallApprovalRecord {
  assertNoPiiPayload(input, 'human_decision_input');
  if (input.decision !== 'approved' && input.decision !== 'rejected') {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'decision 必须是 approved 或 rejected');
  }
  if (!input.approver_id || input.approver_id.trim() === '') {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '审批人标识（本机登录账户）不能为空');
  }
  if (input.decision === 'rejected' && (!input.reject_note || input.reject_note.trim() === '')) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '驳回工单时必须填写原因');
  }
  const batch = deps.store.getBatchByTicket(input.approval_ticket);
  if (batch === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '无效的签核票据');
  }
  if (batch.status !== 'draft') {
    throw new RecallKernelError(
      'RECALL_INPUT_INVALID',
      `批次 ${batch.batch_id} 当前状态为 ${batch.status}，不允许重复签核`,
    );
  }
  const decisionNow = deps.now ? deps.now() : new Date();
  if (batch.traceability.c02_preview_binding !== undefined) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', 'C02 专用隔离预览资格严禁终审签核');
  }
  const decisionAction = input.decision === 'approved' ? 'decision_approve' : 'decision_reject';
  const legacyDecisionBatch = batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.traceability.dda_contract_version === '1.1.0' &&
    batch.snapshot_id !== 'SNAP-202611-002' && batch.snapshot_id !== 'SNAP-202611-003';
  const syntheticDecisionBatch = batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.snapshot_id === 'SNAP-202611-002' &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    isRecall002Binding(batch.traceability.synthetic_test_binding, {
      snapshotId: batch.snapshot_id, now: decisionNow, requiredActions: [decisionAction],
    });
  const storedDailyBinding = batch.traceability.daily_binding;
  const dailyDecisionBatch = batch.traceability.dda_snapshot_id === batch.snapshot_id &&
    batch.snapshot_id === 'SNAP-202611-002' &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    (deps.currentDailyBinding !== undefined
      ? isHistoricalDailyBatchSourceCompatible(storedDailyBinding, deps.currentDailyBinding, {
          snapshotId: batch.snapshot_id, batchCreatedAt: batch.created_at, now: decisionNow,
          requiredActions: [decisionAction],
        })
      : isRecall002DailyBinding(storedDailyBinding, {
          snapshotId: batch.snapshot_id, now: decisionNow, requiredActions: [decisionAction],
        })) &&
    batch.traceability.synthetic_test_binding === undefined;
  // 身份/版本/摘要核定对批准与驳回一律生效；002 仅在有完整正式/合成绑定且动作获准时走限定分支，003 永拒。
  if ((!legacyDecisionBatch && !syntheticDecisionBatch && !dailyDecisionBatch) ||
      recomputeStoredSummaryDigest(batch) !== batch.summary_digest) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '批次身份或摘要未核定，禁止签核');
  }
  if (dailyDecisionBatch && deps.currentDailyBinding !== undefined) {
    assertDailyStoreScope(deps.currentDailyBinding,
      batch.work_orders.map((workOrder) => workOrder.store_code));
  }
  if (input.expected_summary_digest !== batch.summary_digest) {
    throw new RecallKernelError(
      'APPROVAL_FINGERPRINT_MISMATCH',
      '批次摘要指纹已变化，请重新预览核对后再签核',
    );
  }

  const nowDate = deps.now ? deps.now() : new Date();
  const record = deps.store.saveApproval({
    approval_ticket: input.approval_ticket,
    batch_id: batch.batch_id,
    status: input.decision,
    approver_id: input.approver_id.trim(),
    summary_digest: batch.summary_digest,
    reject_note: input.decision === 'rejected' ? input.reject_note!.trim() : null,
    decided_at: nowDate.toISOString(),
  });
  deps.store.updateBatchStatus(batch.batch_id, input.decision);
  return record;
}

function normalizeTreatmentByStore(
  byStore: Readonly<Record<string, readonly string[]>>,
): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const storeCode of Object.keys(byStore).sort((a, b) => a.localeCompare(b))) {
    out[storeCode] = [...(byStore[storeCode] ?? [])].sort();
  }
  return out;
}

function recomputeStoredSummaryDigest(batch: StoredBatchRecord): string {
  return sha256Hex(
    canonicalJson({
      params_digest: batch.params_digest,
      snapshot_id: batch.snapshot_id,
      stat_month: batch.stat_month,
      dda_contract_version: batch.traceability.dda_contract_version,
      doa_contract_version: batch.traceability.doa_contract_version,
      strata: batch.strata,
      total_treatment_count: batch.treatment_member_keys.length,
      total_control_count: batch.control_member_keys.length,
      treatment_by_store: normalizeTreatmentByStore(batch.treatment_by_store),
      treatment_member_keys: [...batch.treatment_member_keys].sort(),
      control_member_keys: [...batch.control_member_keys].sort(),
    }),
  );
}

function resolveHmacKey(deps: {
  readonly hmacKey?: Uint8Array;
  readonly env?: Readonly<Record<string, string | undefined>>;
}): Uint8Array {
  if (deps.hmacKey !== undefined) {
    if (deps.hmacKey.byteLength !== 32) {
      throw new RecallKernelError('RECALL_INPUT_INVALID', 'HMAC 密钥必须是 32 字节');
    }
    return deps.hmacKey;
  }
  const keyPath = (deps.env ?? process.env).AO_RECALL_HMAC_KEY_PATH;
  if (!keyPath || keyPath.trim() === '') {
    throw new RecallKernelError('RECALL_INPUT_INVALID', '未提供 HMAC 密钥或 AO_RECALL_HMAC_KEY_PATH');
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(keyPath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RecallKernelError('RECALL_INPUT_INVALID', `无法读取 HMAC 密钥文件：${reason}`, {
      cause: error,
    });
  }
  if (bytes.byteLength !== 32) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', 'HMAC 密钥文件长度必须为 32 字节');
  }
  return bytes;
}

export function exportRecallBatch(
  input: ExportBatchInput,
  deps: RecallKernelDeps & {
    readonly store: RecallStore;
    readonly exportDir?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly hmacKey?: Uint8Array;
    /** 导出文件写完、数据库状态提交前的同线程钩子；抛错则清理导出文件且不消费凭证。返回函数用于提交失败时回滚钩子副作用。 */
    readonly beforeExportCommit?: (data: ExportBatchData) => void | (() => void);
  },
): AoEnvelope<ExportBatchData> {
  assertNoPiiPayload(input, 'export_batch_input');
  const nowDate = deps.now ? deps.now() : new Date();

  const token = deps.store.getGateToken(input.gate_token);
  if (
    token === null ||
    token.run_id !== input.run_id ||
    token.stage !== 'issued' ||
    token.batch_id !== input.batch_id ||
    nowDate.getTime() > Date.parse(token.expires_at)
  ) {
    throw new RecallKernelError(
      'GATE_TOKEN_INVALID',
      '导出所需的 run_id 或门禁凭证无效、已过期或已使用',
      { diagnostics: { batch_id: input.batch_id, run_id: input.run_id } },
    );
  }

  const batch = deps.store.getBatch(input.batch_id);
  if (batch === null) {
    throw new RecallKernelError('RECALL_INPUT_INVALID', `未找到批次 ${input.batch_id}`);
  }
  if (batch.traceability.c02_preview_binding !== undefined ||
      deps.traceability.c02_preview_binding !== undefined) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', 'C02 专用隔离预览资格严禁导出名单');
  }
  const legacyExportBatch = batch.traceability.dda_contract_version === '1.1.0' &&
    batch.snapshot_id !== 'SNAP-202611-002' && batch.snapshot_id !== 'SNAP-202611-003';
  const syntheticExportBatch = batch.snapshot_id === 'SNAP-202611-002' &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    isRecall002Binding(batch.traceability.synthetic_test_binding, {
      snapshotId: batch.snapshot_id, now: nowDate, requiredActions: ['batch_export'],
    }) &&
    isRecall002Binding(deps.traceability.synthetic_test_binding, {
      snapshotId: batch.snapshot_id, now: nowDate, requiredActions: ['batch_export'],
    }) &&
    canonicalJson(batch.traceability.synthetic_test_binding) === canonicalJson(deps.traceability.synthetic_test_binding);
  const dailyExportBatch = batch.snapshot_id === 'SNAP-202611-002' &&
    batch.traceability.dda_contract_version === '1.3.1' &&
    batch.traceability.synthetic_test_binding === undefined &&
    isHistoricalDailyBatchSourceCompatible(batch.traceability.daily_binding, deps.traceability.daily_binding, {
      snapshotId: batch.snapshot_id, batchCreatedAt: batch.created_at, now: nowDate,
      requiredActions: ['batch_export'],
    });
  if ((!legacyExportBatch && !syntheticExportBatch && !dailyExportBatch) ||
      batch.traceability.dda_snapshot_id !== batch.snapshot_id ||
      batch.traceability.dda_snapshot_id !== deps.traceability.dda_snapshot_id ||
      batch.traceability.dda_contract_version !== deps.traceability.dda_contract_version ||
      batch.traceability.doa_contract_version !== deps.traceability.doa_contract_version) {
    throw new RecallKernelError('APPROVAL_FINGERPRINT_MISMATCH', '交付与签发版本不一致或未获准');
  }
  if (syntheticExportBatch || dailyExportBatch) {
    const binding = syntheticExportBatch
      ? batch.traceability.synthetic_test_binding! : batch.traceability.daily_binding!;
    const expectedDkaEntryVersions = binding.dka_anchors
      .map((a) => `${a.entry_id}+${a.version}`)
      .join(',');
    if (input.dka_entry_versions !== expectedDkaEntryVersions) {
      throw new RecallKernelError(
        'APPROVAL_FINGERPRINT_MISMATCH',
        'DKA 版本与已核批次锚点不一致，拒绝导出',
      );
    }
    if (dailyExportBatch) {
      assertDailyStoreScope(deps.traceability.daily_binding,
        batch.work_orders.map((workOrder) => workOrder.store_code));
    }
  }
  if (batch.status === 'rejected') {
    throw new RecallKernelError(
      'RECALL_BATCH_REJECTED',
      `批次 ${batch.batch_id} 已被人工驳回，严禁导出或静默重试`,
    );
  }

  const approval = deps.store.getLatestApproval(batch.batch_id);
  if (approval === null || approval.status !== 'approved' || batch.status !== 'approved') {
    throw new RecallKernelError(
      'RECALL_APPROVAL_REQUIRED',
      `批次 ${batch.batch_id} 尚未经终审页人工批准，禁止导出`,
      { diagnostics: { batch_id: batch.batch_id, status: batch.status } },
    );
  }

  const recomputedDigest = recomputeStoredSummaryDigest(batch);
  if (
    batch.summary_digest !== approval.summary_digest ||
    recomputedDigest !== approval.summary_digest
  ) {
    throw new RecallKernelError(
      'APPROVAL_FINGERPRINT_MISMATCH',
      `批次 ${batch.batch_id} 摘要指纹与审批留痕不一致，旧审批已作废`,
      { diagnostics: { batch_id: batch.batch_id } },
    );
  }

  // I4：严禁导出任何对照组会员（覆盖 treatment_member_keys、treatment_by_store 及 work_orders 一致性）
  const controlSet = new Set(batch.control_member_keys);
  for (const mk of batch.treatment_member_keys) {
    if (controlSet.has(mk)) {
      throw new RecallKernelError('HOLDOUT_CONTACT_FORBIDDEN', '检测到对照组会员混入实验组，拒绝导出');
    }
  }
  const byStoreAll: string[] = [];
  for (const wo of batch.work_orders) {
    const storeMembers = batch.treatment_by_store[wo.store_code] ?? [];
    if (storeMembers.length !== wo.treatment_count) {
      throw new RecallKernelError(
        'APPROVAL_FINGERPRINT_MISMATCH',
        `门店 ${wo.store_code} 工单人数与实验组名单长度不一致，已拒绝导出`,
      );
    }
    for (const mk of storeMembers) {
      if (controlSet.has(mk)) {
        throw new RecallKernelError('HOLDOUT_CONTACT_FORBIDDEN', '检测到对照组会员混入门店导出名单，拒绝导出');
      }
      byStoreAll.push(mk);
    }
  }
  if (canonicalJson([...byStoreAll].sort()) !== canonicalJson([...batch.treatment_member_keys].sort())) {
    throw new RecallKernelError(
      'APPROVAL_FINGERPRINT_MISMATCH',
      '门店导出名单并集与批次实验组名单不一致，已拒绝导出',
    );
  }
  if (input.inject_member_keys_for_guard_check) {
    for (const mk of input.inject_member_keys_for_guard_check) {
      if (controlSet.has(mk)) {
        throw new RecallKernelError('HOLDOUT_CONTACT_FORBIDDEN', '严禁导出或联系对照组会员');
      }
    }
  }

  const exportRoot = resolveRecallExportDir(deps.env ?? process.env, {
    ...(deps.exportDir === undefined ? {} : { explicitDir: deps.exportDir }),
  });
  const hmacKey = resolveHmacKey({
    ...(deps.hmacKey === undefined ? {} : { hmacKey: deps.hmacKey }),
    ...(deps.env === undefined ? {} : { env: deps.env }),
  });

  const batchExportDir = join(exportRoot, batch.batch_id);
  const createdBatchDir = !existsSync(batchExportDir);
  mkdirSync(batchExportDir, { recursive: true });

  const exportFiles: ExportedRequestFile[] = [];
  const cleanupWrittenExport = (): void => {
    for (const item of exportFiles) {
      try { rmSync(item.path, { force: true }); } catch { /* ignore */ }
    }
    if (createdBatchDir) {
      try { rmSync(batchExportDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  };
  try {
  for (const wo of batch.work_orders) {
    const memberKeys = [...(batch.treatment_by_store[wo.store_code] ?? [])];
    const bodyWithoutSig = {
      schema_version: RECALL_RESTORE_SCHEMA_VERSION,
      rc_code: wo.code,
      stat_month: batch.stat_month,
      store_code: wo.store_code,
      batch_id: batch.batch_id,
      member_keys: memberKeys,
      approval: {
        approver_id: approval.approver_id,
        approved_at: approval.decided_at,
      },
      ao_lineage: {
        dda_contract_version: batch.traceability.dda_contract_version,
        snapshot_id: batch.snapshot_id,
        dka_entry_versions: input.dka_entry_versions,
        doa_contract_version: batch.traceability.doa_contract_version,
        skill_version: input.skill_version,
      },
    };
    assertNoPiiPayload(bodyWithoutSig, `export_request.${wo.code}`);

    const canonicalMsg = canonicalJson(bodyWithoutSig);
    const sigHex = hmacSha256Hex(hmacKey, canonicalMsg);
    const signedPayload = {
      ...bodyWithoutSig,
      signature: {
        alg: 'HMAC-SHA256',
        key_id: RECALL_HMAC_KEY_ID,
        hex: sigHex,
      },
    };
    const fileContent = `${JSON.stringify(signedPayload, null, 2)}\n`;
    const filePath = join(batchExportDir, `${wo.code}.export-request.json`);
    writeFileSync(filePath, fileContent, 'utf8');

    exportFiles.push({
      rc_code: wo.code,
      store_code: wo.store_code,
      path: filePath,
      treatment_count: memberKeys.length,
      sha256: sha256Hex(fileContent),
    });
  }
  } catch (error) {
    cleanupWrittenExport();
    throw error;
  }

  const data: ExportBatchData = {
    batch_id: batch.batch_id,
    status: 'export_requested',
    export_files: exportFiles,
  };
  assertNoPiiPayload(data, 'export_batch_data');

  // 交付包等后段写盘必须在数据库状态提交前完成；钩子失败只清理已写导出文件，不改变批次/凭证状态。
  let rollbackBeforeCommit: (() => void) | undefined;
  try {
    const rollback = deps.beforeExportCommit?.(data);
    if (typeof rollback === 'function') rollbackBeforeCommit = rollback;
  } catch (error) {
    cleanupWrittenExport();
    throw error;
  }
  let tokenAdvanced = false;
  try {
    deps.store.advanceGateToken(input.gate_token, 'exported', batch.batch_id);
    tokenAdvanced = true;
    deps.store.updateBatchStatus(batch.batch_id, 'export_requested');
  } catch (error) {
    try { rollbackBeforeCommit?.(); } catch { /* ignore */ }
    if (tokenAdvanced) {
      try { deps.store.advanceGateToken(input.gate_token, 'issued', batch.batch_id); } catch { /* ignore */ }
    }
    cleanupWrittenExport();
    throw error;
  }

  const traceability = createTraceability(deps.traceability, deps.now ? { now: deps.now } : {});
  return successEnvelope(data, traceability);
}
