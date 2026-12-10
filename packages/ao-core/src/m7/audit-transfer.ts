import { failureEnvelope, successEnvelope } from '../envelope.js';
import type { AoEnvelope } from '../envelope.js';
import { createFailClosedError } from '../fail-closed.js';
import type { RuntimeStore, StoredRecord } from '../runtime/store.js';
import { createTraceability } from '../traceability.js';
import type { Traceability } from '../traceability.js';
import { computeDeviationMetrics, roundToScale } from './deviation.js';
import { M7KernelError } from './errors.js';
import { M7_RULES } from './rules.js';
import type {
  M7AuditActionInput,
  M7AuditActionOutput,
  M7AuditDeps,
  M7AuditInput,
  M7AuditResult,
  M7DecisionInput,
  M7DecisionOutput,
  M7DecisionStatus,
  M7DeviationEval,
  M7DeviationExportOutput,
  M7DeviationMetrics,
  M7DeviationReportData,
  M7ExportDeviationInput,
  M7LedgerData,
  M7ObservedPortraitInput,
  M7PortraitSnapshot,
  M7StoreMatch,
  M7TransferSuggestion,
} from './types.js';
import {
  compareCodePoints,
  normalizePortraitVector,
  resolveNextLedgerId,
  resolveNextReportId,
  validateM7AuditDeps,
  validateM7AuditInput,
  validateM7AuditPostGate,
} from './validation.js';
import type {
  NormalizedM7AuditInput,
  NormalizedM7AuditPostGate,
  NormalizedM7DecisionFields,
} from './validation.js';

const LEDGER_TABLE = 'ao_transfer_allocation_ledger' as const;
const REPORT_TABLE = 'ao_model_deviation_report' as const;

type ExportInput = Extract<NormalizedM7AuditInput, { readonly action: 'export_deviation' }>;
type DecisionInput = Extract<NormalizedM7AuditInput, NormalizedM7DecisionFields>;


interface TransferDraft {
  readonly product_id: string;
  readonly source_shop_id: string;
  readonly source_match_score: number;
  readonly source_stock_qty: number;
  readonly target_shop_id: string;
  readonly target_match_score: number;
  readonly match_delta: number;
  readonly suggested_transfer_qty: number;
  readonly decision_status: 'pending';
}

interface PredictionHistory {
  readonly predicted_portrait: M7PortraitSnapshot;
  readonly external_model_version: string;
}

function makeTraceability(deps: M7AuditDeps): Traceability {
  try {
    const options = deps.now === undefined ? {} : { now: deps.now };
    return createTraceability(deps.traceability, options);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new M7KernelError('M7_INPUT_INVALID', `deps.traceability 不合法：${reason}`);
  }
}

function copySnapshot(snapshot: M7PortraitSnapshot, source: M7PortraitSnapshot['source']): M7PortraitSnapshot {
  return Object.freeze({
    snapshot_id: snapshot.snapshot_id,
    source,
    captured_at: snapshot.captured_at,
    vector: normalizePortraitVector(snapshot.vector, 'vector', 'M7_INPUT_INVALID'),
  });
}

function buildTransferDrafts(productId: string, stores: readonly M7StoreMatch[]): readonly TransferDraft[] {
  const targets = stores.filter((store) => store.match_score >= M7_RULES.transfer.targetScoreAtLeast);
  const drafts: TransferDraft[] = [];
  for (const source of stores) {
    if (!(source.match_score < M7_RULES.transfer.sourceScoreBelow) || source.available_stock_qty <= 0) {
      continue;
    }
    let target: M7StoreMatch | null = null;
    for (const candidate of targets) {
      if (
        target === null ||
        candidate.match_score > target.match_score ||
        (candidate.match_score === target.match_score &&
          compareCodePoints(candidate.shop_id, target.shop_id) < 0)
      ) {
        target = candidate;
      }
    }
    if (target === null) continue;
    const delta = target.match_score - source.match_score;
    if (delta < M7_RULES.transfer.minMatchDelta - M7_RULES.comparisonTolerance) continue;
    drafts.push(Object.freeze({
      product_id: productId,
      source_shop_id: source.shop_id,
      source_match_score: source.match_score,
      source_stock_qty: source.available_stock_qty,
      target_shop_id: target.shop_id,
      target_match_score: target.match_score,
      match_delta: roundToScale(delta),
      suggested_transfer_qty: Math.max(
        1,
        Math.floor(source.available_stock_qty * M7_RULES.transfer.stockRatio),
      ),
      decision_status: 'pending',
    }));
  }
  return Object.freeze(drafts);
}

function buildTransferLedgerData(suggestion: M7TransferSuggestion, buyerUv: number): M7LedgerData {
  return Object.freeze({
    ledger_id: suggestion.ledger_id,
    path_type: 'B_post_launch',
    product_id: suggestion.product_id,
    request_id: null,
    predicted_at: null,
    predicted_pls_code: null,
    prediction_confidence: null,
    predicted_portrait_json: null,
    external_model_version: null,
    feature_scope: null,
    source_shop_id: suggestion.source_shop_id,
    target_shop_or_account_id: suggestion.target_shop_id,
    buyer_uv_at_eval: buyerUv,
    match_score_source: suggestion.source_match_score,
    match_score_target: suggestion.target_match_score,
    match_delta: suggestion.match_delta,
    source_stock_qty: suggestion.source_stock_qty,
    suggested_qty: suggestion.suggested_transfer_qty,
    suggested_alloc_ratio: null,
    priority_tier: null,
    decision_status: 'pending',
    decision_note: null,
    decided_by: null,
    decided_at: null,
  });
}

function compareHistory(left: M7LedgerData, right: M7LedgerData): number {
  const byTime = Date.parse(left.predicted_at ?? '') - Date.parse(right.predicted_at ?? '');
  if (byTime === byTime && byTime !== 0) return byTime;
  return (
    compareCodePoints(left.request_id ?? '', right.request_id ?? '') ||
    compareCodePoints(left.ledger_id, right.ledger_id)
  );
}

function findPredictionHistory(store: RuntimeStore, productId: string): PredictionHistory | null {
  const records = store.list<M7LedgerData>(
    LEDGER_TABLE,
    (record) =>
      record.data.path_type === 'A_pre_launch' &&
      record.data.product_id === productId &&
      record.data.predicted_portrait_json !== null &&
      record.data.external_model_version !== null,
  );
  let best: StoredRecord<M7LedgerData> | null = null;
  for (const record of records) {
    if (best === null || compareHistory(record.data, best.data) > 0) best = record;
  }
  if (best === null) return null;
  return Object.freeze({
    predicted_portrait: best.data.predicted_portrait_json!,
    external_model_version: best.data.external_model_version!,
  });
}

function buildReportData(input: {
  readonly reportId: string;
  readonly productId: string;
  readonly buyerUv: number;
  readonly pred: M7PortraitSnapshot;
  readonly obs: M7PortraitSnapshot;
  readonly metrics: M7DeviationMetrics;
  readonly externalModelVersion: string;
  readonly exportedToExternalAt: string | null;
  readonly generatedAt: string;
}): M7DeviationReportData {
  return Object.freeze({
    report_id: input.reportId,
    product_id: input.productId,
    buyer_uv: input.buyerUv,
    pred_portrait_snapshot_json: input.pred,
    obs_portrait_snapshot_json: input.obs,
    dimension_mae_json: input.metrics.dimension_mae,
    mae_dim: input.metrics.mae_dim,
    top_gene_overlap_rate: input.metrics.topk_overlap,
    external_model_version: input.externalModelVersion,
    exported_to_external_at: input.exportedToExternalAt,
    generated_at: input.generatedAt,
  });
}

interface DeviationBundle {
  readonly reportId: string;
  readonly pred: M7PortraitSnapshot;
  readonly obs: M7PortraitSnapshot;
  readonly metrics: M7DeviationMetrics;
}

function writeDeviationReport(
  tx: RuntimeStore,
  input: {
    readonly history: PredictionHistory;
    readonly productId: string;
    readonly buyerUv: number;
    readonly observed: M7ObservedPortraitInput;
    readonly traceability: Traceability;
    readonly exportedToExternalAt: string | null;
    readonly nextReportId: () => string;
    readonly summary: string;
  },
): DeviationBundle {
  const reportId = input.nextReportId();
  const pred = copySnapshot(input.history.predicted_portrait, 'external_model_prediction');
  const obs = copySnapshot(
    {
      snapshot_id: input.observed.snapshot_id,
      source: 'dda_observed_portrait',
      captured_at: input.observed.captured_at,
      vector: input.observed.vector,
    },
    'dda_observed_portrait',
  );
  const metrics = computeDeviationMetrics(pred.vector, obs.vector);
  tx.insert<M7DeviationReportData>(
    REPORT_TABLE,
    {
      id: reportId,
      data: buildReportData({
        reportId,
        productId: input.productId,
        buyerUv: input.buyerUv,
        pred,
        obs,
        metrics,
        externalModelVersion: input.history.external_model_version,
        exportedToExternalAt: input.exportedToExternalAt,
        generatedAt: input.traceability.executed_at,
      }),
    },
    {
      traceability: Object.freeze({
        ...input.traceability,
        external_model_version: input.history.external_model_version,
      }),
      summary: input.summary,
    },
  );
  return { reportId, pred, obs, metrics };
}

function uvFailure(productId: string, uv: number, traceability: Traceability): AoEnvelope<never> {
  const requiredUv = M7_RULES.audit.minBuyerUv;
  return failureEnvelope(
    createFailClosedError(
      'INSUFFICIENT_UV_SAMPLE',
      M7_RULES.messages.uvGate
        .replace('{current_uv}', String(uv))
        .replace('{required_uv}', String(requiredUv)),
    ),
    traceability,
    Object.freeze({ product_id: productId, current_uv: uv, required_uv: requiredUv }),
  );
}

function runAudit(
  post: NormalizedM7AuditPostGate,
  deps: M7AuditDeps,
  traceability: Traceability,
): AoEnvelope<M7AuditActionOutput> {
  const drafts = buildTransferDrafts(post.product_id, post.stores);
  const outcome = deps.store.transaction((tx) => {
    const suggestions: M7TransferSuggestion[] = [];
    for (const draft of drafts) {
      const ledgerId = resolveNextLedgerId(deps);
      const suggestion = Object.freeze({ ledger_id: ledgerId, ...draft });
      tx.insert<M7LedgerData>(
        LEDGER_TABLE,
        { id: ledgerId, data: buildTransferLedgerData(suggestion, post.buyer_uv) },
        {
          traceability,
          summary: `商品 ${post.product_id} 的跨店调拨建议 ${ledgerId} 已生成（${draft.source_shop_id} → ${draft.target_shop_id}，${draft.suggested_transfer_qty} 件）`,
        },
      );
      suggestions.push(suggestion);
    }
    const history = findPredictionHistory(tx, post.product_id);
    const deviation = history === null
      ? null
      : writeDeviationReport(tx, {
          history,
          productId: post.product_id,
          buyerUv: post.buyer_uv,
          observed: post.observed_portrait,
          traceability,
          exportedToExternalAt: null,
          nextReportId: () => resolveNextReportId(deps),
          summary: `商品 ${post.product_id} 的双轨偏差报告已生成，待导出`,
        });
    return Object.freeze({
      suggestions: Object.freeze(suggestions),
      deviationEval: deviation === null
        ? null
        : Object.freeze({
            report_id: deviation.reportId,
            pred_portrait_snapshot: deviation.pred,
            obs_portrait_snapshot: deviation.obs,
            mae_dim: deviation.metrics.mae_dim,
            topk_overlap: deviation.metrics.topk_overlap,
          }) satisfies M7DeviationEval,
    });
  });
  return successEnvelope(
    Object.freeze({
      product_id: post.product_id,
      action: 'audit',
      lifecycle_stage: post.lifecycle_stage,
      buyer_uv: post.buyer_uv,
      required_uv: M7_RULES.audit.minBuyerUv,
      store_matches: post.stores,
      transfer_suggestions: outcome.suggestions,
      deviation_eval: outcome.deviationEval,
      persisted_ledger_count: outcome.suggestions.length,
    }),
    traceability,
  );
}

function exportDeviation(
  normalized: ExportInput,
  deps: M7AuditDeps,
  traceability: Traceability,
): AoEnvelope<M7DeviationExportOutput> {
  const bundle = deps.store.transaction((tx) => {
    const history = findPredictionHistory(tx, normalized.product_id);
    if (history === null) {
      throw new M7KernelError(
        'M7_PREDICTION_HISTORY_MISSING',
        `商品 ${normalized.product_id} 没有上架前的路径 A 预测快照，无法导出偏差报告`,
      );
    }
    return writeDeviationReport(tx, {
      history,
      productId: normalized.product_id,
      buyerUv: normalized.buyer_uv,
      observed: normalized.observed_portrait,
      traceability,
      exportedToExternalAt: traceability.executed_at,
      nextReportId: () => resolveNextReportId(deps),
      summary: `商品 ${normalized.product_id} 的双轨偏差报告已导出，用于反哺外部建模`,
    });
  });
  return successEnvelope(
    Object.freeze({
      report_id: bundle.reportId,
      product_id: normalized.product_id,
      action: 'export_deviation',
      lifecycle_stage: normalized.lifecycle_stage,
      buyer_uv: normalized.buyer_uv,
      required_uv: M7_RULES.audit.minBuyerUv,
      pred_portrait_snapshot: bundle.pred,
      obs_portrait_snapshot: bundle.obs,
      dimension_mae: bundle.metrics.dimension_mae,
      mae_dim: bundle.metrics.mae_dim,
      topk_overlap: bundle.metrics.topk_overlap,
      exported_to_external_at: traceability.executed_at,
    }),
    traceability,
  );
}

function decide(
  normalized: DecisionInput,
  deps: M7AuditDeps,
  traceability: Traceability,
): AoEnvelope<M7DecisionOutput> {
  const output = deps.store.transaction((tx): M7DecisionOutput => {
    const record = tx.get<M7LedgerData>(LEDGER_TABLE, normalized.ledger_id);
    if (record === null) {
      throw new M7KernelError(
        'M7_LEDGER_NOT_FOUND',
        `调拨台账记录 ${normalized.ledger_id} 不存在，未写入任何状态`,
      );
    }
    if (record.data.product_id !== normalized.product_id) {
      throw new M7KernelError(
        'M7_LEDGER_PRODUCT_MISMATCH',
        `调拨台账记录 ${normalized.ledger_id} 绑定的商品与入参 product_id 不一致`,
      );
    }
    if (record.data.path_type !== 'B_post_launch') {
      throw new M7KernelError(
        'M7_LEDGER_PATH_MISMATCH',
        `台账记录 ${normalized.ledger_id} 不是跨店调拨建议（path_type=${record.data.path_type}），不能采纳或驳回`,
      );
    }
    if (record.data.decision_status !== 'pending') {
      throw new M7KernelError(
        'M7_LEDGER_ALREADY_DECIDED',
        `调拨台账记录 ${normalized.ledger_id} 当前状态为 ${record.data.decision_status}，采纳与驳回都是终态`,
      );
    }
    const status: M7DecisionStatus = normalized.action === 'adopt' ? 'adopted' : 'rejected';
    const data: M7LedgerData = Object.freeze({
      ...record.data,
      decision_status: status,
      decision_note: normalized.decision_note,
      decided_by: normalized.decided_by,
      decided_at: traceability.executed_at,
    });
    tx.update<M7LedgerData>(
      LEDGER_TABLE,
      normalized.ledger_id,
      { data },
      {
        traceability,
        summary: normalized.action === 'adopt'
          ? `调拨建议 ${normalized.ledger_id} 已由 ${normalized.decided_by} 采纳`
          : `调拨建议 ${normalized.ledger_id} 已由 ${normalized.decided_by} 驳回`,
      },
    );
    return Object.freeze({
      ledger_id: normalized.ledger_id,
      product_id: record.data.product_id,
      action: normalized.action,
      path_type: 'B_post_launch',
      source_shop_id: record.data.source_shop_id!,
      target_shop_or_account_id: record.data.target_shop_or_account_id!,
      suggested_qty: record.data.suggested_qty!,
      decision_status: status,
      decision_note: normalized.decision_note,
      decided_by: normalized.decided_by,
      decided_at: traceability.executed_at,
    });
  });
  return successEnvelope(output, traceability);
}

export function auditChannelTransferAndEval(
  input: M7AuditActionInput,
  deps: M7AuditDeps,
): AoEnvelope<Extract<M7AuditResult, { readonly action: 'audit' }>>;
export function auditChannelTransferAndEval(
  input: M7ExportDeviationInput,
  deps: M7AuditDeps,
): AoEnvelope<M7DeviationExportOutput>;
export function auditChannelTransferAndEval(
  input: M7DecisionInput,
  deps: M7AuditDeps,
): AoEnvelope<M7DecisionOutput>;
export function auditChannelTransferAndEval(
  input: M7AuditInput,
  deps: M7AuditDeps,
): AoEnvelope<M7AuditResult> {
  validateM7AuditDeps(deps);
  const normalized = validateM7AuditInput(input);
  const traceability = makeTraceability(deps);
  if (normalized.action === 'adopt') return decide(normalized, deps, traceability);
  if (normalized.action === 'reject') return decide(normalized, deps, traceability);
  if (normalized.lifecycle_stage === 'pre_launch') {
    throw new M7KernelError(
      'M7_PRODUCT_PRE_LAUNCH',
      `商品 ${normalized.product_id} 处于 pre_launch：上架前新品只能走路径 A 预测分货`,
    );
  }
  if (normalized.buyer_uv < M7_RULES.audit.minBuyerUv) {
    return uvFailure(normalized.product_id, normalized.buyer_uv, traceability);
  }
  if (normalized.action === 'export_deviation') {
    return exportDeviation(normalized, deps, traceability);
  }
  return runAudit(validateM7AuditPostGate(normalized), deps, traceability);
}
