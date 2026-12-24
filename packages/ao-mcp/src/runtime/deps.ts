/**
 * 运行态 deps 注入（spec §6.3）。
 *
 * - `traceability`：上游三项取自合成契约 / 合成快照 / DOA 契约；`ao_rule_version`
 *   缺省取 ao-core 的 `AO_RULE_VERSION`；无外部模型时显式记 `N/A`；
 * - `store`：经 ao-core `openRuntimeStoreFromEnv` 打开**唯一共享**的
 *   `AO_RUNTIME_DB_PATH` 运行态库，路径解析 / 仓库外校验 / WAL 由内核负责；
 * - id 生成器：确定性前缀 + 4 位序号，可按项注入固定序列；
 * - M7 外部模型：默认 Fail-Closed 桩（被调用即报不可用），绝不产出假预测画像
 *   （D3 / NG-4）；测试可注入脚本化适配器。
 */
import {
  AO_RULE_VERSION,
  openRuntimeStoreFromEnv,
} from '@ao/core';
import type {
  C02IsolatedPreviewBinding,
  M7ExternalPortraitProvider,
  OpenRuntimeStoreFromEnvDeps,
  DailyRecallBinding,
  RuntimeStore,
  SyntheticRecallBinding,
  TraceabilityInput,
} from '@ao/core';
import { SYNTHETIC_DDA_CONTRACT } from '../upstream/contract.js';
import { SYNTHETIC_RUNTIME_TRACEABILITY_DEFAULTS } from './synthetic-data.js';

/** 无外部模型时的溯源常量（与 ao-core `createTraceability` 口径一致）。 */
export const NO_EXTERNAL_MODEL_VERSION = 'N/A';

export interface RuntimeTraceabilityOptions {
  readonly dda_contract_version?: string;
  readonly dda_snapshot_id?: string;
  readonly doa_contract_version?: string;
  readonly ao_rule_version?: string;
  readonly external_model_version?: string;
  readonly synthetic_test_binding?: SyntheticRecallBinding;
  readonly daily_binding?: DailyRecallBinding;
  readonly c02_preview_binding?: C02IsolatedPreviewBinding;
}

export type RuntimeStoreEnv = Readonly<Record<string, string | undefined>>;

/**
 * 构造 5 项强制溯源输入（交给内核 `createTraceability` 消费）。
 * 默认值均为合成标识；测试可逐项覆盖以获得固定时钟下的可重放结果。
 */
export function buildRuntimeTraceability(
  options: RuntimeTraceabilityOptions = {},
): TraceabilityInput {
  return Object.freeze({
    dda_contract_version: options.dda_contract_version ?? SYNTHETIC_DDA_CONTRACT.version,
    dda_snapshot_id:
      options.dda_snapshot_id ?? SYNTHETIC_RUNTIME_TRACEABILITY_DEFAULTS.dda_snapshot_id,
    doa_contract_version:
      options.doa_contract_version ?? SYNTHETIC_RUNTIME_TRACEABILITY_DEFAULTS.doa_contract_version,
    ao_rule_version: options.ao_rule_version ?? AO_RULE_VERSION,
    external_model_version: options.external_model_version ?? NO_EXTERNAL_MODEL_VERSION,
    ...(options.synthetic_test_binding === undefined ? {} : { synthetic_test_binding: options.synthetic_test_binding }),
    ...(options.daily_binding === undefined ? {} : { daily_binding: options.daily_binding }),
    ...(options.c02_preview_binding === undefined ? {} : { c02_preview_binding: options.c02_preview_binding }),
  });
}

/**
 * 打开 8 个运行态工具与 CLI 共享的运行态库（键为 `AO_RUNTIME_DB_PATH`）。
 * 缺失 / 空白 / 仓库内路径等一律透传 ao-core 的 Fail-Closed，绝不回落到默认路径。
 */
export function openSharedRuntimeStore(
  env: RuntimeStoreEnv,
  deps: OpenRuntimeStoreFromEnvDeps = {},
): RuntimeStore {
  return openRuntimeStoreFromEnv(env, deps);
}

export interface RuntimeIdGenerators {
  readonly nextApprovalId: () => string;
  readonly nextPlanId: () => string;
  readonly nextEvolutionId: () => string;
  readonly nextProposalBatchId: () => string;
  readonly nextRequestId: () => string;
  readonly nextLedgerId: () => string;
  readonly nextReportId: () => string;
  readonly nextAssessmentId: () => string;
  readonly nextOverrideId: () => string;
}

export type RuntimeIdGeneratorOverrides = Partial<RuntimeIdGenerators>;

function sequenceGenerator(prefix: string): () => string {
  let sequence = 0;
  return (): string => {
    sequence += 1;
    return `${prefix}-${String(sequence).padStart(4, '0')}`;
  };
}

/**
 * 确定性 id 生成器的默认实现：每个标识独立计数、实例间互不共享状态；
 * 可按项注入固定序列（测试 / 可重放场景）。
 */
export function createRuntimeIdGenerators(
  overrides: RuntimeIdGeneratorOverrides = {},
): RuntimeIdGenerators {
  return Object.freeze({
    nextApprovalId: overrides.nextApprovalId ?? sequenceGenerator('APPR-SYN'),
    nextPlanId: overrides.nextPlanId ?? sequenceGenerator('PLAN-SYN'),
    nextEvolutionId: overrides.nextEvolutionId ?? sequenceGenerator('EVOL-SYN'),
    nextProposalBatchId: overrides.nextProposalBatchId ?? sequenceGenerator('GOV-E1-SYN'),
    nextRequestId: overrides.nextRequestId ?? sequenceGenerator('REQ-SYN'),
    nextLedgerId: overrides.nextLedgerId ?? sequenceGenerator('LEDGER-SYN'),
    nextReportId: overrides.nextReportId ?? sequenceGenerator('RPT-SYN'),
    nextAssessmentId: overrides.nextAssessmentId ?? sequenceGenerator('ASSESS-SYN'),
    nextOverrideId: overrides.nextOverrideId ?? sequenceGenerator('OVR-SYN'),
  });
}

/** Fail-Closed 桩的固定说明（不含任何预测值）。 */
export const EXTERNAL_MODEL_UNAVAILABLE_MESSAGE =
  '外部新品预测模型未接入：AO 不提供假预测画像，真实模型交付见 Issue #16（D3 / NG-4）';

/**
 * M7 路径 A 外部模型 Fail-Closed 桩：`infer` 被调用即拒绝，
 * 使 `predictChannelAllocation` 显式抛 `M7_EXTERNAL_MODEL_UNAVAILABLE`，
 * 绝不产出假预测画像或全店均值冒充。
 */
export function createFailClosedExternalModel(): M7ExternalPortraitProvider {
  return Object.freeze({
    infer: async (): Promise<never> => {
      throw new Error(EXTERNAL_MODEL_UNAVAILABLE_MESSAGE);
    },
  });
}

/** 未注入适配器时回落到 Fail-Closed 桩；注入时原样采用（脚本化测试适配器）。 */
export function resolveExternalPortraitProvider(
  provider?: M7ExternalPortraitProvider,
): M7ExternalPortraitProvider {
  return provider ?? createFailClosedExternalModel();
}