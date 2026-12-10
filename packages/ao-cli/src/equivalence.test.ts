/**
 * CLI ≡ MCP 等价性回归（AO-P2-01 核心验收；spec §3 / §9.2 / §16.3）。
 *
 * 等价性口径：**CLI `--json` 的 stdout（去掉结尾换行）字节级等于对应 MCP 工具
 * `CallToolResult.content[0].text`**；成功与失败两路均成立，且
 * `(exitCode === 0) === (isError !== true)`。
 *
 * 单一真源的验证方式：两侧都调用 `@ao/mcp` 的同一 handler
 * （`createUpstreamTools` / `createRuntimeTools`），一侧经 `runCli`，另一侧经
 * **真实低层 MCP `Server` + JSON-RPC 线上报文**（`initialize` → `notifications/initialized`
 * → `tools/list` → `tools/call`）。此处的内存回环 transport 是 SDK `Transport` 接口的
 * 等价替身：`@ao/cli` 的依赖仅按 spec §4 限定为 `@ao/core` + `@ao/mcp`，**不得**把
 * `@modelcontextprotocol/sdk` 引入 CLI 包（含 devDependencies），故测试直接对线上
 * `content[0].text` 做字节比较——这比经官方 Client 归一化后的文本更严格；官方
 * `Client` 往返（含 R1 的 `-32602` 回归）仍由 `packages/ao-mcp` 的既有测试覆盖。
 *
 * 覆盖：
 * - 15 个工具逐工具成功路径（M5 带 M2 草稿→批准前置；M7A 注入脚本化适配器）；
 * - 错误路径逐工具覆盖全 15 工具：上游 7 工具各自 Fail-Closed（未知实体 / 非法取值 /
 *   未知 shape）、运行态 hydration 未知实体 / 非法输入、M1 proxy / unsupported、M2 审批单
 *   不存在、M5 E0 未批、M6 聚类门禁、M7B UV 样本不足、M7A 默认 Fail-Closed 桩、缺库路径
 *   Fail-Closed；
 * - 有状态序列（M2 草稿→批准→M5 签发、M6 采纳→提案导出、M7B 审计→采纳）逐步等价：
 *   两侧各自持有独立的临时 `AO_RUNTIME_DB_PATH`，确定性 id 生成器 + 固定时钟让两侧
 *   从同一空库产生同一序列（库文件不共享，避免测试间串态）。
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUNTIME_DB_PATH_ENV } from '@ao/core';
import type { M7ExternalPortraitProvider, M7InferenceRequest } from '@ao/core';
import {
  RUNTIME_TOOL_NAMES,
  UPSTREAM_TOOL_NAMES,
  createAoRuntimeServer,
  createRuntimeIdGenerators,
  createUpstreamReadonlyServer,
} from '@ao/mcp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from './cli.js';
import type { CliIo, CliRuntimeOverrides, CliTextSink } from './cli.js';

const NOW = '2026-12-07T08:00:00.000Z';
const fixedNow = (): Date => new Date(NOW);
const MODEL_VERSION = 'ao-external-portrait-SYN-v0.1.0';
const PROTOCOL_VERSION = '2024-11-05';

const CLEAN_DRAFT = {
  physical_inference:
    '合成·依据客观属性 F 推断：短款直筒版型配合高密防风面料，适合通勤叠穿场景；未编造任何质检数值。',
  continuation_proof:
    '合成·延续款 PTN-SYN-25Q4-017 历史评价中的「轻量不压身」被买家反复提及，可作延续款自证。',
  live_demo_checklist: ['合成·直播现场称重展示轻量', '合成·泼水演示三防效果'],
} as const;

const PLS_PAYLOAD = {
  entity_type: 'shop',
  entity_id: 'SHOP-SYN-KM-01',
  pls_code: 'P[职场通勤·中腰]×L[通勤极简·国货新品]×S[7-9折用券·抖音直播]',
  platforms_available: ['douyin'],
} as const;

const M4_CANDIDATES = [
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

const M5_ARGS = {
  product_id: 'PROD-SYN-26Q4-001',
  target_entity_type: 'channel_account',
  target_entity_id: 'ACC-SYN-DY-003',
  channel_code: 'douyin_live',
  selected_benefit_id: 'DKA-B-SYN-2026-0014',
  selected_benefit_text: '合成·不勒小腹好打理，孕期产后通勤都能穿',
  prompt_discount: 0.78,
} as const;

const M7_PREDICT_ARGS = {
  product_ids: ['PROD-SYN-26Q4-301'],
  candidate_entity_ids: ['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02', 'SHOP-SYN-SZ-05'],
} as const;

type JsonObject = Record<string, unknown>;

interface CliOutcome {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface McpOutcome {
  readonly text: string;
  readonly isError: boolean;
  readonly hasStructuredContent: boolean;
  readonly structuredContent: unknown;
}

interface SideOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly externalModel?: M7ExternalPortraitProvider;
  readonly traceability?: CliRuntimeOverrides['traceability'];
}

interface Captured {
  readonly sink: CliTextSink;
  readonly text: () => string;
}

function capture(): Captured {
  const chunks: string[] = [];
  return {
    sink: {
      write(chunk: string): void {
        chunks.push(chunk);
      },
    },
    text: () => chunks.join(''),
  };
}

async function runCliJson(argv: readonly string[], options: SideOptions): Promise<CliOutcome> {
  const stdout = capture();
  const stderr = capture();
  const runtime: CliRuntimeOverrides = {
    now: fixedNow,
    ...(options.externalModel === undefined ? {} : { externalModel: options.externalModel }),
    ...(options.traceability === undefined ? {} : { traceability: options.traceability }),
  };
  const io: CliIo = { stdout: stdout.sink, stderr: stderr.sink, env: options.env, runtime };
  const code = await runCli([...argv, '--json'], io);
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

// ---------------------------------------------------------------------------
// 内存回环 transport + JSON-RPC 会话（等价替身：不引入 CLI 包之外的 SDK 依赖）
// ---------------------------------------------------------------------------

/** 低层 MCP Server 的结构视图（真实 `Server` 满足该形状）。 */
interface McpServerLike {
  connect(transport: unknown): Promise<void>;
  close(): Promise<void>;
}

interface RpcResponse {
  readonly jsonrpc: string;
  readonly id?: number | string;
  readonly result?: unknown;
  readonly error?: unknown;
}

interface Session {
  readonly request: (method: string, params: Record<string, unknown>) => Promise<RpcResponse>;
  readonly notify: (method: string) => void;
  readonly close: () => Promise<void>;
}

async function openSession(server: McpServerLike): Promise<Session> {
  const pending = new Map<number, (message: RpcResponse) => void>();
  let nextId = 1;
  const transport: {
    start: () => Promise<void>;
    send: (message: RpcResponse) => Promise<void>;
    close: () => Promise<void>;
    onmessage?: (message: unknown) => void;
    onclose?: () => void;
    onerror?: (error: Error) => void;
  } = {
    start: () => Promise.resolve(),
    send: (message) => {
      const id = message.id;
      if (typeof id === 'number') {
        const resolve = pending.get(id);
        if (resolve !== undefined) {
          pending.delete(id);
          resolve(message);
        }
      }
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  await server.connect(transport);

  const dispatch = (message: unknown): void => {
    const handler = transport.onmessage;
    if (handler === undefined) throw new Error('MCP Server 未接管 transport.onmessage');
    handler(message);
  };
  const request = (method: string, params: Record<string, unknown>): Promise<RpcResponse> => {
    const id = nextId;
    nextId += 1;
    return new Promise<RpcResponse>((resolve) => {
      pending.set(id, resolve);
      dispatch({ jsonrpc: '2.0', id, method, params });
    }).then((response) => {
      if (response.error !== undefined) {
        throw new Error(`JSON-RPC 错误（${method}）：${JSON.stringify(response.error)}`);
      }
      return response;
    });
  };

  await request('initialize', {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'ao-cli-equivalence', version: '0.0.0' },
  });
  dispatch({ jsonrpc: '2.0', method: 'notifications/initialized' });

  return {
    request,
    notify: (method: string) => dispatch({ jsonrpc: '2.0', method }),
    close: () => server.close(),
  };
}

async function callMcp(
  server: McpServerLike,
  name: string,
  args: Record<string, unknown>,
): Promise<McpOutcome> {
  const session = await openSession(server);
  try {
    const listed = await session.request('tools/list', {});
    const tools = (listed.result as { tools?: readonly { name: string }[] }).tools ?? [];
    const found = tools.find((tool) => tool.name === name);
    expect(found, `tools/list 应包含 ${name}`).toBeDefined();

    const response = await session.request('tools/call', { name, arguments: args });
    const result = isJsonObject(response.result) ? response.result : {};
    return {
      text: firstText(result),
      isError: result['isError'] === true,
      hasStructuredContent: Object.hasOwn(result, 'structuredContent'),
      structuredContent: result['structuredContent'],
    };
  } finally {
    await session.close();
  }
}

function callUpstreamMcp(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  args: Record<string, unknown>,
): Promise<McpOutcome> {
  return callMcp(createUpstreamReadonlyServer({ env }), name, args);
}

function callRuntimeMcp(options: SideOptions, name: string, args: Record<string, unknown>): Promise<McpOutcome> {
  const created = createAoRuntimeServer({
    env: options.env,
    now: fixedNow,
    idGenerators: createRuntimeIdGenerators(),
    ...(options.externalModel === undefined ? {} : { externalModel: options.externalModel }),
    ...(options.traceability === undefined ? {} : { traceability: options.traceability }),
  });
  return callMcp(created.server, name, args);
}

/**
 * 断言两侧等价：退出码 / isError 互补、stdout 去尾换行后与 content[0].text 字节相等、
 * 错误码一致；成功路径顺带钉住 `structuredContent`（上游 = output；运行态 = 信封 data），
 * 失败路径钉住 R1（错误结果无 `structuredContent` 键）。
 */
async function assertParity(
  cliPromise: Promise<CliOutcome>,
  mcpPromise: Promise<McpOutcome>,
  expectation: {
    readonly exit: 0 | 1;
    readonly server: 'upstream' | 'runtime';
    readonly errorCode?: string;
  },
): Promise<JsonObject> {
  const [cliOut, mcpOut] = await Promise.all([cliPromise, mcpPromise]);
  expect(cliOut.code).toBe(expectation.exit);
  expect(mcpOut.isError).toBe(expectation.exit !== 0);
  expect(cliOut.stderr).toBe('');
  expect(cliOut.stdout.trim()).toBe(mcpOut.text);
  const parsed: unknown = JSON.parse(cliOut.stdout);
  if (!isJsonObject(parsed)) throw new Error('期望 CLI 输出 JSON 对象');
  if (expectation.exit === 0) {
    expect(mcpOut.hasStructuredContent, '成功结果应携带 structuredContent').toBe(true);
    expect(mcpOut.structuredContent).toEqual(
      expectation.server === 'runtime' ? parsed['data'] : parsed,
    );
  } else {
    expect(mcpOut.hasStructuredContent, 'R1：错误结果不应携带 structuredContent').toBe(false);
    if (expectation.errorCode !== undefined) {
      const error = parsed['error'];
      if (!isJsonObject(error)) throw new Error(`期望 error 对象：${cliOut.stdout}`);
      expect(error['code']).toBe(expectation.errorCode);
    }
  }
  return parsed;
}

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-cli-equivalence-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function envPair(caseName: string): { readonly cli: SideOptions; readonly mcp: SideOptions } {
  const dir = join(root, caseName);
  return {
    cli: { env: { [RUNTIME_DB_PATH_ENV]: join(dir, 'cli', 'runtime.db') } },
    mcp: { env: { [RUNTIME_DB_PATH_ENV]: join(dir, 'mcp', 'runtime.db') } },
  };
}

// ---------------------------------------------------------------------------
// 逐工具成功等价（13 个单调用工具；M5 / M7A 单独覆盖）
// ---------------------------------------------------------------------------

interface SuccessCase {
  readonly label: string;
  readonly tool: string;
  readonly server: 'upstream' | 'runtime';
  readonly build: (dir: string) => {
    readonly cliArgv: readonly string[];
    readonly mcpArgs: Record<string, unknown>;
  };
}

const SUCCESS_CASES: readonly SuccessCase[] = [
  {
    label: 'dda list-assets',
    tool: 'dda_list_assets',
    server: 'upstream',
    build: () => ({ cliArgv: ['dda', 'list-assets'], mcpArgs: {} }),
  },
  {
    label: 'dda portrait',
    tool: 'dda_get_audience_portrait',
    server: 'upstream',
    build: () => ({
      cliArgv: ['dda', 'portrait', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--view', 'sensitive'],
      mcpArgs: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', view_mode: 'sensitive' },
    }),
  },
  {
    label: 'dda product',
    tool: 'dda_get_product_fabe_and_ops',
    server: 'upstream',
    build: () => ({
      cliArgv: [
        'dda', 'product', '--product-id', 'PROD-SYN-26Q4-001',
        '--skc-id', 'SKC-SYN-26Q4-001-BLK', '--include-reviews-sample',
      ],
      mcpArgs: {
        product_id: 'PROD-SYN-26Q4-001',
        skc_id: 'SKC-SYN-26Q4-001-BLK',
        include_reviews_sample: true,
      },
    }),
  },
  {
    label: 'dda store-stock',
    tool: 'dda_get_store_stock_snapshot',
    server: 'upstream',
    build: () => ({
      cliArgv: [
        'dda', 'store-stock', '--product-id', 'PROD-SYN-26Q4-303',
        '--shop-ids', 'SHOP-SYN-KM-01,SHOP-SYN-CD-02',
      ],
      mcpArgs: { product_id: 'PROD-SYN-26Q4-303', shop_ids: ['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02'] },
    }),
  },
  {
    label: 'dka benefit-vocab',
    tool: 'dka_lookup_benefit_vocab',
    server: 'upstream',
    build: () => ({
      cliArgv: ['dka', 'benefit-vocab', '--pls-role', '备婚孕产·中腰', '--pls-l-focus', '潮流实用·国货新品'],
      mcpArgs: { pls_p2_role: '备婚孕产·中腰', pls_l_focus: '潮流实用·国货新品' },
    }),
  },
  {
    label: 'doa fabe-order',
    tool: 'doa_get_channel_fabe_order',
    server: 'upstream',
    build: () => ({
      cliArgv: ['doa', 'fabe-order', '--channel', 'tmall_jd_pdp', '--pls-s2-friction', '75'],
      mcpArgs: { channel_code: 'tmall_jd_pdp', pls_s2_friction: 75 },
    }),
  },
  {
    label: 'doa validate',
    tool: 'doa_validate_shacl',
    server: 'upstream',
    build: (dir) => {
      const payloadFile = join(dir, 'payload.json');
      writeFileSync(payloadFile, JSON.stringify(PLS_PAYLOAD), 'utf8');
      return {
        cliArgv: ['doa', 'validate', '--shape', 'AudiencePLS', '--payload-file', payloadFile],
        mcpArgs: { shape_id: 'AudiencePLS', payload: PLS_PAYLOAD },
      };
    },
  },
  {
    label: 'm1 check-pls',
    tool: 'ao_check_audience_and_pls',
    server: 'runtime',
    build: () => ({
      cliArgv: ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist'],
      mcpArgs: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', persist_snapshot: true },
    }),
  },
  {
    label: 'm2 e0 save_draft',
    tool: 'ao_draft_and_approve_e0',
    server: 'runtime',
    build: (dir) => {
      const draftFile = join(dir, 'draft.json');
      writeFileSync(draftFile, JSON.stringify(CLEAN_DRAFT), 'utf8');
      return {
        cliArgv: [
          'm2', 'e0', '--action', 'save_draft', '--product-id', 'PROD-SYN-26Q4-001',
          '--draft-payload-file', draftFile,
        ],
        mcpArgs: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001', draft_payload: CLEAN_DRAFT },
      };
    },
  },
  {
    label: 'm3 eval-map',
    tool: 'ao_eval_map_and_push',
    server: 'runtime',
    build: () => ({
      cliArgv: [
        'm3', 'eval-map', '--direction', 'person_to_product', '--entity-type', 'shop',
        '--entity-id', 'SHOP-SYN-KM-01', '--product-id', 'PROD-SYN-26Q4-011',
        '--proposed-discount', '0.82', '--push-target', 'M4',
      ],
      mcpArgs: {
        direction: 'person_to_product',
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        product_id: 'PROD-SYN-26Q4-011',
        proposed_discount: 0.82,
        push_target: 'M4',
      },
    }),
  },
  {
    label: 'm4 optimize',
    tool: 'ao_optimize_assortment',
    server: 'runtime',
    build: () => ({
      cliArgv: [
        'm4', 'optimize', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01',
        '--scene', 'store_normal', '--target-slots', '16',
        '--candidates', M4_CANDIDATES.join(','), '--auto-replace-risks',
      ],
      mcpArgs: {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        scene: 'store_normal',
        target_slots_k: 16,
        candidate_product_ids: [...M4_CANDIDATES],
        auto_replace_risks: true,
      },
    }),
  },
  {
    label: 'm6 review-e1 inspect',
    tool: 'ao_review_e1_and_export_proposal',
    server: 'runtime',
    build: () => ({
      cliArgv: ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-203', '--action', 'inspect'],
      mcpArgs: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
    }),
  },
  {
    label: 'm7 audit-transfer audit',
    tool: 'ao_audit_channel_transfer_and_eval',
    server: 'runtime',
    build: () => ({
      cliArgv: ['m7', 'audit-transfer', '--product-id', 'PROD-SYN-26Q4-303', '--action', 'audit'],
      mcpArgs: { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
    }),
  },
];

describe('CLI ≡ MCP：逐工具成功等价（AO-P2-01）', () => {
  it('13 个单调用工具：stdout 与 content[0].text 字节相等，退出码 0 且 isError 缺省', async () => {
    for (const testCase of SUCCESS_CASES) {
      const { cli, mcp } = envPair(`success-${testCase.tool}`);
      const { cliArgv, mcpArgs } = testCase.build(root);
      const mcpPromise =
        testCase.server === 'upstream'
          ? callUpstreamMcp(mcp.env, testCase.tool, mcpArgs)
          : callRuntimeMcp(mcp, testCase.tool, mcpArgs);
      const parsed = await assertParity(runCliJson(cliArgv, cli), mcpPromise, {
        exit: 0,
        server: testCase.server,
      });
      if (testCase.server === 'runtime') {
        expect(parsed['ok'], `${testCase.label} ok`).toBe(true);
        expect(Object.keys(parsed)).toEqual(['ok', 'data', 'error', 'traceability']);
      }
    }
  });

  it('M5 issue-workorder：M2 草稿→人工批准 状态跃迁后签发，逐步等价', async () => {
    const { cli, mcp } = envPair('m5');
    const draftFile = join(root, 'm5-draft.json');
    writeFileSync(draftFile, JSON.stringify(CLEAN_DRAFT), 'utf8');

    // 步骤 1：save_draft
    const draft = await assertParity(
      runCliJson(
        ['m2', 'e0', '--action', 'save_draft', '--product-id', 'PROD-SYN-26Q4-001', '--draft-payload-file', draftFile],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_draft_and_approve_e0', {
        action: 'save_draft',
        product_id: 'PROD-SYN-26Q4-001',
        draft_payload: CLEAN_DRAFT,
      }),
      { exit: 0, server: 'runtime' },
    );
    const draftData = draft['data'] as JsonObject;
    expect(draftData['approval_status']).toBe('ai_draft');
    const approvalId = draftData['approval_id'] as string;

    // 步骤 2：approve（人类显式批准）
    const approve = await assertParity(
      runCliJson(
        [
          'm2', 'e0', '--action', 'approve', '--product-id', 'PROD-SYN-26Q4-001',
          '--approval-id', approvalId, '--reviewer-id', 'SYN-REVIEWER-01',
        ],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_draft_and_approve_e0', {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: approvalId,
        reviewer_id: 'SYN-REVIEWER-01',
      }),
      { exit: 0, server: 'runtime' },
    );
    expect((approve['data'] as JsonObject)['approval_status']).toBe('approved');

    // 步骤 3：签发内容工单
    const workOrder = await assertParity(
      runCliJson(
        [
          'm5', 'issue-workorder', '--product-id', M5_ARGS.product_id,
          '--entity-type', M5_ARGS.target_entity_type, '--entity-id', M5_ARGS.target_entity_id,
          '--channel', M5_ARGS.channel_code, '--benefit-id', M5_ARGS.selected_benefit_id,
          '--benefit-text', M5_ARGS.selected_benefit_text, '--discount', String(M5_ARGS.prompt_discount),
        ],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_issue_content_workorder', { ...M5_ARGS }),
      { exit: 0, server: 'runtime' },
    );
    const order = workOrder['data'] as JsonObject;
    expect(order['work_order_code']).toBe('CG-2612-00001');
    expect(order['evidence_track']).toBe('E0');
    expect((order['manifest'] as JsonObject)['evidence_refs']).toEqual([approvalId]);
  });

  it('M7A predict-alloc：注入同一脚本化外部模型，成功输出逐字节相等', async () => {
    const { cli, mcp } = envPair('m7a');
    const traceability = { external_model_version: MODEL_VERSION };
    const output = await assertParity(
      runCliJson(
        [
          'm7', 'predict-alloc',
          '--product-ids', M7_PREDICT_ARGS.product_ids.join(','),
          '--candidate-entities', M7_PREDICT_ARGS.candidate_entity_ids.join(','),
        ],
        { ...cli, externalModel: scriptedModel(), traceability },
      ),
      callRuntimeMcp({ ...mcp, externalModel: scriptedModel(), traceability }, 'ao_predict_channel_allocation', {
        product_ids: [...M7_PREDICT_ARGS.product_ids],
        candidate_entity_ids: [...M7_PREDICT_ARGS.candidate_entity_ids],
      }),
      { exit: 0, server: 'runtime' },
    );
    const data = output['data'] as JsonObject;
    expect(data['feature_scope']).toBe('pre_launch_only');
    expect(data['external_model_version']).toBe(MODEL_VERSION);
    expect((data['recommendations'] as readonly JsonObject[]).length).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// 错误路径等价
// ---------------------------------------------------------------------------

interface ErrorCase {
  readonly label: string;
  readonly tool: string;
  readonly server: 'upstream' | 'runtime';
  readonly cliArgv: readonly string[];
  readonly mcpArgs: Record<string, unknown>;
  readonly errorCode: string;
  readonly withDb: boolean;
}

const ERROR_CASES: readonly ErrorCase[] = [
  {
    label: '上游未知实体',
    tool: 'dda_get_audience_portrait',
    server: 'upstream',
    cliArgv: ['dda', 'portrait', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-UNKNOWN-99'],
    mcpArgs: { entity_type: 'shop', entity_id: 'SHOP-SYN-UNKNOWN-99' },
    errorCode: 'UPSTREAM_ENTITY_NOT_FOUND',
    withDb: false,
  },
  {
    label: 'M1 单平台 proxy',
    tool: 'ao_check_audience_and_pls',
    server: 'runtime',
    cliArgv: ['m1', 'check-pls', '--entity-type', 'channel_account', '--entity-id', 'ACC-SYN-DY-003'],
    mcpArgs: { entity_type: 'channel_account', entity_id: 'ACC-SYN-DY-003' },
    errorCode: 'PROXY_SCORE_DISABLED',
    withDb: true,
  },
  {
    label: 'M1 三平台全红',
    tool: 'ao_check_audience_and_pls',
    server: 'runtime',
    cliArgv: ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-GZ-04', '--persist'],
    mcpArgs: { entity_type: 'shop', entity_id: 'SHOP-SYN-GZ-04', persist_snapshot: true },
    errorCode: 'UNSUPPORTED_ENTITY',
    withDb: true,
  },
  {
    label: 'M3 hydration 未知实体',
    tool: 'ao_eval_map_and_push',
    server: 'runtime',
    cliArgv: [
      'm3', 'eval-map', '--direction', 'person_to_product', '--entity-type', 'shop',
      '--entity-id', 'SHOP-SYN-KM-01', '--product-id', 'PROD-SYN-UNKNOWN-99',
    ],
    mcpArgs: {
      direction: 'person_to_product',
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      product_id: 'PROD-SYN-UNKNOWN-99',
    },
    errorCode: 'RUNTIME_ENTITY_NOT_FOUND',
    withDb: true,
  },
  {
    label: 'M5 E0 未批准',
    tool: 'ao_issue_content_workorder',
    server: 'runtime',
    cliArgv: [
      'm5', 'issue-workorder', '--product-id', M5_ARGS.product_id,
      '--entity-type', M5_ARGS.target_entity_type, '--entity-id', M5_ARGS.target_entity_id,
      '--channel', M5_ARGS.channel_code, '--benefit-id', M5_ARGS.selected_benefit_id,
      '--benefit-text', M5_ARGS.selected_benefit_text, '--discount', String(M5_ARGS.prompt_discount),
    ],
    mcpArgs: { ...M5_ARGS },
    errorCode: 'E0_NOT_APPROVED',
    withDb: true,
  },
  {
    label: 'M6 聚类门禁',
    tool: 'ao_review_e1_and_export_proposal',
    server: 'runtime',
    cliArgv: ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-202', '--action', 'inspect'],
    mcpArgs: { product_id: 'PROD-SYN-26Q4-202', action: 'inspect' },
    errorCode: 'CLUSTERING_GATE_UNMET',
    withDb: true,
  },
  {
    label: 'M7B UV 样本不足',
    tool: 'ao_audit_channel_transfer_and_eval',
    server: 'runtime',
    cliArgv: ['m7', 'audit-transfer', '--product-id', 'PROD-SYN-26Q4-302', '--action', 'audit'],
    mcpArgs: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
    errorCode: 'INSUFFICIENT_UV_SAMPLE',
    withDb: true,
  },
  {
    label: 'M7A 默认 Fail-Closed 外部模型桩',
    tool: 'ao_predict_channel_allocation',
    server: 'runtime',
    cliArgv: [
      'm7', 'predict-alloc',
      '--product-ids', M7_PREDICT_ARGS.product_ids.join(','),
      '--candidate-entities', M7_PREDICT_ARGS.candidate_entity_ids.join(','),
    ],
    mcpArgs: {
      product_ids: [...M7_PREDICT_ARGS.product_ids],
      candidate_entity_ids: [...M7_PREDICT_ARGS.candidate_entity_ids],
    },
    errorCode: 'M7_EXTERNAL_MODEL_UNAVAILABLE',
    withDb: true,
  },
  // S-2 补齐：以下 7 个工具此前只有成功路径等价，逐工具补错误路径字节等价用例。
  {
    label: '上游 list-assets 非法 domain',
    tool: 'dda_list_assets',
    server: 'upstream',
    cliArgv: ['dda', 'list-assets', '--domain', 'not_a_domain'],
    mcpArgs: { domain: 'not_a_domain' },
    errorCode: 'UPSTREAM_INPUT_INVALID',
    withDb: false,
  },
  {
    label: '上游商品未知 product_id',
    tool: 'dda_get_product_fabe_and_ops',
    server: 'upstream',
    cliArgv: ['dda', 'product', '--product-id', 'PROD-SYN-UNKNOWN-99'],
    mcpArgs: { product_id: 'PROD-SYN-UNKNOWN-99' },
    errorCode: 'UPSTREAM_ENTITY_NOT_FOUND',
    withDb: false,
  },
  {
    label: '上游门店库存未知 product_id',
    tool: 'dda_get_store_stock_snapshot',
    server: 'upstream',
    cliArgv: ['dda', 'store-stock', '--product-id', 'PROD-SYN-UNKNOWN-99'],
    mcpArgs: { product_id: 'PROD-SYN-UNKNOWN-99' },
    errorCode: 'UPSTREAM_ENTITY_NOT_FOUND',
    withDb: false,
  },
  {
    label: 'DKA 利益词表空白 role',
    tool: 'dka_lookup_benefit_vocab',
    server: 'upstream',
    cliArgv: ['dka', 'benefit-vocab', '--pls-role', '   '],
    mcpArgs: { pls_p2_role: '   ' },
    errorCode: 'UPSTREAM_INPUT_INVALID',
    withDb: false,
  },
  {
    label: 'DOA 渠道 FABE 非法 channel',
    tool: 'doa_get_channel_fabe_order',
    server: 'upstream',
    cliArgv: ['doa', 'fabe-order', '--channel', 'not_a_channel'],
    mcpArgs: { channel_code: 'not_a_channel' },
    errorCode: 'UPSTREAM_INPUT_INVALID',
    withDb: false,
  },
  {
    label: 'M2 审批单不存在',
    tool: 'ao_draft_and_approve_e0',
    server: 'runtime',
    cliArgv: [
      'm2', 'e0', '--action', 'approve', '--product-id', 'PROD-SYN-26Q4-001',
      '--approval-id', 'APPR-SYN-NOT-FOUND', '--reviewer-id', 'SYN-REVIEWER-01',
    ],
    mcpArgs: {
      action: 'approve',
      product_id: 'PROD-SYN-26Q4-001',
      approval_id: 'APPR-SYN-NOT-FOUND',
      reviewer_id: 'SYN-REVIEWER-01',
    },
    errorCode: 'E0_APPROVAL_NOT_FOUND',
    withDb: true,
  },
  {
    label: 'M4 初始货盘候选缺失',
    tool: 'ao_optimize_assortment',
    server: 'runtime',
    cliArgv: [
      'm4', 'optimize', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01',
      '--scene', 'store_normal', '--target-slots', '16',
      '--candidates', 'PROD-SYN-26Q4-101',
    ],
    mcpArgs: {
      entity_type: 'shop',
      entity_id: 'SHOP-SYN-KM-01',
      scene: 'store_normal',
      target_slots_k: 16,
      candidate_product_ids: ['PROD-SYN-26Q4-101'],
    },
    errorCode: 'RUNTIME_INPUT_INVALID',
    withDb: true,
  },
];

describe('CLI ≡ MCP：错误路径等价（R1 / §16.3）', () => {
  it('15 类错误：退出码非 0、isError=true、stdout 与 content[0].text 字节相等', async () => {
    for (const testCase of ERROR_CASES) {
      const suffix = `${testCase.tool}-${testCase.errorCode}`;
      const { cli, mcp } = envPair(`error-${suffix}`);
      const caseCli: SideOptions = testCase.withDb ? cli : { env: {} };
      const caseMcp: SideOptions = testCase.withDb ? mcp : { env: {} };
      await assertParity(
        runCliJson(testCase.cliArgv, caseCli),
        testCase.server === 'upstream'
          ? callUpstreamMcp(caseMcp.env, testCase.tool, testCase.mcpArgs)
          : callRuntimeMcp(caseMcp, testCase.tool, testCase.mcpArgs),
        { exit: 1, server: testCase.server, errorCode: testCase.errorCode },
      );
    }
  });

  it('doa validate 未知 shape_id：两侧同为 UPSTREAM_INPUT_INVALID（conforms:false 属成功路径，不作错误用例）', async () => {
    const payloadFile = join(root, 'doa-unknown-shape-payload.json');
    writeFileSync(payloadFile, JSON.stringify(PLS_PAYLOAD), 'utf8');
    await assertParity(
      runCliJson(['doa', 'validate', '--shape', 'NotAShape', '--payload-file', payloadFile], {
        env: {},
      }),
      callUpstreamMcp({}, 'doa_validate_shacl', { shape_id: 'NotAShape', payload: PLS_PAYLOAD }),
      { exit: 1, server: 'upstream', errorCode: 'UPSTREAM_INPUT_INVALID' },
    );
  });

  it('缺 AO_RUNTIME_DB_PATH：两侧同样 Fail-Closed AO_RUNTIME_DB_PATH_MISSING', async () => {
    await assertParity(
      runCliJson(
        ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist'],
        { env: {} },
      ),
      callRuntimeMcp({ env: {} }, 'ao_check_audience_and_pls', {
        entity_type: 'shop',
        entity_id: 'SHOP-SYN-KM-01',
        persist_snapshot: true,
      }),
      { exit: 1, server: 'runtime', errorCode: 'AO_RUNTIME_DB_PATH_MISSING' },
    );
  });

  it('注入 DDA_CONTRACT_PATH：上游 list-assets 两侧使用同一契约（AO-P2-03）', async () => {
    const contractPath = join(root, 'injected-contract.json');
    writeFileSync(
      contractPath,
      JSON.stringify({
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
      }),
      'utf8',
    );
    const env = { DDA_CONTRACT_PATH: contractPath };
    const output = await assertParity(
      runCliJson(['dda', 'list-assets'], { env }),
      callUpstreamMcp(env, 'dda_list_assets', {}),
      { exit: 0, server: 'upstream' },
    );
    expect(output['version']).toBe('1.7.3');
    expect((output['assets'] as readonly unknown[]).length).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// 有状态序列：M6 采纳→提案导出、M7B 审计→采纳
// ---------------------------------------------------------------------------

describe('CLI ≡ MCP：有状态序列等价（同一空库、确定性 id）', () => {
  it('M6 adopt_v2_b → export_proposal：持续落同一运行态库，逐步字节相等', async () => {
    const { cli, mcp } = envPair('m6-sequence');

    const adopt = await assertParity(
      runCliJson(
        [
          'm6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-203', '--action', 'adopt_v2_b',
          '--adopted-terms', '合成·抱娃不勾丝', '--approved-by', 'SYN-GOV-01',
        ],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_review_e1_and_export_proposal', {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'adopt_v2_b',
        adopted_benefit_terms: ['合成·抱娃不勾丝'],
        approved_by: 'SYN-GOV-01',
      }),
      { exit: 0, server: 'runtime' },
    );
    expect((adopt['data'] as JsonObject)['evolution_id']).toBe('EVOL-SYN-0001');

    const exported = await assertParity(
      runCliJson(
        [
          'm6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-203', '--action', 'export_proposal',
          '--approved-by', 'SYN-GOV-01',
        ],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_review_e1_and_export_proposal', {
        product_id: 'PROD-SYN-26Q4-203',
        action: 'export_proposal',
        approved_by: 'SYN-GOV-01',
      }),
      { exit: 0, server: 'runtime' },
    );
    expect((exported['data'] as JsonObject)['evolution_id']).toBe('EVOL-SYN-0001');
  });

  it('M7B audit → adopt：审计建议台账两侧一致，采纳输出字节相等', async () => {
    const { cli, mcp } = envPair('m7b-sequence');

    const audit = await assertParity(
      runCliJson(['m7', 'audit-transfer', '--product-id', 'PROD-SYN-26Q4-303', '--action', 'audit'], cli),
      callRuntimeMcp(mcp, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'audit',
      }),
      { exit: 0, server: 'runtime' },
    );
    const suggestions = (audit['data'] as JsonObject)['transfer_suggestions'] as readonly JsonObject[];
    expect(suggestions).toHaveLength(1);
    const ledgerId = suggestions[0]?.['ledger_id'] as string;
    expect(ledgerId).toMatch(/^LEDGER-SYN-/);

    const adopt = await assertParity(
      runCliJson(
        [
          'm7', 'audit-transfer', '--product-id', 'PROD-SYN-26Q4-303', '--action', 'adopt',
          '--ledger-id', ledgerId, '--decided-by', 'SYN-OP-01', '--decision-note', '合成·采纳调拨建议',
        ],
        cli,
      ),
      callRuntimeMcp(mcp, 'ao_audit_channel_transfer_and_eval', {
        product_id: 'PROD-SYN-26Q4-303',
        action: 'adopt',
        ledger_id: ledgerId,
        decided_by: 'SYN-OP-01',
        decision_note: '合成·采纳调拨建议',
      }),
      { exit: 0, server: 'runtime' },
    );
    expect((adopt['data'] as JsonObject)['decision_status']).toBe('adopted');
  });
});

// ---------------------------------------------------------------------------
// 覆盖面：15 个工具均有显式等价用例
// ---------------------------------------------------------------------------

describe('CLI ≡ MCP：覆盖完整性', () => {
  it('15 个工具（上游 7 + 运行态 8）均有显式等价用例', () => {
    const covered = new Set<string>([
      ...SUCCESS_CASES.map((item) => item.tool),
      ...ERROR_CASES.map((item) => item.tool),
      'ao_issue_content_workorder',
      'ao_predict_channel_allocation',
      'ao_draft_and_approve_e0',
    ]);
    for (const name of [...UPSTREAM_TOOL_NAMES, ...RUNTIME_TOOL_NAMES]) {
      expect(covered.has(name), `${name} 缺少 CLI≡MCP 等价用例`).toBe(true);
    }
  });

  it('15 个工具均同时具备成功与错误两路等价用例（spec §9.2 逐工具口径）', () => {
    const successCovered = new Set<string>([
      ...SUCCESS_CASES.map((item) => item.tool),
      // 成功路径单独成篇的工具（有状态序列 / 注入外部模型）。
      'ao_issue_content_workorder',
      'ao_predict_channel_allocation',
    ]);
    const errorCovered = new Set<string>([
      ...ERROR_CASES.map((item) => item.tool),
      // 错误路径需临时载荷文件、单独成篇的工具。
      'doa_validate_shacl',
    ]);
    for (const name of [...UPSTREAM_TOOL_NAMES, ...RUNTIME_TOOL_NAMES]) {
      expect(successCovered.has(name), `${name} 缺少成功路径等价用例`).toBe(true);
      expect(errorCovered.has(name), `${name} 缺少错误路径等价用例`).toBe(true);
    }
  });
});

/** 计数型脚本化外部模型（MOCK-07 ①；测试替身，不入生产）。 */
function scriptedModel(): M7ExternalPortraitProvider {
  return {
    infer(request: M7InferenceRequest) {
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
}