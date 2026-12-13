/**
 * `createAoPiHost` / `AoPiHost`：零改造 Pi SDK 托管层（spec §2–§6）。
 *
 * 关键约束：
 * - 唯一官方导入面是 `./sdk.js`；本文件不直接导入 `@modelcontextprotocol/sdk`；
 * - Host 自己打开共享 `RuntimeStore` 与事件总线，运行态 MCP 用
 *   `createMcpServer + createRuntimeTools({ getStore })` 装配，与 `@ao/mcp` 共享同一库；
 * - 两个真实 Server 经官方内存 transport pair 接入 Pi MCP extension，不启子进程；
 * - API key 只经 `setRuntimeApiKey` 注入内存，不写凭据/模型文件；
 * - 单活动会话、单调 generation、忙时 Fail-Closed、close 幂等。
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRuntimeEventBus, openRuntimeStore } from '@ao/core';
import type {
  RuntimeEventBus,
  RuntimeMutatedEvent,
  RuntimeStore,
  Traceability,
} from '@ao/core';
import {
  AO_RUNTIME_MCP_SERVER_NAME,
  AO_RUNTIME_MCP_SERVER_VERSION,
  createMcpServer,
  createRuntimeTools,
  createSyntheticRuntimeBundleSource,
  createUpstreamReadonlyServer,
  UPSTREAM_READONLY_MCP_SERVER_NAME,
} from '@ao/mcp';
import type { RuntimeIdGenerators, RuntimeTraceabilityOptions } from '@ao/mcp';
import {
  assertSupportedSdkVersion,
  createAgentSession,
  createInMemoryTransportPair,
  createMcpExtension,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from './sdk.js';
import type {
  AgentSession,
  AgentSessionEvent,
  McpTransport,
  McpTransportFactory,
  PiCredentialStore,
  ProviderConfig,
  ProviderModelConfig,
  Skill,
} from './sdk.js';
import { AoPiHostError } from './errors.js';
import type { PresentationEvent, PresentationEventInput, RunOutcome } from './events.js';
import { redactDeep, createSecretRedactor } from './redactor.js';
import { createPresentationProjector } from './projector.js';
import type { PresentationProjector } from './projector.js';
import {
  AO_MCP_TOOL_NAMES,
  isAllowedAoMcpTool,
  mcpToolName,
  parseToolResult,
} from './result.js';
import type { AoMcpServerName } from './result.js';
import { loadAoSkills } from './skills.js';

/** 有界 readiness：超时 Fail-Closed，不把“配置已加载”误报为“工具已在线”。 */
export const OPEN_READINESS_TIMEOUT_MS = 15_000;

const READINESS_POLL_MS = 25;

export interface AoPiModelConfig {
  /** Pi provider id（内置 provider 或 `providerConfig` 注册的自定义 provider）。 */
  readonly provider: string;
  readonly modelId: string;
  /** 仅经 `setRuntimeApiKey` 注入内存；不写入 status、事件、日志或异常。 */
  readonly apiKey: string;
  /**
   * 可选自定义 provider（官方 `ProviderConfig`：api/baseUrl/models 等）。
   * `apiKey` 字段被忽略并由 Host 注入，避免把凭据放进配置对象。
   */
  readonly providerConfig?: ProviderConfig;
}

export interface AoPiHostOptions {
  /** 运行库绝对路径；必须由 `@ao/core` 校验在仓库工作树之外。 */
  readonly runtimeDbPath: string;
  /** 本地 DDA 契约路径；Host 显式注入 `DDA_CONTRACT_PATH`，不静默使用内置合成契约。 */
  readonly ddaContractPath: string;
  /** AO `skills/` 目录（6 个 Skill 的根）。 */
  readonly skillsDir: string;
  readonly model: AoPiModelConfig;
  readonly cwd?: string;
  readonly sessionDir?: string;
  /** 工作台模式（`SessionManager.create`）或测试/无痕（`SessionManager.inMemory`）。 */
  readonly persistSessions?: boolean;
  /** 注入的运行态事件总线；Host 不关闭它。 */
  readonly runtimeEvents?: RuntimeEventBus;
  readonly now?: () => Date;
  readonly idGenerators?: RuntimeIdGenerators;
  readonly traceability?: RuntimeTraceabilityOptions;
}

export type AoPiHostConfigurePatch = Partial<
  Pick<
    AoPiHostOptions,
    'model' | 'cwd' | 'sessionDir' | 'persistSessions' | 'now' | 'idGenerators' | 'traceability'
  >
>;

export interface AoPiHostStatus {
  readonly generation: number;
  readonly active: boolean;
  readonly busy: boolean;
  readonly sessionId: string | null;
  readonly listenerErrorCount: number;
}

export interface AoPiOpenResult {
  readonly sessionId: string;
  readonly generation: number;
  readonly skills: readonly string[];
  readonly tools: readonly string[];
}

export interface AoPiPromptOptions {
  readonly requestId?: string;
}

export interface AoPiPromptResult {
  readonly requestId: string;
  readonly outcome: RunOutcome;
  readonly text: string;
  readonly error?: { readonly code: string; readonly message: string };
}

export interface AoPiExecuteToolInput {
  readonly server: AoMcpServerName;
  readonly tool: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly requestId?: string;
}

export interface AoPiExecuteToolResult {
  readonly callId: string;
  readonly requestId: string;
  readonly ok: boolean;
  readonly durationMs?: number;
  readonly result: unknown;
  readonly traceability?: Traceability;
}

export type AoPiHostListener = (event: PresentationEvent) => void;

export interface AoPiHost {
  readonly status: AoPiHostStatus;
  open(): Promise<AoPiOpenResult>;
  prompt(text: string, options?: AoPiPromptOptions): Promise<AoPiPromptResult>;
  executeTool(input: AoPiExecuteToolInput): Promise<AoPiExecuteToolResult>;
  stop(sessionId?: string): Promise<void>;
  close(sessionId?: string): Promise<void>;
  configure(patch: AoPiHostConfigurePatch): Promise<AoPiOpenResult>;
  subscribe(listener: AoPiHostListener): () => void;
  unsubscribe(listener: AoPiHostListener): void;
}

type PiMcpServer = ReturnType<typeof createMcpServer>;
type PiSdkTransport = Parameters<PiMcpServer['connect']>[0];

/** 把官方 pi-mcp 内存 transport 适配成 @ao/mcp（官方 MCP SDK）Server 的 transport。 */
function adaptTransportForMcpServer(inner: McpTransport): PiSdkTransport {
  const adapter = {
    onmessage: undefined as ((message: never) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    onerror: undefined as ((error: Error) => void) | undefined,
    start: (): Promise<void> => inner.start(),
    send: (message: never, options?: never): Promise<void> => inner.send(message, options),
    close: (): Promise<void> => inner.close(),
  };
  inner.onMessage((message) => adapter.onmessage?.(message as never));
  inner.onClose(() => adapter.onclose?.());
  inner.onError((error) => adapter.onerror?.(error));
  return adapter as unknown as PiSdkTransport;
}

interface TransportPair {
  readonly client: McpTransport;
  readonly server: McpTransport;
}

interface ActiveSession {
  readonly session: AgentSession;
  readonly sessionId: string;
  readonly generation: number;
  readonly openResult: AoPiOpenResult;
  readonly unsubscribeSession: () => void;
  readonly servers: readonly PiMcpServer[];
  readonly pairs: readonly TransportPair[];
}

interface RunState {
  readonly requestId: string;
  readonly generation: number;
  readonly sessionId: string;
  readonly secrets: readonly string[];
  cancelled: boolean;
  settled: boolean;
  text: string;
  error?: { readonly code: string; readonly message: string };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function redactedError(error: unknown, secrets: readonly string[]): string {
  return createSecretRedactor(secrets).redact(errorMessage(error));
}

function assistantFailure(session: AgentSession): string | null {
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const message = session.messages[index];
    if (message === undefined || message.role !== 'assistant') continue;
    const stopReason = (message as { stopReason?: unknown }).stopReason;
    if (stopReason !== 'error') return null;
    const detail = (message as { errorMessage?: unknown }).errorMessage;
    return typeof detail === 'string' && detail.trim() !== ''
      ? detail
      : 'Pi 模型调用失败';
  }
  return null;
}

function hostDirOf(runtimeDbPath: string): string {
  return dirname(runtimeDbPath);
}

function disabledCredentialStore(): PiCredentialStore {
  return {
    read: async () => undefined,
    list: async () => [],
    modify: async () => undefined,
    delete: async () => {
      // no-op：Host 永不持久化凭据
    },
  };
}

function assertModelConfig(model: AoPiModelConfig): void {
  for (const [key, value] of [
    ['provider', model.provider],
    ['modelId', model.modelId],
    ['apiKey', model.apiKey],
  ] as const) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new AoPiHostError('model_config_invalid', `model.${key} 必须是非空字符串`);
    }
  }
  const providerConfig = model.providerConfig;
  if (providerConfig !== undefined) {
    if (providerConfig.models === undefined || providerConfig.models.length === 0) {
      throw new AoPiHostError(
        'model_config_invalid',
        'model.providerConfig.models 必须提供至少一个模型配置，Host 不猜测模型能力',
      );
    }
  }
}

function assertOptions(options: AoPiHostOptions): void {
  for (const [key, value] of [
    ['runtimeDbPath', options.runtimeDbPath],
    ['ddaContractPath', options.ddaContractPath],
    ['skillsDir', options.skillsDir],
  ] as const) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new AoPiHostError('configuration_invalid', `${key} 必须是非空字符串`);
    }
  }
  if (options.runtimeEvents !== undefined) {
    const bus = options.runtimeEvents;
    if (typeof bus.subscribe !== 'function' || typeof bus.publish !== 'function') {
      throw new AoPiHostError('configuration_invalid', 'runtimeEvents 必须是 RuntimeEventBus');
    }
  }
  assertModelConfig(options.model);
}

function assertAllowedPatch(patch: AoPiHostConfigurePatch): void {
  const allowed = new Set<keyof AoPiHostConfigurePatch>([
    'model',
    'cwd',
    'sessionDir',
    'persistSessions',
    'now',
    'idGenerators',
    'traceability',
  ]);
  for (const key of Object.keys(patch)) {
    if (!allowed.has(key as keyof AoPiHostConfigurePatch)) {
      throw new AoPiHostError(
        'configuration_invalid',
        `configure 不支持修改 ${key}；运行库、契约与 skills 目录在创建时固定`,
      );
    }
  }
  if (patch.model !== undefined) assertModelConfig(patch.model);
}

export function createAoPiHost(options: AoPiHostOptions): AoPiHost {
  assertSupportedSdkVersion();
  assertOptions(options);

  let config: AoPiHostOptions = { ...options };
  let generation = 1;
  let closed = false;
  let store: RuntimeStore | null = null;
  let bus: RuntimeEventBus | null = null;
  let ownsBus = false;
  let busUnsubscribe: (() => void) | null = null;
  let active: ActiveSession | null = null;
  let opening: Promise<AoPiOpenResult> | null = null;
  let run: RunState | null = null;
  let seq = 0;
  let requestSeq = 0;
  let listenerErrorCount = 0;
  const listeners = new Set<AoPiHostListener>();
  const secretList: string[] = [config.model.apiKey];

  const projector: PresentationProjector = createPresentationProjector({
    emit: (event) => {
      dispatch(event);
    },
    secrets: secretList,
  });

  function dispatch(input: PresentationEventInput): void {
    if (closed) return;
    const event = { ...input, seq: ++seq } as PresentationEvent;
    const redactor = createSecretRedactor(secretList);
    const safe = redactDeep(event, (text) => redactor.redact(text));
    for (const listener of [...listeners]) {
      try {
        listener(safe);
      } catch {
        listenerErrorCount += 1;
      }
    }
  }

  function requireActive(): ActiveSession {
    if (closed) throw new AoPiHostError('closed', 'Host 已关闭');
    if (active === null) throw new AoPiHostError('not_open', 'Host 尚未 open，禁用会话操作');
    return active;
  }

  function nextRequestId(): string {
    const generator = config.idGenerators;
    return generator === undefined ? `REQ-HOST-${String(++requestSeq)}` : generator.nextRequestId();
  }

  function ensureSharedResources(): RuntimeStore {
    if (store !== null) return store;
    const injected = config.runtimeEvents;
    const eventBus = injected ?? createRuntimeEventBus();
    bus = eventBus;
    ownsBus = injected === undefined;
    busUnsubscribe = eventBus.subscribe((event: RuntimeMutatedEvent) => {
      projector.handleRuntimeEvent(event);
    });
    try {
      store = openRuntimeStore({
        dbPath: config.runtimeDbPath,
        bus: eventBus,
        ...(config.now === undefined ? {} : { now: config.now }),
      });
    } catch (error) {
      busUnsubscribe();
      busUnsubscribe = null;
      if (ownsBus) eventBus.close();
      bus = null;
      ownsBus = false;
      throw new AoPiHostError(
        'runtime_store_invalid',
        `无法打开共享运行库：${errorMessage(error)}`,
        { cause: error },
      );
    }
    return store;
  }

  async function disposeActiveSession(target: ActiveSession, outcome: RunOutcome, error?: {
    readonly code: string;
    readonly message: string;
  }): Promise<void> {
    const currentRun = run;
    if (currentRun !== null && currentRun.sessionId === target.sessionId) {
      currentRun.cancelled = true;
      if (!currentRun.settled) {
        currentRun.settled = true;
        if (error !== undefined) currentRun.error = error;
        projector.settleRun(outcome, error);
      }
      run = null;
    }
    target.unsubscribeSession();
    try {
      await target.session.abort();
    } catch {
      // abort 已结束/已关闭时不阻断清理
    }
    target.session.dispose();
    projector.unbindSession();
    const closers: Array<Promise<unknown>> = [];
    for (const server of target.servers) {
      closers.push(Promise.resolve().then(() => server.close()).catch(() => undefined));
    }
    for (const pair of target.pairs) {
      closers.push(Promise.resolve().then(() => pair.client.close()).catch(() => undefined));
      closers.push(Promise.resolve().then(() => pair.server.close()).catch(() => undefined));
    }
    await Promise.all(closers);
  }

  async function doOpen(gen: number): Promise<AoPiOpenResult> {
    const sharedStore = ensureSharedResources();
    const skills = loadAoSkills(config.skillsDir);
    const cwd = config.cwd ?? process.cwd();
    const hostDir = hostDirOf(config.runtimeDbPath);
    const sessionDir = config.sessionDir ?? join(hostDir, 'ao-pi-sessions');
    const persistSessions = config.persistSessions ?? true;

    const servers: PiMcpServer[] = [];
    const pairs: TransportPair[] = [];
    let session: AgentSession | null = null;
    let unsubscribeSession: (() => void) | null = null;

    const assertGeneration = (): void => {
      if (closed || generation !== gen) {
        throw new AoPiHostError(
          'configuration_changed',
          `Host generation 已切换（期望 ${String(gen)}，当前 ${String(generation)}），旧 open 失效`,
        );
      }
    };

    try {
      const upstream = createUpstreamReadonlyServer({
        env: { DDA_CONTRACT_PATH: config.ddaContractPath },
      });
      servers.push(upstream);
      const runtime = createMcpServer({
        name: AO_RUNTIME_MCP_SERVER_NAME,
        version: AO_RUNTIME_MCP_SERVER_VERSION,
        tools: createRuntimeTools({
          bundleSource: createSyntheticRuntimeBundleSource(),
          getStore: () => sharedStore,
          ...(config.now === undefined ? {} : { now: config.now }),
          ...(config.idGenerators === undefined ? {} : { idGenerators: config.idGenerators }),
          ...(config.traceability === undefined ? {} : { traceability: config.traceability }),
        }),
      });
      servers.push(runtime);

      const upstreamPair = createInMemoryTransportPair();
      const runtimePair = createInMemoryTransportPair();
      pairs.push(upstreamPair, runtimePair);
      await upstream.connect(adaptTransportForMcpServer(upstreamPair.server));
      await runtime.connect(adaptTransportForMcpServer(runtimePair.server));
      assertGeneration();

      const transportByServer = new Map<string, McpTransport>([
        [UPSTREAM_READONLY_MCP_SERVER_NAME, upstreamPair.client],
        [AO_RUNTIME_MCP_SERVER_NAME, runtimePair.client],
      ]);
      const createTransport: McpTransportFactory = (entry) => {
        const transport = transportByServer.get(entry.name);
        if (transport === undefined) {
          throw new AoPiHostError(
            'host_initialization_failed',
            `MCP extension 请求了未注册的 server：${entry.name}`,
          );
        }
        return transport;
      };

      const mcpExtension = createMcpExtension({
        loadConfig: () => ({
          servers: [
            {
              name: UPSTREAM_READONLY_MCP_SERVER_NAME,
              config: { command: 'ao-inmemory', args: [], exposure: 'direct' },
              source: 'ao-host',
              scope: 'extension',
            },
            {
              name: AO_RUNTIME_MCP_SERVER_NAME,
              config: { command: 'ao-inmemory', args: [], exposure: 'direct' },
              source: 'ao-host',
              scope: 'extension',
            },
          ],
          autoEnableCodemode: false,
          errors: [],
        }),
        createTransport,
        logPath: join(sessionDir, 'mcp.log'),
        startupWaitMs: OPEN_READINESS_TIMEOUT_MS,
      });

      const settings = SettingsManager.inMemory({
        defaultProvider: config.model.provider,
        defaultModel: config.model.modelId,
        defaultTools: [...AO_MCP_TOOL_NAMES],
        compaction: { enabled: false },
        retry: { enabled: false },
        enableAnalytics: false,
        defaultProjectTrust: 'never',
      });

      const skillList: readonly Skill[] = skills.skills;
      const loader = new DefaultResourceLoader({
        cwd,
        agentDir: join(hostDir, 'ao-pi-agent'),
        settingsManager: settings,
        noExtensions: true,
        noSkills: true,
        noPromptTemplates: true,
        noThemes: true,
        noContextFiles: true,
        extensionFactories: [mcpExtension],
        skillsOverride: () => ({ skills: [...skillList], diagnostics: [] }),
      });
      await loader.reload();
      assertGeneration();

      const modelRuntime = await ModelRuntime.create({
        credentials: disabledCredentialStore(),
        modelsPath: null,
        refreshOnCreate: false,
        allowModelNetwork: false,
      });
      assertGeneration();
      const providerConfig = config.model.providerConfig;
      if (providerConfig !== undefined) {
        const { apiKey: _ignoredApiKey, ...rest } = providerConfig;
        void _ignoredApiKey;
        modelRuntime.registerProvider(config.model.provider, {
          ...rest,
          models: [...(providerConfig.models ?? [])] as ProviderModelConfig[],
        });
      }
      await modelRuntime.setRuntimeApiKey(config.model.provider, config.model.apiKey);
      assertGeneration();
      const model = modelRuntime.getModel(config.model.provider, config.model.modelId);
      if (model === undefined) {
        throw new AoPiHostError(
          'model_unavailable',
          `Pi 模型不可用：${config.model.provider}/${config.model.modelId}；请检查 provider 配置或 models 清单`,
        );
      }

      if (persistSessions) mkdirSync(sessionDir, { recursive: true });
      const sessionManager = persistSessions
        ? SessionManager.create(cwd, sessionDir)
        : SessionManager.inMemory(cwd);

      const created = await createAgentSession({
        cwd,
        modelRuntime,
        model,
        settingsManager: settings,
        sessionManager,
        resourceLoader: loader,
        tools: [...AO_MCP_TOOL_NAMES],
      });
      session = created.session;
      assertGeneration();

      unsubscribeSession = session.subscribe((event: AgentSessionEvent) => {
        projector.handleSessionEvent(event);
      });

      await session.bindExtensions({});
      assertGeneration();

      const deadline = Date.now() + OPEN_READINESS_TIMEOUT_MS;
      for (;;) {
        const callable = new Set(session.getCallableToolNames());
        if (AO_MCP_TOOL_NAMES.every((name) => callable.has(name))) break;
        if (Date.now() >= deadline) {
          const missing = AO_MCP_TOOL_NAMES.filter((name) => !callable.has(name));
          throw new AoPiHostError(
            'open_timeout',
            `等待 15 个 AO MCP 工具可调用超时；缺失：${missing.join(', ')}`,
          );
        }
        assertGeneration();
        await delay(READINESS_POLL_MS);
      }

      const activeNames = [...session.getActiveToolNames()].sort();
      const expected = [...AO_MCP_TOOL_NAMES].sort();
      if (
        activeNames.length !== expected.length ||
        activeNames.some((name, index) => name !== expected[index])
      ) {
        throw new AoPiHostError(
          'host_initialization_failed',
          `会话活动工具必须精确为 15 个 AO MCP 工具；实际：${activeNames.join(', ') || '(空)'}`,
        );
      }
      assertGeneration();

      const openResult: AoPiOpenResult = Object.freeze({
        sessionId: session.sessionId,
        generation: gen,
        skills: skills.names,
        tools: [...AO_MCP_TOOL_NAMES],
      });
      const createdActive: ActiveSession = {
        session,
        sessionId: session.sessionId,
        generation: gen,
        openResult,
        unsubscribeSession,
        servers,
        pairs,
      };
      session = null;
      unsubscribeSession = null;
      active = createdActive;
      projector.bindSession(createdActive.sessionId);
      return openResult;
    } catch (error) {
      if (unsubscribeSession !== null) {
        try {
          unsubscribeSession();
        } catch {
          // ignore
        }
      }
      if (session !== null) {
        try {
          session.dispose();
        } catch {
          // ignore
        }
      }
      await Promise.allSettled([
        ...servers.map((server) => server.close()),
        ...pairs.flatMap((pair) => [pair.client.close(), pair.server.close()]),
      ]);
      if (error instanceof AoPiHostError) throw error;
      throw new AoPiHostError(
        'host_initialization_failed',
        `Host open 失败：${redactedError(error, secretList)}`,
        { cause: error },
      );
    }
  }

  async function open(): Promise<AoPiOpenResult> {
    if (closed) throw new AoPiHostError('closed', 'Host 已关闭');
    if (active !== null) return active.openResult;
    if (opening !== null) return opening;
    const gen = generation;
    const attempt = doOpen(gen);
    opening = attempt;
    try {
      return await attempt;
    } finally {
      if (opening === attempt) opening = null;
    }
  }

  function settleRunOnce(outcome: RunOutcome, error?: {
    readonly code: string;
    readonly message: string;
  }): void {
    const current = run;
    if (current === null || current.settled) return;
    current.settled = true;
    run = null;
    projector.settleRun(outcome, error);
  }

  return {
    get status(): AoPiHostStatus {
      return Object.freeze({
        generation,
        active: active !== null,
        busy: run !== null,
        sessionId: active?.sessionId ?? null,
        listenerErrorCount,
      });
    },

    subscribe(listener: AoPiHostListener): () => void {
      if (typeof listener !== 'function') {
        throw new AoPiHostError('configuration_invalid', 'subscribe 需要函数 listener');
      }
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    unsubscribe(listener: AoPiHostListener): void {
      listeners.delete(listener);
    },

    open,

    async prompt(text: string, promptOptions: AoPiPromptOptions = {}): Promise<AoPiPromptResult> {
      const current = requireActive();
      if (typeof text !== 'string' || text.trim() === '') {
        throw new AoPiHostError('configuration_invalid', 'prompt 文本必须是非空字符串');
      }
      if (run !== null) {
        throw new AoPiHostError('session_busy', '会话忙：单活动会话同一时刻只允许一个 run');
      }
      const requestId = promptOptions.requestId ?? nextRequestId();
      const runSecrets = [...secretList];
      const currentRun: RunState = {
        requestId,
        generation,
        sessionId: current.sessionId,
        secrets: runSecrets,
        cancelled: false,
        settled: false,
        text,
      };
      run = currentRun;
      projector.startRun({ sessionId: current.sessionId, requestId });
      try {
        await current.session.prompt(text);
      } catch (error) {
        if (!currentRun.settled) {
          const code =
            generation !== currentRun.generation
              ? 'configuration_changed'
              : currentRun.cancelled
                ? 'cancelled'
                : 'run_failed';
          const message = redactedError(error, runSecrets);
          currentRun.error = { code, message };
          settleRunOnce(
            currentRun.cancelled ? 'cancelled' : 'failed',
            currentRun.cancelled ? undefined : { code, message },
          );
        }
      }
      if (!currentRun.settled) {
        const modelError = assistantFailure(current.session);
        if (modelError !== null && !currentRun.cancelled && generation === currentRun.generation) {
          const message = createSecretRedactor(runSecrets).redact(modelError);
          currentRun.error = { code: 'run_failed', message };
          settleRunOnce('failed', currentRun.error);
        } else if (generation !== currentRun.generation) {
          const message = `Host generation 已切换（期望 ${String(currentRun.generation)}，当前 ${String(generation)}）`;
          currentRun.error = { code: 'configuration_changed', message };
          settleRunOnce('failed', { code: 'configuration_changed', message });
        } else if (currentRun.cancelled) {
          settleRunOnce('cancelled');
        } else {
          settleRunOnce('completed');
        }
      }
      const outcome: RunOutcome =
        currentRun.error !== undefined
          ? 'failed'
          : currentRun.cancelled
            ? 'cancelled'
            : 'completed';
      const rawFinalText =
        outcome === 'completed'
          ? (current.session.getLastAssistantText() ?? currentRun.text)
          : currentRun.text;
      const finalText = createSecretRedactor(runSecrets).redact(rawFinalText);
      return {
        requestId: createSecretRedactor(runSecrets).redact(requestId),
        outcome,
        text: finalText,
        ...(currentRun.error === undefined ? {} : { error: currentRun.error }),
      };
    },

    async executeTool(input: AoPiExecuteToolInput): Promise<AoPiExecuteToolResult> {
      const current = requireActive();
      if (!(input.server === UPSTREAM_READONLY_MCP_SERVER_NAME || input.server === AO_RUNTIME_MCP_SERVER_NAME)) {
        throw new AoPiHostError(
          'invalid_server',
          `只允许 AO 两个 MCP Server：${UPSTREAM_READONLY_MCP_SERVER_NAME} / ${AO_RUNTIME_MCP_SERVER_NAME}`,
        );
      }
      if (!isAllowedAoMcpTool(input.server, input.tool)) {
        throw new AoPiHostError(
          'tool_not_allowed',
          `工具不在 15 个 AO MCP 工具白名单内：${input.server}/${input.tool}`,
        );
      }
      if (typeof input.args !== 'object' || input.args === null || Array.isArray(input.args)) {
        throw new AoPiHostError('configuration_invalid', 'executeTool.args 必须是 JSON 对象');
      }
      const hasAssistantTurn = current.session.messages.some((message) => message.role === 'assistant');
      if (!hasAssistantTurn) {
        throw new AoPiHostError(
          'tool_context_unavailable',
          'Pi 1.9.1 的嵌套工具管线要求会话已有 assistant 消息；禁止伪造对话，须先通过 prompt 产生卡片或决策上下文',
        );
      }
      const requestId = input.requestId ?? nextRequestId();
      const toolSecrets = [...secretList];
      const redact = (text: string): string =>
        createSecretRedactor(toolSecrets).redact(text);
      const callerId = `host-${requestId}`;
      const context = current.session.extensionRunner.createToolContext(callerId, undefined);
      let outcome: Awaited<ReturnType<typeof context.executeTool>>;
      try {
        outcome = await context.executeTool(
          mcpToolName(input.server, input.tool),
          input.args as Record<string, unknown>,
        );
      } catch (error) {
        // B7 防御纵深：SDK/MCP 边界的异常文本可能携带密钥，统一脱敏后再抛出；
        // 保持失败显式（不静默吞错、不伪造成功回执），也不把原始异常挂到 `cause` 上避免二次外泄。
        throw new Error(redactedError(error, toolSecrets));
      }
      const parsed = parseToolResult(outcome.result, outcome.isError);
      return redactDeep(
        {
          callId: outcome.toolCall.id,
          requestId,
          ok: parsed.ok,
          ...(outcome.durationMs === undefined ? {} : { durationMs: outcome.durationMs }),
          result: parsed.envelope
            ? {
                ok: parsed.ok,
                data: parsed.data,
                error: parsed.error,
                traceability: parsed.traceability,
              }
            : parsed.data,
          ...(parsed.traceability === null ? {} : { traceability: parsed.traceability }),
        },
        redact,
      );
    },

    async stop(sessionId?: string): Promise<void> {
      if (closed) throw new AoPiHostError('closed', 'Host 已关闭');
      const current = active;
      if (current === null) return;
      if (sessionId !== undefined && sessionId !== current.sessionId) {
        throw new AoPiHostError(
          'session_not_found',
          `stop 的目标会话不存在：${sessionId}（当前 ${current.sessionId}）`,
        );
      }
      const currentRun = run;
      if (currentRun !== null) currentRun.cancelled = true;
      await current.session.abort();
      if (currentRun !== null && !currentRun.settled) {
        settleRunOnce('cancelled');
      }
    },

    async close(sessionId?: string): Promise<void> {
      if (closed) return;
      if (sessionId !== undefined && active !== null && sessionId !== active.sessionId) return;
      generation += 1;
      const current = active;
      if (run !== null) {
        run.cancelled = true;
        run.error = { code: 'closed', message: 'Host 已关闭' };
        settleRunOnce('failed', { code: 'closed', message: 'Host 已关闭' });
      }
      closed = true;
      if (current !== null) {
        active = null;
        await disposeActiveSession(current, 'failed', { code: 'closed', message: 'Host 已关闭' });
      }
      if (opening !== null) {
        try {
          await opening;
        } catch {
          // 旧 open 已被 generation 检查判失效
        }
      }
      if (busUnsubscribe !== null) {
        busUnsubscribe();
        busUnsubscribe = null;
      }
      const currentStore = store;
      store = null;
      currentStore?.close();
      const currentBus = bus;
      const shouldCloseBus = ownsBus;
      bus = null;
      ownsBus = false;
      if (shouldCloseBus) currentBus?.close();
      listeners.clear();
    },

    async configure(patch: AoPiHostConfigurePatch): Promise<AoPiOpenResult> {
      if (closed) throw new AoPiHostError('closed', 'Host 已关闭');
      assertAllowedPatch(patch);
      generation += 1;
      if (run !== null) {
        run.cancelled = true;
        run.error = {
          code: 'configuration_changed',
          message: '配置切换中断了当前 run',
        };
        settleRunOnce('failed', {
          code: 'configuration_changed',
          message: '配置切换中断了当前 run',
        });
      }
      const current = active;
      if (current !== null) {
        active = null;
        await disposeActiveSession(current, 'failed', {
          code: 'configuration_changed',
          message: '配置切换关闭了旧会话',
        });
      }
      opening = null;
      config = {
        ...config,
        ...patch,
        model: patch.model ?? config.model,
      };
      secretList.splice(0, secretList.length, config.model.apiKey);
      return open();
    },
  };
}