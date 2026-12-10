/**
 * `upstream-readonly-mcp` 组合测试（`upstream/server.ts`，分段 A3）。
 *
 * 覆盖：
 * - AO-P2-01：`tools/list` 经 MCP 返回恰好 7 个工具，inputSchema / outputSchema 与规格
 *   §2.4 单一真源逐字一致；7 个工具的成功调用 conform 各自 outputSchema；
 * - AO-P2-02：未知实体 / 显式写意图 Fail-Closed，输出不含 `ods_*` / `meta_*` / `non_public_tables`；
 * - AO-P2-03：`DDA_CONTRACT_PATH` 注入生效，未注入时用明确标注的合成契约样本；
 * - R1 回归（spec §16.1）：错误结果不携带 `structuredContent`，标准「先 list 再 call」
 *   客户端不会因 SDK 1.32.2 对错误结果复验 outputSchema 而抛 `-32602`。
 *
 * 全部往返走 InMemoryTransport + 官方 Client，不起子进程。
 *
 * 客户端说明：SDK 1.32.2 的 `Client.callTool` 在客户端调用过 `tools/list` 后会缓存
 * outputSchema 校验器，并对任何携带 `structuredContent` 的结果复验（源码只判
 * `if (result.structuredContent)`，未判 `isError`）。因此错误路径按 R1 省略
 * `structuredContent`，`content[0].text` 承载 `{error:{code,message}}`（与 CLI `--json` 同构）。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  UPSTREAM_TOOL_NAMES,
  UPSTREAM_TOOL_SCHEMAS,
  UPSTREAM_TOOL_SCHEMA_BY_NAME,
} from '../schemas/upstream.js';
import { SYNTHETIC_DDA_CONTRACT } from './contract.js';
import {
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_READONLY_MCP_SERVER_VERSION,
  createUpstreamReadonlyServer,
} from './server.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';
import type { JsonSchema, UpstreamToolName } from '../schemas/upstream.js';

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

type JsonObject = Readonly<Record<string, unknown>>;

function requireTool<T extends { readonly name: string }>(tools: readonly T[], name: string): T {
  const found = tools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`tools/list 未返回工具：${name}`);
  return found;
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

/** 错误结果的载荷只经 `content[0].text` 传达（R1：无 structuredContent）。 */
function errorPayloadOf(result: unknown): { error: { code: string; message: string } } {
  return JSON.parse(firstText(result)) as { error: { code: string; message: string } };
}

/** 断言错误结果形态：isError + 无 structuredContent 属性 + 文本为错误 JSON。 */
function expectErrorResult(
  result: unknown,
  code: string,
): { error: { code: string; message: string } } {
  const record = isJsonObject(result) ? result : {};
  expect(record['isError'], '错误结果应标记 isError').toBe(true);
  expect(record['structuredContent'], '错误结果不应携带 structuredContent').toBeUndefined();
  expect(
    Object.prototype.hasOwnProperty.call(record, 'structuredContent'),
    '错误结果不应有 structuredContent 键',
  ).toBe(false);
  const payload = errorPayloadOf(result);
  expect(payload.error.code).toBe(code);
  expect(firstText(result)).toBe(JSON.stringify(payload));
  return payload;
}

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-upstream-test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

/** 未注入 DDA_CONTRACT_PATH 的确定性默认（合成契约样本）。 */
function createDefaultServer(): Server {
  return createUpstreamReadonlyServer({ env: {} });
}

/** 按 A1 单一真源 Schema 逐条检查输出（type / required / enum / const / items / range）。 */
function collectSchemaViolations(value: unknown, schema: JsonSchema, path: string): string[] {
  const violations: string[] = [];
  const typeViolation = checkType(value, schema.type);
  if (typeViolation !== null) return [`${path}: ${typeViolation}`];
  if (schema.const !== undefined && value !== schema.const) {
    violations.push(`${path}: 常量不符，期望 ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    violations.push(`${path}: 取值 ${JSON.stringify(value)} 不在 enum 内`);
  }
  if (isJsonObject(value) && (schema.type === 'object' || Array.isArray(schema.type))) {
    for (const key of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        violations.push(`${path}: 缺少必填键 ${key}`);
      }
    }
    for (const [key, propertySchema] of Object.entries(schema.properties ?? {})) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        violations.push(...collectSchemaViolations(value[key], propertySchema, `${path}/${key}`));
      }
    }
    const additional = schema.additionalProperties;
    if (isJsonObject(additional)) {
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties ?? {}, key)) {
          violations.push(...collectSchemaViolations(value[key], additional, `${path}/${key}`));
        }
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      violations.push(...collectSchemaViolations(item, schema.items as JsonSchema, `${path}[${index}]`));
    });
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      violations.push(`${path}: 小于 minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      violations.push(`${path}: 大于 maximum ${schema.maximum}`);
    }
  }
  return violations;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkType(value: unknown, type: JsonSchema['type']): string | null {
  if (type === undefined) return null;
  const candidates: readonly string[] = typeof type === 'string' ? [type] : type;
  const matched = candidates.some((candidate) => {
    switch (candidate) {
      case 'object':
        return isJsonObject(value);
      case 'array':
        return Array.isArray(value);
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' && Number.isFinite(value);
      case 'integer':
        return typeof value === 'number' && Number.isInteger(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'null':
        return value === null;
      default:
        return false;
    }
  });
  return matched ? null : `类型不符，期望 ${JSON.stringify(type)}，实际 ${JSON.stringify(value)}`;
}

/**
 * 规范化 JSON 序列化（递归排序对象键）：JSON 成员顺序不承载语义，且 SDK 客户端会按
 * zod 形状重排 `tools/list` 结果的键序；逐字比较以「键值全等」为准。
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isJsonObject(value)) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) as string;
}

function expectConformsToOutputSchema(name: UpstreamToolName, value: unknown): void {
  const violations = collectSchemaViolations(
    value,
    UPSTREAM_TOOL_SCHEMA_BY_NAME[name].outputSchema,
    name,
  );
  expect(violations, `${name} 输出不符 outputSchema`).toEqual([]);
}

// ---------------------------------------------------------------------------
// 临时契约文件（注入用）
// ---------------------------------------------------------------------------

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function writeTempContract(fileName: string, content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'ao-mcp-dda-contract-'));
  tempDirs.push(dir);
  const path = join(dir, fileName);
  writeFileSync(path, JSON.stringify(content), 'utf8');
  return path;
}

/** 与内置样本明显不同的合规契约（版本 / 资产数量 / 缺口口径都不同）。 */
function buildInjectedContract(): JsonObject {
  return {
    contract_id: 'domain-data-contract',
    version: '1.7.3',
    status: 'active',
    access: { read_only: true },
    assets: [
      { asset_id: 'product_style', table: 'dim_product_style', domain: 'product', kind: 'dimension', status: 'available' },
      { asset_id: 'product_attr_snapshot', table: 'dwd_product_attr_snapshot', domain: 'product', kind: 'snapshot', status: 'available' },
      { asset_id: 'product_ops_snapshot', table: 'dws_product_ops_snapshot', domain: 'product', kind: 'aggregate', status: 'available' },
      { asset_id: 'channel_account', table: 'dim_channel_account', domain: 'channel', kind: 'dimension', status: 'available' },
      { asset_id: 'portrait_context', table: 'dim_portrait_context', domain: 'audience', kind: 'dimension', status: 'available' },
      { asset_id: 'audience_portrait_fact', table: 'fact_audience_portrait', domain: 'audience', kind: 'fact', status: 'incremental_pending' },
    ],
    non_public_tables: ['ods_product_style_raw', 'meta_ingest_batch'],
    synthetic: true,
  };
}

// ---------------------------------------------------------------------------
// AO-P2-01：Schema 契约经 MCP 逐字服务
// ---------------------------------------------------------------------------

describe('upstream-readonly-mcp：tools/list Schema 契约（AO-P2-01）', () => {
  it('恰好 7 个工具，命名与顺序与 §2.4 的 1–7 一致', async () => {
    const client = await connect(createDefaultServer());
    const { tools } = await client.listTools();

    expect(tools).toHaveLength(7);
    expect(tools.map((tool) => tool.name)).toEqual([...UPSTREAM_TOOL_NAMES]);
    expect(UPSTREAM_TOOL_SCHEMAS.map((schema) => schema.name)).toEqual([...UPSTREAM_TOOL_NAMES]);
  });

  it('每个工具的 inputSchema / outputSchema 与单一真源逐值一致（含嵌套 enum / const / required）', async () => {
    const client = await connect(createDefaultServer());
    const { tools } = await client.listTools();

    for (const name of UPSTREAM_TOOL_NAMES) {
      const served = requireTool(tools, name);
      const source = UPSTREAM_TOOL_SCHEMA_BY_NAME[name];
      expect(served.description, `${name} description`).toBe(source.description);
      expect(served.inputSchema, `${name} inputSchema`).toEqual(source.inputSchema);
      expect(served.outputSchema, `${name} outputSchema`).toEqual(source.outputSchema);
      expect(canonicalJson(served.inputSchema), `${name} inputSchema 键值逐字`).toBe(
        canonicalJson(source.inputSchema),
      );
      expect(canonicalJson(served.outputSchema), `${name} outputSchema 键值逐字`).toBe(
        canonicalJson(source.outputSchema),
      );
    }
  });

  it('server 元数据：name 固定为 upstream-readonly-mcp，version 与包版本一致', async () => {
    const client = await connect(createDefaultServer());
    expect(client.getServerVersion()).toMatchObject({
      name: UPSTREAM_READONLY_MCP_SERVER_NAME,
      version: UPSTREAM_READONLY_MCP_SERVER_VERSION,
    });
    expect(UPSTREAM_READONLY_MCP_SERVER_NAME).toBe('upstream-readonly-mcp');

    const packageJson = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(UPSTREAM_READONLY_MCP_SERVER_VERSION).toBe(packageJson.version);
  });
});

// ---------------------------------------------------------------------------
// AO-P2-01：7 工具 callTool 成功路径（客户端自动按 outputSchema 校验）
// ---------------------------------------------------------------------------

const SHACL_AUDIENCE_PAYLOAD: JsonObject = Object.freeze({
  entity_type: 'shop',
  entity_id: 'SHOP-SYN-KM-01',
  pls_code: 'PLS-SYN-KM01-01',
  platforms_available: ['tmall', 'douyin', 'jd'],
});

const SUCCESS_CALLS: Readonly<Record<UpstreamToolName, JsonObject>> = {
  dda_list_assets: {},
  dda_get_audience_portrait: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
  dda_get_product_fabe_and_ops: { product_id: 'PROD-SYN-26Q4-001' },
  dda_get_store_stock_snapshot: { product_id: 'PROD-SYN-26Q4-303' },
  dka_lookup_benefit_vocab: { pls_p2_role: '备婚孕产·中腰' },
  doa_get_channel_fabe_order: { channel_code: 'tmall_jd_pdp', pls_s2_friction: 82 },
  doa_validate_shacl: { shape_id: 'AudiencePLS', payload: SHACL_AUDIENCE_PAYLOAD },
};

describe('upstream-readonly-mcp：7 工具 callTool 成功路径', () => {
  it('每个工具 isError=false、conform outputSchema、content[0].text = JSON.stringify(structuredContent)', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    for (const name of UPSTREAM_TOOL_NAMES) {
      const result = await client.callTool({ name, arguments: SUCCESS_CALLS[name] });
      const structured = structuredOf(result);

      expect(result.isError, `${name} 不应标记 isError`).toBe(false);
      expectConformsToOutputSchema(name, structured);
      expect(firstText(result), `${name} 文本应与结构化结果同构`).toBe(
        JSON.stringify(structured),
      );
    }
  });

  it('语义抽样：公开资产 18 项 / 商品 5 项、库存 4 店、词表 2 条、高摩擦覆盖、SHACL 合规', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    const assets = structuredOf<{
      contract_id: string;
      version: string;
      read_only: boolean;
      assets: readonly { asset_id: string; table: string; domain: string }[];
      incremental_gaps: readonly string[];
    }>(await client.callTool({ name: 'dda_list_assets', arguments: {} }));
    expect(assets.contract_id).toBe('domain-data-contract');
    expect(assets.version).toBe(SYNTHETIC_DDA_CONTRACT.version);
    expect(assets.read_only).toBe(true);
    expect(assets.assets).toHaveLength(18);
    expect(assets.incremental_gaps).toHaveLength(5);

    const productAssets = structuredOf<{ assets: readonly { domain: string }[] }>(
      await client.callTool({ name: 'dda_list_assets', arguments: { domain: 'product' } }),
    );
    expect(productAssets.assets).toHaveLength(5);

    const portrait = structuredOf<{ entity_name: string; platforms_available: readonly string[] }>(
      await client.callTool({
        name: 'dda_get_audience_portrait',
        arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-CD-02' },
      }),
    );
    expect(portrait.entity_name).toBe('合成·成都春熙路二店');
    expect(portrait.platforms_available).toEqual(['tmall', 'douyin', 'jd']);

    const productPortrait = structuredOf<{ distinct_buyer_uv: number | null }>(
      await client.callTool({
        name: 'dda_get_audience_portrait',
        arguments: { entity_type: 'product', entity_id: 'PROD-SYN-26Q4-303' },
      }),
    );
    expect(productPortrait.distinct_buyer_uv).toBe(2650);

    const fabe = structuredOf<{ tag_price: number; source_gaps: readonly string[] }>(
      await client.callTool({
        name: 'dda_get_product_fabe_and_ops',
        arguments: { product_id: 'PROD-SYN-26Q4-001' },
      }),
    );
    expect(fabe.tag_price).toBe(899);
    expect(fabe.source_gaps).toContain('cost_multiplier_missing');

    const stock = structuredOf<{
      snapshot_date: string;
      store_stocks: readonly { shop_id: string }[];
    }>(
      await client.callTool({
        name: 'dda_get_store_stock_snapshot',
        arguments: { product_id: 'PROD-SYN-26Q4-303' },
      }),
    );
    expect(stock.snapshot_date).toBe('2026-12-07');
    expect(stock.store_stocks).toHaveLength(4);

    const vocab = structuredOf<{ dka_version: string; entries: readonly unknown[] }>(
      await client.callTool({
        name: 'dka_lookup_benefit_vocab',
        arguments: { pls_p2_role: '备婚孕产·中腰' },
      }),
    );
    expect(vocab.dka_version).toBe('1.0.0');
    expect(vocab.entries).toHaveLength(2);

    const order = structuredOf<{
      channel_code: string;
      slot_order: readonly string[];
      high_friction_override_applied: boolean;
    }>(
      await client.callTool({
        name: 'doa_get_channel_fabe_order',
        arguments: { channel_code: 'tmall_jd_pdp', pls_s2_friction: 82 },
      }),
    );
    expect(order.channel_code).toBe('tmall_jd_pdp');
    expect(order.slot_order).toEqual(['E', 'F', 'A', 'B']);
    expect(order.high_friction_override_applied).toBe(true);

    const shacl = structuredOf<{
      conforms: boolean;
      doa_contract_version: string;
      violations: readonly unknown[];
    }>(
      await client.callTool({
        name: 'doa_validate_shacl',
        arguments: { shape_id: 'AudiencePLS', payload: SHACL_AUDIENCE_PAYLOAD },
      }),
    );
    expect(shacl.conforms).toBe(true);
    expect(shacl.doa_contract_version).toBe('1.0.0');
    expect(shacl.violations).toEqual([]);
  });

  it('SHACL 反例：payload 缺必填字段时 conforms=false 且给出 violations（不伪造合规）', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    const result = await client.callTool({
      name: 'doa_validate_shacl',
      arguments: { shape_id: 'AudiencePLS', payload: { entity_id: '' } },
    });
    const shacl = structuredOf<{ conforms: boolean; violations: readonly { path: string }[] }>(
      result,
    );

    expect(result.isError).toBe(false);
    expect(shacl.conforms).toBe(false);
    expect(shacl.violations.length).toBeGreaterThan(0);
    expect(shacl.violations.map((violation) => violation.path)).toContain('/entity_type');
  });
});

// ---------------------------------------------------------------------------
// AO-P2-02：只读安全
// ---------------------------------------------------------------------------

describe('upstream-readonly-mcp：只读安全（AO-P2-02）', () => {
  it('任一工具输出都不含 ods_* / meta_* 表或 non_public_tables 字段', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    for (const name of UPSTREAM_TOOL_NAMES) {
      const result = await client.callTool({ name, arguments: SUCCESS_CALLS[name] });
      const serialized = JSON.stringify(structuredOf(result));
      expect(serialized, `${name} 输出不应含非公开表`).not.toMatch(/ods_|meta_/);
      expect(serialized, `${name} 输出不应暴露 non_public_tables`).not.toContain(
        'non_public_tables',
      );
    }
  });

  it('dda_list_assets 的 assets[].table 全为公开表（ods_* / meta_* 零泄出）', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    const assets = structuredOf<{ assets: readonly { table: string }[] }>(
      await client.callTool({ name: 'dda_list_assets', arguments: {} }),
    );
    for (const asset of assets.assets) {
      expect(asset.table.startsWith('ods_')).toBe(false);
      expect(asset.table.startsWith('meta_')).toBe(false);
    }
  });

  it('未知实体 → isError=true + UPSTREAM_ENTITY_NOT_FOUND，错误仅经文本承载（无 structuredContent）', async () => {
    const client = await connect(createDefaultServer());

    const result = await client.callTool({
      name: 'dda_get_audience_portrait',
      arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' },
    });

    const payload = expectErrorResult(result, 'UPSTREAM_ENTITY_NOT_FOUND');
    expect(payload.error.message).toContain('SHOP-SYN-UNKNOWN-99');
    expect(payload.error.message).toContain('Phase 4');
  });

  it('显式写意图（write / 写模式 / SQL 写关键字）→ UPSTREAM_WRITE_DENIED', async () => {
    const writeFlag = await connect(createDefaultServer()).then((client) =>
      client.callTool({ name: 'dda_list_assets', arguments: { write: true } }),
    );
    expectErrorResult(writeFlag, 'UPSTREAM_WRITE_DENIED');

    const writeMode = await connect(createDefaultServer()).then((client) =>
      client.callTool({ name: 'dka_lookup_benefit_vocab', arguments: { mode: 'insert' } }),
    );
    expectErrorResult(writeMode, 'UPSTREAM_WRITE_DENIED');

    const sqlWrite = await connect(createDefaultServer()).then((client) =>
      client.callTool({
        name: 'dda_get_product_fabe_and_ops',
        arguments: { product_id: 'PROD-SYN-26Q4-001', sql: 'drop table dim_product_style' },
      }),
    );
    expectErrorResult(sqlWrite, 'UPSTREAM_WRITE_DENIED');
    // 拒绝时不回传任何上游资产数据（消息仅复述调用方自己的语句）。
    expect(firstText(sqlWrite)).not.toMatch(/ods_|meta_/);
  });

  it('未知工具名 → isError=true 且文本点明工具名', async () => {
    const client = await connect(createDefaultServer());
    const result = await client.callTool({ name: 'dda_write_assets', arguments: {} });

    expect(result.isError).toBe(true);
    expect(firstText(result)).toContain('dda_write_assets');
    expect(result.structuredContent).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// R1 回归：先 tools/list 再 callTool 错误路径不得被 outputSchema 复验拦截（spec §16.1）
// ---------------------------------------------------------------------------

describe('upstream-readonly-mcp：R1 回归（list → 错误 callTool 不抛 -32602）', () => {
  it('先 listTools 后调用错误路径：客户端收到干净 isError 结果，而非 McpError -32602', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    // 若抛错（修复前 SDK 1.32.2 会因错误结果携带不符合 outputSchema 的
    // structuredContent 而抛 McpError -32602），本测试必须以明确断言失败。
    let errorResult: unknown = undefined;
    let protocolError: unknown = null;
    try {
      errorResult = await client.callTool({
        name: 'dda_get_audience_portrait',
        arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' },
      });
    } catch (error) {
      protocolError = error;
    }

    expect(
      protocolError,
      `先 tools/list 再调用错误路径不应抛协议错误（R1：错误结果须省略 structuredContent）：${String(protocolError)}`,
    ).toBeNull();

    const payload = expectErrorResult(errorResult, 'UPSTREAM_ENTITY_NOT_FOUND');
    expect(payload.error.message).toContain('SHOP-SYN-UNKNOWN-99');

    // 同一已缓存 outputSchema 的客户端随后调用成功路径仍能通过校验（R1 只收窄错误路径）。
    const success = await client.callTool({ name: 'dda_list_assets', arguments: {} });
    expect(success.isError).toBe(false);
    const structured = structuredOf(success);
    expectConformsToOutputSchema('dda_list_assets', structured);
    expect(firstText(success)).toBe(JSON.stringify(structured));
  });

  it('先 listTools 后 7 个工具的错误调用全部为干净 isError（无结构性协议错误）', async () => {
    const client = await connect(createDefaultServer());
    await client.listTools();

    for (const name of UPSTREAM_TOOL_NAMES) {
      let outcome: unknown = undefined;
      let protocolError: unknown = null;
      try {
        outcome = await client.callTool({ name, arguments: { write: true } });
      } catch (error) {
        protocolError = error;
      }
      expect(protocolError, `${name} 错误路径不应抛协议错误：${String(protocolError)}`).toBeNull();
      const payload = expectErrorResult(outcome, 'UPSTREAM_WRITE_DENIED');
      expect(payload.error.message.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// AO-P2-03：环境变量注入
// ---------------------------------------------------------------------------

describe('upstream-readonly-mcp：DDA_CONTRACT_PATH 注入（AO-P2-03）', () => {
  it('注入临时契约文件时以其版本 / 资产为准，而非默认合成样本', async () => {
    const contractPath = writeTempContract('contract.json', buildInjectedContract());
    const client = await connect(
      createUpstreamReadonlyServer({ env: { DDA_CONTRACT_PATH: contractPath } }),
    );

    const assets = structuredOf<{
      contract_id: string;
      version: string;
      assets: readonly { asset_id: string; status: string }[];
      incremental_gaps: readonly string[];
    }>(await client.callTool({ name: 'dda_list_assets', arguments: {} }));

    expect(assets.contract_id).toBe('domain-data-contract');
    expect(assets.version).toBe('1.7.3');
    expect(assets.version).not.toBe(SYNTHETIC_DDA_CONTRACT.version);
    expect(assets.assets).toHaveLength(6);
    expect(assets.assets.map((asset) => asset.asset_id)).toContain('product_ops_snapshot');
    expect(assets.incremental_gaps).toEqual(['audience_portrait_fact']);
  });

  it('未注入 DDA_CONTRACT_PATH 时回退到明确标注的合成契约样本', async () => {
    const client = await connect(createDefaultServer());
    const assets = structuredOf<{ version: string; assets: readonly unknown[] }>(
      await client.callTool({ name: 'dda_list_assets', arguments: {} }),
    );

    expect(assets.version).toBe('1.0.1');
    expect(assets.assets).toHaveLength(18);
    expect(SYNTHETIC_DDA_CONTRACT.synthetic).toBe(true);
  });

  it('不传 options 时读取 process.env（缺省无注入 → 合成样本）', async () => {
    const saved = process.env['DDA_CONTRACT_PATH'];
    delete process.env['DDA_CONTRACT_PATH'];
    try {
      const client = await connect(createUpstreamReadonlyServer());
      const assets = structuredOf<{ version: string; assets: readonly unknown[] }>(
        await client.callTool({ name: 'dda_list_assets', arguments: {} }),
      );
      expect(assets.version).toBe(SYNTHETIC_DDA_CONTRACT.version);
      expect(assets.assets).toHaveLength(18);
    } finally {
      if (saved !== undefined) process.env['DDA_CONTRACT_PATH'] = saved;
    }
  });

  it('注入的路径不可读 / 空白 → 启动即 Fail-Closed（绝不静默降级到合成样本）', () => {
    const missingPath = join(tmpdir(), 'ao-mcp-definitely-missing-contract.json');

    expect(() => createUpstreamReadonlyServer({ env: { DDA_CONTRACT_PATH: missingPath } }))
      .toThrowError(/无法读取 DDA 契约文件/);
    expect(() => createUpstreamReadonlyServer({ env: { DDA_CONTRACT_PATH: '   ' } })).toThrowError(
      /DDA_CONTRACT_PATH/,
    );
  });

  it('显式注入 provider 时优先于环境变量（不触碰文件系统）', async () => {
    const client = await connect(
      createUpstreamReadonlyServer({
        provider: createSyntheticUpstreamProvider(),
        env: { DDA_CONTRACT_PATH: join(tmpdir(), 'ao-mcp-unused-contract.json') },
      }),
    );
    const assets = structuredOf<{ version: string }>(
      await client.callTool({ name: 'dda_list_assets', arguments: {} }),
    );
    expect(assets.version).toBe(SYNTHETIC_DDA_CONTRACT.version);
  });
});