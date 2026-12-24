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
export { assertRecall002Binding, isRecall002Binding } from './synthetic-test.js';
export type { SyntheticBindingCheck } from './synthetic-test.js';
export {
  DAILY_002_DECLARED_GAPS,
  DAILY_FORMAL_ACTIONS,
  DAILY_FORMAL_STATE_ROOT,
  DAILY_FORMAL_TOOLS,
  DAILY_FORMAL_TRUST_ROOT,
  PINNED_DAILY_TRUSTED_ISSUERS,
  assertDailyStoreScope,
  assertRecall002DailyBinding,
  computeBuildDigestFromMcpPackageRoot,
  computeDailyBindingSha256,
  computeDailyConfigDigest,
  isDailyExternalKnowledgeWindowActive,
  isHistoricalDailyBatchSourceCompatible,
  isValidDailyBindingAtCreation,
  computeRecallBuildDigestFromPackageRoots,
  computeDailyDbPathSha256,
  initializeDailyRevocationState,
  isRecall002DailyBinding,
  loadDailyQualification,
} from './daily-qualification.js';
export type {
  DailyQualificationLoadOptions,
  InitializeDailyRevocationStateOptions,
  InitializedDailyRevocationState,
  LoadedDailyQualification,
  PinnedDailyIssuerKey,
} from './daily-qualification.js';
export {
  C02_ALLOWED_ACTIONS,
  C02_ALLOWED_TOOLS,
  C02_C01_AS_OF,
  C02_C01_SUMMARY_SHA256,
  C02_CONSUMPTION_STATE_FILENAME,
  C02_CONSUMPTION_STATE_SCHEMA,
  C02_DOA_PURPOSE_SCOPE_SHA256,
  C02_EMPTY_EXCLUSION_DECISIONS_DIGEST,
  C02_EXCLUSION_FILENAME,
  C02_EXCLUSION_SCHEMA,
  C02_PURPOSE,
  C02_QUALIFICATION_FILENAME,
  C02_QUALIFICATION_SCHEMA,
  C02_RELEASE_LOCK_FILENAME,
  C02_RELEASE_LOCK_SCHEMA,
  C02_REVOCATION_FILENAME,
  C02_REVOCATION_SCHEMA,
  C02_REVOCATION_STATE_FILENAME,
  C02_REVOCATION_STATE_SCHEMA,
  C02_RUNTIME_DB_PATH_ENV,
  C02_STATE_ROOT_DEFAULT,
  C02_TRUST_ROOT_DEFAULT,
  C02_WORK_ORDER_ID,
  PINNED_C02_TRUSTED_ISSUERS,
  assertC02ConsumptionActive,
  assertC02IsolatedRoots,
  assertC02PreviewParams,
  assertRecall002C02PreviewBinding,
  claimC02SingleExecution,
  closeC02Execution,
  computeC02ConfigDigest,
  computeC02DbPathSha256,
  initializeC02RevocationState,
  isRecall002C02PreviewBinding,
  loadC02IsolatedPreviewQualification,
  preflightC02IsolatedPreviewQualification,
  recordC02PreviewCompleted,
  recordC02PreviewStart,
} from './c02-isolated-preview.js';
export type {
  C02ConsumptionRecord,
  C02QualificationLoadOptions,
  InitializeC02RevocationStateOptions,
  InitializedC02RevocationState,
  LoadedC02Qualification,
  PinnedC02IssuerKey,
} from './c02-isolated-preview.js';

export type {
  AnomalyCandidate,
  AnomalyRulingRecord,
  AnomalyRulingStatus,
  BatchSegmentSpec,
  BatchStratumSummary,
  C02IsolatedPreviewBinding,
  ConfigAuditRecord,
  CriticalWarningItem,
  DormantAssignment,
  DormantBucketSummary,
  DailyExternalKnowledgeWindow,
  DailyGrantContinuation,
  DailyRecallBinding,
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
  SyntheticRecallBinding,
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
