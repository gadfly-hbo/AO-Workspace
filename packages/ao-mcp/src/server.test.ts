/**
 * 共享低层 Server 装配测试（`src/server.ts`，分段 A3；spec §16.2 统一 handler 契约）。
 *
 * 只用 InMemoryTransport + 官方 Client 做 client↔server 往返（无子进程），
 * 钉住「handler 结果 → CallToolResult」的映射契约：
 * - `tools/list` 原样服务注入的 Schema（单一真源，不做二次转录）；
 * - 成功（`ok:true`）：`structuredContent` = handler 的结构化载荷，`content[0].text` =
 *   `JSON.stringify(output)`（二者可以不同：运行态信封经 output 承载，见 §16.2 Option Y′）；
 * - 失败（handler 返回 `ok:false` 或抛出）：`isError:true`，**不携带 `structuredContent`**
 *   （spec §16.1/R1，规避 SDK 1.32.2 对错误结果复验 outputSchema），
 *   `content[0].text` = `JSON.stringify(output)`；
 * - 未知工具名 → `isError:true` 的文本错误。
 */
import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { deepFreeze } from './schemas/upstream.js';
import type { JsonSchema } from './schemas/upstream.js';
import { TOOL_INTERNAL_ERROR_CODE, createMcpServer } from './server.js';
import { UpstreamReadonlyError } from './upstream/security.js';
import type { ToolDefinition, ToolInvocationResult } from './server.js';

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

type JsonObject = Readonly<Record<string, unknown>>;

function requireTool<T extends { readonly name: string }>(tools: readonly T[], name: string): T {
  const found = tools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`tools/list 未返回工具：${name}`);
  return found;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * `Client.callTool` 的返回类型是可兼容结果联合（含宽松 `toolResult` 变体），
 * 这里按运行期形状取值，避免在断言处散落类型断言。
 */
function structuredOf<T>(result: unknown): T {
  const record = isJsonObject(result) ? result : {};
  const structured = record['structuredContent'];
  if (structured === undefined) {
    throw new Error('期望 CallToolResult 携带 structuredContent');
  }
  return structured as T;
}

function firstText(result: unknown): string {
  const record = isJsonObject(result) ? result : {};
  const content = record['content'];
  const block = Array.isArray(content) ? content[0] : undefined;
  if (!isJsonObject(block) || block['type'] !== 'text' || typeof block['text'] !== 'string') {
    throw new Error('期望 content[0] 为文本块');
  }
  return block['text'];
}

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-mcp-assembly-test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

// ---------------------------------------------------------------------------
// 极简假工具夹具（与上游/运行态工具集无关，验证装配层本身）
// ---------------------------------------------------------------------------

const ECHO_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string' } },
  additionalProperties: false,
});

const ECHO_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['echoed'],
  properties: {
    echoed: { type: 'string' },
    length: { type: 'integer' },
  },
});

const STATUS_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {
    mode: {
      type: 'string',
      enum: ['ok', 'return-error', 'throw-upstream', 'throw-internal', 'throw-non-error'],
    },
  },
  additionalProperties: false,
});

const ENVELOPE_INPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  properties: {},
  additionalProperties: false,
});

/** 模拟分段 B 运行态：`structuredContent` 只放成功 data，信封整体走 `output`。 */
const ENVELOPE_OUTPUT_SCHEMA: JsonSchema = deepFreeze({
  type: 'object',
  required: ['data'],
  properties: {
    data: {
      type: 'object',
      required: ['value'],
      properties: { value: { type: 'string' } },
    },
  },
});

function createFakeTools(
  received: JsonObject[],
): readonly ToolDefinition[] {
  const tools: readonly ToolDefinition[] = [
    {
      name: 'echo_tool',
      description: '回显 message（成功路径）',
      inputSchema: ECHO_INPUT_SCHEMA,
      outputSchema: ECHO_OUTPUT_SCHEMA,
      handler: (args): ToolInvocationResult => {
        received.push({ ...args });
        const message = typeof args['message'] === 'string' ? args['message'] : '';
        const output = { echoed: message, length: message.length };
        return { ok: true, output, structuredContent: output };
      },
    },
    {
      name: 'status_tool',
      description: '按 mode 返回成功 / 失败 / 抛错（无 outputSchema）',
      inputSchema: STATUS_INPUT_SCHEMA,
      handler: (args): ToolInvocationResult => {
        received.push({ ...args });
        const mode = args['mode'];
        if (mode === 'return-error') {
          return {
            ok: false,
            output: { error: { code: 'UPSTREAM_WRITE_DENIED', message: '拒绝写请求' } },
          };
        }
        if (mode === 'throw-upstream') {
          throw new UpstreamReadonlyError('UPSTREAM_ENTITY_NOT_FOUND', '合成上游无此实体');
        }
        if (mode === 'throw-internal') {
          throw new Error('合成内部错误');
        }
        if (mode === 'throw-non-error') {
          throw '合成非 Error 抛出';
        }
        return { ok: true, output: { mode: 'ok' }, structuredContent: { mode: 'ok' } };
      },
    },
    {
      name: 'envelope_tool',
      description: '成功时 output 为信封、structuredContent 仅 data（分段 B 复用口径）',
      inputSchema: ENVELOPE_INPUT_SCHEMA,
      outputSchema: ENVELOPE_OUTPUT_SCHEMA,
      handler: (args): ToolInvocationResult => {
        received.push({ ...args });
        return {
          ok: true,
          output: {
            ok: true,
            data: { value: '合成值' },
            error: null,
            traceability: { run_id: 'RUN-SYN-1' },
          },
          structuredContent: { data: { value: '合成值' } },
        };
      },
    },
  ];
  return deepFreeze(tools);
}

function createFakeServer(
  received: JsonObject[],
  extra: { readonly instructions?: string } = {},
): Server {
  return createMcpServer({
    name: 'ao-fake-mcp',
    version: '9.9.9',
    ...(extra.instructions === undefined ? {} : { instructions: extra.instructions }),
    tools: createFakeTools(received),
  });
}

// ---------------------------------------------------------------------------
// tools/list
// ---------------------------------------------------------------------------

describe('createMcpServer：tools/list 原样服务注入的 Schema', () => {
  it('返回全部工具，inputSchema / outputSchema 与注入对象逐值一致，无 outputSchema 时不补空壳', async () => {
    const client = await connect(createFakeServer([]));
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual([
      'echo_tool',
      'status_tool',
      'envelope_tool',
    ]);

    const echo = requireTool(tools, 'echo_tool');
    expect(echo.description).toBe('回显 message（成功路径）');
    expect(echo.inputSchema).toEqual(ECHO_INPUT_SCHEMA);
    expect(echo.outputSchema).toEqual(ECHO_OUTPUT_SCHEMA);

    const status = requireTool(tools, 'status_tool');
    expect(status.inputSchema).toEqual(STATUS_INPUT_SCHEMA);
    expect(status.outputSchema).toBeUndefined();

    const envelope = requireTool(tools, 'envelope_tool');
    expect(envelope.outputSchema).toEqual(ENVELOPE_OUTPUT_SCHEMA);
  });

  it('server 元数据（name / version / instructions）经 initialize 透出', async () => {
    const client = await connect(createFakeServer([], { instructions: '仅做装配层自检' }));
    expect(client.getServerVersion()).toMatchObject({ name: 'ao-fake-mcp', version: '9.9.9' });
    expect(client.getInstructions()).toBe('仅做装配层自检');
    expect(client.getServerCapabilities()?.tools).toBeDefined();
  });

  it('未提供 instructions 时初始化结果不含说明（不编造默认文案）', async () => {
    const client = await connect(createFakeServer([]));
    expect(client.getInstructions()).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// tools/call 成功路径
// ---------------------------------------------------------------------------

describe('createMcpServer：tools/call 成功映射', () => {
  it('structuredContent = handler 结构载荷，content[0].text = output 的 JSON，isError=false', async () => {
    const received: JsonObject[] = [];
    const client = await connect(createFakeServer(received));

    const result = await client.callTool({ name: 'echo_tool', arguments: { message: '你好' } });
    const structured = structuredOf<{ echoed: string; length: number }>(result);

    expect(result.isError).toBe(false);
    expect(structured).toEqual({ echoed: '你好', length: 2 });
    expect(firstText(result)).toBe(JSON.stringify(structured));
    expect(received).toEqual([{ message: '你好' }]);
  });

  it('缺省 arguments 时 handler 收到空对象（不传 undefined）', async () => {
    const received: JsonObject[] = [];
    const client = await connect(createFakeServer(received));

    const result = await client.callTool({ name: 'status_tool' });

    expect(result.isError).toBe(false);
    expect(structuredOf(result)).toEqual({ mode: 'ok' });
    expect(received).toEqual([{}]);
  });

  it('output 与 structuredContent 分离时：文本序列化整个 output（信封），structuredContent 仅承载 data', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({ name: 'envelope_tool', arguments: {} });
    const envelope = {
      ok: true,
      data: { value: '合成值' },
      error: null,
      traceability: { run_id: 'RUN-SYN-1' },
    };

    expect(result.isError).toBe(false);
    expect(structuredOf(result)).toEqual({ data: { value: '合成值' } });
    expect(firstText(result)).toBe(JSON.stringify(envelope));
    // R3：CLI≡MCP 只对齐 content[0].text 与 handler.output，structuredContent 不参与。
    expect(firstText(result)).not.toBe(JSON.stringify(structuredOf(result)));
  });

  it('handler 返回 ok:false → isError:true、无 structuredContent 属性、文本为错误对象 JSON（R1）', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({
      name: 'status_tool',
      arguments: { mode: 'return-error' },
    });

    const payload = { error: { code: 'UPSTREAM_WRITE_DENIED', message: '拒绝写请求' } };
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(result, 'structuredContent')).toBe(false);
    expect(firstText(result)).toBe(JSON.stringify(payload));
  });
});

// ---------------------------------------------------------------------------
// tools/call 失败路径
// ---------------------------------------------------------------------------

describe('createMcpServer：tools/call 失败映射（错误结果一律无 structuredContent，R1）', () => {
  it('handler 抛出 UpstreamReadonlyError → isError + 该错误码（不吞、不改写语义）', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({
      name: 'status_tool',
      arguments: { mode: 'throw-upstream' },
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    const payload = JSON.parse(firstText(result)) as {
      error: { code: string; message: string };
    };
    expect(payload.error.code).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(payload.error.message).toContain('合成上游无此实体');
    expect(firstText(result)).toBe(JSON.stringify(payload));
  });

  it('handler 抛出其它异常 → isError + TOOL_INTERNAL_ERROR，消息不含堆栈', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({
      name: 'status_tool',
      arguments: { mode: 'throw-internal' },
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    const payload = JSON.parse(firstText(result)) as {
      error: { code: string; message: string };
    };
    expect(payload.error.code).toBe(TOOL_INTERNAL_ERROR_CODE);
    expect(payload.error.message).toBe('合成内部错误');
    expect(firstText(result)).toBe(JSON.stringify(payload));
  });

  it('handler 抛出非 Error 值 → 同样兜底为 TOOL_INTERNAL_ERROR（消息字符串化）', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({
      name: 'status_tool',
      arguments: { mode: 'throw-non-error' },
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    const payload = JSON.parse(firstText(result)) as {
      error: { code: string; message: string };
    };
    expect(payload.error.code).toBe(TOOL_INTERNAL_ERROR_CODE);
    expect(payload.error.message).toBe('合成非 Error 抛出');
    expect(firstText(result)).toBe(JSON.stringify(payload));
  });

  it('未知工具名 → isError=true、文本点明工具名、无 structuredContent', async () => {
    const client = await connect(createFakeServer([]));

    const result = await client.callTool({ name: 'missing_tool', arguments: {} });

    expect(result.isError).toBe(true);
    expect(firstText(result)).toContain('missing_tool');
    expect(result.structuredContent).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 公开面（@ao/mcp 上游部分，分段 B 在此文件之外追加运行态断言）
// ---------------------------------------------------------------------------

describe('@ao/mcp 公开面：上游部分导出齐备', () => {
  it('装配 / 上游 / 契约 / 安全守卫按规格导出，Schema 真源为 7 项', async () => {
    const publicApi = await import('./index.js');

    expect(typeof publicApi.createMcpServer).toBe('function');
    expect(typeof publicApi.createUpstreamReadonlyServer).toBe('function');
    expect(typeof publicApi.createUpstreamTools).toBe('function');
    expect(typeof publicApi.createSyntheticUpstreamProvider).toBe('function');
    expect(typeof publicApi.createUpstreamReadonlyProviderFromEnv).toBe('function');
    expect(typeof publicApi.deepFreeze).toBe('function');
    expect(typeof publicApi.validateDdaContract).toBe('function');
    expect(typeof publicApi.parseDdaContract).toBe('function');
    expect(typeof publicApi.loadDdaContractFromEnv).toBe('function');
    expect(typeof publicApi.loadDdaContractFromPath).toBe('function');
    expect(typeof publicApi.loadDdaContractFromPathValue).toBe('function');
    expect(typeof publicApi.isNonPublicTable).toBe('function');
    expect(typeof publicApi.assertReadableTable).toBe('function');
    expect(typeof publicApi.assertReadOnly).toBe('function');

    expect(publicApi.UPSTREAM_TOOL_NAMES).toEqual([
      'dda_list_assets',
      'dda_get_audience_portrait',
      'dda_get_product_fabe_and_ops',
      'dda_get_store_stock_snapshot',
      'dka_lookup_benefit_vocab',
      'doa_get_channel_fabe_order',
      'doa_validate_shacl',
    ]);
    expect(publicApi.UPSTREAM_TOOL_SCHEMAS).toHaveLength(7);
    expect(Object.keys(publicApi.UPSTREAM_TOOL_SCHEMA_BY_NAME)).toEqual([
      ...publicApi.UPSTREAM_TOOL_NAMES,
    ]);
    expect(Object.isFrozen(publicApi.SYNTHETIC_DDA_CONTRACT)).toBe(true);
    expect(publicApi.SYNTHETIC_DDA_CONTRACT.contract_id).toBe('domain-data-contract');
    expect(Object.isFrozen(publicApi.DDA_CONSUMER_CONTRACT)).toBe(true);
    expect(publicApi.DDA_CONTRACT_PATH_ENV).toBe('DDA_CONTRACT_PATH');
    expect(publicApi.NON_PUBLIC_TABLE_PREFIXES).toEqual(['ods_', 'meta_']);
    expect(publicApi.WRITE_SQL_KEYWORDS).toHaveLength(7);
    expect(publicApi.WRITE_INTENT_MODES).toHaveLength(10);
    expect(publicApi.UpstreamReadonlyError.prototype).toBeInstanceOf(Error);
    expect(publicApi.TOOL_INTERNAL_ERROR_CODE).toBe('TOOL_INTERNAL_ERROR');
  });
});