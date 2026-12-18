/**
 * 召回试点 7 个 CLI 命令与 `CLI ≡ MCP` 字节级等价性测试（Issue #36 / R2）。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUNTIME_DB_PATH_ENV, openRecallStore, recordHumanBatchDecision } from '@ao/core';
import {
  AO_RECALL_DELIVERY_DIR_ENV,
  RECALL_RUNTIME_TOOL_NAMES,
  RECALL_RUNTIME_TOOL_SCHEMAS,
  RECALL_UPSTREAM_TOOL_NAMES,
  RECALL_UPSTREAM_TOOL_SCHEMAS,
  createAoRuntimeServer,
  createUpstreamReadonlyServer,
} from '@ao/mcp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CLI_EXIT_OK, CLI_EXIT_TOOL_ERROR, runCli } from './cli.js';
import type { CliIo, CliTextSink } from './cli.js';
import { RECALL_CLI_COMMANDS, findCliCommand } from './commands.js';

const NOW = () => new Date('2026-12-15T10:00:00.000Z');
const PROTOCOL_VERSION = '2024-11-05';
const FORBIDDEN_APPROVAL_ACTIONS = ['approve', 'confirm', 'keep', 'revoke', 'set_threshold'];

function capture(): { readonly sink: CliTextSink; readonly text: () => string } {
  const chunks: string[] = [];
  return {
    sink: { write: (chunk: string) => chunks.push(chunk) },
    text: () => chunks.join(''),
  };
}

async function runCliJson(argv: readonly string[], env: Readonly<Record<string, string | undefined>>) {
  const stdout = capture();
  const stderr = capture();
  const io: CliIo = {
    stdout: stdout.sink,
    stderr: stderr.sink,
    env,
    runtime: { now: NOW },
  };
  const code = await runCli([...argv, '--json'], io);
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

interface McpOutcome {
  readonly text: string;
  readonly isError: boolean;
}

async function callMcp(
  server: { connect(transport: unknown): Promise<void>; close(): Promise<void> },
  name: string,
  args: Record<string, unknown>,
): Promise<McpOutcome> {
  const pending = new Map<number, (msg: { id?: number; result?: unknown; error?: unknown }) => void>();
  let nextId = 1;
  const transport: {
    start: () => Promise<void>;
    send: (msg: { id?: number; result?: unknown; error?: unknown }) => Promise<void>;
    close: () => Promise<void>;
    onmessage?: (msg: unknown) => void;
  } = {
    start: () => Promise.resolve(),
    send: (msg) => {
      if (typeof msg.id === 'number') {
        const resolve = pending.get(msg.id);
        if (resolve) {
          pending.delete(msg.id);
          resolve(msg);
        }
      }
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  await server.connect(transport);
  const request = (method: string, params: Record<string, unknown>) =>
    new Promise<{ result?: unknown; error?: unknown }>((resolve) => {
      const id = nextId;
      nextId += 1;
      pending.set(id, resolve);
      transport.onmessage?.({ jsonrpc: '2.0', id, method, params });
    });

  await request('initialize', {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'ao-recall-cli-parity', version: '0.0.0' },
  });
  transport.onmessage?.({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const callRes = await request('tools/call', { name, arguments: args });
  expect(callRes.error).toBeUndefined();
  const res = callRes.result as { content?: { text?: string }[]; isError?: boolean };
  await server.close();
  return {
    text: res.content?.[0]?.text ?? '',
    isError: res.isError === true,
  };
}

let tempRoot: string;
let exportDirCli: string;
let deliveryDirCli: string;
let exportDirMcp: string;
let deliveryDirMcp: string;
let hmacKeyPath: string;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'ao-recall-cli-parity-'));
  exportDirCli = join(tempRoot, 'cli-export');
  deliveryDirCli = join(tempRoot, 'cli-delivery');
  exportDirMcp = join(tempRoot, 'mcp-export');
  deliveryDirMcp = join(tempRoot, 'mcp-delivery');
  hmacKeyPath = join(tempRoot, 'secrets', 'recall.hmac');
  mkdirSync(join(tempRoot, 'secrets'), { recursive: true });
  writeFileSync(hmacKeyPath, Buffer.alloc(32, 9));
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

function envFor(side: 'cli' | 'mcp', caseName: string): Record<string, string | undefined> {
  return {
    [RUNTIME_DB_PATH_ENV]: join(tempRoot, caseName, side, 'ao.sqlite'),
    AO_RECALL_EXPORT_DIR: side === 'cli' ? exportDirCli : exportDirMcp,
    [AO_RECALL_DELIVERY_DIR_ENV]: side === 'cli' ? deliveryDirCli : deliveryDirMcp,
    AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
  };
}

describe('召回 CLI 命令表（9 工具等价单一真源）', () => {
  it('恰好 9 条召回命令，覆盖 3 上游 + 6 运行态，旗标逐一对齐 Schema 且零审批动作', () => {
    expect(RECALL_CLI_COMMANDS).toHaveLength(9);
    expect(RECALL_CLI_COMMANDS.map((c) => c.tool).sort()).toEqual(
      [...RECALL_UPSTREAM_TOOL_NAMES, ...RECALL_RUNTIME_TOOL_NAMES].sort(),
    );
    const schemaByTool = Object.fromEntries(
      [...RECALL_UPSTREAM_TOOL_SCHEMAS, ...RECALL_RUNTIME_TOOL_SCHEMAS].map((s) => [s.name, s]),
    );
    for (const cmd of RECALL_CLI_COMMANDS) {
      const schema = schemaByTool[cmd.tool]!;
      const propKeys = Object.keys(schema.inputSchema.properties ?? {}).sort();
      expect(cmd.flags.map((f) => f.arg).sort()).toEqual(propKeys);
      expect([...cmd.requiredArgs].sort()).toEqual([...(schema.inputSchema.required ?? [])].sort());
      expect(findCliCommand(cmd.group, cmd.command)).toBe(cmd);
      const schemaText = JSON.stringify(schema.inputSchema);
      for (const action of FORBIDDEN_APPROVAL_ACTIONS) {
        expect(schemaText).not.toContain(`"${action}"`);
      }
    }
  });
});

describe('CLI ≡ MCP：召回 7 工具成功与错误路径字节级等价', () => {
  it('上游 +2 与运行态查询 +3（origin / pool / anomaly）成功输出逐字节一致', async () => {
    const cases: {
      tool: string;
      server: 'upstream' | 'runtime';
      cliArgv: string[];
      mcpArgs: Record<string, unknown>;
    }[] = [
      {
        tool: 'dda_get_member_snapshot_meta',
        server: 'upstream',
        cliArgv: ['dda', 'member-meta', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11'],
        mcpArgs: { snapshot_id: 'SNAP-SYN-RECALL-2026-11' },
      },
      {
        tool: 'dda_search_stores',
        server: 'upstream',
        cliArgv: ['dda', 'search-stores', '--city', '上海', '--limit', '10'],
        mcpArgs: { city: '上海', limit: 10 },
      },
      {
        tool: 'dka_get_recall_rules',
        server: 'upstream',
        cliArgv: ['dka', 'recall-rules', '--topic', 'dormant_pool'],
        mcpArgs: { topic: 'dormant_pool' },
      },
      {
        tool: 'dka_get_recall_rules',
        server: 'upstream',
        cliArgv: [
          'dka',
          'recall-rules',
          '--topic',
          'dormant_pool',
          '--include-card-excerpt',
          '--section-query',
          '90天',
          '--max-chars',
          '1500',
        ],
        mcpArgs: {
          topic: 'dormant_pool',
          include_card_excerpt: true,
          section_query: '90天',
          max_chars: 1500,
        },
      },
      {
        tool: 'ao_recall_origin_matrix',
        server: 'runtime',
        cliArgv: [
          'recall', 'origin', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11',
          '--start-mode', 'fixed', '--start-month', '2026-08', '--analysis-months', '2026-10,2026-11',
        ],
        mcpArgs: {
          snapshot_id: 'SNAP-SYN-RECALL-2026-11',
          start_mode: 'fixed',
          start_month: '2026-08',
          analysis_months: ['2026-10', '2026-11'],
        },
      },
      {
        tool: 'ao_recall_dormant_pool',
        server: 'runtime',
        cliArgv: ['recall', 'pool', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11', '--stat-month', '2026-11'],
        mcpArgs: { snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11' },
      },
      {
        tool: 'ao_recall_anomaly_review',
        server: 'runtime',
        cliArgv: ['recall', 'anomaly', '--action', 'list', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11', '--stat-month', '2026-11'],
        mcpArgs: { action: 'list', snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11' },
      },
      {
        tool: 'ao_recall_diagnosis_report',
        server: 'runtime',
        cliArgv: [
          'recall', 'report', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11',
          '--stat-month', '2026-11', '--start-mode', 'fixed', '--start-month', '2026-08',
          '--scope-label', '合成测试区',
        ],
        mcpArgs: {
          snapshot_id: 'SNAP-SYN-RECALL-2026-11',
          stat_month: '2026-11',
          start_mode: 'fixed',
          start_month: '2026-08',
          scope_label: '合成测试区',
        },
      },
    ];

    for (const c of cases) {
      const cliEnv = envFor('cli', c.tool);
      const mcpEnv = envFor('mcp', c.tool);
      const cliOut = await runCliJson(c.cliArgv, cliEnv);
      let mcpOut: McpOutcome;
      if (c.server === 'upstream') {
        mcpOut = await callMcp(
          createUpstreamReadonlyServer({ env: mcpEnv, includeRecall: true }),
          c.tool,
          c.mcpArgs,
        );
      } else {
        const rt = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
        mcpOut = await callMcp(rt.server, c.tool, c.mcpArgs);
        await rt.close();
      }
      expect(cliOut.code).toBe(CLI_EXIT_OK);
      expect(mcpOut.isError).toBe(false);
      if (c.tool === 'ao_recall_diagnosis_report') {
        const cliData = JSON.parse(cliOut.stdout).data as Record<string, unknown>;
        const mcpData = JSON.parse(mcpOut.text).data as Record<string, unknown>;
        expect(cliData['headline_summary']).toBe(mcpData['headline_summary']);
        expect(cliData['report_html_sha256']).toBe(mcpData['report_html_sha256']);
        expect(cliData['doa_validation']).toEqual(mcpData['doa_validation']);
      } else {
        expect(cliOut.stdout.trim()).toBe(mcpOut.text);
      }
    }
  });

  it('ao recall batch（preview -> issue -> 人工审批 -> export）与 review：成功/失败结构一致', async () => {
    const cliEnv = envFor('cli', 'seq');
    const mcpEnv = envFor('mcp', 'seq');
    const segments = [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }];
    const segmentsFile = join(tempRoot, 'segments.json');
    writeFileSync(segmentsFile, JSON.stringify(segments), 'utf8');
    const upstreamRef = { taskCode: 'T-000001', handoffSequence: 1, briefVersion: 1 };
    const upstreamRefFile = join(tempRoot, 'upstream-ref.json');
    writeFileSync(upstreamRefFile, JSON.stringify(upstreamRef), 'utf8');

    // preview
    const cliPreview = await runCliJson(
      [
        'recall', 'batch', '--action', 'preview', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11',
        '--stat-month', '2026-11', '--seed', 'syn-seed-parity', '--holdout-ratio', '0.2', '--segments-file', segmentsFile,
      ],
      cliEnv,
    );
    const rt = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
    const mcpPreview = await callMcp(rt.server, 'ao_recall_issue_batch', {
      action: 'preview',
      snapshot_id: 'SNAP-SYN-RECALL-2026-11',
      stat_month: '2026-11',
      seed: 'syn-seed-parity',
      holdout_ratio: 0.2,
      segments,
    });
    expect(cliPreview.code).toBe(CLI_EXIT_OK);
    expect(mcpPreview.isError).toBe(false);
    const cliP = JSON.parse(cliPreview.stdout) as { data: { run_id: string; gate_token: string; summary_digest: string } };
    const mcpP = JSON.parse(mcpPreview.text) as { data: { run_id: string; gate_token: string; summary_digest: string } };
    expect(cliP.data.summary_digest).toBe(mcpP.data.summary_digest);

    // issue
    const cliIssue = await runCliJson(
      [
        'recall', 'batch', '--action', 'issue', '--run-id', cliP.data.run_id, '--gate-token', cliP.data.gate_token,
        '--snapshot-id', 'SNAP-SYN-RECALL-2026-11', '--stat-month', '2026-11', '--seed', 'syn-seed-parity',
        '--holdout-ratio', '0.2', '--segments-file', segmentsFile, '--upstream-ref-file', upstreamRefFile,
      ],
      cliEnv,
    );
    const rt2 = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
    const mcpIssue = await callMcp(rt2.server, 'ao_recall_issue_batch', {
      action: 'issue',
      run_id: mcpP.data.run_id,
      gate_token: mcpP.data.gate_token,
      snapshot_id: 'SNAP-SYN-RECALL-2026-11',
      stat_month: '2026-11',
      seed: 'syn-seed-parity',
      holdout_ratio: 0.2,
      segments,
      upstream_ref: upstreamRef,
    });
    expect(cliIssue.code).toBe(CLI_EXIT_OK);
    expect(mcpIssue.isError).toBe(false);
    const cliI = JSON.parse(cliIssue.stdout) as { data: { batch_id: string; approval_ticket: string; summary_digest: string } };
    const mcpI = JSON.parse(mcpIssue.text) as { data: { batch_id: string; approval_ticket: string; summary_digest: string } };

    // approve on both stores via decision-page kernel
    for (const [env, info] of [[cliEnv, cliI], [mcpEnv, mcpI]] as const) {
      const s = openRecallStore(env[RUNTIME_DB_PATH_ENV]);
      recordHumanBatchDecision(
        {
          approval_ticket: info.data.approval_ticket,
          decision: 'approved',
          approver_id: 'cli-tester',
          expected_summary_digest: info.data.summary_digest,
        },
        { store: s, now: NOW },
      );
      s.close();
    }

    // export on CLI
    const cliExport = await runCliJson(
      ['recall', 'batch', '--action', 'export', '--run-id', cliP.data.run_id, '--gate-token', cliP.data.gate_token, '--batch-id', cliI.data.batch_id],
      cliEnv,
    );
    expect(cliExport.code).toBe(CLI_EXIT_OK);
    const cliE = JSON.parse(cliExport.stdout) as {
      data: { delivery_pack: { report_path: string; manifest_path: string } };
    };
    expect(existsSync(cliE.data.delivery_pack.report_path)).toBe(true);
    expect(readFileSync(cliE.data.delivery_pack.manifest_path, 'utf8')).not.toMatch(/mk_[0-9a-f]{64}/);

    // review on both
    const cliReview = await runCliJson(
      ['recall', 'review', '--batch-id', cliI.data.batch_id, '--review-snapshot-id', 'SNAP-SYN-RECALL-2026-12'],
      cliEnv,
    );
    const rt3 = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
    const mcpReview = await callMcp(rt3.server, 'ao_recall_review_batch', {
      batch_id: mcpI.data.batch_id,
      review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
    });
    expect(cliReview.code).toBe(CLI_EXIT_OK);
    expect(mcpReview.isError).toBe(false);
    expect(JSON.parse(cliReview.stdout).data.strata).toEqual(JSON.parse(mcpReview.text).data.strata);

    // action=get 只读读取已锁定复盘 CLI ≡ MCP 等价（Issue #54）
    const cliReviewGet = await runCliJson(
      ['recall', 'review', '--action', 'get', '--batch-id', cliI.data.batch_id],
      cliEnv,
    );
    const rt3Get = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
    const mcpReviewGet = await callMcp(rt3Get.server, 'ao_recall_review_batch', {
      action: 'get',
      batch_id: mcpI.data.batch_id,
    });
    expect(cliReviewGet.code).toBe(CLI_EXIT_OK);
    expect(mcpReviewGet.isError).toBe(false);
    expect(JSON.parse(cliReviewGet.stdout).data.strata).toEqual(
      JSON.parse(mcpReviewGet.text).data.strata,
    );
  });

  it('错误路径等价：8 个召回工具均有 Fail-Closed 错误字节等价', async () => {
    const errCases: {
      tool: string;
      server: 'upstream' | 'runtime';
      cliArgv: string[];
      mcpArgs: Record<string, unknown>;
      code: string;
    }[] = [
      {
        tool: 'dda_get_member_snapshot_meta',
        server: 'upstream',
        cliArgv: ['dda', 'member-meta', '--snapshot-id', 'SNAP-SYN-RECALL-UNKNOWN'],
        mcpArgs: { snapshot_id: 'SNAP-SYN-RECALL-UNKNOWN' },
        code: 'UPSTREAM_ENTITY_NOT_FOUND',
      },
      {
        tool: 'dda_search_stores',
        server: 'upstream',
        cliArgv: ['dda', 'search-stores', '--limit', '999'],
        mcpArgs: { limit: 999 },
        code: 'UPSTREAM_INPUT_INVALID',
      },
      {
        tool: 'dka_get_recall_rules',
        server: 'upstream',
        cliArgv: ['dka', 'recall-rules', '--topic', 'invalid_topic'],
        mcpArgs: { topic: 'invalid_topic' },
        code: 'UPSTREAM_INPUT_INVALID',
      },
      {
        tool: 'dka_get_recall_rules',
        server: 'upstream',
        cliArgv: ['dka', 'recall-rules', '--max-chars', '50'],
        mcpArgs: { max_chars: 50 },
        code: 'UPSTREAM_INPUT_INVALID',
      },
      {
        tool: 'ao_recall_origin_matrix',
        server: 'runtime',
        cliArgv: [
          'recall', 'origin', '--snapshot-id', 'SNAP-SYN-RECALL-BAD',
          '--start-mode', 'fixed', '--start-month', '2026-08', '--analysis-months', '2026-11',
        ],
        mcpArgs: {
          snapshot_id: 'SNAP-SYN-RECALL-BAD',
          start_mode: 'fixed',
          start_month: '2026-08',
          analysis_months: ['2026-11'],
        },
        code: 'UPSTREAM_QUALITY_BLOCKED',
      },
      {
        tool: 'ao_recall_dormant_pool',
        server: 'runtime',
        cliArgv: ['recall', 'pool', '--snapshot-id', 'SNAP-SYN-RECALL-BAD', '--stat-month', '2026-11'],
        mcpArgs: { snapshot_id: 'SNAP-SYN-RECALL-BAD', stat_month: '2026-11' },
        code: 'UPSTREAM_QUALITY_BLOCKED',
      },
      {
        tool: 'ao_recall_anomaly_review',
        server: 'runtime',
        cliArgv: ['recall', 'anomaly', '--action', 'confirm', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11', '--stat-month', '2026-11'],
        mcpArgs: { action: 'confirm', snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11' },
        code: 'RUNTIME_INPUT_INVALID',
      },
      {
        tool: 'ao_recall_issue_batch',
        server: 'runtime',
        cliArgv: ['recall', 'batch', '--action', 'approve', '--batch-id', 'B-1'],
        mcpArgs: { action: 'approve', batch_id: 'B-1' },
        code: 'RUNTIME_INPUT_INVALID',
      },
      {
        tool: 'ao_recall_review_batch',
        server: 'runtime',
        cliArgv: ['recall', 'review', '--batch-id', 'BATCH-MISSING', '--review-snapshot-id', 'SNAP-SYN-RECALL-2026-12'],
        mcpArgs: { batch_id: 'BATCH-MISSING', review_snapshot_id: 'SNAP-SYN-RECALL-2026-12' },
        code: 'RUNTIME_ENTITY_NOT_FOUND',
      },
      {
        tool: 'ao_recall_diagnosis_report',
        server: 'runtime',
        cliArgv: [
          'recall', 'report', '--snapshot-id', 'SNAP-SYN-RECALL-2026-11',
          '--stat-month', '2026-11', '--requested-metrics', 'roi',
        ],
        mcpArgs: {
          snapshot_id: 'SNAP-SYN-RECALL-2026-11',
          stat_month: '2026-11',
          requested_metrics: ['roi'],
        },
        code: 'CAPABILITY_GAP_BLOCKED',
      },
    ];

    for (const c of errCases) {
      const cliEnv = envFor('cli', `err-${c.tool}`);
      const mcpEnv = envFor('mcp', `err-${c.tool}`);
      const cliOut = await runCliJson(c.cliArgv, cliEnv);
      let mcpOut: McpOutcome;
      if (c.server === 'upstream') {
        mcpOut = await callMcp(
          createUpstreamReadonlyServer({ env: mcpEnv, includeRecall: true }),
          c.tool,
          c.mcpArgs,
        );
      } else {
        const rt = createAoRuntimeServer({ env: mcpEnv, includeRecall: true, now: NOW });
        mcpOut = await callMcp(rt.server, c.tool, c.mcpArgs);
        await rt.close();
      }
      expect(cliOut.code).toBe(CLI_EXIT_TOOL_ERROR);
      expect(mcpOut.isError).toBe(true);
      expect(cliOut.stdout.trim()).toBe(mcpOut.text);
      expect((JSON.parse(cliOut.stdout) as { error: { code: string } }).error.code).toBe(c.code);
    }
  });
});
