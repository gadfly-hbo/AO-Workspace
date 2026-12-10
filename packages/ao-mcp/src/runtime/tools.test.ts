/**
 * 运行态 8 工具 handler 单元测试（`runtime/tools.ts`，分段 B2）。
 *
 * 不经 MCP，直接断言 handler 的映射契约（spec §16.2 统一 handler 契约）：
 * - 成功：`{ ok:true, output:<完整 AoEnvelope>, structuredContent:<envelope.data> }`，
 *   且 `output` 就是 CLI `--json` / MCP `content[0].text` 将序列化的对象；
 * - Fail-Closed：`{ ok:false, output:<完整失败信封> }`，**不补** `anomaly_tag` 等伪造字段、
 *   不携带 `structuredContent`（R1）；
 * - 模块错误（M1–M7 KernelError，18 码，均不在 7 类 Fail-Closed 内）：
 *   `{ ok:false, output:{ error:{ code, message } } }`，消息解释且无标准恢复动作；
 * - hydration 失败（未知实体 / 入参不符）：`RUNTIME_ENTITY_NOT_FOUND` / `RUNTIME_INPUT_INVALID`，
 *   内核未被调用（零落盘、零适配器调用）；
 * - 运行态库打开失败：透传 ao-core `RuntimeStoreError` 码（如 `AO_RUNTIME_DB_PATH_MISSING`），
 *   绝不回落到默认路径；
 * - 未预期异常不吞：原样抛出，交给 `server.ts` 兜底 `TOOL_INTERNAL_ERROR`。
 *
 * §2.5 `outputSchema` 与信封的调和（R2）：成功时 `structuredContent` = 成功 `data`；
 * 8 个工具中 `ao_audit_channel_transfer_and_eval` 的 §2.5 `outputSchema` 只描述 `audit`
 * 动作的输出，采纳 / 驳回 / 偏差导出是动作专属输出，无法通过同一 Schema 校验，
 * 故该工具不声明 `outputSchema`（详见 `server.test.ts` 的同名说明与本文件断言）。
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUNTIME_DB_PATH_ENV, RuntimeStoreError } from '@ao/core';
import type {
  M7ExternalPortraitProvider,
  M7InferenceRequest,
  RuntimeStore,
} from '@ao/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RUNTIME_TOOL_NAMES, RUNTIME_TOOL_SCHEMA_BY_NAME } from '../schemas/runtime.js';
import type { RuntimeJsonSchema, RuntimeToolName } from '../schemas/runtime.js';
import type { ToolDefinition, ToolInvocationResult } from '../server.js';
import { createSyntheticRuntimeBundleSource } from './bundles.js';
import { openSharedRuntimeStore } from './deps.js';
import { createRuntimeTools } from './tools.js';
import type { RuntimeToolContext } from './tools.js';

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

let root: string;
let store: RuntimeStore;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-runtime-b2-tools-'));
  store = openStore(join(root, 'runtime', 'runtime.db'));
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

function openStore(path: string): RuntimeStore {
  return openSharedRuntimeStore(
    { [RUNTIME_DB_PATH_ENV]: path },
    { extraRepoRoots: [], now: fixedNow },
  );
}

interface ExtraContext {
  readonly externalModel?: M7ExternalPortraitProvider;
  readonly getStore?: () => RuntimeStore;
}

function makeTools(extra: ExtraContext = {}): readonly ToolDefinition[] {
  const context: RuntimeToolContext = {
    bundleSource: createSyntheticRuntimeBundleSource(),
    getStore: extra.getStore ?? (() => store),
    now: fixedNow,
    // 注入真实适配器时须同时声明其模型版本（内核校验响应版本与溯源声明一致）。
    ...(extra.externalModel === undefined
      ? {}
      : {
          externalModel: extra.externalModel,
          traceability: { external_model_version: MODEL_VERSION },
        }),
  };
  return createRuntimeTools(context);
}

async function invoke(
  tools: readonly ToolDefinition[],
  name: RuntimeToolName,
  args: Readonly<Record<string, unknown>>,
): Promise<ToolInvocationResult> {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`未注册运行态工具：${name}`);
  return await tool.handler(args);
}

function expectSuccessEnvelope(result: ToolInvocationResult): {
  readonly envelope: Readonly<Record<string, unknown>>;
  readonly data: Readonly<Record<string, unknown>>;
} {
  expect(
    result.ok,
    `成功路径 result.ok 必须为 true：${JSON.stringify(result.output)}`,
  ).toBe(true);
  if (!result.ok) throw new Error('期望成功结果');
  expect(Object.hasOwn(result, 'structuredContent')).toBe(true);
  const envelope = result.output as Readonly<Record<string, unknown>>;
  expect(Object.keys(envelope)).toEqual(['ok', 'data', 'error', 'traceability']);
  expect(envelope['ok']).toBe(true);
  expect(envelope['error']).toBeNull();
  const traceability = envelope['traceability'] as Readonly<Record<string, unknown>>;
  expect(Object.keys(traceability)).toEqual([...TRACEABILITY_KEYS]);
  for (const key of TRACEABILITY_KEYS) {
    expect(typeof traceability[key], `traceability.${key}`).toBe('string');
  }
  const data = envelope['data'] as Readonly<Record<string, unknown>>;
  // R2：structuredContent 就是信封的 data（同一引用，不复制、不包裹）。
  expect(result.structuredContent).toBe(data);
  // CLI≡MCP 不变式：output 是 content[0].text / --json 将序列化的对象。
  expect(JSON.parse(JSON.stringify(envelope))).toEqual(envelope);
  return { envelope, data };
}

interface ParsedFailureEnvelope {
  readonly data: Readonly<Record<string, unknown>> | null;
  readonly error: { readonly code: string; readonly message: string; readonly recovery_action: string };
  readonly traceability: Readonly<Record<string, unknown>>;
}

function expectFailureEnvelope(
  result: ToolInvocationResult,
  code: string,
): ParsedFailureEnvelope {
  expect(result.ok, 'Fail-Closed 路径 result.ok 必须为 false').toBe(false);
  expect(
    Object.hasOwn(result, 'structuredContent'),
    'R1：错误结果不得携带 structuredContent',
  ).toBe(false);
  const envelope = result.output as Readonly<Record<string, unknown>>;
  expect(Object.keys(envelope)).toEqual(['ok', 'data', 'error', 'traceability']);
  expect(envelope['ok']).toBe(false);
  const error = envelope['error'] as ParsedFailureEnvelope['error'];
  expect(error.code).toBe(code);
  expect(typeof error.message).toBe('string');
  expect(error.message.length).toBeGreaterThan(0);
  expect(typeof error.recovery_action).toBe('string');
  expect(error.recovery_action.length).toBeGreaterThan(0);
  const traceability = envelope['traceability'] as Readonly<Record<string, unknown>>;
  expect(Object.keys(traceability)).toEqual([...TRACEABILITY_KEYS]);
  expect(envelope['data'] === null || typeof envelope['data'] === 'object').toBe(true);
  return {
    data: envelope['data'] as ParsedFailureEnvelope['data'],
    error,
    traceability,
  };
}

function expectToolError(
  result: ToolInvocationResult,
  code: string,
): { readonly code: string; readonly message: string } {
  expect(result.ok).toBe(false);
  expect(
    Object.hasOwn(result, 'structuredContent'),
    '工具错误同样不得携带 structuredContent（R1）',
  ).toBe(false);
  const output = result.output as Readonly<Record<string, unknown>>;
  expect(Object.keys(output)).toEqual(['error']);
  const error = output['error'] as { readonly code: string; readonly message: string };
  expect(error.code).toBe(code);
  expect(typeof error.message).toBe('string');
  expect(error.message.length).toBeGreaterThan(0);
  return error;
}

/** 计数型脚本化外部模型（MOCK-07 ① 的预测响应；测试替身，不入生产）。 */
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
// 工具装配：Schema 一律指向 §2.5 单一真源
// ---------------------------------------------------------------------------

describe('createRuntimeTools：8 工具装配与 Schema 单一真源', () => {
  it('返回恰好 8 个工具，命名与顺序与 §2.5 的 1–8 一致', () => {
    const tools = makeTools();
    expect(tools).toHaveLength(8);
    expect(tools.map((tool) => tool.name)).toEqual([...RUNTIME_TOOL_NAMES]);
  });

  it('description / inputSchema 与单一真源同引用；outputSchema 除审计工具外同引用', () => {
    const tools = makeTools();
    for (const tool of tools) {
      const source = RUNTIME_TOOL_SCHEMA_BY_NAME[tool.name as RuntimeToolName];
      expect(tool.name).toBe(source.name);
      expect(tool.description).toBe(source.description);
      expect(tool.inputSchema).toBe(source.inputSchema);
      if (tool.name === 'ao_audit_channel_transfer_and_eval') {
        // §2.5 该工具的 outputSchema 只描述 audit 动作；采纳 / 驳回 / 导出偏差为动作专属输出。
        expect(tool.outputSchema).toBeUndefined();
      } else {
        expect(tool.outputSchema).toBe(source.outputSchema);
      }
    }
  });

  it('每个工具都注册了可直接调用的 handler（不抛 TypeError）', () => {
    const tools = makeTools();
    for (const tool of tools) {
      expect(typeof tool.handler).toBe('function');
    }
  });
});

// ---------------------------------------------------------------------------
// 成功路径：信封 + structuredContent = data（§16.2 R2）
// ---------------------------------------------------------------------------

describe('成功路径：output=完整信封、structuredContent=envelope.data', () => {
  it('M1 SHOP-SYN-KM-01 → full、四绿灯、进入 M3，快照落盘', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_check_audience_and_pls', {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      view_mode: 'sensitive',
    });
    const { envelope, data } = expectSuccessEnvelope(result);
    expect(data).toMatchObject({
      gate_status: 'full',
      allow_enter_m3: true,
      platform_lights: {
        age_light: 'green',
        sex_light: 'green',
        ios_light: 'green',
        province_light: 'green',
      },
    });
    expect(typeof data['assessment_id']).toBe('string');
    expect(typeof data['pls_code']).toBe('string');
    expect((envelope['traceability'] as Record<string, unknown>)['external_model_version']).toBe(
      'N/A',
    );
    // 注入固定时钟：executed_at 可重放。
    expect((envelope['traceability'] as Record<string, unknown>)['executed_at']).toBe(NOW);
    expect(store.list('ao_pls_assessment_snapshot')).toHaveLength(1);
  });

  it('未注入时钟时使用内核默认时钟（executed_at 为真实 ISO 时间）', async () => {
    const tools = createRuntimeTools({
      bundleSource: createSyntheticRuntimeBundleSource(),
      getStore: () => store,
    });
    const { envelope } = expectSuccessEnvelope(
      await invoke(tools, 'ao_check_audience_and_pls', {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        persist_snapshot: false,
      }),
    );
    expect((envelope['traceability'] as Record<string, unknown>)['executed_at']).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it('M1 persist_snapshot=false 时为纯只读（零落盘）', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_check_audience_and_pls', {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      persist_snapshot: false,
    });
    expectSuccessEnvelope(result);
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
  });

  it('M2 save_draft → ai_draft；approve → approved（同一 approval_id 状态跃迁）', async () => {
    const tools = makeTools();
    const drafted = expectSuccessEnvelope(
      await invoke(tools, 'ao_draft_and_approve_e0', {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-001',
        draft_payload: CLEAN_DRAFT,
      }),
    );
    expect(drafted.data).toMatchObject({
      approval_id: 'APPR-SYN-0001',
      approval_status: 'ai_draft',
      badge_stage: 'V1_E0_ONLY',
      fabrication_check_passed: true,
      fabrication_violations: [],
    });
    const approved = expectSuccessEnvelope(
      await invoke(tools, 'ao_draft_and_approve_e0', {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: 'APPR-SYN-0001',
        reviewer_id: 'SYN-REVIEWER-01',
        review_note: '合成·审核通过',
      }),
    );
    expect(approved.data).toMatchObject({
      approval_id: 'APPR-SYN-0001',
      approval_status: 'approved',
    });
    expect(store.list('ao_e0_ai_draft_approval')).toHaveLength(1);
  });

  it('M3 CASE-SYN-M3-01（KM × 011 × 0.82 推 M4）→ Q1 成功推送', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_eval_map_and_push', {
      direction: 'person_to_product',
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-26Q4-011',
      proposed_discount: 0.82,
      push_target: 'M4',
    });
    const { data } = expectSuccessEnvelope(result);
    expect(data).toMatchObject({
      quadrant: 'Q1',
      feature_scope_used: 'post_launch_full',
      discount_floor_applied: 0.7,
      pushed: true,
      size_warning: true,
    });
  });

  it('M4 16 款初始货盘 × K=16 → plan 落盘', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_optimize_assortment', {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      scene: 'store_normal',
      target_slots_k: 16,
      candidate_product_ids: [...M4_SELECTED_IDS],
      auto_replace_risks: false,
    });
    const { data } = expectSuccessEnvelope(result);
    expect(data['selected_count']).toBe(16);
    expect(typeof data['plan_id']).toBe('string');
    expect(data['live_sequence_4stage']).toBeNull();
    expect(store.list('ao_assortment_plan')).toHaveLength(1);
  });

  it('M5 已批准 E0 → 签发 CG-YYMM-NNNNN 工单并落盘', async () => {
    const tools = makeTools();
    await invoke(tools, 'ao_draft_and_approve_e0', {
      action: 'save_draft',
      product_id: 'PROD-SYN-26Q4-001',
      draft_payload: CLEAN_DRAFT,
    });
    await invoke(tools, 'ao_draft_and_approve_e0', {
      action: 'approve',
      product_id: 'PROD-SYN-26Q4-001',
      approval_id: 'APPR-SYN-0001',
      reviewer_id: 'SYN-REVIEWER-01',
    });
    const result = await invoke(tools, 'ao_issue_content_workorder', M5_CALL);
    const { data } = expectSuccessEnvelope(result);
    expect(data['work_order_code']).toBe('CG-2612-00001');
    expect(data['evidence_track']).toBe('E0');
    expect(store.list('ao_content_work_order')).toHaveLength(1);
  });

  it('M6 PROD-SYN-26Q4-203（25 天 / 45 条）→ 解锁聚类 + high_score_low_sale', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_review_e1_and_export_proposal', {
      product_id: 'PROD-SYN-26Q4-203',
      action: 'inspect',
    });
    const { data } = expectSuccessEnvelope(result);
    expect(data).toMatchObject({
      scope: 'product_global_only',
      clustering_unlocked: true,
      anomaly_tag: 'high_score_low_sale',
      evolution_id: null,
      governance_proposal_bundle: null,
    });
    expect(data['new_positive_terms']).toEqual([
      '合成·抱娃不勾丝',
      '合成·机洗不起球',
      '合成·轻但不塌',
    ]);
    // inspect 是只读巡检：不落盘。
    expect(store.list('ao_e1_benefit_evolution')).toEqual([]);
  });

  it('M7A 脚本化适配器 → 3 条推荐、pre_launch_only、模型版本透出、3 行台账', async () => {
    const model = scriptedModel();
    const tools = makeTools({ externalModel: model });
    const result = await invoke(tools, 'ao_predict_channel_allocation', M7_PREDICT_CALL);
    const { envelope, data } = expectSuccessEnvelope(result);
    expect(model.calls).toBe(1);
    expect(data['feature_scope']).toBe('pre_launch_only');
    expect(data['external_model_version']).toBe(MODEL_VERSION);
    expect((envelope['traceability'] as Record<string, unknown>)['external_model_version']).toBe(
      MODEL_VERSION,
    );
    const recommendations = data['recommendations'] as readonly Record<string, unknown>[];
    expect(recommendations).toHaveLength(3);
    expect(new Set(recommendations.map((item) => item['product_id']))).toEqual(
      new Set(['PROD-SYN-26Q4-301']),
    );
    expect(new Set(recommendations.map((item) => item['target_entity_id']))).toEqual(
      new Set(['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05']),
    );
    for (const item of recommendations) {
      expect(typeof item['ledger_id']).toBe('string');
      expect(['S', 'A', 'B']).toContain(item['priority_tier']);
    }
    expect(store.list('ao_transfer_allocation_ledger')).toHaveLength(3);
    expect(data['persisted_ledger_count']).toBe(3);
  });

  it('M7A persist_ledger=false → 返回推荐但不落盘', async () => {
    const tools = makeTools({ externalModel: scriptedModel() });
    const result = await invoke(tools, 'ao_predict_channel_allocation', {
      ...M7_PREDICT_CALL,
      persist_ledger: false,
    });
    const { data } = expectSuccessEnvelope(result);
    expect(data['recommendations']).toHaveLength(3);
    expect(data['persisted_ledger_count']).toBe(0);
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
  });

  it('M7B audit PROD-SYN-26Q4-303（UV 2650）→ 一条 pending 调拨建议；audit 数据符合 §2.5', async () => {
    const tools = makeTools();
    const result = await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
      product_id: 'PROD-SYN-26Q4-303',
      action: 'audit',
    });
    const { data } = expectSuccessEnvelope(result);
    expect(data['buyer_uv']).toBe(2650);
    const suggestions = data['transfer_suggestions'] as readonly Record<string, unknown>[];
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      source_shop_id: 'SHOP-SYN-KM-01',
      source_match_score: 38,
      target_shop_id: 'SHOP-SYN-CD-02',
      target_match_score: 76,
      match_delta: 38,
      decision_status: 'pending',
    });
    expect(data['deviation_eval']).toBeNull();
    // §2.5 的 outputSchema 只覆盖 audit 动作：该动作输出逐项符合 required / enum / const。
    const violations = collectSchemaViolations(
      data,
      RUNTIME_TOOL_SCHEMA_BY_NAME['ao_audit_channel_transfer_and_eval'].outputSchema,
      'ao_audit_channel_transfer_and_eval/audit',
    );
    expect(violations).toEqual([]);
  });

  it('M7B adopt（按 audit 写入的 ledger_id）→ 采纳输出为动作专属形状（§2.5 Schema 不适用）', async () => {
    const tools = makeTools();
    const audit = expectSuccessEnvelope(
      await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'audit',
      }),
    );
    const suggestions = audit.data['transfer_suggestions'] as readonly Record<string, unknown>[];
    const ledgerId = suggestions[0]!['ledger_id'] as string;
    const adopt = expectSuccessEnvelope(
      await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'adopt',
        ledger_id: ledgerId,
        decided_by: 'SYN-OP-01',
        decision_note: '合成·采纳调拨建议',
      }),
    );
    expect(adopt.data).toMatchObject({
      ledger_id: ledgerId,
      action: 'adopt',
      decision_status: 'adopted',
      decided_by: 'SYN-OP-01',
    });
    // 规格 ↔ 内核差异证据：采纳输出不含 buyer_uv / transfer_suggestions / deviation_eval，
    // 若仍声明 §2.5 outputSchema，SDK 客户端会按 audit 形状校验失败（-32602）。
    expect(Object.hasOwn(adopt.data, 'buyer_uv')).toBe(false);
    expect(Object.hasOwn(adopt.data, 'transfer_suggestions')).toBe(false);
    expect(Object.hasOwn(adopt.data, 'deviation_eval')).toBe(false);
    const violations = collectSchemaViolations(
      adopt.data,
      RUNTIME_TOOL_SCHEMA_BY_NAME['ao_audit_channel_transfer_and_eval'].outputSchema,
      'ao_audit_channel_transfer_and_eval/adopt',
    );
    expect(violations.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Fail-Closed：完整失败信封、不补伪造字段、无 structuredContent（R1）
// ---------------------------------------------------------------------------

describe('Fail-Closed：失败信封按内核原样透出（不算改、不补 anomaly_tag）', () => {
  it('M1 proxy（ACC-SYN-DY-003）→ PROXY_SCORE_DISABLED，跨平台总分严格 null', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_check_audience_and_pls', {
        entity_type: 'channel_account',
        entity_id: 'ACC-SYN-DY-003',
      }),
      'PROXY_SCORE_DISABLED',
    );
    expect(error.recovery_action).toBe('SHOW_SINGLE_PLATFORM_ONLY_NO_FUSED_SCORE');
    expect(data).toMatchObject({ gate_status: 'proxy', allow_enter_m3: true });
    expect((data as Record<string, unknown>)['cross_platform_scores']).toBeNull();
    expect((data as Record<string, unknown>)['pls_code']).toBeNull();
  });

  it('M1 unsupported（SHOP-SYN-GZ-04）→ UNSUPPORTED_ENTITY，阻断进入 M3', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_check_audience_and_pls', {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-GZ-04',
      }),
      'UNSUPPORTED_ENTITY',
    );
    expect(error.recovery_action).toBe('BLOCK_M3_AND_EXPLAIN_CONFLICT');
    expect((data as Record<string, unknown>)['gate_status']).toBe('unsupported');
    expect((data as Record<string, unknown>)['allow_enter_m3']).toBe(false);
  });

  it('M3 DISCOUNT_BELOW_70（012 未上市 × 0.65）→ 只读 F、不推送，诊断只含真实计算值', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-012',
        proposed_discount: 0.65,
        push_target: 'M4',
      }),
      'DISCOUNT_BELOW_70',
    );
    expect(error.recovery_action).toBe('REJECT_AND_REQUIRE_DISCOUNT_AT_LEAST_0_70');
    // 内核在此路径仍在诊断上下文里给出真实分值与只读 F 口径（真实计算值，非编造）；
    // 关键语义是「不推送」：pushed=false 且折率底线如实披露。
    expect(data).toMatchObject({
      feature_scope_used: 'pre_launch_f_only',
      discount_floor_applied: 0.7,
      pushed: false,
      proposed_discount: 0.65,
    });
  });

  it('M3 UNSUPPORTED_ENTITY（GZ-04 × 011）→ 阻断且无任何分数', async () => {
    const tools = makeTools();
    const { data } = expectFailureEnvelope(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-GZ-04',
        product_id: 'PROD-SYN-26Q4-011',
        push_target: 'none',
      }),
      'UNSUPPORTED_ENTITY',
    );
    expect(JSON.stringify(data)).not.toMatch(/m_score|a_score|quadrant|breakdown/);
  });

  it('M5 E0_NOT_APPROVED → 阻断签发、零工单', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_issue_content_workorder', M5_CALL),
      'E0_NOT_APPROVED',
    );
    expect(error.recovery_action).toBe('STOP_AND_RENDER_E0_APPROVAL_CARD');
    expect(data).toMatchObject({ required_approval_status: 'approved' });
    expect(store.list('ao_content_work_order')).toEqual([]);
  });

  it('M6 PROD-SYN-26Q4-201（10 天）→ CLUSTERING_GATE_UNMET，仅披露差距、无评价词', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_review_e1_and_export_proposal', {
        product_id: 'PROD-SYN-26Q4-201',
        action: 'inspect',
      }),
      'CLUSTERING_GATE_UNMET',
    );
    expect(error.recovery_action).toBe('KEEP_CLUSTERING_LOCKED_AND_DISCLOSE_GAP');
    expect(data).toMatchObject({ gap_days: 4, gap_reviews: 0, clustering_unlocked: false });
    // O-11：失败数据不得补 anomaly_tag 或任何评价词聚类结果。
    expect(Object.hasOwn(data as Record<string, unknown>, 'anomaly_tag')).toBe(false);
    expect(Object.hasOwn(data as Record<string, unknown>, 'new_positive_terms')).toBe(false);
    expect(JSON.stringify(data)).not.toContain('合成·上身轻');
  });

  it('M7B INSUFFICIENT_UV_SAMPLE（302 / UV 1420）→ 三键诊断、无匹配分 / 调拨 / MAE', async () => {
    const tools = makeTools();
    const { data, error } = expectFailureEnvelope(
      await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-302',
        action: 'audit',
      }),
      'INSUFFICIENT_UV_SAMPLE',
    );
    expect(error.recovery_action).toBe('DISPLAY_SAMPLE_INSUFFICIENT_AND_STOP');
    expect(data).toEqual({ product_id: 'PROD-SYN-26Q4-302', current_uv: 1420, required_uv: 2000 });
    expect(JSON.stringify(data)).not.toMatch(/match_score|transfer|mae_dim|report_id/);
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 模块错误：18 码不在 7 类 Fail-Closed 内 → 工具错误 + 解释
// ---------------------------------------------------------------------------

describe('模块错误映射：内核 KernelError → 工具错误（无标准恢复动作）', () => {
  it('M7A 默认 Fail-Closed 桩 → M7_EXTERNAL_MODEL_UNAVAILABLE，零推荐零台账', async () => {
    const tools = makeTools();
    const error = expectToolError(
      await invoke(tools, 'ao_predict_channel_allocation', M7_PREDICT_CALL),
      'M7_EXTERNAL_MODEL_UNAVAILABLE',
    );
    expect(error.message).toContain('外部新品预测模型未接入');
    expect(error.message).toContain('无标准恢复动作');
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('M7B adopt 未知 ledger_id → M7_LEDGER_NOT_FOUND（终态不写入）', async () => {
    const tools = makeTools();
    const error = expectToolError(
      await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'adopt',
        ledger_id: 'LEDGER-SYN-MISSING',
        decided_by: 'SYN-OP-01',
      }),
      'M7_LEDGER_NOT_FOUND',
    );
    expect(error.message).toContain('无标准恢复动作');
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
  });

  it('M7B export_deviation（303 无历史预测）→ M7_PREDICTION_HISTORY_MISSING', async () => {
    const tools = makeTools();
    expectToolError(
      await invoke(tools, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'export_deviation',
      }),
      'M7_PREDICTION_HISTORY_MISSING',
    );
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('M2 approve 未知 approval_id → E0_APPROVAL_NOT_FOUND', async () => {
    const tools = makeTools();
    expectToolError(
      await invoke(tools, 'ao_draft_and_approve_e0', {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: 'APPR-SYN-MISSING',
        reviewer_id: 'SYN-REVIEWER-01',
      }),
      'E0_APPROVAL_NOT_FOUND',
    );
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// hydration 失败：未知实体 / 入参不符 → 内核不被调用、零副作用
// ---------------------------------------------------------------------------

describe('hydration 失败映射：RUNTIME_ENTITY_NOT_FOUND / RUNTIME_INPUT_INVALID', () => {
  it.each([
    ['ao_check_audience_and_pls', { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' }],
    ['ao_draft_and_approve_e0', { action: 'save_draft', product_id: 'PROD-SYN-UNKNOWN-99', draft_payload: CLEAN_DRAFT }],
    ['ao_eval_map_and_push', { direction: 'person_to_product', entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', product_id: 'PROD-SYN-UNKNOWN-99' }],
    ['ao_optimize_assortment', { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99', scene: 'store_normal', target_slots_k: 16, candidate_product_ids: ['PROD-SYN-26Q4-101'] }],
    ['ao_issue_content_workorder', { ...M5_CALL, product_id: 'PROD-SYN-UNKNOWN-99' }],
    ['ao_review_e1_and_export_proposal', { product_id: 'PROD-SYN-UNKNOWN-99', action: 'inspect' }],
    ['ao_predict_channel_allocation', { product_ids: ['PROD-SYN-UNKNOWN-99'], candidate_entity_ids: ['SHOP-SYN-KM-01'] }],
    ['ao_audit_channel_transfer_and_eval', { product_id: 'PROD-SYN-UNKNOWN-99', action: 'audit' }],
  ] as const)('%s 未知 id → RUNTIME_ENTITY_NOT_FOUND，且零落盘', async (name, args) => {
    const model = scriptedModel();
    const tools = makeTools({ externalModel: model });
    const error = expectToolError(
      await invoke(tools, name as RuntimeToolName, args as Readonly<Record<string, unknown>>),
      'RUNTIME_ENTITY_NOT_FOUND',
    );
    expect(error.message).toContain('Phase 4');
    expect(model.calls).toBe(0);
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
    expect(store.list('ao_assortment_plan')).toEqual([]);
    expect(store.list('ao_content_work_order')).toEqual([]);
    expect(store.list('ao_e1_benefit_evolution')).toEqual([]);
    expect(store.list('ao_transfer_allocation_ledger')).toEqual([]);
    expect(store.list('ao_model_deviation_report')).toEqual([]);
  });

  it('入参不符（M1 compare 非空 / M2 缺 reviewer）→ RUNTIME_INPUT_INVALID，内核未被调用', async () => {
    const tools = makeTools();
    expectToolError(
      await invoke(tools, 'ao_check_audience_and_pls', {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        compare_entity_ids: ['SHOP-SYN-CD-02'],
      }),
      'RUNTIME_INPUT_INVALID',
    );
    expectToolError(
      await invoke(tools, 'ao_draft_and_approve_e0', {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: 'APPR-SYN-0001',
      }),
      'RUNTIME_INPUT_INVALID',
    );
    expect(store.list('ao_pls_assessment_snapshot')).toEqual([]);
    expect(store.list('ao_e0_ai_draft_approval')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 共享运行态库：打开失败如实透传、未预期异常不吞
// ---------------------------------------------------------------------------

describe('运行态库打开失败与异常边界', () => {
  function missingPathStore(): RuntimeStore {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_PATH_MISSING',
      '环境变量 AO_RUNTIME_DB_PATH 未设置；AO Runtime 数据库路径必须由该变量注入',
    );
  }

  it('库路径缺失 → 需写库的 M1/M2 返回 AO_RUNTIME_DB_PATH_MISSING（绝不回落默认路径）', async () => {
    const tools = makeTools({ getStore: missingPathStore });
    for (const [name, args] of [
      ['ao_check_audience_and_pls', { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' }],
      ['ao_draft_and_approve_e0', { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT }],
    ] as const) {
      const error = expectToolError(
        await invoke(tools, name, args as Readonly<Record<string, unknown>>),
        'AO_RUNTIME_DB_PATH_MISSING',
      );
      expect(error.message).toContain('AO_RUNTIME_DB_PATH');
    }
  });

  it('只读 M3（push none）无需库；Q4 放行必须落审计 → M3_STORE_REQUIRED', async () => {
    const tools = makeTools({ getStore: missingPathStore });
    const readOnly = expectSuccessEnvelope(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        proposed_discount: 0.82,
        push_target: 'none',
      }),
    );
    expect(readOnly.data['quadrant']).toBe('Q1');
    expectToolError(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-014',
        push_target: 'M5',
        q4_override_reason: '合成·Q4 红区人工放行理由（足够十个字符）',
        operator_id: 'SYN-OP-01',
      }),
      'M3_STORE_REQUIRED',
    );
  });

  it('M4 persist_plan=false 时不取运行态库（纯推演，零落盘）', async () => {
    const tools = makeTools({ getStore: missingPathStore });
    const result = expectSuccessEnvelope(
      await invoke(tools, 'ao_optimize_assortment', {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        scene: 'store_normal',
        target_slots_k: 16,
        candidate_product_ids: [...M4_SELECTED_IDS],
        persist_plan: false,
      }),
    );
    expect(result.data['selected_count']).toBe(16);
    expect(store.list('ao_assortment_plan')).toEqual([]);
  });

  it('M3 取库时的非 RuntimeStoreError 异常不被吞（保留给 server 兜底）', async () => {
    const tools = makeTools({
      getStore: () => {
        throw new Error('合成·M3 库故障');
      },
    });
    expect(() =>
      tools
        .find((tool) => tool.name === 'ao_eval_map_and_push')!
        .handler({
          direction: 'person_to_product',
          entity_type: 'shop',
          entity_id: 'SHOP-SYN-KM-01',
          product_id: 'PROD-SYN-26Q4-011',
        }),
    ).toThrow('合成·M3 库故障');
  });

  it('M3 库路径空白（AO_RUNTIME_DB_PATH_BLANK）同样以只读方式继续', async () => {
    const tools = makeTools({
      getStore: () => {
        throw new RuntimeStoreError('AO_RUNTIME_DB_PATH_BLANK', '环境变量 AO_RUNTIME_DB_PATH 为空白');
      },
    });
    const result = expectSuccessEnvelope(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
      }),
    );
    expect(result.data['quadrant']).toBe('Q1');
  });

  it('M3 取库的真实打开故障（非未配置路径）如实透传错误码', async () => {
    const tools = makeTools({
      getStore: () => {
        throw new RuntimeStoreError('AO_RUNTIME_DB_OPEN_FAILED', '合成·运行态库打开失败');
      },
    });
    expectToolError(
      await invoke(tools, 'ao_eval_map_and_push', {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
      }),
      'AO_RUNTIME_DB_OPEN_FAILED',
    );
  });

  it('未预期异常不吞：原样抛出，交由 server.ts 兜底 TOOL_INTERNAL_ERROR', async () => {
    const tools = makeTools({
      getStore: () => {
        throw new Error('合成·不可预期的库故障');
      },
    });
    expect(() =>
      tools
        .find((tool) => tool.name === 'ao_check_audience_and_pls')!
        .handler({ entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01' }),
    ).toThrow('合成·不可预期的库故障');
    await expect(
      invoke(tools, 'ao_predict_channel_allocation', M7_PREDICT_CALL),
    ).rejects.toThrow('合成·不可预期的库故障');
  });
});

// ---------------------------------------------------------------------------
// §2.5 outputSchema 结构断言工具（与 server.test.ts 同口径，不引入 ajv）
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

function isJsonObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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