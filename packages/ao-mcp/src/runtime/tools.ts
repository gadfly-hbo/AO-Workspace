import type { QualificationProfileLoader } from '../upstream/recall-monthly.js';
/**
 * 运行态 8 工具 handler（分段 B2；spec §6 / §16.1–§16.3）。
 *
 * 每个 handler 的流水线（顺序固定，保证「hydration 失败时内核不被调用」）：
 * 1. `hydrateMxInput(args, ctx.bundleSource)` → `@ao/core` 富内核输入（未知 id / 入参不符即抛
 *    `RuntimeToolError`，此时尚未触碰运行态库与外部模型）；
 * 2. 需要写库的工具才取**共享**运行态库（`ctx.getStore`：server 生命周期内唯一实例，
 *    惰性打开；缺 `AO_RUNTIME_DB_PATH` 时透传 ao-core `RuntimeStoreError`，绝不回落默认路径）；
 * 3. 调用内核（M7A 异步），按 spec §16.2 映射：
 *    - 成功信封 → `{ ok:true, output:<完整信封>, structuredContent:<envelope.data> }`；
 *    - Fail-Closed 失败信封 → `{ ok:false, output:<完整失败信封> }`（**不补** `anomaly_tag`
 *      等伪造字段、不携带 `structuredContent`，§16.1/R1）；
 *    - 模块错误（M1–M7 `KernelError`，18 码，均不在 7 类 Fail-Closed 内）→
 *      `{ ok:false, output:{ error:{ code, message } } }`，消息附「无标准恢复动作」解释；
 *    - hydration 失败 / 库打开失败（`RuntimeStoreError`）→ 同形状工具错误；
 *    - 未预期异常原样抛出，由 `server.ts` 兜底 `TOOL_INTERNAL_ERROR`。
 *
 * §2.5 `outputSchema` 与动作专属输出的差异（本段发现，见回执）：`ao_audit_channel_transfer_and_eval`
 * 的 §2.5 `outputSchema` 只描述 `audit` 动作（`product_id/buyer_uv/transfer_suggestions/deviation_eval`）；
 * `adopt` / `reject` / `export_deviation` 返回动作专属输出，无法通过同一 Schema。按「§2.5 差异规则」
 * 仅该工具不声明 `outputSchema`（只服务 `inputSchema`），单一真源 `RUNTIME_TOOL_SCHEMAS` 仍逐字保留
 * §2.5 原文；audit 动作输出由测试按该 Schema 逐项钉住。
 */
import {
  M1KernelError,
  M2KernelError,
  M3KernelError,
  M4KernelError,
  M5KernelError,
  M6KernelError,
  M7KernelError,
  RuntimeStoreError,
  auditChannelTransferAndEval,
  checkAudienceAndPls,
  draftAndApproveE0,
  evalMapAndPush,
  issueContentWorkorder,
  optimizeAssortment,
  predictChannelAllocation,
  reviewE1AndExportProposal,
} from '@ao/core';
import type {
  AoEnvelope,
  M7AuditDeps,
  M7AuditInput,
  M7AuditResult,
  M7ExternalPortraitProvider,
  RecallStore,
  RuntimeStore,
} from '@ao/core';
import { RUNTIME_TOOL_SCHEMAS } from '../schemas/runtime.js';
import type { RuntimeToolName } from '../schemas/runtime.js';
import type { ToolDefinition, ToolHandler, ToolInvocationResult } from '../server.js';
import type { RuntimeBundleSource } from './bundles.js';
import type { RecallBundleSource } from './recall-bundles.js';
import type { RecallParquetAdapter } from './recall-parquet-adapter.js';
import { createRecallRuntimeTools } from './recall-tools.js';
import {
  buildRuntimeTraceability,
  createRuntimeIdGenerators,
  resolveExternalPortraitProvider,
} from './deps.js';
import type { RuntimeIdGenerators, RuntimeTraceabilityOptions } from './deps.js';
import {
  RuntimeToolError,
  hydrateM1Input,
  hydrateM2Input,
  hydrateM3Input,
  hydrateM4Input,
  hydrateM5Input,
  hydrateM6Input,
  hydrateM7AuditInput,
  hydrateM7PredictInput,
} from './hydrate.js';

/** 运行态工具依赖（全部可注入：测试、server 装配与 CLI 共用）。 */
export interface RuntimeToolContext {
  readonly bundleSource: RuntimeBundleSource;
  /**
   * 共享运行态库的惰性获取器：`createAoRuntimeServer` 保证每个 server 生命周期内
   * 只打开一次、关闭时释放；缺 `AO_RUNTIME_DB_PATH` 时抛 ao-core `RuntimeStoreError`。
   */
  readonly getStore: () => RuntimeStore;
  readonly traceability?: RuntimeTraceabilityOptions;
  readonly now?: () => Date;
  /**
   * M7 路径 A 外部模型适配器；缺省为 Fail-Closed 桩（D3）。
   * 注入真实适配器时须同时在 `traceability.external_model_version` 声明其版本——
   * `@ao/core` 会校验响应 `external_model_version` 与溯源声明一致（不一致即
   * `M7_EXTERNAL_RESPONSE_INVALID`）。
   */
  readonly externalModel?: M7ExternalPortraitProvider;
  readonly idGenerators?: RuntimeIdGenerators;
}

type ToolArgs = Readonly<Record<string, unknown>>;

/** 模块错误的补充解释（18 码不在 §2.6 的 7 类 Fail-Closed 内，没有标准恢复动作）。 */
const MODULE_ERROR_EXPLANATION =
  '该错误码为内核模块错误，不在规格 §2.6 的 7 类 Fail-Closed 码内，无标准恢复动作；请按消息调整入参或运行环境后重试';

/** 7 个内核模块错误类的公共形状（`code` 均为非空字符串字面量联合）。 */
interface KernelErrorShape extends Error {
  readonly code: string;
}

type KernelErrorConstructor = new (...args: never[]) => KernelErrorShape;

const KERNEL_ERROR_TYPES: readonly KernelErrorConstructor[] = Object.freeze([
  M1KernelError,
  M2KernelError,
  M3KernelError,
  M4KernelError,
  M5KernelError,
  M6KernelError,
  M7KernelError,
]);

/**
 * 该工具是否声明 `outputSchema`：§2.5 的 `ao_audit_channel_transfer_and_eval` outputSchema
 * 只覆盖 `audit` 动作，采纳 / 驳回 / 偏差导出为动作专属输出（见文件头说明）。
 */
const TOOLS_WITHOUT_OUTPUT_SCHEMA: readonly RuntimeToolName[] = Object.freeze([
  'ao_audit_channel_transfer_and_eval',
]);

function toolError(code: string, message: string): ToolInvocationResult {
  return { ok: false, output: { error: { code, message } } };
}

/** 内核模块错误（18 码）：识别为 `{ code, message }`，消息追加「无标准恢复动作」解释。 */
function kernelErrorOf(error: unknown): { readonly code: string; readonly message: string } | null {
  for (const type of KERNEL_ERROR_TYPES) {
    if (error instanceof type) {
      return { code: error.code, message: error.message };
    }
  }
  return null;
}

/** 已知错误 → 工具错误；未预期异常返回 `null`（由调用方原样抛出）。 */
function mapError(error: unknown): ToolInvocationResult | null {
  if (error instanceof RuntimeToolError) {
    return toolError(error.code, error.message);
  }
  if (error instanceof RuntimeStoreError) {
    return toolError(error.code, error.message);
  }
  const kernel = kernelErrorOf(error);
  if (kernel !== null) {
    return toolError(kernel.code, `${kernel.message}（${MODULE_ERROR_EXPLANATION}）`);
  }
  return null;
}

/** 统一异常边界：同步与异步 handler 共用；未预期异常不吞，交给 server 兜底。 */
function invoke(
  run: () => ToolInvocationResult | Promise<ToolInvocationResult>,
): ToolInvocationResult | Promise<ToolInvocationResult> {
  try {
    const outcome = run();
    if (outcome instanceof Promise) {
      return outcome.catch((error: unknown) => {
        const mapped = mapError(error);
        if (mapped !== null) return mapped;
        throw error;
      });
    }
    return outcome;
  } catch (error) {
    const mapped = mapError(error);
    if (mapped !== null) return mapped;
    throw error;
  }
}

/** §16.2 R2：成功 `output`=完整信封、`structuredContent`=信封 `data`；失败只回完整失败信封。 */
function envelopeResult(envelope: AoEnvelope): ToolInvocationResult {
  if (envelope.ok) {
    return { ok: true, output: envelope, structuredContent: envelope.data };
  }
  return { ok: false, output: envelope };
}

/** `store` 仅在需要时注入；`exactOptionalPropertyTypes` 下缺省必须省略属性。 */
function storeDep(store: RuntimeStore | undefined): { readonly store?: RuntimeStore } {
  return store === undefined ? {} : { store };
}

/** M7B 按 `action` 分发到重载签名（内核没有接收联合类型的公开重载）。 */
function runAudit(input: M7AuditInput, deps: M7AuditDeps): AoEnvelope<M7AuditResult> {
  switch (input.action) {
    case 'audit':
      return auditChannelTransferAndEval(input, deps);
    case 'export_deviation':
      return auditChannelTransferAndEval(input, deps);
    case 'adopt':
    case 'reject':
      return auditChannelTransferAndEval(input, deps);
  }
}

function createHandlers(
  ctx: RuntimeToolContext,
): Readonly<Record<RuntimeToolName, ToolHandler>> {
  const traceability = buildRuntimeTraceability(ctx.traceability);
  const ids = ctx.idGenerators ?? createRuntimeIdGenerators();
  const externalModel = resolveExternalPortraitProvider(ctx.externalModel);
  const nowDeps: { readonly now?: () => Date } =
    ctx.now === undefined ? {} : { now: ctx.now };

  return Object.freeze({
    // M1：默认 persist_snapshot=true 需共享库；显式 false 时纯只读、不触碰库。
    ao_check_audience_and_pls: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM1Input(args, ctx.bundleSource);
        const store = input.persist_snapshot === false ? undefined : ctx.getStore();
        return envelopeResult(
          checkAudienceAndPls(input, {
            traceability,
            ...storeDep(store),
            ...nowDeps,
            nextAssessmentId: ids.nextAssessmentId,
          }),
        );
      }),

    // M2：草稿与审批强制落盘（ai_draft → approved）。
    ao_draft_and_approve_e0: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM2Input(args, ctx.bundleSource);
        return envelopeResult(
          draftAndApproveE0(input, {
            traceability,
            store: ctx.getStore(),
            ...nowDeps,
            nextApprovalId: ids.nextApprovalId,
          }),
        );
      }),

    // M3：库只在 Q4 红区放行落审计时需要。未配置库路径时只读评估照常（Q4 放行由内核
    // 以 M3_STORE_REQUIRED 如实拒绝，不静默改用默认路径）；真实的打开 / 写故障如实透传。
    ao_eval_map_and_push: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM3Input(args, ctx.bundleSource);
        let store: RuntimeStore | undefined;
        try {
          store = ctx.getStore();
        } catch (error) {
          if (!(error instanceof RuntimeStoreError)) throw error;
          if (
            error.code !== 'AO_RUNTIME_DB_PATH_MISSING' &&
            error.code !== 'AO_RUNTIME_DB_PATH_BLANK'
          ) {
            throw error;
          }
        }
        return envelopeResult(
          evalMapAndPush(input, {
            traceability,
            ...storeDep(store),
            ...nowDeps,
            nextOverrideId: ids.nextOverrideId,
          }),
        );
      }),

    // M4：persist_plan=true（默认）需共享库。
    ao_optimize_assortment: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM4Input(args, ctx.bundleSource);
        const store = input.persist_plan === false ? undefined : ctx.getStore();
        return envelopeResult(
          optimizeAssortment(input, {
            traceability,
            ...storeDep(store),
            ...nowDeps,
            nextPlanId: ids.nextPlanId,
          }),
        );
      }),

    // M5：签发工单强制落盘。
    ao_issue_content_workorder: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM5Input(args, ctx.bundleSource);
        return envelopeResult(
          issueContentWorkorder(input, {
            traceability,
            store: ctx.getStore(),
            ...nowDeps,
          }),
        );
      }),

    // M6：E1 复盘 / 升级 / 提案导出均需读写 evolution 台账。
    ao_review_e1_and_export_proposal: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM6Input(args, ctx.bundleSource);
        return envelopeResult(
          reviewE1AndExportProposal(input, {
            traceability,
            store: ctx.getStore(),
            ...nowDeps,
            nextEvolutionId: ids.nextEvolutionId,
            nextProposalBatchId: ids.nextProposalBatchId,
          }),
        );
      }),

    // M7 路径 A：异步；默认外部模型为 Fail-Closed 桩（被调用即报不可用，不产假预测值）。
    ao_predict_channel_allocation: (args: ToolArgs) =>
      invoke(async () => {
        const input = hydrateM7PredictInput(args, ctx.bundleSource);
        const store = input.persist_ledger === false ? undefined : ctx.getStore();
        const envelope = await predictChannelAllocation(input, {
          traceability,
          externalModel,
          ...storeDep(store),
          ...nowDeps,
          nextRequestId: ids.nextRequestId,
          nextLedgerId: ids.nextLedgerId,
        });
        return envelopeResult(envelope);
      }),

    // M7 路径 B：审计 / 采纳 / 驳回 / 偏差导出均需共享库（事务内落盘）。
    ao_audit_channel_transfer_and_eval: (args: ToolArgs) =>
      invoke(() => {
        const input = hydrateM7AuditInput(args, ctx.bundleSource);
        return envelopeResult(
          runAudit(input, {
            traceability,
            store: ctx.getStore(),
            ...nowDeps,
            nextLedgerId: ids.nextLedgerId,
            nextReportId: ids.nextReportId,
          }),
        );
      }),
  });
}

export interface CreateRuntimeToolsOptions {
  readonly includeRecall?: boolean;
  readonly getRecallStore?: () => RecallStore;
  readonly recallBundleSource?: RecallBundleSource;
  readonly recallAdapter?: RecallParquetAdapter;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly profileLoader?: QualificationProfileLoader;
}

/**
 * 以 §2.5 单一真源构造工具定义：默认保留原 8 工具（保护 M1–M7 与 `ao-host`），
 * `includeRecall: true` 且提供 `getRecallStore` 时追加 5 个召回运行态工具。
 */
export function createRuntimeTools(
  ctx: RuntimeToolContext,
  options: CreateRuntimeToolsOptions = {},
): readonly ToolDefinition[] {
  const handlers = createHandlers(ctx);
  const baseTools = RUNTIME_TOOL_SCHEMAS.map((schema): ToolDefinition => {
    const definition = {
      name: schema.name,
      description: schema.description,
      inputSchema: schema.inputSchema,
      ...(TOOLS_WITHOUT_OUTPUT_SCHEMA.includes(schema.name)
        ? {}
        : { outputSchema: schema.outputSchema }),
      handler: handlers[schema.name],
    };
    return Object.freeze(definition);
  });
  if (options.includeRecall !== true) {
    return Object.freeze(baseTools);
  }
  if (options.getRecallStore === undefined) {
    throw new Error('启用 includeRecall=true 时必须提供 getRecallStore');
  }
  const recallTools = createRecallRuntimeTools({
    runtimeContext: ctx,
    getRecallStore: options.getRecallStore,
    ...(options.recallBundleSource === undefined
      ? {}
      : { recallBundleSource: options.recallBundleSource }),
    ...(options.recallAdapter === undefined ? {} : { recallAdapter: options.recallAdapter }),
    ...(options.env === undefined ? {} : { env: options.env }),
    ...(options.profileLoader === undefined ? {} : { profileLoader: options.profileLoader }),
  });
  return Object.freeze([...baseTools, ...recallTools]);
}