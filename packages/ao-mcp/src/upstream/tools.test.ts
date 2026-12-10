/**
 * 上游 7 工具 handler 测试（`upstream/tools.ts`，分段 A3；spec §16.1/§16.2）。
 *
 * 钉住三件事：
 * 1. 工具定义严格来自 A1 单一真源（同一 Schema 对象，不二次转录）；
 * 2. handler 成功结果 = `{ ok:true, output, structuredContent: output }`，与 Provider 结果同源
 *    （MCP 与 CLI 共用同一份 JSON，spec §3 / §16.3）；
 * 3. 错误约定：Provider 的 `UpstreamReadonlyError` 就地转为
 *    `{ ok:false, output:{ error:{ code, message } } }`，**不携带 `structuredContent`**
 *    （spec §16.1/R1）；其它异常不在此层吞掉，交由 `server.ts` 统一兜底为 TOOL_INTERNAL_ERROR。
 */
import { describe, expect, it } from 'vitest';
import { UPSTREAM_TOOL_NAMES, UPSTREAM_TOOL_SCHEMA_BY_NAME } from '../schemas/upstream.js';
import { createSyntheticUpstreamProvider } from './synthetic.js';
import { createUpstreamTools } from './tools.js';
import type { UpstreamToolName } from '../schemas/upstream.js';
import type { UpstreamReadonlyProvider } from './provider.js';
import type { ToolDefinition, ToolInvocationResult } from '../server.js';

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

type JsonObject = Readonly<Record<string, unknown>>;

function requireTool(tools: readonly ToolDefinition[], name: string): ToolDefinition {
  const found = tools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`工具清单缺少 ${name}`);
  return found;
}

/** 成功结果的结构化载荷；`ok:false` 时按 R1 本就不应有该字段。 */
function structuredOf<T>(result: ToolInvocationResult): T {
  if (!result.ok) {
    throw new Error('ok:false 的结果不携带 structuredContent（spec §16.1/R1）');
  }
  return result.structuredContent as T;
}

/** 结果对象（MCP `content[0].text` 与 CLI `--json` 的载荷，spec §16.3）。 */
function outputOf<T>(result: ToolInvocationResult): T {
  return result.output as T;
}

function createBrokenProvider(): UpstreamReadonlyProvider {
  const fail = (): never => {
    throw new TypeError('provider 内部实现错误');
  };
  return {
    contract: createSyntheticUpstreamProvider().contract,
    listAssets: fail,
    getAudiencePortrait: fail,
    getProductFabeAndOps: fail,
    getStoreStockSnapshot: fail,
    lookupBenefitVocab: fail,
    getChannelFabeOrder: fail,
    validateShacl: fail,
  };
}

const SHACL_PRODUCT_PAYLOAD: JsonObject = Object.freeze({
  product_id: 'PROD-SYN-26Q4-001',
  F: ['合成·轻量不压身'],
  A: ['合成·三防易打理'],
  lifecycle_stage: 'icebreak',
});

// ---------------------------------------------------------------------------
// 定义面
// ---------------------------------------------------------------------------

describe('createUpstreamTools：定义面来自 A1 单一真源', () => {
  it('恰好 7 个工具，顺序与命名对齐 §2.4 的 1–7', () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    expect(tools.map((tool) => tool.name)).toEqual([...UPSTREAM_TOOL_NAMES]);
    expect(Object.isFrozen(tools)).toBe(true);
    for (const tool of tools) {
      expect(Object.isFrozen(tool)).toBe(true);
    }
  });

  it('inputSchema / outputSchema / description 与 UPSTREAM_TOOL_SCHEMAS 是同一对象（零漂移）', () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    for (const tool of tools) {
      const source = UPSTREAM_TOOL_SCHEMA_BY_NAME[tool.name as UpstreamToolName];
      expect(tool.description).toBe(source.description);
      expect(tool.inputSchema).toBe(source.inputSchema);
      expect(tool.outputSchema).toBe(source.outputSchema);
    }
  });
});

// ---------------------------------------------------------------------------
// 成功路径：handler 结果 = Provider 结果
// ---------------------------------------------------------------------------

describe('createUpstreamTools：handler 输出与 Provider 同源', () => {
  const provider = createSyntheticUpstreamProvider();

  const successCases: Readonly<
    Record<
      UpstreamToolName,
      { readonly args: JsonObject; readonly expected: () => unknown }
    >
  > = {
    dda_list_assets: {
      args: { domain: 'product' },
      expected: () => provider.listAssets({ domain: 'product' }),
    },
    dda_get_audience_portrait: {
      args: { entity_type: 'product', entity_id: 'PROD-SYN-26Q4-303', view_mode: 'seed' },
      expected: () =>
        provider.getAudiencePortrait({
          entity_type: 'product',
          entity_id: 'PROD-SYN-26Q4-303',
          view_mode: 'seed',
        }),
    },
    dda_get_product_fabe_and_ops: {
      args: { product_id: 'PROD-SYN-26Q4-002' },
      expected: () => provider.getProductFabeAndOps({ product_id: 'PROD-SYN-26Q4-002' }),
    },
    dda_get_store_stock_snapshot: {
      args: { product_id: 'PROD-SYN-26Q4-303', shop_ids: ['SHOP-SYN-CD-02'] },
      expected: () =>
        provider.getStoreStockSnapshot({
          product_id: 'PROD-SYN-26Q4-303',
          shop_ids: ['SHOP-SYN-CD-02'],
        }),
    },
    dka_lookup_benefit_vocab: {
      args: { pls_p2_role: '职场通勤·基础' },
      expected: () => provider.lookupBenefitVocab({ pls_p2_role: '职场通勤·基础' }),
    },
    doa_get_channel_fabe_order: {
      args: { channel_code: 'tmall_jd_pdp', pls_s2_friction: 88 },
      expected: () =>
        provider.getChannelFabeOrder({ channel_code: 'tmall_jd_pdp', pls_s2_friction: 88 }),
    },
    doa_validate_shacl: {
      args: { shape_id: 'ProductFABE', payload: SHACL_PRODUCT_PAYLOAD },
      expected: () =>
        provider.validateShacl({ shape_id: 'ProductFABE', payload: SHACL_PRODUCT_PAYLOAD }),
    },
  };

  it('7 个工具的成功结果：ok:true，output 与 structuredContent 均严格等于直接调用 Provider 的对象', async () => {
    const tools = createUpstreamTools(provider);

    for (const name of UPSTREAM_TOOL_NAMES) {
      const tool = requireTool(tools, name);
      const testCase = successCases[name];
      const result = await Promise.resolve(tool.handler(testCase.args));

      expect(result.ok, `${name} 应成功`).toBe(true);
      expect('structuredContent' in result, `${name} 成功结果应携带 structuredContent`).toBe(
        true,
      );
      expect(outputOf(result), `${name} output 应与 Provider 结果同源`).toEqual(
        testCase.expected(),
      );
      expect(structuredOf(result), `${name} structuredContent 应与 Provider 结果同源`).toEqual(
        testCase.expected(),
      );
      // 上游 7 工具：output === structuredContent（§16.2 上游分支）。
      expect(structuredOf(result)).toEqual(outputOf(result));
    }
  });

  it('入参原样下传：domain 过滤、seed 视图掩码、门店过滤与高摩擦覆盖均生效', async () => {
    const tools = createUpstreamTools(provider);

    const assets = structuredOf<{ assets: readonly { domain: string }[] }>(
      await Promise.resolve(requireTool(tools, 'dda_list_assets').handler({ domain: 'channel' })),
    );
    expect(assets.assets).toHaveLength(4);
    expect(assets.assets.every((asset) => asset.domain === 'channel')).toBe(true);

    const portrait = structuredOf<{ distinct_buyer_uv: number | null }>(
      await Promise.resolve(
        requireTool(tools, 'dda_get_audience_portrait').handler({
          entity_type: 'product',
          entity_id: 'PROD-SYN-26Q4-303',
          view_mode: 'seed',
        }),
      ),
    );
    expect(portrait.distinct_buyer_uv).toBeNull();

    const stock = structuredOf<{ store_stocks: readonly { shop_id: string }[] }>(
      await Promise.resolve(
        requireTool(tools, 'dda_get_store_stock_snapshot').handler({
          product_id: 'PROD-SYN-26Q4-303',
          shop_ids: ['SHOP-SYN-CD-02'],
        }),
      ),
    );
    expect(stock.store_stocks.map((entry) => entry.shop_id)).toEqual(['SHOP-SYN-CD-02']);

    const order = structuredOf<{ high_friction_override_applied: boolean }>(
      await Promise.resolve(
        requireTool(tools, 'doa_get_channel_fabe_order').handler({
          channel_code: 'tmall_jd_pdp',
          pls_s2_friction: 88,
        }),
      ),
    );
    expect(order.high_friction_override_applied).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 错误约定
// ---------------------------------------------------------------------------

describe('createUpstreamTools：错误约定（MCP 与 CLI 共用同一错误 JSON，无 structuredContent）', () => {
  it('未知实体 → ok:false、output.error.code = UPSTREAM_ENTITY_NOT_FOUND、无 structuredContent', async () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    const result = await Promise.resolve(
      requireTool(tools, 'dda_get_product_fabe_and_ops').handler({
        product_id: 'PROD-SYN-26Q4-999',
      }),
    );

    expect(result.ok).toBe(false);
    expect('structuredContent' in result).toBe(false);
    const payload = outputOf<{ error: { code: string; message: string } }>(result);
    expect(payload.error.code).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(payload.error.message).toContain('PROD-SYN-26Q4-999');
  });

  it('7 个工具的显式写意图均被拒绝（UPSTREAM_WRITE_DENIED，零上游数据外泄）', async () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    for (const name of UPSTREAM_TOOL_NAMES) {
      const result = await Promise.resolve(requireTool(tools, name).handler({ write: true }));
      expect(result.ok, `${name} 应拒绝写意图`).toBe(false);
      expect('structuredContent' in result, `${name} 错误结果不应携带 structuredContent`).toBe(
        false,
      );
      const payload = outputOf<{ error: { code: string } }>(result);
      expect(payload.error.code, `${name} 的写拒绝码`).toBe('UPSTREAM_WRITE_DENIED');
      expect(JSON.stringify(result.output)).not.toMatch(/ods_|meta_|non_public_tables/);
    }
  });

  it('缺省必填入参 → UPSTREAM_INPUT_INVALID（工具层不静默补默认值）', async () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    const stock = await Promise.resolve(
      requireTool(tools, 'dda_get_store_stock_snapshot').handler({}),
    );
    expect(stock.ok).toBe(false);
    expect(outputOf<{ error: { code: string } }>(stock).error.code).toBe(
      'UPSTREAM_INPUT_INVALID',
    );

    const shacl = await Promise.resolve(
      requireTool(tools, 'doa_validate_shacl').handler({ shape_id: 'ProductFABE', payload: 42 }),
    );
    expect(shacl.ok).toBe(false);
    expect(outputOf<{ error: { code: string } }>(shacl).error.code).toBe(
      'UPSTREAM_INPUT_INVALID',
    );
  });

  it('非 UpstreamReadonlyError 不被此层吞掉（交由 server.ts 兜底为 TOOL_INTERNAL_ERROR）', async () => {
    const brokenTools = createUpstreamTools(createBrokenProvider());

    // 统一成 Promise 语义：同步抛出也以 rejection 观察，确认本层不 catch 非上游错误。
    const attempt = async (): Promise<unknown> =>
      await Promise.resolve().then(() =>
        requireTool(brokenTools, 'dda_list_assets').handler({}),
      );

    await expect(attempt()).rejects.toThrow(TypeError);
    await expect(attempt()).rejects.toThrow('provider 内部实现错误');
  });

  it('错误对象不携带上游数据字段，仅保留 code / message', async () => {
    const tools = createUpstreamTools(createSyntheticUpstreamProvider());

    const result = await Promise.resolve(
      requireTool(tools, 'dda_get_audience_portrait').handler({
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-UNKNOWN-99',
      }),
    );
    const payload = outputOf<{ error: { code: string; message: string } }>(result);

    expect(Object.keys(payload)).toEqual(['error']);
    expect(Object.keys(payload.error).sort()).toEqual(['code', 'message']);
  });
});