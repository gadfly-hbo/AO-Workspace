/**
 * `ao` CLI：`node:util.parseArgs` 解析 → 15 子命令分发 → 打印 → 退出码（spec §7 / §16.3）。
 *
 * 单一真源：每个子命令调用与对应 MCP 工具**同一个 handler**
 * （上游 `createUpstreamTools`、运行态 `createRuntimeTools`），
 * `--json` 时 stdout 打印 `JSON.stringify(result.output)`——与 MCP
 * `CallToolResult.content[0].text` 字节级相等（由构造保证，等价性测试钉住）。
 *
 * 输出与退出码：
 * - `--json`：成功与失败都把 `JSON.stringify(output)` 打到 stdout（stderr 不输出），
 *   成功退出 0 / Fail-Closed 与工具错误退出 1；
 * - 非 `--json`：成功打印运营白话摘要；失败把错误码与说明打到 stderr；
 * - 参数错误（未知命令 / 未知旗标 / 缺必填 / 非法取值）退出 2，不触达 handler。
 *
 * 公开声明面只使用结构化类型，不泄漏 `node:` / `NodeJS.` / `Buffer`（spec §9.9）；
 * `env` 一律经注入，CLI 自身只读 `io.env`（不读 `process.env`、无硬编码路径）。
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { RUNTIME_DB_PATH_ENV, openRecallStore } from '@ao/core';
import type { M7ExternalPortraitProvider, RecallStore, RuntimeStore } from '@ao/core';
import {
  TOOL_INTERNAL_ERROR_CODE,
  UpstreamReadonlyError,
  createRuntimeTools,
  createSyntheticRuntimeBundleSource,
  createUpstreamReadonlyProviderFromEnv,
  createUpstreamTools,
  openSharedRuntimeStore,
} from '@ao/mcp';
import type {
  RecallBundleSource,
  RuntimeBundleSource,
  RuntimeIdGenerators,
  RuntimeToolContext,
  RuntimeTraceabilityOptions,
  ToolDefinition,
  ToolInvocationResult,
} from '@ao/mcp';
import { ALL_CLI_COMMANDS, findCliCommand } from './commands.js';
import type { CliCommandSpec, CliFlagSpec } from './commands.js';

/** 成功退出码。 */
export const CLI_EXIT_OK = 0;
/** Fail-Closed / 工具错误 / 模块错误退出码。 */
export const CLI_EXIT_TOOL_ERROR = 1;
/** 参数错误（未知命令 / 未知旗标 / 缺必填 / 非法取值）退出码。 */
export const CLI_EXIT_USAGE = 2;

/** 可注入的文本汇（`process.stdout` / 测试捕获器均满足）。 */
export interface CliTextSink {
  write(chunk: string): void;
}

/** 运行态命令的可注入依赖（测试与 CLI 共用；缺省走 @ao/mcp 的默认实现）。 */
export interface CliRuntimeOverrides {
  readonly now?: () => Date;
  readonly idGenerators?: RuntimeIdGenerators;
  readonly traceability?: RuntimeTraceabilityOptions;
  readonly externalModel?: M7ExternalPortraitProvider;
  readonly bundleSource?: RuntimeBundleSource;
  readonly recallBundleSource?: RecallBundleSource;
}

/** CLI 运行环境：全部经注入，不直接读 `process`。 */
export interface CliIo {
  readonly stdout: CliTextSink;
  readonly stderr: CliTextSink;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runtime?: CliRuntimeOverrides;
}

interface ParsedCommandLine {
  readonly json: boolean;
  readonly args: Readonly<Record<string, unknown>>;
}

type ParseOutcome = ParsedCommandLine | { readonly error: string };

type Conversion = { readonly value: unknown } | { readonly error: string };

function availableCommands(): string {
  return ALL_CLI_COMMANDS.map((spec) => `${spec.group} ${spec.command}`).join('、');
}

function flagForArg(spec: CliCommandSpec, arg: string): string {
  const flag = spec.flags.find((item) => item.arg === arg);
  return flag === undefined ? arg : flag.flag;
}

/** 单旗标取值转换：数字 / 布尔 / 逗号列表 / JSON 文件（文件路径由参数注入，不硬编码）。 */
function convertFlag(flag: CliFlagSpec, raw: string | boolean): Conversion {
  switch (flag.kind) {
    case 'boolean':
      // parseArgs 的布尔旗标出现即 true（本 CLI 不提供 `--flag=false` 写法）。
      return { value: true };
    case 'string':
      return { value: raw };
    case 'number': {
      const numeric = typeof raw === 'string' ? Number(raw) : Number.NaN;
      if (typeof raw !== 'string' || raw.trim() === '' || !Number.isFinite(numeric)) {
        return { error: `${flag.flag} 需要数字；实际收到 ${JSON.stringify(raw)}` };
      }
      return { value: numeric };
    }
    case 'list': {
      const items =
        typeof raw === 'string'
          ? raw
              .split(',')
              .map((item) => item.trim())
              .filter((item) => item.length > 0)
          : [];
      if (items.length === 0) {
        return { error: `${flag.flag} 需要逗号分隔的非空列表` };
      }
      return { value: items };
    }
    case 'json-file': {
      if (typeof raw !== 'string' || raw.trim() === '') {
        return { error: `${flag.flag} 需要 JSON 文件路径` };
      }
      try {
        return { value: JSON.parse(readFileSync(raw, 'utf8')) };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { error: `${flag.flag} 无法读取或不是合法 JSON：${raw}（${reason}）` };
      }
    }
  }
}

/** 解析 `<command> 之后的旗标` → inputSchema 参数；未知旗标 / 缺必填即参数错误。 */
function parseCommandLine(spec: CliCommandSpec, rest: readonly string[]): ParseOutcome {
  const options: Record<string, { readonly type: 'string' | 'boolean' }> = {
    json: { type: 'boolean' },
  };
  for (const flag of spec.flags) {
    options[flag.flag.slice(2)] = { type: flag.kind === 'boolean' ? 'boolean' : 'string' };
  }
  let values: Readonly<Record<string, string | boolean | undefined>>;
  try {
    const parsed = parseArgs({ args: [...rest], options, strict: true, allowPositionals: false });
    values = parsed.values;
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  const args: Record<string, unknown> = {};
  for (const flag of spec.flags) {
    const raw = values[flag.flag.slice(2)];
    if (raw === undefined) continue;
    const converted = convertFlag(flag, raw);
    if ('error' in converted) return { error: converted.error };
    args[flag.arg] = converted.value;
  }

  const missing = spec.requiredArgs.filter((arg) => !Object.hasOwn(args, arg));
  if (missing.length > 0) {
    return { error: `缺少必填参数：${missing.map((arg) => flagForArg(spec, arg)).join('、')}` };
  }
  return { json: values['json'] === true, args };
}

function findTool(tools: readonly ToolDefinition[], name: string): ToolDefinition {
  const tool = tools.find((item) => item.name === name);
  if (tool === undefined) {
    throw new Error(`内部错误：@ao/mcp 工具集缺少 ${name}`);
  }
  return tool;
}

/**
 * 调用与 MCP Server 相同的 handler。
 * 运行态命令按需惰性打开**唯一**共享运行态库（`AO_RUNTIME_DB_PATH`），
 * 命令结束即关闭（一次性进程语义）；缺库路径由内核 Fail-Closed，绝不回落默认路径。
 */
async function invokeTool(
  spec: CliCommandSpec,
  args: Readonly<Record<string, unknown>>,
  io: CliIo,
): Promise<ToolInvocationResult> {
  if (spec.server === 'upstream') {
    const provider = createUpstreamReadonlyProviderFromEnv(io.env);
    return await findTool(
      createUpstreamTools(provider, { includeRecall: true, env: io.env }),
      spec.tool,
    ).handler(args);
  }

  const overrides = io.runtime ?? {};
  // 惰性打开唯一共享库；一次性进程语义：命令结束即关闭（含失败路径）。
  const storeHolder: { current: RuntimeStore | null } = { current: null };
  const recallStoreHolder: { current: RecallStore | null } = { current: null };
  try {
    const context: RuntimeToolContext = {
      bundleSource: overrides.bundleSource ?? createSyntheticRuntimeBundleSource(),
      getStore: () => {
        storeHolder.current ??= openSharedRuntimeStore(io.env);
        return storeHolder.current;
      },
      ...(overrides.traceability === undefined ? {} : { traceability: overrides.traceability }),
      ...(overrides.now === undefined ? {} : { now: overrides.now }),
      ...(overrides.externalModel === undefined ? {} : { externalModel: overrides.externalModel }),
      ...(overrides.idGenerators === undefined ? {} : { idGenerators: overrides.idGenerators }),
    };
    const tools = createRuntimeTools(context, {
      includeRecall: true,
      getRecallStore: () => {
        recallStoreHolder.current ??= openRecallStore(io.env[RUNTIME_DB_PATH_ENV]);
        return recallStoreHolder.current;
      },
      ...(overrides.recallBundleSource === undefined
        ? {}
        : { recallBundleSource: overrides.recallBundleSource }),
      env: io.env,
    });
    return await findTool(tools, spec.tool).handler(args);
  } finally {
    storeHolder.current?.close();
    recallStoreHolder.current?.close();
  }
}

/** 装配期异常（如契约文件不可读）与未预期异常收敛为工具错误，绝不静默吞掉。 */
function errorResultOf(error: unknown): ToolInvocationResult {
  if (error instanceof UpstreamReadonlyError) {
    return { ok: false, output: { error: { code: error.code, message: error.message } } };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, output: { error: { code: TOOL_INTERNAL_ERROR_CODE, message } } };
}

/** 从结果对象提取 `{code, message}`（上游错误对象与运行态失败信封同形）。 */
function errorFieldsOf(output: unknown): { readonly code: string; readonly message: string } {
  if (typeof output === 'object' && output !== null) {
    const error = (output as Record<string, unknown>)['error'];
    if (typeof error === 'object' && error !== null) {
      const record = error as Record<string, unknown>;
      const code = typeof record['code'] === 'string' ? record['code'] : 'UNKNOWN_ERROR';
      const message = typeof record['message'] === 'string' ? record['message'] : '';
      return { code, message };
    }
  }
  return { code: 'UNKNOWN_ERROR', message: '未提供结构化错误信息' };
}

function report(
  spec: CliCommandSpec,
  result: ToolInvocationResult,
  json: boolean,
  io: CliIo,
): number {
  if (json) {
    io.stdout.write(`${JSON.stringify(result.output)}\n`);
  } else if (result.ok) {
    io.stdout.write(`${spec.summary}\n`);
  } else {
    const { code, message } = errorFieldsOf(result.output);
    io.stderr.write(`操作未完成：${code}（${message}）\n`);
  }
  return result.ok ? CLI_EXIT_OK : CLI_EXIT_TOOL_ERROR;
}

/**
 * CLI 入口：`ao <group> <command> [--flags] [--json]`。
 * 返回退出码（0 成功 / 1 工具错误 / 2 参数错误）；bin 入口据此设置 `process.exitCode`。
 */
export async function runCli(argv: readonly string[], io: CliIo): Promise<number> {
  const group = argv[0];
  const command = argv[1];
  if (
    group === undefined ||
    command === undefined ||
    group.startsWith('-') ||
    command.startsWith('-')
  ) {
    io.stderr.write(`参数错误：需要 <group> <command> 子命令。可用命令：${availableCommands()}\n`);
    return CLI_EXIT_USAGE;
  }

  const spec = findCliCommand(group, command);
  if (spec === undefined) {
    io.stderr.write(
      `参数错误：未知命令：ao ${group} ${command}。可用命令：${availableCommands()}\n`,
    );
    return CLI_EXIT_USAGE;
  }

  const parsed = parseCommandLine(spec, argv.slice(2));
  if ('error' in parsed) {
    io.stderr.write(`参数错误：${parsed.error}\n`);
    return CLI_EXIT_USAGE;
  }

  let result: ToolInvocationResult;
  try {
    result = await invokeTool(spec, parsed.args, io);
  } catch (error) {
    result = errorResultOf(error);
  }
  return report(spec, result, parsed.json, io);
}