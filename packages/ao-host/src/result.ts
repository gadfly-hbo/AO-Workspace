/**
 * 工具结果解析与 5 类卡片映射（spec §5 / §6）。
 *
 * 必须同时兼容三种形状：
 * 1. Pi converted result：`{ content, details, structuredContent, isError? }`，
 *    `structuredContent` 是原始 `CallToolResult`；
 * 2. 原始 MCP `CallToolResult`：`content[].text` / `structuredContent` / `isError`；
 * 3. 直接 AO envelope：`{ ok, data, error, traceability }`。
 *
 * Fail-Closed 结果在 MCP 层一律 `isError:true` 且不带 `structuredContent`，
 * 完整失败信封只在 `content[].text`（spec §16.1/R1），因此文本块是主要解析入口。
 * Host 不补造 `recovery_action`、不修改 `@ao/mcp` 的 Schema。
 */
import {
  FAIL_CLOSED_ERROR_CODES,
  isFailClosedCode,
} from '@ao/core';
import type { FailClosedCode, Traceability } from '@ao/core';
import {
  AO_RUNTIME_MCP_SERVER_NAME,
  RUNTIME_TOOL_NAMES,
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_TOOL_NAMES,
} from '@ao/mcp';
import type { CardType } from './events.js';

/** AO 侧两个 MCP Server（名称来自 @ao/mcp，不在 Host 复制字面量）。 */
export const AO_MCP_SERVERS = Object.freeze([
  {
    name: UPSTREAM_READONLY_MCP_SERVER_NAME,
    namespace: namespaceOf(UPSTREAM_READONLY_MCP_SERVER_NAME),
    tools: UPSTREAM_TOOL_NAMES,
  },
  {
    name: AO_RUNTIME_MCP_SERVER_NAME,
    namespace: namespaceOf(AO_RUNTIME_MCP_SERVER_NAME),
    tools: RUNTIME_TOOL_NAMES,
  },
] as const);

export type AoMcpServerName =
  | typeof UPSTREAM_READONLY_MCP_SERVER_NAME
  | typeof AO_RUNTIME_MCP_SERVER_NAME;

/** 与 Pi `mcpNamespace` 一致：server 名的 `-` 变 `_`。 */
export function namespaceOf(serverName: string): string {
  return `mcp__${serverName.replace(/-/g, '_')}`;
}

/** 15 个真实可调用工具名（Pi 会把非字母数字下划线替换为 `_`；两个 AO server 名只含 `-`）。 */
export const AO_MCP_TOOL_NAMES = Object.freeze([
  ...UPSTREAM_TOOL_NAMES.map((tool) => `mcp__${namespaceOf(UPSTREAM_READONLY_MCP_SERVER_NAME).slice(5)}__${tool}`),
  ...RUNTIME_TOOL_NAMES.map((tool) => `mcp__${namespaceOf(AO_RUNTIME_MCP_SERVER_NAME).slice(5)}__${tool}`),
]);

export const AO_MCP_TOOL_NAME_SET: ReadonlySet<string> = new Set(AO_MCP_TOOL_NAMES);

export interface ParsedMcpToolName {
  readonly server: AoMcpServerName;
  readonly tool: string;
}

export function parseMcpToolName(toolName: string): ParsedMcpToolName | null {
  for (const server of AO_MCP_SERVERS) {
    const prefix = `${server.namespace}__`;
    if (!toolName.startsWith(prefix)) continue;
    const tool = toolName.slice(prefix.length);
    if ((server.tools as readonly string[]).includes(tool)) {
      return { server: server.name, tool };
    }
    return null;
  }
  return null;
}

export function mcpToolName(server: AoMcpServerName, tool: string): string {
  const parsed = AO_MCP_SERVERS.find((entry) => entry.name === server);
  if (parsed === undefined || !(parsed.tools as readonly string[]).includes(tool)) {
    return `mcp__${namespaceOf(server).slice(5)}__${tool}`;
  }
  return `${parsed.namespace}__${tool}`;
}

export function isAllowedAoMcpTool(server: string, tool: string): boolean {
  if (!(server === UPSTREAM_READONLY_MCP_SERVER_NAME || server === AO_RUNTIME_MCP_SERVER_NAME)) {
    return false;
  }
  return AO_MCP_TOOL_NAME_SET.has(mcpToolName(server, tool));
}

export interface ParsedToolError {
  readonly code: string;
  readonly message: string;
  readonly recovery_action?: string;
}

export interface ParsedToolResult {
  /** 业务结果是否成功：信封 `ok` 优先，否则取 MCP 协议 `isError` 的反面。 */
  readonly ok: boolean;
  /** 是否为 AO 统一信封（含 traceability）。 */
  readonly envelope: boolean;
  readonly data: unknown;
  readonly error: ParsedToolError | null;
  readonly traceability: Traceability | null;
  /** 7 类 Fail-Closed 之一；模块错误保持 null（不伪造恢复动作）。 */
  readonly failClosedCode: FailClosedCode | null;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function parseJsonText(text: unknown): unknown {
  if (typeof text !== 'string') return undefined;
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

function textBlocksOf(value: unknown): readonly string[] {
  const record = asRecord(value);
  if (record === null || !Array.isArray(record['content'])) return [];
  const texts: string[] = [];
  for (const block of record['content']) {
    const entry = asRecord(block);
    if (entry !== null && entry['type'] === 'text' && typeof entry['text'] === 'string') {
      texts.push(entry['text']);
    }
  }
  return texts;
}

interface EnvelopeShape {
  readonly ok: boolean;
  readonly data: unknown;
  readonly error: ParsedToolError | null;
  readonly traceability: Traceability | null;
}

function isEnvelope(value: unknown): value is JsonRecord & EnvelopeShape {
  const record = asRecord(value);
  if (record === null) return false;
  if (typeof record['ok'] !== 'boolean') return false;
  if (!('data' in record)) return false;
  if (!('error' in record)) return false;
  return 'traceability' in record || record['error'] === null;
}

function readTraceability(value: unknown): Traceability | null {
  const record = asRecord(value);
  if (record === null) return null;
  const keys = [
    'dda_contract_version',
    'dda_snapshot_id',
    'doa_contract_version',
    'ao_rule_version',
    'external_model_version',
    'ao_code_version',
    'executed_at',
  ] as const;
  for (const key of keys) {
    if (typeof record[key] !== 'string' || (record[key] as string).trim() === '') return null;
  }
  return record as unknown as Traceability;
}

function readError(value: unknown): ParsedToolError | null {
  const record = asRecord(value);
  if (record === null) return null;
  const code = record['code'];
  const message = record['message'];
  if (typeof code !== 'string' || code.trim() === '') return null;
  const recovery = record['recovery_action'];
  return {
    code,
    message: typeof message === 'string' ? message : '',
    ...(typeof recovery === 'string' && recovery.trim() !== '' ? { recovery_action: recovery } : {}),
  };
}

function fromEnvelope(value: JsonRecord & EnvelopeShape): ParsedToolResult {
  const code = value.error?.code;
  return {
    ok: value.ok,
    envelope: true,
    data: value.data,
    error: value.error,
    traceability: readTraceability(value.traceability),
    failClosedCode: code !== undefined && isFailClosedCode(code) ? code : null,
  };
}

/** 深度优先查找信封/工具错误：先 structuredContent，再文本块，最后对象本身。 */
function findPayload(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === undefined || value === null) return undefined;
  if (isEnvelope(value)) return value;
  const record = asRecord(value);
  if (record === null) return undefined;
  const structured = record['structuredContent'];
  if (structured !== undefined) {
    const found = findPayload(structured, depth + 1);
    if (found !== undefined) return found;
  }
  for (const text of textBlocksOf(value)) {
    const parsed = parseJsonText(text);
    if (parsed !== undefined) {
      const found = findPayload(parsed, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function firstDecoded(value: unknown): unknown {
  const record = asRecord(value);
  if (record !== null && record['structuredContent'] !== undefined) {
    const structured = asRecord(record['structuredContent']);
    if (structured !== null && isEnvelope(structured)) return structured;
    for (const text of textBlocksOf(record['structuredContent'])) {
      const parsed = parseJsonText(text);
      if (parsed !== undefined) return parsed;
    }
    return record['structuredContent'];
  }
  for (const text of textBlocksOf(value)) {
    const parsed = parseJsonText(text);
    if (parsed !== undefined) return parsed;
  }
  return value;
}

/**
 * 解析 Pi tool 事件结果（`tool_execution_end.result`）或 `ctx.executeTool` 的 `result`。
 * `isError` 参数是协议级错误标志，用于在无信封时决定 `ok`。
 */
export function parseToolResult(result: unknown, isError = false): ParsedToolResult {
  const payload = findPayload(result);
  if (payload !== undefined && isEnvelope(payload)) {
    return fromEnvelope(payload);
  }
  const decoded = firstDecoded(result);
  const decodedRecord = asRecord(decoded);
  const error = decodedRecord === null ? null : readError(decodedRecord['error']);
  return {
    ok: !isError && error === null,
    envelope: false,
    data: decoded,
    error,
    traceability: null,
    failClosedCode: error !== null && isFailClosedCode(error.code) ? error.code : null,
  };
}

export interface CardRender {
  readonly cardType: CardType;
  readonly payload: unknown;
  readonly requiresHumanAction: boolean;
}

export interface CardRenderInput {
  readonly server: AoMcpServerName;
  readonly tool: string;
  readonly args: unknown;
  readonly parsed: ParsedToolResult;
}

function countSuggestions(data: unknown): number {
  const record = asRecord(data);
  if (record === null || !Array.isArray(record['transfer_suggestions'])) return 0;
  return record['transfer_suggestions'].length;
}

/**
 * 卡片映射（且仅 5 类）。返回 null 表示不渲染卡片（普通查询/写操作）。
 * Q4 卡片保留错误、输入与最低理由长度；E0 卡片保留错误与输入；
 * TransferAudit 在 `INSUFFICIENT_UV_SAMPLE` 时提示样本不足但不需要人工动作。
 */
export function toCardRender(input: CardRenderInput): CardRender | null {
  const { tool, args, parsed } = input;
  const code = parsed.error?.code;

  if (code === 'E0_NOT_APPROVED') {
    return {
      cardType: 'E0ApprovalCard',
      payload: { error: parsed.error, data: parsed.data, input: args },
      requiresHumanAction: true,
    };
  }

  if (code === 'Q4_INTERCEPT_REQUIRED') {
    const data = asRecord(parsed.data);
    const minimum = data?.['min_reason_chars'];
    return {
      cardType: 'Q4InterceptCard',
      payload: {
        error: parsed.error,
        input: args,
        minimum_reason_length: typeof minimum === 'number' ? minimum : null,
      },
      requiresHumanAction: true,
    };
  }

  if (tool === 'ao_draft_and_approve_e0' && parsed.ok) {
    const action = asRecord(args)?.['action'];
    if (action === 'save_draft') {
      return {
        cardType: 'E0ApprovalCard',
        payload: { data: parsed.data, input: args },
        requiresHumanAction: true,
      };
    }
    return null;
  }

  if (tool === 'ao_optimize_assortment' && parsed.ok) {
    return {
      cardType: 'AssortmentHealthCard',
      payload: parsed.data,
      requiresHumanAction: true,
    };
  }

  if (tool === 'ao_issue_content_workorder' && parsed.ok) {
    return {
      cardType: 'WorkOrderCard',
      payload: parsed.data,
      requiresHumanAction: false,
    };
  }

  if (tool === 'ao_audit_channel_transfer_and_eval') {
    if (code === 'INSUFFICIENT_UV_SAMPLE') {
      return {
        cardType: 'TransferAuditCard',
        payload: { error: parsed.error, data: parsed.data },
        requiresHumanAction: false,
      };
    }
    if (parsed.ok) {
      return {
        cardType: 'TransferAuditCard',
        payload: parsed.data,
        requiresHumanAction: countSuggestions(parsed.data) > 0,
      };
    }
  }

  return null;
}

export { FAIL_CLOSED_ERROR_CODES };