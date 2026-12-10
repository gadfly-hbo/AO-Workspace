/**
 * `ao-runtime-mcp` 组合测试（`runtime/server.ts`，分段 B2）。
 *
 * 覆盖：
 * - AO-P2-01（运行态 8）：`tools/list` 经 MCP 返回恰好 8 个工具，`inputSchema` /
 *   `outputSchema` 与 §2.5 单一真源逐字一致。**已知差异**：`ao_audit_channel_transfer_and_eval`
 *   的 §2.5 `outputSchema` 只描述 `audit` 动作输出；采纳 / 驳回 / 偏差导出是动作专属输出，
 *   同一 Schema 无法覆盖，故该工具只服务 `inputSchema`（详见下方断言与回执差异说明）。
 * - §16.2 R2：成功时 `structuredContent` = 信封 `data`（由 SDK 客户端按声明 Schema 复验），
 *   `content[0].text` = `JSON.stringify(完整成功信封)`；
 * - §16.1 R1：Fail-Closed / 模块错误 / hydration 失败**不携带** `structuredContent`，
 *   「先 tools/list 再 callTool」的标准客户端不会抛 `-32602`；
 * - 共享运行态库：8 工具共用同一 `AO_RUNTIME_DB_PATH`；落盘与重开；
 * - AO-P2-03：注入临时 `AO_RUNTIME_DB_PATH` 生效；缺失时 Fail-Closed（不回落默认路径）。
 *
 * 全部往返走 InMemoryTransport + 官方 Client，不起子进程。
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUNTIME_DB_PATH_ENV } from '@ao/core';
import type { M7ExternalPortraitProvider, M7InferenceRequest, RuntimeStore } from '@ao/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  RUNTIME_TOOL_NAMES,
  RUNTIME_TOOL_SCHEMAS,
  RUNTIME_TOOL_SCHEMA_BY_NAME,
} from '../schemas/runtime.js';
import type { RuntimeJsonSchema, RuntimeToolName } from '../schemas/runtime.js';
import { createSyntheticRuntimeBundleSource } from './bundles.js';
import type { RuntimeBundleSource } from './bundles.js';
import { createRuntimeIdGenerators, openSharedRuntimeStore } from './deps.js';
import type { RuntimeIdGenerators, RuntimeTraceabilityOptions } from './deps.js';
import {
  AO_RUNTIME_MCP_SERVER_NAME,
  AO_RUNTIME_MCP_SERVER_VERSION,
  createAoRuntimeServer,
} from './server.js';
import type { AoRuntimeServer } from './server.js';

const NOW = '2026-12-07T08:00:00.000Z';
const fixedNow = (): Date => new Date(NOW);
const MODEL_VERSION = 'ao-external-portrait-SYN-v0.1.0';
const TRACEABILITY_KEYS = [
  'dda_contract_version',
  'dda_snapshot_id',
  'doa_contract_version',
  'ao_rule_version',
  'external_model_version',
  'ao_code_version',
  'executed_at',
] as const;

const OPEN_TIME_TABLES = [
  'ao_pls_assessment_snapshot',
  'ao_e0_ai_draft_approval',
  'ao_map_soft_override_audit',
  'ao_assortment_plan',
  'ao_content_work_order',
  'ao_e1_benefit_evolution',
  'ao_transfer_allocation_ledger',
  'ao_model_deviation_report',
] as const;

const CLEAN_DRAFT = {
  physical_inference:
    '合成·依据客观属性 F 推断：短款直筒版型配合高密防风面料，适合通勤叠穿场景；未编造任何质检数值。',
  continuation_proof:
    '合成·延续款 PTN-SYN-25Q4-017 历史评价中的「轻量不压身」被买家反复提及，可作延续款自证。',
  live_demo_checklist: [
    '合成·直播现场称重展示轻量',
    '合成·泼水演示三防效果',
    '合成·内搭大衣演示叠穿',
  ],
} as const;

const M4_SELECTED_IDS = [
  'PROD-SYN-26Q4-101',
  'PROD-SYN-26Q4-102',
  'PROD-SYN-26Q4-103',
  'PROD-SYN-26Q4-104',
  'PROD-SYN-26Q4-105',
  'PROD-SYN-26Q4-106',
  'PROD-SYN-26Q4-110',
  'PROD-SYN-26Q4-111',
  'PROD-SYN-26Q4-112',
  'PROD-SYN-26Q4-113',
  'PROD-SYN-26Q4-114',
  'PROD-SYN-26Q4-117',
  'PROD-SYN-26Q4-118',
  'PROD-SYN-26Q4-119',
  'PROD-SYN-26Q4-123',
  'PROD-SYN-26Q4-124',
] as const;

const M5_CALL = {
  product_id: 'PROD-SYN-26Q4-001',
  target_entity_type: 'channel_account',
  target_entity_id: 'ACC-SYN-DY-003',
  channel_code: 'douyin_live',
  selected_benefit_id: 'DKA-B-SYN-2026-0014',
  selected_benefit_text: '合成·不勒小腹好打理，孕期产后通勤都能穿',
  prompt_discount: 0.78,
} as const;

const M7_PREDICT_CALL = {
  product_ids: ['PROD-SYN-26Q4-301'],
  candidate_entity_ids: ['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05'],
} as const;

type JsonObject = Readonly<Record<string, unknown>>;

let root: string;
let dbPath: string;
let servers: AoRuntimeServer[];
let clients: Client[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-b2-server-'));
  dbPath = join(root, 'runtime', 'runtime.db');
  servers = [];
  clients = [];
});

afterEach(async () => {
  for (const client of clients) {
    await client.close();
  }
  for (const server of servers) {
    await server.close();
  }
  rmSync(root, { recursive: true, force: true });
});

interface StartOptions {
  readonly externalModel?: M7ExternalPortraitProvider;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly bundleSource?: RuntimeBundleSource;
  readonly idGenerators?: RuntimeIdGenerators;
  readonly traceability?: RuntimeTraceabilityOptions;
}

async function connectTo(created: AoRuntimeServer): Promise<Client> {
  servers.push(created);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-runtime-test-client', version: '0.0.0' });
  clients.push(client);
  await Promise.all([created.server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

async function start(options: StartOptions = {}): Promise<Client> {
  // 注入真实适配器时须同时声明其模型版本（内核校验响应版本与溯源声明一致）。
  const traceability =
    options.traceability ??
    (options.externalModel === undefined
      ? undefined
      : { external_model_version: MODEL_VERSION });
  const created = createAoRuntimeServer({
    env: options.env ?? { [RUNTIME_DB_PATH_ENV]: dbPath },
    now: fixedNow,
    ...(options.externalModel === undefined ? {} : { externalModel: options.externalModel }),
    ...(traceability === undefined ? {} : { traceability }),
    ...(options.bundleSource === undefined ? {} : { bundleSource: options.bundleSource }),
    ...(options.idGenerators === undefined ? {} : { idGenerators: options.idGenerators }),
  });
  return await connectTo(created);
}

function requireTool<T extends { readonly name: string }>(tools: readonly T[], name: string): T {
  const found = tools.find((tool) => tool.name === name);
  if (found === undefined) throw new Error(`tools/list 未返回工具：${name}`);
  return found;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

interface ParsedEnvelope {
  readonly ok: boolean;
  readonly data: JsonObject | null;
  readonly error: { readonly code: string; readonly message: string; readonly recovery_action?: string } | null;
  readonly traceability: JsonObject;
}

function parseEnvelope(result: unknown): ParsedEnvelope {
  return JSON.parse(firstText(result)) as ParsedEnvelope;
}

function expectSuccessCall(result: unknown): ParsedEnvelope {
  expect(
    (result as { isError?: unknown }).isError ?? false,
    `成功调用不应标记 isError：${firstText(result)}`,
  ).toBe(false);
  const record = isJsonObject(result) ? result : {};
  expect(typeof record['structuredContent']).toBe('object');
  const envelope = parseEnvelope(result);
  expect(Object.keys(envelope)).toEqual(['ok', 'data', 'error', 'traceability']);
  expect(envelope.ok).toBe(true);
  expect(envelope.error).toBeNull();
  expect(Object.keys(envelope.traceability)).toEqual([...TRACEABILITY_KEYS]);
  expect(envelope.traceability['executed_at']).toBe(NOW);
  // §16.2 R2：structuredContent 必须等于信封 data（SDK 客户端已按 outputSchema 校验）。
  expect(structuredOf(result)).toEqual(envelope.data);
  // CLI≡MCP：content[0].text 就是 JSON.stringify(完整成功信封)。
  expect(JSON.parse(JSON.stringify(envelope))).toEqual(envelope);
  return envelope;
}

function expectErrorCall(
  result: unknown,
  code: string,
): ParsedEnvelope & { readonly error: NonNullable<ParsedEnvelope['error']> } {
  const record = isJsonObject(result) ? result : {};
  expect(record['isError'], '错误结果应标记 isError').toBe(true);
  // R1：错误结果不得携带 structuredContent（属性整体省略）。
  expect(record['structuredContent'], '错误结果不应携带 structuredContent').toBeUndefined();
  expect(
    Object.hasOwn(record, 'structuredContent'),
    '错误结果不应有 structuredContent 键',
  ).toBe(false);
  const payload = JSON.parse(firstText(result)) as ParsedEnvelope;
  expect(payload.error?.code).toBe(code);
  expect(typeof payload.error?.message).toBe('string');
  expect((payload.error?.message ?? '').length).toBeGreaterThan(0);
  return payload as ParsedEnvelope & { readonly error: NonNullable<ParsedEnvelope['error']> };
}

/** 读同一 `AO_RUNTIME_DB_PATH` 的库做落盘断言（须先关闭服务端持有的连接）。 */
function withStore<T>(inspect: (store: RuntimeStore) => T): T {
  const store = openSharedRuntimeStore(
    { [RUNTIME_DB_PATH_ENV]: dbPath },
    { extraRepoRoots: [], now: fixedNow },
  );
  try {
    return inspect(store);
  } finally {
    store.close();
  }
}

async function closeServer(index = servers.length - 1): Promise<void> {
  await servers[index]!.close();
}

/** 计数型脚本化外部模型（MOCK-07 ①；测试替身，不入生产）。 */
interface ScriptedModel extends M7ExternalPortraitProvider {
  readonly calls: number;
}

function scriptedModel(): ScriptedModel {
  const model = {
    calls: 0,
    infer(request: M7InferenceRequest) {
      model.calls += 1;
      return Promise.resolve({
        request_id: request.request_id,
        external_model_version: MODEL_VERSION,
        generated_at: '2026-11-20T02:00:00.000Z',
        predictions: request.products.map((product) => ({
          product_id: product.product_id,
          status: 'ok' as const,
          predicted_pls_code: 'P[职场通勤·中腰]×L[通勤极简·国货新品]×S[7-9折用券·抖音直播]',
          predicted_pls_vector: {
            age_le30: 0.34,
            age_31_40: 0.45,
            age_ge41: 0.21,
            female_ratio: 0.78,
            s_p3_score: 66,
            s_s1_score: 58,
            s_fric_score: 47,
            top_l_genes: ['L1-通勤极简', 'L2-轻户外', 'L3-国货新品'],
          },
          confidence: 0.82,
        })),
      });
    },
  };
  return model;
}

// ---------------------------------------------------------------------------
// AO-P2-01：tools/list Schema 契约（运行态 8）
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：tools/list Schema 契约（AO-P2-01）', () => {
  it('恰好 8 个工具，命名与顺序与 §2.5 的 1–8 一致', async () => {
    const client = await start();
    const { tools } = await client.listTools();

    expect(tools).toHaveLength(8);
    expect(tools.map((tool) => tool.name)).toEqual([...RUNTIME_TOOL_NAMES]);
    expect(RUNTIME_TOOL_SCHEMAS.map((schema) => schema.name)).toEqual([...RUNTIME_TOOL_NAMES]);
  });

  it('每个工具的 inputSchema 与单一真源逐值一致；outputSchema 除审计工具外逐值一致', async () => {
    const client = await start();
    const { tools } = await client.listTools();

    for (const name of RUNTIME_TOOL_NAMES) {
      const served = requireTool(tools, name);
      const source = RUNTIME_TOOL_SCHEMA_BY_NAME[name];
      expect(served.description, `${name} description`).toBe(source.description);
      expect(served.inputSchema, `${name} inputSchema`).toEqual(source.inputSchema);
      expect(canonicalJson(served.inputSchema), `${name} inputSchema 键值逐字`).toBe(
        canonicalJson(source.inputSchema),
      );
      if (name === 'ao_audit_channel_transfer_and_eval') {
        // §2.5 该工具的 outputSchema 只描述 audit 动作（product_id / buyer_uv /
        // transfer_suggestions / deviation_eval）；adopt / reject / export_deviation
        // 返回动作专属输出，若声明 Schema，SDK 客户端会对成功结果抛 -32602。
        // 单一真源仍逐字保留 §2.5 Schema（契约测试在 schemas 层钉住），此处按差异规则省略声明。
        expect(served.outputSchema, `${name} 不声明 outputSchema（§2.5 差异）`).toBeUndefined();
        expect(source.outputSchema.required).toEqual([
          'product_id',
          'buyer_uv',
          'transfer_suggestions',
          'deviation_eval',
        ]);
      } else {
        expect(served.outputSchema, `${name} outputSchema`).toEqual(source.outputSchema);
        expect(canonicalJson(served.outputSchema), `${name} outputSchema 键值逐字`).toBe(
          canonicalJson(source.outputSchema),
        );
      }
    }
  });

  it('server 元数据：name 固定为 ao-runtime-mcp，version 与包版本一致', async () => {
    const client = await start();
    expect(client.getServerVersion()).toMatchObject({
      name: AO_RUNTIME_MCP_SERVER_NAME,
      version: AO_RUNTIME_MCP_SERVER_VERSION,
    });
    expect(AO_RUNTIME_MCP_SERVER_NAME).toBe('ao-runtime-mcp');

    const packageJson = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    expect(AO_RUNTIME_MCP_SERVER_VERSION).toBe(packageJson.version);
  });

  it('可注入 bundleSource / idGenerators / traceability：确定性 id 与自定义上游溯源', async () => {
    const client = await start({
      bundleSource: createSyntheticRuntimeBundleSource(),
      idGenerators: createRuntimeIdGenerators({
        nextAssessmentId: () => 'ASSESS-SYN-FIXED-0001',
      }),
      traceability: { dda_snapshot_id: 'SNAP-SYN-TEST-9999' },
    });
    const result = await client.callTool({
      name: 'ao_check_audience_and_pls',
      arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', persist_snapshot: false },
    });
    const envelope = expectSuccessCall(result);
    expect(envelope.data).toMatchObject({ assessment_id: 'ASSESS-SYN-FIXED-0001' });
    expect(envelope.traceability['dda_snapshot_id']).toBe('SNAP-SYN-TEST-9999');
  });
});

// ---------------------------------------------------------------------------
// §16.2 R2：8 工具成功路径（客户端自动按 outputSchema 校验 structuredContent）
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：8 工具成功路径（structuredContent=envelope.data）', () => {
  it('M1/M2/M3/M4/M5/M6/M7A/M7B 逐个成功；信封、traceability、structuredContent 一致', async () => {
    const client = await start({ externalModel: scriptedModel() });
    await client.listTools();

    const m1 = await client.callTool({
      name: 'ao_check_audience_and_pls',
      arguments: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        view_mode: 'sensitive',
        persist_snapshot: false,
      },
    });
    const m1envelope = expectSuccessCall(m1);
    expect(m1envelope.data).toMatchObject({ gate_status: 'full', allow_enter_m3: true });

    const draft = await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
    });
    const draftEnvelope = expectSuccessCall(draft);
    expect(draftEnvelope.data).toMatchObject({
      approval_status: 'ai_draft',
      badge_stage: 'V1_E0_ONLY',
    });
    const approvalId = draftEnvelope.data!['approval_id'] as string;

    const approve = await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: approvalId,
        reviewer_id: 'SYN-REVIEWER-01',
      },
    });
    expect(expectSuccessCall(approve).data).toMatchObject({
      approval_id: approvalId,
      approval_status: 'approved',
    });

    const m3 = await client.callTool({
      name: 'ao_eval_map_and_push',
      arguments: {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        proposed_discount: 0.82,
        push_target: 'M4',
      },
    });
    expect(expectSuccessCall(m3).data).toMatchObject({ quadrant: 'Q1', pushed: true });

    const m4 = await client.callTool({
      name: 'ao_optimize_assortment',
      arguments: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        scene: 'store_normal',
        target_slots_k: 16,
        candidate_product_ids: [...M4_SELECTED_IDS],
      },
    });
    expect(expectSuccessCall(m4).data).toMatchObject({ selected_count: 16 });

    const m5 = await client.callTool({
      name: 'ao_issue_content_workorder',
      arguments: M5_CALL,
    });
    expect(expectSuccessCall(m5).data).toMatchObject({
      work_order_code: 'CG-2612-00001',
      evidence_track: 'E0',
    });

    const m6 = await client.callTool({
      name: 'ao_review_e1_and_export_proposal',
      arguments: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
    });
    expect(expectSuccessCall(m6).data).toMatchObject({
      scope: 'product_global_only',
      clustering_unlocked: true,
      anomaly_tag: 'high_score_low_sale',
    });

    const m7a = await client.callTool({
      name: 'ao_predict_channel_allocation',
      arguments: M7_PREDICT_CALL,
    });
    const m7aEnvelope = expectSuccessCall(m7a);
    expect(m7aEnvelope.data).toMatchObject({
      feature_scope: 'pre_launch_only',
      external_model_version: MODEL_VERSION,
    });
    expect(m7aEnvelope.data!['recommendations']).toHaveLength(3);
    expect(m7aEnvelope.traceability['external_model_version']).toBe(MODEL_VERSION);

    const m7b = await client.callTool({
      name: 'ao_audit_channel_transfer_and_eval',
      arguments: { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
    });
    const m7bEnvelope = expectSuccessCall(m7b);
    expect(m7bEnvelope.data).toMatchObject({ product_id: 'PROD-SYN-26Q4-303', buyer_uv: 2650 });
    const suggestions = m7bEnvelope.data!['transfer_suggestions'] as readonly JsonObject[];
    expect(suggestions).toHaveLength(1);
    // 审计工具未声明 outputSchema（§2.5 差异）；此处按 §2.5 Schema 手工钉住 audit 输出。
    expect(
      collectSchemaViolations(
        m7bEnvelope.data,
        RUNTIME_TOOL_SCHEMA_BY_NAME['ao_audit_channel_transfer_and_eval'].outputSchema,
        'ao_audit_channel_transfer_and_eval',
      ),
    ).toEqual([]);
  });

  it('每个成功 data 都符合声明的 §2.5 outputSchema（7 个声明的工具）', async () => {
    const client = await start({ externalModel: scriptedModel() });
    await client.listTools();
    // M5 需已批准 E0 记录：先走 M2 草稿 + 人工批准。
    const draft = await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
    });
    const approvalId = expectSuccessCall(draft).data!['approval_id'] as string;
    await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: approvalId,
        reviewer_id: 'SYN-REVIEWER-01',
      },
    });
    const calls: Readonly<Record<Exclude<RuntimeToolName, 'ao_audit_channel_transfer_and_eval'>, JsonObject>> = {
      ao_check_audience_and_pls: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        persist_snapshot: false,
      },
      ao_draft_and_approve_e0: {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-002',
        draft_payload: CLEAN_DRAFT,
      },
      ao_eval_map_and_push: {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
      },
      ao_optimize_assortment: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        scene: 'store_normal',
        target_slots_k: 16,
        candidate_product_ids: [...M4_SELECTED_IDS],
      },
      ao_issue_content_workorder: M5_CALL,
      ao_review_e1_and_export_proposal: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
      ao_predict_channel_allocation: M7_PREDICT_CALL,
    };
    for (const [name, args] of Object.entries(calls) as readonly [
      Exclude<RuntimeToolName, 'ao_audit_channel_transfer_and_eval'>,
      JsonObject,
    ][]) {
      const result = await client.callTool({ name, arguments: args });
      const envelope = expectSuccessCall(result);
      const schema = RUNTIME_TOOL_SCHEMA_BY_NAME[name].outputSchema;
      expect(
        collectSchemaViolations(envelope.data, schema, name),
        `${name} 成功 data 不符 §2.5 outputSchema`,
      ).toEqual([]);
      expect(structuredOf(result)).toEqual(envelope.data);
    }
  });
});

// ---------------------------------------------------------------------------
// §16.1 R1：Fail-Closed 路径 + list→call 回归
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：Fail-Closed 路径（R1：无 structuredContent）', () => {
  it('M1 proxy / M1 unsupported / M3 折扣 / M3 unsupported / M5 E0 / M6 门禁 / M7B UV 全部干净 isError', async () => {
    const client = await start();
    await client.listTools();

    const proxy = expectErrorCall(
      await client.callTool({
        name: 'ao_check_audience_and_pls',
        arguments: { entity_type: 'channel_account', entity_id: 'ACC-SYN-DY-003' },
      }),
      'PROXY_SCORE_DISABLED',
    );
    expect(proxy.error.recovery_action).toBe('SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE');
    expect(proxy.data).toMatchObject({ gate_status: 'proxy', cross_platform_scores: null });

    const unsupported = expectErrorCall(
      await client.callTool({
        name: 'ao_check_audience_and_pls',
        arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-GZ-04' },
      }),
      'UNSUPPORTED_ENTITY',
    );
    expect(unsupported.error.recovery_action).toBe('BLOCK_M3_AND_EXPLAIN_CONFLICT');
    expect(unsupported.data).toMatchObject({ gate_status: 'unsupported', allow_enter_m3: false });

    const discount = expectErrorCall(
      await client.callTool({
        name: 'ao_eval_map_and_push',
        arguments: {
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-012',
          proposed_discount: 0.65,
          push_target: 'M4',
        },
      }),
      'DISCOUNT_BELOW_70',
    );
    expect(discount.error.recovery_action).toBe('REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70');
    // 内核在诊断上下文里给出真实计算值与只读 F 口径（真实值，非编造）；关键语义是不推送。
    expect(discount.data).toMatchObject({
      feature_scope_used: 'pre_launch_f_only',
      discount_floor_applied: 0.7,
      pushed: false,
    });

    const m3Unsupported = expectErrorCall(
      await client.callTool({
        name: 'ao_eval_map_and_push',
        arguments: {
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-GZ-04',
          product_id: 'PROD-SYN-26Q4-011',
        },
      }),
      'UNSUPPORTED_ENTITY',
    );
    expect(JSON.stringify(m3Unsupported.data)).not.toMatch(/m_score|a_score|quadrant/);

    const e0 = expectErrorCall(
      await client.callTool({ name: 'ao_issue_content_workorder', arguments: M5_CALL }),
      'E0_NOT_APPROVED',
    );
    expect(e0.error.recovery_action).toBe('STOP_AND_RENDER_E0_APPROVAL_CARD');
    expect(e0.data).toMatchObject({ evidence_track: 'E0', required_approval_status: 'approved' });

    const clustering = expectErrorCall(
      await client.callTool({
        name: 'ao_review_e1_and_export_proposal',
        arguments: { product_id: 'PROD-SYN-26Q4-201', action: 'inspect' },
      }),
      'CLUSTERING_GATE_UNMET',
    );
    expect(clustering.error.recovery_action).toBe('KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP');
    expect(clustering.data).toMatchObject({ gap_days: 4, gap_reviews: 0 });
    // O-11：失败数据不得补 anomaly_tag / 评价词。
    expect(Object.hasOwn(clustering.data as JsonObject, 'anomaly_tag')).toBe(false);
    expect(JSON.stringify(clustering.data)).not.toContain('合成·上身轻');

    const uv = expectErrorCall(
      await client.callTool({
        name: 'ao_audit_channel_transfer_and_eval',
        arguments: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
      }),
      'INSUFFICIENT_UV_SAMPLE',
    );
    expect(uv.error.recovery_action).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
    expect(uv.data).toEqual({ product_id: 'PROD-SYN-26Q4-302', current_uv: 1420, required_uv: 2000 });
    expect(JSON.stringify(uv.data)).not.toMatch(/match_score|transfer|mae_dim|report_id/);
  });

  it('R1 关键回归：先 tools/list 再 Fail-Closed callTool，客户端收到干净 isError 而非 -32602', async () => {
    const client = await start();
    // 先 list：SDK 客户端会缓存 outputSchema；若错误结果仍携带 structuredContent，
    // 客户端会对错误载荷复验 Schema 并抛 McpError -32602（SDK 1.32.2 不判 isError）。
    await client.listTools();

    let errorResult: unknown = undefined;
    let protocolError: unknown = null;
    try {
      errorResult = await client.callTool({
        name: 'ao_review_e1_and_export_proposal',
        arguments: { product_id: 'PROD-SYN-26Q4-202', action: 'inspect' },
      });
    } catch (error) {
      protocolError = error;
    }
    expect(
      protocolError,
      `先 tools/list 再调用错误路径不应抛协议错误（R1）：${String(protocolError)}`,
    ).toBeNull();
    const envelope = expectErrorCall(errorResult, 'CLUSTERING_GATE_UNMET');
    expect(envelope.data).toMatchObject({ gap_days: 0, gap_reviews: 4 });

    // 同一已缓存 Schema 的客户端随后调用成功路径仍能通过 Schema 校验（R1 只收窄错误路径）。
    const success = await client.callTool({
      name: 'ao_check_audience_and_pls',
      arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', persist_snapshot: false },
    });
    expect(expectSuccessCall(success).data).toMatchObject({ gate_status: 'full' });
  });
});

// ---------------------------------------------------------------------------
// 模块错误：默认 Fail-Closed 外部模型桩
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：模块错误映射（M7A 默认桩）', () => {
  it('未注入适配器 → M7_EXTERNAL_MODEL_UNAVAILABLE（非 7 类信封），零推荐零台账', async () => {
    const client = await start();
    await client.listTools();

    const result = await client.callTool({
      name: 'ao_predict_channel_allocation',
      arguments: M7_PREDICT_CALL,
    });
    const payload = expectErrorCall(result, 'M7_EXTERNAL_MODEL_UNAVAILABLE');
    // 模块错误是工具错误，不是 AoEnvelope：无 ok / traceability / recovery_action。
    expect(Object.hasOwn(payload, 'ok')).toBe(false);
    expect(Object.hasOwn(payload, 'traceability')).toBe(false);
    expect(payload.error.recovery_action).toBeUndefined();
    expect(payload.error.message).toContain('外部新品预测模型未接入');
    expect(payload.error.message).toContain('无标准恢复动作');
    expect(Object.keys(payload)).toEqual(['error']);
    expect(JSON.stringify(payload)).not.toContain('recommendations');

    await closeServer();
    const ledger = withStore((store) => store.list('ao_transfer_allocation_ledger'));
    expect(ledger).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// hydration 失败：未知实体 → 内核未调用、零副作用
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：hydration 失败（RUNTIME_ENTITY_NOT_FOUND）', () => {
  it('8 个工具未知 id 全部为工具错误；无任何表落盘；脚本化适配器零调用', async () => {
    const model = scriptedModel();
    const client = await start({ externalModel: model });
    await client.listTools();

    const calls: readonly (readonly [RuntimeToolName, JsonObject])[] = [
      ['ao_check_audience_and_pls', { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' }],
      [
        'ao_draft_and_approve_e0',
        { action: 'save_draft', product_id: 'PROD-SYN-UNKNOWN-99', draft_payload: CLEAN_DRAFT },
      ],
      [
        'ao_eval_map_and_push',
        {
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-UNKNOWN-99',
        },
      ],
      [
        'ao_optimize_assortment',
        {
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-UNKNOWN-99',
          scene: 'store_normal',
          target_slots_k: 16,
          candidate_product_ids: ['PROD-SYN-26Q4-101'],
        },
      ],
      ['ao_issue_content_workorder', { ...M5_CALL, product_id: 'PROD-SYN-UNKNOWN-99' }],
      ['ao_review_e1_and_export_proposal', { product_id: 'PROD-SYN-UNKNOWN-99', action: 'inspect' }],
      [
        'ao_predict_channel_allocation',
        { product_ids: ['PROD-SYN-UNKNOWN-99'], candidate_entity_ids: ['SHOP-SYN-KM-01'] },
      ],
      [
        'ao_audit_channel_transfer_and_eval',
        { product_id: 'PROD-SYN-UNKNOWN-99', action: 'audit' },
      ],
    ];
    for (const [name, args] of calls) {
      const payload = expectErrorCall(
        await client.callTool({ name, arguments: args }),
        'RUNTIME_ENTITY_NOT_FOUND',
      );
      expect(payload.error.message).toContain('Phase 4');
    }
    expect(model.calls).toBe(0);

    await closeServer();
    const counts = withStore((store) =>
      OPEN_TIME_TABLES.map((table) => store.list(table).length),
    );
    expect(counts).toEqual(OPEN_TIME_TABLES.map(() => 0));
  });
});

// ---------------------------------------------------------------------------
// 共享运行态库：落盘、跨工具可见、重开存活
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：共享运行态库（落盘 / 跨工具 / 重开）', () => {
  it('8 工具共用同一 AO_RUNTIME_DB_PATH；M2→M5、M6、M7A→M7B 跨工具可见；重开后仍在', async () => {
    const model = scriptedModel();
    const client = await start({ externalModel: model });
    await client.listTools();

    // M2 save_draft → approve（同一 approval_id 状态跃迁）。
    const draft = await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
    });
    const approvalId = expectSuccessCall(draft).data!['approval_id'] as string;
    const approve = await client.callTool({
      name: 'ao_draft_and_approve_e0',
      arguments: {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: approvalId,
        reviewer_id: 'SYN-REVIEWER-01',
      },
    });
    expect(expectSuccessCall(approve).data).toMatchObject({ approval_status: 'approved' });

    // M5 读取 M2 写入的批准记录（跨工具共享同一库）。
    const workOrder = await client.callTool({
      name: 'ao_issue_content_workorder',
      arguments: M5_CALL,
    });
    const order = expectSuccessCall(workOrder);
    expect(order.data).toMatchObject({ work_order_code: 'CG-2612-00001', evidence_track: 'E0' });
    expect((order.data!['manifest'] as JsonObject)['evidence_refs']).toEqual([approvalId]);

    // M6 adopt → evolution 记录；export_proposal → 治理提案包。
    const adopt = await client.callTool({
      name: 'ao_review_e1_and_export_proposal',
      arguments: {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'adopt_v2_b',
        adopted_benefit_terms: ['合成·抱娃不勾丝'],
        approved_by: 'SYN-GOV-01',
      },
    });
    const adopted = expectSuccessCall(adopt);
    expect(adopted.data).toMatchObject({ evolution_id: 'EVOL-SYN-0001', clustering_unlocked: true });
    const exported = await client.callTool({
      name: 'ao_review_e1_and_export_proposal',
      arguments: {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'export_proposal',
        approved_by: 'SYN-GOV-01',
      },
    });
    expect(expectSuccessCall(exported).data).toMatchObject({
      evolution_id: 'EVOL-SYN-0001',
      action: 'export_proposal',
    });

    // M7A 写入路径 A 台账；M7B 能看到这些行（同一库）→ 路径不符如实报错。
    const predicted = await client.callTool({
      name: 'ao_predict_channel_allocation',
      arguments: M7_PREDICT_CALL,
    });
    const plan = expectSuccessCall(predicted);
    const recommendations = plan.data!['recommendations'] as readonly JsonObject[];
    expect(recommendations).toHaveLength(3);
    const predictedLedgerId = recommendations[0]!['ledger_id'] as string;
    expect(predictedLedgerId).toMatch(/^LEDGER-SYN-/);
    expectErrorCall(
      await client.callTool({
        name: 'ao_audit_channel_transfer_and_eval',
        arguments: {
          product_id: 'PROD-SYN-26Q4-301',
          action: 'adopt',
          ledger_id: predictedLedgerId,
          decided_by: 'SYN-OP-01',
        },
      }),
      'M7_LEDGER_PATH_MISMATCH',
    );

    // M7B audit 303 → 建议台账；adopt 按 ledger_id 采纳。
    const audit = await client.callTool({
      name: 'ao_audit_channel_transfer_and_eval',
      arguments: { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
    });
    const auditEnvelope = expectSuccessCall(audit);
    const suggestions = auditEnvelope.data!['transfer_suggestions'] as readonly JsonObject[];
    const transferLedgerId = suggestions[0]!['ledger_id'] as string;
    const transferAdopt = await client.callTool({
      name: 'ao_audit_channel_transfer_and_eval',
      arguments: {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'adopt',
        ledger_id: transferLedgerId,
        decided_by: 'SYN-OP-01',
        decision_note: '合成·采纳调拨建议',
      },
    });
    expect(expectSuccessCall(transferAdopt).data).toMatchObject({
      ledger_id: transferLedgerId,
      decision_status: 'adopted',
    });

    // 关闭后重开（同一路径）：所有记录仍在。
    await closeServer();
    const reopened = await start();
    await reopened.listTools();

    const m5Again = await reopened.callTool({
      name: 'ao_issue_content_workorder',
      arguments: M5_CALL,
    });
    // E0 批准记录跨重开存活 → 可再次签发，且序号从库内最大值继续。
    expect(expectSuccessCall(m5Again).data).toMatchObject({ work_order_code: 'CG-2612-00002' });

    const inspectAgain = await reopened.callTool({
      name: 'ao_review_e1_and_export_proposal',
      arguments: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
    });
    expect(expectSuccessCall(inspectAgain).data).toMatchObject({ evolution_id: 'EVOL-SYN-0001' });

    // 已采纳的台账跨重开存活 → 二次采纳被内核拒绝（终态）。
    expectErrorCall(
      await reopened.callTool({
        name: 'ao_audit_channel_transfer_and_eval',
        arguments: {
          product_id: 'PROD-SYN-26Q4-303',
          action: 'adopt',
          ledger_id: transferLedgerId,
          decided_by: 'SYN-OP-02',
        },
      }),
      'M7_LEDGER_ALREADY_DECIDED',
    );
    // 已批准的 E0 跨重开存活 → 再次 approve 被拒（终态）。
    expectErrorCall(
      await reopened.callTool({
        name: 'ao_draft_and_approve_e0',
        arguments: {
          action: 'approve',
          product_id: 'PROD-SYN-26Q4-001',
          approval_id: approvalId,
          reviewer_id: 'SYN-REVIEWER-02',
        },
      }),
      'E0_APPROVAL_STATE_INVALID',
    );

    await closeServer();
    expect(existsSync(dbPath), '共享运行态库应只落在注入的 AO_RUNTIME_DB_PATH').toBe(true);
    const counts = withStore((store) => ({
      approvals: store.list('ao_e0_ai_draft_approval').length,
      plans: store.list('ao_assortment_plan').length,
      orders: store.list('ao_content_work_order').length,
      evolutions: store.list('ao_e1_benefit_evolution').length,
      ledger: store.list('ao_transfer_allocation_ledger').length,
    }));
    expect(counts).toEqual({
      approvals: 1,
      plans: 0,
      orders: 2,
      evolutions: 1,
      ledger: 4,
    });
  });

  it('M7A 脚本化适配器成功：pre_launch_only、模型版本透出、3 行台账落盘', async () => {
    const model = scriptedModel();
    const client = await start({ externalModel: model });
    await client.listTools();

    const result = await client.callTool({
      name: 'ao_predict_channel_allocation',
      arguments: M7_PREDICT_CALL,
    });
    const envelope = expectSuccessCall(result);
    expect(model.calls).toBe(1);
    expect(envelope.data).toMatchObject({
      feature_scope: 'pre_launch_only',
      external_model_version: MODEL_VERSION,
      persisted_ledger_count: 3,
    });
    expect(envelope.traceability['external_model_version']).toBe(MODEL_VERSION);
    expect(
      new Set(
        (envelope.data!['recommendations'] as readonly JsonObject[]).map(
          (item) => item['priority_tier'],
        ),
      ).size,
    ).toBeGreaterThan(0);

    await closeServer();
    const ledger = withStore((store) => store.list('ao_transfer_allocation_ledger'));
    expect(ledger).toHaveLength(3);
    for (const record of ledger) {
      const data = record.data as { path_type?: unknown; feature_scope?: unknown };
      expect(data.path_type).toBe('A_pre_launch');
      expect(data.feature_scope).toBe('pre_launch_only');
    }
  });
});

// ---------------------------------------------------------------------------
// AO-P2-03：AO_RUNTIME_DB_PATH 注入与缺失 Fail-Closed
// ---------------------------------------------------------------------------

describe('ao-runtime-mcp：AO_RUNTIME_DB_PATH 注入（AO-P2-03）', () => {
  it('注入临时库路径 → 需写库工具可落盘；缺库路径 → AO_RUNTIME_DB_PATH_MISSING（无默认路径）', async () => {
    const injected = await start();
    const ok = await injected.callTool({
      name: 'ao_check_audience_and_pls',
      arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
    });
    expect(expectSuccessCall(ok).data).toMatchObject({ gate_status: 'full' });

    const missing = await start({ env: {} });
    const payload = expectErrorCall(
      await missing.callTool({
        name: 'ao_check_audience_and_pls',
        arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
      }),
      'AO_RUNTIME_DB_PATH_MISSING',
    );
    expect(payload.error.message).toContain('AO_RUNTIME_DB_PATH');
    expect(JSON.stringify(payload)).not.toContain('assessment_id');
  });

  it('注入的 env 优先于 process.env：process.env 有值但注入 {} 时仍 Fail-Closed', async () => {
    const saved = process.env[RUNTIME_DB_PATH_ENV];
    process.env[RUNTIME_DB_PATH_ENV] = dbPath;
    try {
      const missing = await start({ env: {} });
      expectErrorCall(
        await missing.callTool({
          name: 'ao_check_audience_and_pls',
          arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
        }),
        'AO_RUNTIME_DB_PATH_MISSING',
      );
    } finally {
      if (saved === undefined) {
        delete process.env[RUNTIME_DB_PATH_ENV];
      } else {
        process.env[RUNTIME_DB_PATH_ENV] = saved;
      }
    }
  });

  it('不传 options 时读取 process.env：无注入 → 需写库工具 AO_RUNTIME_DB_PATH_MISSING', async () => {
    const saved = process.env[RUNTIME_DB_PATH_ENV];
    delete process.env[RUNTIME_DB_PATH_ENV];
    try {
      // 不传 options（含 now）：默认读取 process.env，时钟走内核默认。
      const client = await connectTo(createAoRuntimeServer());
      expectErrorCall(
        await client.callTool({
          name: 'ao_check_audience_and_pls',
          arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' },
        }),
        'AO_RUNTIME_DB_PATH_MISSING',
      );
    } finally {
      if (saved !== undefined) process.env[RUNTIME_DB_PATH_ENV] = saved;
    }
  });

  it('只读 M3（push none）缺库仍可评估；Q4 放行必须落审计 → M3_STORE_REQUIRED', async () => {
    const client = await start({ env: {} });
    const readOnly = await client.callTool({
      name: 'ao_eval_map_and_push',
      arguments: {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        proposed_discount: 0.82,
      },
    });
    expect(expectSuccessCall(readOnly).data).toMatchObject({ quadrant: 'Q1' });

    const q4 = await client.callTool({
      name: 'ao_eval_map_and_push',
      arguments: {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-014',
        push_target: 'M5',
        q4_override_reason: '合成·Q4 红区人工放行理由（足够十个字符）',
        operator_id: 'SYN-OP-01',
      },
    });
    // 模块错误（M3_STORE_REQUIRED）如实透出，绝不静默改用默认路径。
    expectErrorCall(q4, 'M3_STORE_REQUIRED');
    expect(existsSync(dbPath)).toBe(false);
  });

  it('关闭是幂等的：连续两次 close 不抛错', async () => {
    const created = createAoRuntimeServer({ env: { [RUNTIME_DB_PATH_ENV]: dbPath }, now: fixedNow });
    servers.push(created);
    await created.close();
    await created.close();
  });
});

// ---------------------------------------------------------------------------
// §2.5 outputSchema 结构断言工具（不引入 ajv；与 tools.test.ts 同口径）
// ---------------------------------------------------------------------------

function collectSchemaViolations(
  value: unknown,
  schema: RuntimeJsonSchema,
  path: string,
): string[] {
  const violations: string[] = [];
  const typeViolation = checkType(value, schema.type);
  if (typeViolation !== null) return [`${path}: ${typeViolation}`];
  if (schema.const !== undefined && value !== schema.const) {
    violations.push(`${path}: 常量不符，期望 ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    violations.push(`${path}: 取值 ${JSON.stringify(value)} 不在 enum 内`);
  }
  if (isJsonObject(value)) {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) violations.push(`${path}: 缺少必填键 ${key}`);
    }
    for (const [key, propertySchema] of Object.entries(schema.properties ?? {})) {
      if (Object.hasOwn(value, key)) {
        violations.push(...collectSchemaViolations(value[key], propertySchema, `${path}/${key}`));
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      violations.push(
        ...collectSchemaViolations(item, schema.items as RuntimeJsonSchema, `${path}[${index}]`),
      );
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

function checkType(value: unknown, type: RuntimeJsonSchema['type']): string | null {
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

/** 规范化 JSON 序列化（递归排序对象键）：SDK 客户端会按 zod 形状重排键序。 */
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