/**
 * 共享低层 MCP Server 装配（分段 A3；分段 B 的运行态 Server 复用本模块）。
 *
 * 设计要点（spec §3 / §4 / §16.2）：
 * - 采用官方低层 `Server`（`@deprecated` 但唯一免 zod 的纯 JSON Schema 路径，D1）；
 * - `tools/list` 原样服务注入的 `inputSchema` / `outputSchema`（单一真源，零转录）；
 * - `tools/call` 单一处理器：成功（`ok:true`）时 `structuredContent` = handler 的结构化载荷、
 *   `content[0].text` = `JSON.stringify(output)`（CLI `--json` 与 MCP 因此由构造保证同构）；
 * - 失败（`ok:false` 或 handler 抛出）一律 `isError:true` 且**不携带 `structuredContent`**
 *   （spec §16.1/R1：SDK 1.32.2 会对任何携带 `structuredContent` 的结果复验 outputSchema，
 *   不判 `isError`，故错误载荷只经 `content[0].text` 传达）；
 * - `UpstreamReadonlyError` 按其 `code` 返回结构化错误，其它异常兜底为
 *   `TOOL_INTERNAL_ERROR`，绝不静默吞掉。
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import type { JsonSchema } from './schemas/upstream.js';
import { UpstreamReadonlyError } from './upstream/security.js';

/**
 * handler 结果（spec §16.2 统一契约，上游 7 工具与运行态 8 工具共用）。
 *
 * - `output`：逻辑结果对象，序列化进 `content[0].text`，并原样作为 CLI `--json` 的载荷；
 * - `structuredContent`：MCP 结构化载荷（仅成功），必须符合该工具声明的 `outputSchema`；
 *   上游工具与 `output` 相同，运行态工具为信封的 `data`（§16.2 Option Y′）。
 */
export type ToolInvocationResult =
  | { readonly ok: true; readonly output: unknown; readonly structuredContent: unknown }
  | { readonly ok: false; readonly output: unknown };

export type ToolHandler = (
  args: Readonly<Record<string, unknown>>,
) => ToolInvocationResult | Promise<ToolInvocationResult>;

/** 与工具集无关的工具定义：Schema 直接指向单一真源对象。 */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly outputSchema?: JsonSchema;
  readonly handler: ToolHandler;
}

export interface McpServerOptions {
  readonly name: string;
  readonly version: string;
  readonly instructions?: string;
  readonly tools: readonly ToolDefinition[];
  /** 不进入 tools/list，但直接调用时返回受控拒绝的隐藏工具（用于日常只读越界拒绝）。 */
  readonly hiddenTools?: readonly ToolDefinition[];
}

/** 结构化错误的机器可读载荷（上游错误码或本层兜底码）。 */
export interface ToolErrorPayload {
  readonly error: { readonly code: string; readonly message: string };
}

/** handler 抛出非 `UpstreamReadonlyError` 时的兜底错误码。 */
export const TOOL_INTERNAL_ERROR_CODE = 'TOOL_INTERNAL_ERROR';

function toErrorPayload(error: unknown): ToolErrorPayload {
  if (error instanceof UpstreamReadonlyError) {
    return { error: { code: error.code, message: error.message } };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { error: { code: TOOL_INTERNAL_ERROR_CODE, message } };
}

/**
 * 失败结果：`isError:true` 且**不携带 `structuredContent`**（spec §16.1/R1）。
 * 属性整体省略（不是置 `undefined`），确保错误结果在任何序列化下都无该键。
 * `output` 原样序列化（上游为 `{error:{code,message}}`，运行态为完整失败信封）。
 */
function toErrorResult(output: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: toResultText(output) }],
    isError: true,
  };
}

/**
 * 结果对象的 JSON 文本。MCP 要求 `structuredContent` 为 JSON 对象，可序列化性由各
 * handler / Provider 保证（它们只产出冻结的普通对象），故此处的断言不改变运行语义。
 */
function toResultText(value: unknown): string {
  return JSON.stringify(value) as string;
}

/**
 * `JsonSchema` 是只读结构超集，SDK 的 zod 推断类型更窄（可变数组 / 字面量 type）。
 * Schema 必须逐字原样服务，故只在此边界做一次显式断言，不做复制或改写。
 */
function toWireTool(tool: ToolDefinition): Tool {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(tool.outputSchema === undefined ? {} : { outputSchema: tool.outputSchema }),
  } as unknown as Tool;
}

export function createMcpServer(options: McpServerOptions): Server {
  const server = new Server(
    { name: options.name, version: options.version },
    {
      capabilities: { tools: {} },
      ...(options.instructions === undefined ? {} : { instructions: options.instructions }),
    },
  );

  const toolsByName = new Map<string, ToolDefinition>(
    [...options.tools, ...(options.hiddenTools ?? [])].map((tool) => [tool.name, tool]),
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: options.tools.map(toWireTool),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name } = request.params;
    const tool = toolsByName.get(name);
    if (tool === undefined) {
      return {
        content: [
          {
            type: 'text',
            text: `未知工具：${name}；本服务仅暴露 tools/list 列出的工具，请先调用 tools/list 确认名称`,
          },
        ],
        isError: true,
      };
    }

    const args = request.params.arguments ?? {};
    let result: ToolInvocationResult;
    try {
      result = await tool.handler(args);
    } catch (error) {
      // 兜底：工具层未就地转换的上游错误与实现异常都收敛为结构化错误，不静默吞掉。
      return toErrorResult(toErrorPayload(error));
    }

    if (!result.ok) {
      // R1：错误结果只经 `content[0].text` 承载，省略 `structuredContent`；
      // output 原样序列化（不在此层假设错误对象的具体形状）。
      return toErrorResult(result.output);
    }

    return {
      content: [{ type: 'text', text: toResultText(result.output) }],
      structuredContent: result.structuredContent as Record<string, unknown>,
      isError: false,
    };
  });

  return server;
}