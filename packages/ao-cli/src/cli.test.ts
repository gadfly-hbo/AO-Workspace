/**
 * `ao` CLI 行为测试（spec §7 / §8 / §16.3）。
 *
 * 覆盖：旗标 → inputSchema 参数映射（逗号列表 / 数字 / 布尔 / JSON 文件）、
 * 缺必填与未知命令 / 未知旗标的参数错误（非 0 退出且不触达 handler）、
 * `--json`（stdout 机器可读）与运营白话（人读）两路输出、退出码语义、
 * `DDA_CONTRACT_PATH` / `AO_RUNTIME_DB_PATH` 注入与缺失 Fail-Closed、
 * 以及「CLI 只读注入的 env、不读 process.env、不硬编码路径」。
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUNTIME_DB_PATH_ENV } from '@ao/core';
import { SYNTHETIC_DDA_CONTRACT } from '@ao/mcp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CLI_EXIT_OK, CLI_EXIT_TOOL_ERROR, CLI_EXIT_USAGE, runCli } from './cli.js';
import type { CliIo, CliRuntimeOverrides, CliTextSink } from './cli.js';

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

interface CliOutcome {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function run(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {},
  runtime?: CliRuntimeOverrides,
): Promise<CliOutcome> {
  const stdout = capture();
  const stderr = capture();
  const io: CliIo = {
    stdout: stdout.sink,
    stderr: stderr.sink,
    env,
    ...(runtime === undefined ? {} : { runtime }),
  };
  const code = await runCli(argv, io);
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

function parseJson(text: string): Record<string, unknown> {
  expect(text.trim().length, '期望 stdout 输出 JSON').toBeGreaterThan(0);
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`期望 JSON 对象，实际：${text}`);
  }
  return parsed as Record<string, unknown>;
}

function errorOf(output: Record<string, unknown>): { code: string; message: string } {
  const error = output['error'];
  if (typeof error !== 'object' || error === null) {
    throw new Error(`期望 error 对象，实际：${JSON.stringify(output)}`);
  }
  const record = error as Record<string, unknown>;
  return { code: String(record['code']), message: String(record['message']) };
}

/** 与 upstream 测试同口径的合规注入契约（版本 / 资产数量 / 缺口口径与内置样本不同）。 */
function buildInjectedContract(): Record<string, unknown> {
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

let root: string;
let dbPath: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-cli-test-'));
  dbPath = join(root, 'runtime', 'runtime.db');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function writeTemp(fileName: string, content: unknown): string {
  const path = join(root, fileName);
  writeFileSync(path, JSON.stringify(content), 'utf8');
  return path;
}

function runtimeEnv(): Readonly<Record<string, string | undefined>> {
  return { [RUNTIME_DB_PATH_ENV]: dbPath };
}

// ---------------------------------------------------------------------------
// 成功路径：--json 输出合法 JSON 信封 / 上游输出对象
// ---------------------------------------------------------------------------

describe('ao CLI：成功路径（--json）', () => {
  it('dda list-assets：默认合成契约，退出 0，输出与单一真源一致的资产清单', async () => {
    const outcome = await run(['dda', 'list-assets', '--json']);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    expect(outcome.stderr).toBe('');
    const output = parseJson(outcome.stdout);
    expect(output['contract_id']).toBe('domain-data-contract');
    expect(output['version']).toBe(SYNTHETIC_DDA_CONTRACT.version);
    expect(output['read_only']).toBe(true);
    expect((output['assets'] as readonly unknown[]).length).toBe(SYNTHETIC_DDA_CONTRACT.assets.length);
    expect((output['incremental_gaps'] as readonly unknown[]).length).toBe(5);
    expect(outcome.stdout).not.toContain('non_public_tables');
  });

  it('dda portrait --view seed：view→view_mode 映射生效', async () => {
    const outcome = await run([
      'dda', 'portrait',
      '--entity-type', 'shop',
      '--entity-id', 'SHOP-SYN-KM-01',
      '--view', 'seed',
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    expect(parseJson(outcome.stdout)['entity_id']).toBe('SHOP-SYN-KM-01');
  });

  it('dda product --skc-id：skc_id 映射生效（已登记 SKC）', async () => {
    const outcome = await run([
      'dda', 'product',
      '--product-id', 'PROD-SYN-26Q4-001',
      '--skc-id', 'SKC-SYN-26Q4-001-BLK',
      '--include-reviews-sample',
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const output = parseJson(outcome.stdout);
    expect(output['product_id']).toBe('PROD-SYN-26Q4-001');
    expect(output['skc_id']).toBe('SKC-SYN-26Q4-001-BLK');
  });

  it('dda store-stock --shop-ids：逗号列表拆分', async () => {
    const outcome = await run([
      'dda', 'store-stock',
      '--product-id', 'PROD-SYN-26Q4-303',
      '--shop-ids', 'SHOP-SYN-KM-01, SHOP-SYN-CD-02',
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const stocks = parseJson(outcome.stdout)['store_stocks'] as readonly Record<string, unknown>[];
    expect(stocks.map((item) => item['shop_id'])).toEqual(['SHOP-SYN-KM-01', 'SHOP-SYN-CD-02']);
  });

  it('dka benefit-vocab --pls-role：pls_p2_role 映射生效', async () => {
    const outcome = await run([
      'dka', 'benefit-vocab', '--pls-role', '备婚孕产·中腰', '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const entries = parseJson(outcome.stdout)['entries'] as readonly unknown[];
    expect(entries.length).toBeGreaterThanOrEqual(2);
  });

  it('doa fabe-order --pls-s2-friction：数字强制转换触发高摩擦覆写', async () => {
    const outcome = await run([
      'doa', 'fabe-order',
      '--channel', 'tmall_jd_pdp',
      '--pls-s2-friction', '75',
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const output = parseJson(outcome.stdout);
    expect(output['channel_code']).toBe('tmall_jd_pdp');
    expect(output['high_friction_override_applied']).toBe(true);
    expect(output['slot_order']).toEqual(['E', 'F', 'A', 'B']);
  });

  it('doa validate --payload-file：从注入路径读取 payload 并校验', async () => {
    const payloadFile = writeTemp('pls-payload.json', PLS_PAYLOAD);
    const outcome = await run([
      'doa', 'validate',
      '--shape', 'AudiencePLS',
      '--payload-file', payloadFile,
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const output = parseJson(outcome.stdout);
    expect(output['conforms']).toBe(true);
    expect((output['violations'] as readonly unknown[]).length).toBe(0);
  });

  it('m1 check-pls --persist：persist_snapshot=true 落盘到注入的运行态库', async () => {
    const outcome = await run(
      ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist', '--json'],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const envelope = parseJson(outcome.stdout);
    expect(envelope['ok']).toBe(true);
    expect((envelope['data'] as Record<string, unknown>)['gate_status']).toBe('full');
    expect(existsSync(dbPath), '应写入注入的 AO_RUNTIME_DB_PATH').toBe(true);
  });

  it('m2 e0 --draft-payload-file：草稿载荷从文件注入，落盘为 ai_draft', async () => {
    const draftFile = writeTemp('draft.json', CLEAN_DRAFT);
    const outcome = await run(
      [
        'm2', 'e0',
        '--action', 'save_draft',
        '--product-id', 'PROD-SYN-26Q4-001',
        '--draft-payload-file', draftFile,
        '--json',
      ],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const data = parseJson(outcome.stdout)['data'] as Record<string, unknown>;
    expect(data['approval_status']).toBe('ai_draft');
    expect(data['product_id']).toBe('PROD-SYN-26Q4-001');
  });

  it('m3 eval-map：数字折扣与枚举推送目标映射生效', async () => {
    const outcome = await run(
      [
        'm3', 'eval-map',
        '--direction', 'person_to_product',
        '--entity-type', 'shop',
        '--entity-id', 'SHOP-SYN-KM-01',
        '--product-id', 'PROD-SYN-26Q4-011',
        '--proposed-discount', '0.82',
        '--push-target', 'M4',
        '--json',
      ],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const data = parseJson(outcome.stdout)['data'] as Record<string, unknown>;
    expect(data['quadrant']).toBe('Q1');
    expect(data['pushed']).toBe(true);
  });

  it('m4 optimize：--target-slots 数字与 --candidates 逗号列表映射生效', async () => {
    const outcome = await run(
      [
        'm4', 'optimize',
        '--entity-type', 'shop',
        '--entity-id', 'SHOP-SYN-KM-01',
        '--scene', 'store_normal',
        '--target-slots', '16',
        '--candidates', M4_CANDIDATES.join(','),
        '--json',
      ],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    expect((parseJson(outcome.stdout)['data'] as Record<string, unknown>)['selected_count']).toBe(16);
  });

  it('m6 review-e1 inspect：成功信封（需注入运行态库）', async () => {
    const outcome = await run(
      ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-203', '--action', 'inspect', '--json'],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const envelope = parseJson(outcome.stdout);
    expect(envelope['ok']).toBe(true);
    expect((envelope['data'] as Record<string, unknown>)['product_id']).toBe('PROD-SYN-26Q4-203');
  });

  it('m7 audit-transfer audit：成功信封与调拨建议（需注入运行态库）', async () => {
    const outcome = await run(
      ['m7', 'audit-transfer', '--product-id', 'PROD-SYN-26Q4-303', '--action', 'audit', '--json'],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_OK);
    const data = parseJson(outcome.stdout)['data'] as Record<string, unknown>;
    expect(data['buyer_uv']).toBe(2650);
    expect((data['transfer_suggestions'] as readonly unknown[]).length).toBe(1);
  });

  it('运营白话（非 --json）：stdout 为摘要文本，不发 JSON', async () => {
    const outcome = await run(['dda', 'list-assets']);
    expect(outcome.code).toBe(CLI_EXIT_OK);
    expect(outcome.stderr).toBe('');
    expect(outcome.stdout.trim().length).toBeGreaterThan(0);
    expect(outcome.stdout.trim().startsWith('{')).toBe(false);
    expect(() => JSON.parse(outcome.stdout)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Fail-Closed / 工具错误：退出码 1；--json 时 stdout 仍是错误 JSON
// ---------------------------------------------------------------------------

describe('ao CLI：Fail-Closed 与工具错误（退出码 1）', () => {
  it('m6 review-e1 202：CLUSTERING_GATE_UNMET 失败信封，--json 打印到 stdout', async () => {
    const outcome = await run(
      ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-202', '--action', 'inspect', '--json'],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    expect(outcome.stderr).toBe('');
    const envelope = parseJson(outcome.stdout);
    expect(envelope['ok']).toBe(false);
    expect(errorOf(envelope).code).toBe('CLUSTERING_GATE_UNMET');
    expect(typeof envelope['traceability']).toBe('object');
  });

  it('上游未知实体：UPSTREAM_ENTITY_NOT_FOUND 错误对象，--json 打印到 stdout', async () => {
    const outcome = await run(
      ['dda', 'portrait', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-UNKNOWN-99', '--json'],
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    const output = parseJson(outcome.stdout);
    expect(errorOf(output).code).toBe('UPSTREAM_ENTITY_NOT_FOUND');
    expect(Object.keys(output)).toEqual(['error']);
  });

  it('运行态未知实体（hydration）：RUNTIME_ENTITY_NOT_FOUND', async () => {
    const outcome = await run(
      [
        'm3', 'eval-map',
        '--direction', 'person_to_product',
        '--entity-type', 'shop',
        '--entity-id', 'SHOP-SYN-KM-01',
        '--product-id', 'PROD-SYN-UNKNOWN-99',
        '--json',
      ],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    expect(errorOf(parseJson(outcome.stdout)).code).toBe('RUNTIME_ENTITY_NOT_FOUND');
  });

  it('运营白话失败：stderr 给出错误码与说明，stdout 空', async () => {
    const outcome = await run(
      ['m6', 'review-e1', '--product-id', 'PROD-SYN-26Q4-202', '--action', 'inspect'],
      runtimeEnv(),
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    expect(outcome.stdout).toBe('');
    expect(outcome.stderr).toContain('CLUSTERING_GATE_UNMET');
    expect(outcome.stderr).toContain('操作未完成');
  });
});

// ---------------------------------------------------------------------------
// 参数错误：退出码 2，不触达 handler（零副作用）
// ---------------------------------------------------------------------------

describe('ao CLI：参数错误（退出码 2，不触达 handler）', () => {
  it('缺少组 / 命令、未知命令 → 参数错误', async () => {
    for (const argv of [[], ['dda'], ['foo', 'bar', '--json']] as const) {
      const outcome = await run(argv);
      expect(outcome.code, `argv=${JSON.stringify(argv)}`).toBe(CLI_EXIT_USAGE);
      expect(outcome.stdout).toBe('');
      expect(outcome.stderr).toContain('参数错误');
    }
    const unknown = await run(['foo', 'bar']);
    expect(unknown.stderr).toContain('未知命令');
    expect(unknown.stderr).toContain('dda list-assets');
  });

  it('缺必填参数：报缺失旗标且不执行 handler（否则会因缺库先报 AO_RUNTIME_DB_PATH_MISSING）', async () => {
    const outcome = await run([
      'm3', 'eval-map',
      '--direction', 'person_to_product',
      '--entity-id', 'SHOP-SYN-KM-01',
      '--product-id', 'PROD-SYN-26Q4-011',
      '--json',
    ]);
    expect(outcome.code).toBe(CLI_EXIT_USAGE);
    expect(outcome.stdout).toBe('');
    expect(outcome.stderr).toContain('--entity-type');

    const missingPayload = await run(['doa', 'validate', '--shape', 'AudiencePLS']);
    expect(missingPayload.code).toBe(CLI_EXIT_USAGE);
    expect(missingPayload.stderr).toContain('--payload-file');
  });

  it('未知旗标 / 数字旗标非法 → 参数错误', async () => {
    const unknownFlag = await run(['dda', 'list-assets', '--bogus', 'x']);
    expect(unknownFlag.code).toBe(CLI_EXIT_USAGE);
    expect(unknownFlag.stderr).toContain('bogus');

    const badNumber = await run([
      'm4', 'optimize',
      '--entity-type', 'shop',
      '--entity-id', 'SHOP-SYN-KM-01',
      '--scene', 'store_normal',
      '--target-slots', 'abc',
      '--candidates', 'PROD-SYN-26Q4-101',
    ]);
    expect(badNumber.code).toBe(CLI_EXIT_USAGE);
    expect(badNumber.stderr).toContain('--target-slots');
  });

  it('多余位置参数 / 空列表 → 参数错误', async () => {
    const extra = await run(['dda', 'list-assets', 'stray']);
    expect(extra.code).toBe(CLI_EXIT_USAGE);

    const emptyList = await run([
      'dda', 'store-stock', '--product-id', 'PROD-SYN-26Q4-303', '--shop-ids', ' , ',
    ]);
    expect(emptyList.code).toBe(CLI_EXIT_USAGE);
    expect(emptyList.stderr).toContain('--shop-ids');
  });

  it('payload / 草稿文件缺失或非法 JSON → 参数错误（不进入 handler）', async () => {
    const missing = await run([
      'doa', 'validate', '--shape', 'AudiencePLS', '--payload-file', join(root, 'nope.json'),
    ]);
    expect(missing.code).toBe(CLI_EXIT_USAGE);
    expect(missing.stderr).toContain('--payload-file');

    const badJsonPath = join(root, 'bad.json');
    writeFileSync(badJsonPath, '{not json', 'utf8');
    const badJson = await run([
      'doa', 'validate', '--shape', 'AudiencePLS', '--payload-file', badJsonPath,
    ]);
    expect(badJson.code).toBe(CLI_EXIT_USAGE);

    const missingDraft = await run(
      [
        'm2', 'e0', '--action', 'save_draft', '--product-id', 'PROD-SYN-26Q4-001',
        '--draft-payload-file', join(root, 'nope-draft.json'),
      ],
      runtimeEnv(),
    );
    expect(missingDraft.code).toBe(CLI_EXIT_USAGE);
    expect(missingDraft.stderr).toContain('--draft-payload-file');
  });
});

// ---------------------------------------------------------------------------
// 环境变量注入（AO-P2-03）：只读注入的 env，缺路径 Fail-Closed，无默认路径
// ---------------------------------------------------------------------------

describe('ao CLI：环境变量注入与无硬编码路径（AO-P2-03）', () => {
  it('DDA_CONTRACT_PATH 注入生效：资产数量 / 版本以注入契约为准', async () => {
    const contractPath = writeTemp('dda-contract.json', buildInjectedContract());
    const injected = await run(['dda', 'list-assets', '--json'], { DDA_CONTRACT_PATH: contractPath });
    expect(injected.code).toBe(CLI_EXIT_OK);
    const output = parseJson(injected.stdout);
    expect(output['version']).toBe('1.7.3');
    expect((output['assets'] as readonly unknown[]).length).toBe(6);
    expect((output['incremental_gaps'] as readonly unknown[]).length).toBe(1);
  });

  it('DDA_CONTRACT_PATH 指向不存在文件 → Fail-Closed（退出码 1，错误码可判定）', async () => {
    const outcome = await run(
      ['dda', 'list-assets', '--json'],
      { DDA_CONTRACT_PATH: join(root, 'missing-contract.json') },
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    expect(errorOf(parseJson(outcome.stdout)).code).toBe('DDA_CONTRACT_FILE_UNREADABLE');
  });

  it('缺 AO_RUNTIME_DB_PATH：需写库命令 Fail-Closed AO_RUNTIME_DB_PATH_MISSING，绝不回落到默认路径', async () => {
    const outcome = await run(
      ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist', '--json'],
      {},
    );
    expect(outcome.code).toBe(CLI_EXIT_TOOL_ERROR);
    const output = parseJson(outcome.stdout);
    expect(errorOf(output).code).toBe('AO_RUNTIME_DB_PATH_MISSING');
    expect(JSON.stringify(output)).not.toContain('assessment_id');
  });

  it('CLI 只读注入的 io.env：process.env 有值也不得影响 CLI', async () => {
    const savedDb = process.env[RUNTIME_DB_PATH_ENV];
    const savedContract = process.env['DDA_CONTRACT_PATH'];
    process.env[RUNTIME_DB_PATH_ENV] = dbPath;
    process.env['DDA_CONTRACT_PATH'] = join(root, 'missing-contract.json');
    try {
      const runtimeOutcome = await run(
        ['m1', 'check-pls', '--entity-type', 'shop', '--entity-id', 'SHOP-SYN-KM-01', '--persist', '--json'],
        {},
      );
      expect(runtimeOutcome.code).toBe(CLI_EXIT_TOOL_ERROR);
      expect(errorOf(parseJson(runtimeOutcome.stdout)).code).toBe('AO_RUNTIME_DB_PATH_MISSING');

      const upstreamOutcome = await run(['dda', 'list-assets', '--json'], {});
      expect(upstreamOutcome.code).toBe(CLI_EXIT_OK);
      expect(parseJson(upstreamOutcome.stdout)['version']).toBe(SYNTHETIC_DDA_CONTRACT.version);
    } finally {
      if (savedDb === undefined) delete process.env[RUNTIME_DB_PATH_ENV];
      else process.env[RUNTIME_DB_PATH_ENV] = savedDb;
      if (savedContract === undefined) delete process.env['DDA_CONTRACT_PATH'];
      else process.env['DDA_CONTRACT_PATH'] = savedContract;
    }
  });
});