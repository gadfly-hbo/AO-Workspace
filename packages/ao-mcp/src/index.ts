/**
 * @ao/mcp 公开面：上游只读部分（分段 A3）。
 *
 * 单一真源：15 个工具的 JSON Schema 只存在于 `schemas/**`；本文件只做再导出，
 * 不复制、不改写任何 Schema。`bin/**` 是只执行不导出的薄壳，永不进入公开面。
 *
 * 公开声明面不得出现 Node 内建模块导入、Node 全局命名空间或二进制缓冲类型
 * （spec §9.9）；需要文件系统 / 环境变量能力处一律以结构接口注入
 * （见 `upstream/contract.ts` 的 `DdaContractFs` 与 `env` 视图）。
 */

// --- 共享低层 Server 装配（与具体工具集无关，运行态 Server 复用） ---
export { TOOL_INTERNAL_ERROR_CODE, createMcpServer } from './server.js';
export type {
  McpServerOptions,
  ToolDefinition,
  ToolErrorPayload,
  ToolHandler,
  ToolInvocationResult,
} from './server.js';

// --- 上游 7 工具 ---
export { createUpstreamTools } from './upstream/tools.js';
export type { CreateUpstreamToolsOptions } from './upstream/tools.js';
export {
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_READONLY_MCP_SERVER_VERSION,
  createUpstreamReadonlyProviderFromEnv,
  createUpstreamReadonlyServer,
} from './upstream/server.js';
export type { UpstreamEnv, UpstreamReadonlyServerOptions } from './upstream/server.js';

// --- Schema 单一真源 ---
export {
  UPSTREAM_TOOL_NAMES,
  UPSTREAM_TOOL_SCHEMAS,
  UPSTREAM_TOOL_SCHEMA_BY_NAME,
  deepFreeze,
} from './schemas/upstream.js';
export type { JsonSchema, UpstreamToolName, UpstreamToolSchema } from './schemas/upstream.js';

// --- Provider 抽象与默认合成实现 ---
export { createSyntheticUpstreamProvider } from './upstream/synthetic.js';
export type { SyntheticUpstreamProviderOptions } from './upstream/synthetic.js';
export {
  ALL_SHACL_SHAPE_IDS,
  CHANNEL_CODES,
  RECALL_SHACL_SHAPE_IDS,
  SHACL_SHAPE_IDS,
  UPSTREAM_READONLY_METHODS,
} from './upstream/provider.js';
export type {
  AnyShaclShapeId,
  AssetStatus,
  AudiencePortraitOutput,
  AudiencePortraitQuery,
  BenefitVocabEntry,
  BenefitVocabOutput,
  BenefitVocabQuery,
  ChannelCode,
  ChannelFabeOrderOutput,
  ChannelFabeOrderQuery,
  DdaAssetSummary,
  DdaContractSummary,
  DdaListAssetsOutput,
  ListAssetsQuery,
  PlatformPortrait,
  PortraitPlatform,
  ProductFabeAndOpsOutput,
  ProductFabeQuery,
  ProductLifecycleStage,
  ProductOpsSnapshot,
  ProductReviewStats,
  RecallShaclShapeId,
  ShaclShapeId,
  ShaclValidationOutput,
  ShaclValidationQuery,
  ShaclViolation,
  StoreStockEntry,
  StoreStockOutput,
  StoreStockQuery,
  UpstreamReadonlyProvider,
} from './upstream/provider.js';

// --- 召回试点（R2）Schema / DOA 4 Shape / DKA 取卡 / 交付包导出 ---
export {
  DDA_SEARCH_STORES_INPUT_SCHEMA,
  DDA_SEARCH_STORES_OUTPUT_SCHEMA,
  RECALL_DOA_VALIDATE_SHACL_INPUT_SCHEMA,
  RECALL_RUNTIME_TOOL_NAMES,
  RECALL_RUNTIME_TOOL_SCHEMAS,
  RECALL_UPSTREAM_TOOL_NAMES,
  RECALL_UPSTREAM_TOOL_SCHEMAS,
} from './schemas/recall.js';
export type {
  RecallRuntimeToolName,
  RecallToolSchema,
  RecallUpstreamToolName,
} from './schemas/recall.js';
export {
  DOA_RECALL_CONTRACT_VERSION,
  DOA_ROOT_ENV,
  extractShaclViolationCode,
  parseDoaRecallShapesDocument,
  validateRecallShacl,
} from './upstream/doa-recall-shacl.js';
export type {
  DoaRecallShaclFs,
  DoaRecallShaclOptions,
  ParsedDoaShapeSummary,
  ParsedDoaShapesDocument,
} from './upstream/doa-recall-shacl.js';
export {
  DKA_EXCERPT_DEFAULT_MAX_CHARS,
  DKA_EXCERPT_MAX_MAX_CHARS,
  DKA_EXCERPT_MAX_QUERY_LENGTH,
  DKA_EXCERPT_MIN_MAX_CHARS,
  DKA_RECALL_TAG,
  DKA_ROOT_ENV,
  loadDkaRecallRules,
} from './upstream/dka-recall-loader.js';
export type {
  DkaCardAnchor,
  DkaCardExcerpt,
  DkaCardExcerptMeta,
  DkaRecallLoaderFs,
  DkaRecallLoaderOptions,
  DkaRecallRulesOutput,
  DkaRecallTopic,
} from './upstream/dka-recall-loader.js';
export {
  DDA_STORE_SEARCH_DEFAULT_LIMIT,
  DDA_STORE_SEARCH_MAX_CODES,
  DDA_STORE_SEARCH_MAX_GEO_LENGTH,
  DDA_STORE_SEARCH_MAX_LIMIT,
  DDA_STORE_SEARCH_MAX_KEYWORD_LENGTH,
  searchRecallStores,
} from './upstream/dda-store-search.js';
export type {
  DdaStoreSearchOptions,
  DdaStoreSearchOutput,
  DdaStoreSearchQuery,
  RecallStoreEntry,
  StoreGeoMatchMode,
  StoreSearchDuckDbRequest,
} from './upstream/dda-store-search.js';
export { createRecallUpstreamTools } from './upstream/recall-tools.js';
export {
  buildStrataOutcomesForReview,
  createSyntheticRecallBundleSource,
} from './runtime/recall-bundles.js';
export type {
  RecallBundleSnapshotRecord,
  RecallBundleSource,
  RecallReviewOutcomeEntry,
} from './runtime/recall-bundles.js';
export {
  AO_RECALL_DELIVERY_DIR_ENV,
  exportRecallDeliveryPack,
  resolveRecallDeliveryDir,
} from './runtime/recall-delivery.js';
export type {
  DeliveryOriginRowSummary,
  DeliveryPackResult,
  ExportDeliveryPackInput,
} from './runtime/recall-delivery.js';
export {
  DOA_SHACL_GATE_ERROR_CODE,
  RecallDoaGateError,
  resolveDoaShaclContext,
  validateAnomalyReviewWithDoa,
  validateBatchActionWithDoa,
  validateDeliveryManifestWithDoa,
  validateDormantPoolWithDoa,
  validateOriginMatrixWithDoa,
  validateReviewBatchWithDoa,
} from './runtime/recall-doa-gate.js';
export type {
  DoaValidationSource,
  RecallDoaShaclContext,
  RecallDoaValidationReceipt,
} from './runtime/recall-doa-gate.js';
export { createRecallRuntimeTools } from './runtime/recall-tools.js';
export type { RecallRuntimeToolsContext } from './runtime/recall-tools.js';
export {
  AO_DUCKDB_PYTHON_ENV,
  AO_RECALL_SNAPSHOTS_DIR_ENV,
  createParquetRecallAdapter,
  readSnapshotManifest,
  resolveSnapshotsDir,
} from './runtime/recall-parquet-adapter.js';
export type {
  AdapterAnomalyCandidatesData,
  AdapterDormantPoolData,
  AdapterOriginMatrixData,
  DuckDbOperation,
  DuckDbQueryRequest,
  RecallParquetAdapter,
  SnapshotManifestMetadata,
} from './runtime/recall-parquet-adapter.js';

// --- DDA 契约加载与本地校验（`DDA_CONTRACT_PATH`） ---
export {
  DDA_CONTRACT_PATH_ENV,
  DDA_CONSUMER_CONTRACT,
  SYNTHETIC_DDA_CONTRACT,
  loadDdaContractFromEnv,
  loadDdaContractFromPath,
  loadDdaContractFromPathValue,
  parseDdaContract,
  validateDdaContract,
} from './upstream/contract.js';
export type {
  DdaContractAsset,
  DdaContractFile,
  DdaContractFs,
  DdaContractLoaderDeps,
} from './upstream/contract.js';

// --- 只读安全守卫（AO-P2-02） ---
export {
  NON_PUBLIC_TABLE_PREFIXES,
  WRITE_INTENT_MODES,
  WRITE_SQL_KEYWORDS,
  UpstreamReadonlyError,
  assertReadOnly,
  assertReadableTable,
  isNonPublicTable,
} from './upstream/security.js';
export type {
  UpstreamAccessIntent,
  UpstreamReadonlyErrorOptions,
  UpstreamReadonlyErrorCode,
} from './upstream/security.js';

// ===========================================================================
// 分段 B（ao-runtime-mcp：8 个 ao_* 工具 + hydration + deps 注入）在此追加导出。
// 追加时保持本文件「只再导出、不复制 Schema」的纪律。
// ===========================================================================

// --- `ao-runtime-mcp` 装配（8 工具） ---
export {
  AO_RUNTIME_MCP_SERVER_NAME,
  AO_RUNTIME_MCP_SERVER_VERSION,
  createAoRuntimeServer,
} from './runtime/server.js';
export type { AoRuntimeServer, AoRuntimeServerOptions } from './runtime/server.js';
export { createRuntimeTools } from './runtime/tools.js';
export type { CreateRuntimeToolsOptions, RuntimeToolContext } from './runtime/tools.js';

// --- 运行态 Schema 单一真源（§2.5） ---
export {
  RUNTIME_TOOL_NAMES,
  RUNTIME_TOOL_SCHEMAS,
  RUNTIME_TOOL_SCHEMA_BY_NAME,
} from './schemas/runtime.js';
export type {
  RuntimeJsonSchema,
  RuntimeToolName,
  RuntimeToolSchema,
} from './schemas/runtime.js';

// --- 合成输入束（D2） ---
export { createSyntheticRuntimeBundleSource } from './runtime/bundles.js';
export type {
  M1BundleQuery,
  M1RuntimeBundle,
  M2RuntimeBundle,
  M3BundleQuery,
  M3RuntimeBundle,
  M4RuntimeBundle,
  M5RuntimeBundle,
  M6RuntimeBundle,
  M7AuditRuntimeBundle,
  M7PredictBundleQuery,
  M7PredictRuntimeBundle,
  RuntimeBundleSource,
  RuntimeEntityType,
} from './runtime/bundles.js';

// --- hydration（瘦入参 → 富内核输入；未知 id Fail-Closed） ---
export {
  RuntimeToolError,
  hydrateM1Input,
  hydrateM2Input,
  hydrateM3Input,
  hydrateM4Input,
  hydrateM5Input,
  hydrateM6Input,
  hydrateM7AuditInput,
  hydrateM7PredictInput,
} from './runtime/hydrate.js';
export type { RuntimeToolErrorCode } from './runtime/hydrate.js';

// --- deps 注入（溯源 / 共享运行态库 / id / M7 外部模型） ---
export {
  EXTERNAL_MODEL_UNAVAILABLE_MESSAGE,
  NO_EXTERNAL_MODEL_VERSION,
  buildRuntimeTraceability,
  createFailClosedExternalModel,
  createRuntimeIdGenerators,
  openSharedRuntimeStore,
  resolveExternalPortraitProvider,
} from './runtime/deps.js';
export type {
  RuntimeIdGeneratorOverrides,
  RuntimeIdGenerators,
  RuntimeStoreEnv,
  RuntimeTraceabilityOptions,
} from './runtime/deps.js';
// --- 日常只读候选（G03-WB-01·002 未激活候选）---
export {
  DAILY_CANDIDATE_QUALIFICATION_SHA256,
  HANDOVER_ROOT_ENV,
  MONTHLY_PACKAGE,
  MONTHLY_QUALIFICATION_SHA256,
  MONTHLY_READ_TOOLS,
  PROPOSED_READ_ONLY_TOOLS,
  QUALIFICATION_PATH_ENV,
  SNAPSHOT_ANALYSIS_DISCLOSURE,
  analysisBasisDisclosure,
  equalGaps,
  identityGapFor,
  loadDailyCandidateProfile,
  loadMonthlyProfile,
  monthlyAllowsAction,
  monthlyAllowsTool,
} from './upstream/recall-monthly.js';
export type {
  AcceptanceProfileBinding,
  DailyCandidateProfile,
  MonthlyAnalysisBasis,
  MonthlyGapPolicy,
  MonthlyProfile,
  MonthlyQualificationReceipt,
  QualificationProfileLoader,
  RecallQualificationAction,
} from './upstream/recall-monthly.js';
export {
  loadDailyQualificationProfile,
  loadRuntimeQualificationProfile,
} from './upstream/recall-daily-formal.js';
export type { LoadDailyQualificationProfileOptions } from './upstream/recall-daily-formal.js';
export {
  RECALL_UPSTREAM_MCP_SERVER_NAME,
  RECALL_UPSTREAM_MCP_SERVER_VERSION,
  createRecallDailyUpstreamServer,
} from './upstream/recall-daily-server.js';
export type { RecallDailyUpstreamServerOptions } from './upstream/recall-daily-server.js';
export {
  AO_RECALL_RUNTIME_DB_PATH_ENV,
  RECALL_RUNTIME_MCP_SERVER_NAME,
  RECALL_RUNTIME_MCP_SERVER_VERSION,
  createRecallDailyRuntimeServer,
} from './runtime/recall-daily-server.js';
export type {
  RecallDailyRuntimeServer,
  RecallDailyRuntimeServerOptions,
} from './runtime/recall-daily-server.js';

// --- G03-WB-01·002 A 阶段临时验收入口（专用 bin，不改变日常候选/通用入口）---
export {
  RECALL_ACCEPTANCE_RUNTIME_SERVER_NAME,
  RECALL_ACCEPTANCE_RUNTIME_SERVER_VERSION,
  assertAcceptancePreviewHealth,
  assertAcceptanceRuntimeDbAndPaths,
  createRecallAcceptanceRuntimeServer,
} from './acceptance/runtime-server.js';
export type {
  AcceptanceRuntimePreconditions,
  RecallAcceptanceRuntimeServer,
  RecallAcceptanceRuntimeServerOptions,
} from './acceptance/runtime-server.js';
export {
  RECALL_ACCEPTANCE_UPSTREAM_SERVER_NAME,
  RECALL_ACCEPTANCE_UPSTREAM_SERVER_VERSION,
  createRecallAcceptanceUpstreamServer,
} from './acceptance/upstream-server.js';
export type {
  RecallAcceptanceUpstreamServer,
  RecallAcceptanceUpstreamServerOptions,
} from './acceptance/upstream-server.js';
export {
  assertAcceptancePreviewPortEnv,
  assertAcceptanceSourceEnvPaths,
  assertNoFormalExportEnv,
  assertPreviewEnv,
  assertRuntimeDeliveryEnv,
  buildAcceptanceProfile,
  createAcceptanceProfileLoader,
  verifyAcceptanceSnapshot,
  verifyAcceptanceSnapshotQuick,
  verifyAcceptanceSources,
} from './acceptance/profile.js';
export type { AcceptanceProfileLoaderOptions } from './acceptance/profile.js';

// --- G03-WB-01/002-C02 方案 A 专用隔离预览入口（未激活，非日常）---
export {
  loadC02IsolatedPreviewProfile,
  loadC02IsolatedPreviewProfileWithContext,
} from './upstream/recall-c02-preview.js';
export type {
  LoadC02IsolatedPreviewProfileOptions,
  LoadedC02ProfileResult,
} from './upstream/recall-c02-preview.js';
export {
  RECALL_C02_PREVIEW_SERVER_NAME,
  RECALL_C02_PREVIEW_SERVER_VERSION,
  createRecallC02PreviewServer,
} from './c02/preview-server.js';
export type {
  RecallC02PreviewServer,
  RecallC02PreviewServerOptions,
} from './c02/preview-server.js';
