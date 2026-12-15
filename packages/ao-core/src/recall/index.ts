export {
  RECALL_FAIL_CLOSED_CODES,
  RECALL_RECOVERY_ACTIONS,
  RecallKernelError,
} from './errors.js';
export type { RecallFailClosedCode, RecallKernelErrorCode } from './errors.js';

export {
  RECALL_ALLOWLISTED_METRICS,
  RECALL_EXPORT_DIR_ENV,
  assertAllowlistedMetrics,
  assertMonthFormat,
  assertNoPiiPayload,
  assertNoPiiString,
  assertSnapshotQuality,
  canonicalJson,
  hmacSha256Hex,
  monthDiff,
  monthIndex,
  resolveRecallExportDir,
  sha256Hex,
  shiftMonth,
} from './guards.js';

export { DKA_DEFAULT_ANOMALY_THRESHOLD, openRecallStore } from './store.js';
export type { GateTokenRecord, GateTokenStage, RecallStore } from './store.js';

export { buildOriginMatrix, mergeMembersByKey } from './origin-matrix.js';
export type { OriginMatrixDeps } from './origin-matrix.js';

export { bucketForRMonths, buildDormantPool, classifyActivityTier } from './dormant-pool.js';
export type { DormantPoolDeps } from './dormant-pool.js';

export { evaluateAnomalyCandidates, ruleAnomalyCandidate, setAnomalyThreshold } from './anomaly.js';

export {
  exportRecallBatch,
  issueRecallBatch,
  previewRecallBatch,
  recordHumanBatchDecision,
} from './batch-and-export.js';

export { computeDynamicSampleSize, reviewRecallBatch } from './review.js';

export type {
  AnomalyCandidate,
  AnomalyRulingRecord,
  AnomalyRulingStatus,
  BatchSegmentSpec,
  BatchStratumSummary,
  ConfigAuditRecord,
  CriticalWarningItem,
  DormantAssignment,
  DormantBucketSummary,
  DormantPoolInput,
  DormantPoolResult,
  ExportBatchData,
  ExportBatchInput,
  ExportedRequestFile,
  HumanDecisionInput,
  IssueBatchData,
  IssueBatchInput,
  OriginAssignment,
  OriginMatrixInput,
  OriginMatrixResult,
  OriginMatrixRow,
  OriginSourceEntry,
  PreviewBatchData,
  PreviewBatchInput,
  RecallActivityFilter,
  RecallActivityTier,
  RecallAllowlistedMetric,
  RecallApprovalRecord,
  RecallBucket,
  RecallDataReadiness,
  RecallKernelDeps,
  RecallMemberRecord,
  RecallSnapshotMeta,
  RecallWorkOrderStatus,
  RecallWorkOrderSummary,
  ReviewBatchData,
  ReviewBatchInput,
  SampleTier,
  StoredBatchRecord,
  StratumReviewInput,
  StratumReviewResult,
  UpstreamRef,
  YearMonth,
} from './types.js';
