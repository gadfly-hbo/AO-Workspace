import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { RUNTIME_DB_PATH_ENV, openRecallStore, recordHumanBatchDecision } from '@ao/core';
import { createAoRuntimeServer } from './server.js';
import { createUpstreamReadonlyServer } from '../upstream/server.js';
import { RUNTIME_TOOL_NAMES } from '../schemas/runtime.js';
import { UPSTREAM_TOOL_NAMES } from '../schemas/upstream.js';
import {
  RECALL_RUNTIME_TOOL_NAMES,
  RECALL_RUNTIME_TOOL_SCHEMAS,
  RECALL_UPSTREAM_TOOL_NAMES,
  RECALL_UPSTREAM_TOOL_SCHEMAS,
} from '../schemas/recall.js';
import { createReportId, reportManifestForDoaValidation } from './recall-tools.js';
import { resolveDoaShaclContext, validateDeliveryManifestWithDoa } from './recall-doa-gate.js';
import { AO_RECALL_DELIVERY_DIR_ENV, exportRecallDeliveryPack } from './recall-delivery.js';

const FORBIDDEN_APPROVAL_ACTIONS = new Set([
  'approve',
  'confirm',
  'keep',
  'revoke',
  'set_threshold',
]);
const FORBIDDEN_HOST_TOKENS = ['workbuddy', 'aurora'];
const MEMBER_KEY_PATTERN = /mk_[0-9a-f]{64}/i;
const STANDALONE_HEX64_WITH_ALPHA_RE =
  /(?<![0-9a-f])(?=[0-9a-f]{64}(?![0-9a-f]))(?=[0-9]*[a-f])[0-9a-f]{64}/gi;
const PHONE_PATTERN = /(?<!\d)1[3-9]\d{9}(?!\d)/;

function hasNonHashPhonePattern(text: string): boolean {
  const withoutHex64 = text.replace(STANDALONE_HEX64_WITH_ALPHA_RE, '<HEX64>');
  return PHONE_PATTERN.test(withoutHex64);
}

const NOW = () => new Date('2026-12-15T10:00:00.000Z');

async function connect(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ao-recall-test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function collectEnumValues(node: unknown, acc: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectEnumValues(item, acc);
  } else if (node !== null && typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (Array.isArray(rec['enum'])) {
      for (const v of rec['enum']) {
        if (typeof v === 'string') acc.push(v);
      }
    }
    for (const child of Object.values(rec)) collectEnumValues(child, acc);
  }
  return acc;
}

function collectPropertyKeys(node: unknown, acc: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectPropertyKeys(item, acc);
  } else if (node !== null && typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    if (rec['properties'] !== null && typeof rec['properties'] === 'object') {
      for (const k of Object.keys(rec['properties'] as Record<string, unknown>)) {
        acc.push(k);
      }
    }
    for (const child of Object.values(rec)) collectPropertyKeys(child, acc);
  }
  return acc;
}

function firstText(result: unknown): string {
  const content = (result as { content?: readonly { type?: string; text?: string }[] }).content ?? [];
  return content[0]?.text ?? '';
}

function parsedPayload(result: unknown): Record<string, unknown> {
  return JSON.parse(firstText(result)) as Record<string, unknown>;
}

let tempRoot: string;
let dbPath: string;
let exportDir: string;
let deliveryDir: string;
let hmacKeyPath: string;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'ao-recall-mcp-test-'));
  dbPath = join(tempRoot, 'db', 'ao.sqlite');
  exportDir = join(tempRoot, 'exports');
  deliveryDir = join(tempRoot, 'deliveries');
  hmacKeyPath = join(tempRoot, 'secrets', 'recall.hmac');
  mkdirSync(join(tempRoot, 'db'), { recursive: true });
  mkdirSync(join(tempRoot, 'secrets'), { recursive: true });
  writeFileSync(hmacKeyPath, Buffer.alloc(32, 7));
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

function runtimeEnv(extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    [RUNTIME_DB_PATH_ENV]: dbPath,
    AO_RECALL_EXPORT_DIR: exportDir,
    [AO_RECALL_DELIVERY_DIR_ENV]: deliveryDir,
    AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
    ...extra,
  };
}

describe('召回 MCP 工具集（I1–I8 / RH-HL-01 / RH-AUR-01 / RH-GOV-01）', () => {
  it('默认 includeRecall=false 保持原 7 + 8 工具（不扰动 ao-host）；includeRecall=true 注册全部召回工具', async () => {
    const legacyUp = await connect(createUpstreamReadonlyServer({ env: {} }));
    const { tools: legacyUpTools } = await legacyUp.listTools();
    expect(legacyUpTools.map((t) => t.name)).toEqual([...UPSTREAM_TOOL_NAMES]);

    const legacyRt = createAoRuntimeServer({ env: {} });
    const legacyRtClient = await connect(legacyRt.server);
    const { tools: legacyRtTools } = await legacyRtClient.listTools();
    expect(legacyRtTools.map((t) => t.name)).toEqual([...RUNTIME_TOOL_NAMES]);
    await legacyRt.close();

    const recallUp = await connect(createUpstreamReadonlyServer({ env: {}, includeRecall: true }));
    const { tools: recallUpTools } = await recallUp.listTools();
    expect(recallUpTools.map((t) => t.name)).toEqual([
      ...UPSTREAM_TOOL_NAMES,
      ...RECALL_UPSTREAM_TOOL_NAMES,
    ]);

    const recallRt = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const recallRtClient = await connect(recallRt.server);
    const { tools: recallRtTools } = await recallRtClient.listTools();
    expect(recallRtTools.map((t) => t.name)).toEqual([
      ...RUNTIME_TOOL_NAMES,
      ...RECALL_RUNTIME_TOOL_NAMES,
    ]);
    await recallRt.close();
  });

  it('I1 + I6：枚举全部召回工具 schema，断言零审批动作、宿主无关', async () => {
    const recallUp = await connect(createUpstreamReadonlyServer({ env: {}, includeRecall: true }));
    const { tools: upTools } = await recallUp.listTools();
    const recallRt = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const rtClient = await connect(recallRt.server);
    const { tools: rtTools } = await rtClient.listTools();
    await recallRt.close();

    const recallToolSet = new Set<string>([
      ...RECALL_UPSTREAM_TOOL_NAMES,
      ...RECALL_RUNTIME_TOOL_NAMES,
    ]);
    const schemas = [...RECALL_UPSTREAM_TOOL_SCHEMAS, ...RECALL_RUNTIME_TOOL_SCHEMAS];
    expect(schemas).toHaveLength(9);

    for (const tool of [...upTools, ...rtTools].filter((t) => recallToolSet.has(t.name))) {
      const enums = collectEnumValues(tool.inputSchema);
      for (const forbidden of FORBIDDEN_APPROVAL_ACTIONS) {
        expect(enums, `${tool.name} schema 不得出现审批动作 ${forbidden}`).not.toContain(forbidden);
      }
      const serialized = JSON.stringify(tool).toLowerCase();
      for (const hostToken of FORBIDDEN_HOST_TOKENS) {
        expect(serialized, `${tool.name} schema 不得出现宿主字段 ${hostToken}`).not.toContain(
          hostToken,
        );
      }
      const keys = collectPropertyKeys(tool.inputSchema).map((k) => k.toLowerCase());
      expect(keys).not.toContain('approver_id');
    }
  });

  it('I6 静态边界：召回 MCP / CLI 生产源码不耦合 ao-host、apps/ao-workbench 或写审批绕过表', () => {
    const mcpSrc = fileURLToPath(new URL('..', import.meta.url));
    const cliSrc = fileURLToPath(new URL('../../../ao-cli/src', import.meta.url));
    const scanFiles: string[] = [];
    for (const dir of [mcpSrc, cliSrc]) {
      const walk = (d: string): void => {
        for (const entry of readdirSync(d, { withFileTypes: true })) {
          const full = join(d, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
            scanFiles.push(full);
          }
        }
      };
      walk(dir);
    }
    const forbiddenModuleImportRe =
      /(?:from\s+['"][^'"]*(?:ao-host|ao-workbench)|import\s*\(\s*['"][^'"]*(?:ao-host|ao-workbench)|require\s*\(\s*['"][^'"]*(?:ao-host|ao-workbench))/;
    const c02PreviewServer = join(mcpSrc, 'c02', 'preview-server.ts');
    const approvalBypassViolation = (file: string, text: string): boolean => {
      // 归一化去掉空白、引号与字符串拼接符：既允许 C02 只读空计数，也能抓住拼接字符串规避扫描的写入
      const compact = text.replace(/[\s'"`+]/g, '');
      if (!compact.includes('ao_recall_approval')) return false;
      const writeRe = /(?:insert(?:or[a-z]+)?into|update|deletefrom|replaceinto|createtable(?:ifnotexists)?|altertable)ao_recall_approval/i;
      if (writeRe.test(compact)) return true;
      // 仅 C02 preview-server 允许以只读空计数方式引用审批表；其余生产源码任何引用均视为越权
      return file !== c02PreviewServer;
    };
    // 自测：篡改后（写入或拼接字符串）仍被抓；C02 只读空计数放行
    expect(approvalBypassViolation(
      'packages/ao-mcp/src/runtime/recall-tools.ts',
      "db.exec('INSERT INTO ao_recall_approval (approval_id) VALUES (1)');",
    )).toBe(true);
    expect(approvalBypassViolation(
      'packages/ao-mcp/src/runtime/recall-tools.ts',
      "const table = 'ao_recall_' + 'approval';",
    )).toBe(true);
    expect(approvalBypassViolation(
      c02PreviewServer,
      "db.exec(\"UPDATE ao_recall_approval SET status = 'approved'\");",
    )).toBe(true);
    expect(approvalBypassViolation(
      c02PreviewServer,
      "const tables = ['ao_recall_approval']; counts['ao_recall_approval'] = 0;",
    )).toBe(false);
    for (const file of scanFiles) {
      const text = readFileSync(file, 'utf8');
      expect(text, `${file} 不得依赖 ao-host 或 ao-workbench 模块`).not.toMatch(
        forbiddenModuleImportRe,
      );
      expect(text, `${file} 不得调用 recordHumanBatchDecision 绕过终审页`).not.toContain(
        'recordHumanBatchDecision',
      );
      expect(approvalBypassViolation(file, text), `${file} 不得写入或越权引用 ao_recall_approval`).toBe(false);
    }
  });

  it('I5：全部 8 个召回工具返回与失败载荷零 member_key、零手机号', async () => {
    const up = await connect(createUpstreamReadonlyServer({ env: {}, includeRecall: true }));
    const rt = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const rtClient = await connect(rt.server);

    const meta = await up.callTool({ name: 'dda_get_member_snapshot_meta', arguments: {} });
    const stores = await up.callTool({ name: 'dda_search_stores', arguments: { city: '上海' } });
    const rules = await up.callTool({ name: 'dka_get_recall_rules', arguments: {} });
    const origin = await rtClient.callTool({
      name: 'ao_recall_origin_matrix',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        analysis_months: ['2026-10', '2026-11'],
      },
    });
    const pool = await rtClient.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: { snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11' },
    });
    const anomaly = await rtClient.callTool({
      name: 'ao_recall_anomaly_review',
      arguments: { action: 'list', snapshot_id: 'SNAP-SYN-RECALL-2026-11', stat_month: '2026-11' },
    });
    const preview = await rtClient.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-01',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const badQuality = await rtClient.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: { snapshot_id: 'SNAP-SYN-RECALL-BAD', stat_month: '2026-11' },
    });

    for (const res of [meta, stores, rules, origin, pool, anomaly, preview]) {
      expect(res.isError, `正向工具不应失败：${firstText(res)}`).toBe(false);
    }
    expect(badQuality.isError).toBe(true);
    expect((parsedPayload(anomaly)['data'] as { total_candidates: number }).total_candidates).toBeGreaterThanOrEqual(1);

    for (const res of [meta, stores, rules, origin, pool, anomaly, preview, badQuality]) {
      const text = firstText(res);
      expect(text, `输出疑似泄露真实 member_key`).not.toMatch(MEMBER_KEY_PATTERN);
      expect(text, `输出疑似泄露合成 member_key 列`).not.toContain('"member_key"');
      expect(hasNonHashPhonePattern(text), `输出疑似泄露手机号`).toBe(false);
    }

    // P2-3：入参误传手机号时，上游与运行态报错消息均脱敏不回显原号码
    const badSnapUp = await up.callTool({
      name: 'dda_get_member_snapshot_meta',
      arguments: { snapshot_id: 'SNAP-13800138000' },
    });
    expect(badSnapUp.isError).toBe(true);
    expect(firstText(badSnapUp)).not.toContain('13800138000');

    const badSnapRt = await rtClient.callTool({
      name: 'ao_recall_dormant_pool',
      arguments: { snapshot_id: 'SNAP-13800138000', stat_month: '2026-11' },
    });
    expect(badSnapRt.isError).toBe(true);
    expect(firstText(badSnapRt)).not.toContain('13800138000');

    await rt.close();

    const originData = parsedPayload(origin)['data'] as {
      dda_contract_version: string;
      declared_gaps: string[];
      rows: { sources: { category: string; count: number }[] }[];
    };
    expect(originData.dda_contract_version).toBe('1.1.0');
    expect(originData.declared_gaps).toEqual(['transaction_amount', 'refund', 'coupon_redemption']);
    for (const row of originData.rows) {
      for (const src of row.sources) {
        expect(src.count).toBeGreaterThan(0);
      }
    }
  });

  it('I2 + I3 + I4 + I7 + I8 + RH-AUR-01 + RH-AUR-04：凭证链、审批后防篡改、物理隔离与交付包指纹复算', async () => {
    const rt = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const client = await connect(rt.server);

    const segments = [
      { store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' },
      { store_code: 'SHOP-SYN-CD-02', bucket: 'B3', activity_tier: 'other_member' },
    ];

    // 1. 缺凭证 / 伪造凭证 issue 必拒（I2）
    const fakeIssue = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: 'RUN-FAKE',
        gate_token: 'GATE-FAKE',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-01',
        segments,
      },
    });
    expect(fakeIssue.isError).toBe(true);
    expect((parsedPayload(fakeIssue)['error'] as { code: string }).code).toBe('GATE_TOKEN_INVALID');

    // 2. preview 拿到有效 run_id + gate_token
    const previewRes = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-01',
        holdout_ratio: 0.2,
        segments,
      },
    });
    expect(previewRes.isError).toBe(false);
    const previewData = parsedPayload(previewRes)['data'] as {
      run_id: string;
      gate_token: string;
      summary_digest: string;
    };

    // 3. 篡改参数 issue 必拒（I2）
    const tamperedIssue = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: previewData.run_id,
        gate_token: previewData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'TAMPERED-SEED',
        holdout_ratio: 0.2,
        segments,
      },
    });
    expect(tamperedIssue.isError).toBe(true);
    expect((parsedPayload(tamperedIssue)['error'] as { code: string }).code).toBe('GATE_TOKEN_INVALID');

    // 4. 正常 issue（带 upstream_ref）
    const issueRes = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: previewData.run_id,
        gate_token: previewData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-01',
        holdout_ratio: 0.2,
        segments,
        upstream_ref: { taskCode: 'T-000001', handoffSequence: 1, briefVersion: 1 },
      },
    });
    expect(issueRes.isError).toBe(false);
    const issueData = parsedPayload(issueRes)['data'] as {
      batch_id: string;
      approval_ticket: string;
      summary_digest: string;
    };

    // 5. 未审批 export 必拒（I8）
    const unapprovedExport = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'export',
        run_id: previewData.run_id,
        gate_token: previewData.gate_token,
        batch_id: issueData.batch_id,
      },
    });
    expect(unapprovedExport.isError).toBe(true);
    expect((parsedPayload(unapprovedExport)['error'] as { code: string }).code).toBe(
      'RECALL_APPROVAL_REQUIRED',
    );

    // 6. 直接调交付包导出未审批批次也必拒（I8）
    const store = openRecallStore(dbPath);
    expect(() =>
      exportRecallDeliveryPack({
        batch_id: issueData.batch_id,
        store,
        env: runtimeEnv(),
      }),
    ).toThrow();

    // 7. 模拟终审页人工批准（仅此处由测试直调内核签核函数）
    const approval = recordHumanBatchDecision(
      {
        approval_ticket: issueData.approval_ticket,
        decision: 'approved',
        approver_id: 'local-user-01',
        expected_summary_digest: issueData.summary_digest,
      },
      { store, now: NOW },
    );
    expect(approval.status).toBe('approved');

    // 8. 交付目录与导出目录物理隔离负例（I7）
    expect(() =>
      exportRecallDeliveryPack({
        batch_id: issueData.batch_id,
        store,
        env: runtimeEnv({ [AO_RECALL_DELIVERY_DIR_ENV]: exportDir }),
      }),
    ).toThrow(/隔离/);
    store.close();

    // 9. 合规 export（产出导出请求 + Aurora 交付包）
    const exportRes = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'export',
        run_id: previewData.run_id,
        gate_token: previewData.gate_token,
        batch_id: issueData.batch_id,
        dka_entry_versions: '12-01-04+v0.2,12-01-05+v0.1,12-01-06+v0.1,14-03+v0.2',
        skill_version: '0.1.0',
      },
    });
    expect(exportRes.isError).toBe(false);
    const exportData = parsedPayload(exportRes)['data'] as {
      export_files: { rc_code: string; path: string; sha256: string }[];
      delivery_pack: {
        report_path: string;
        report_html_path: string;
        manifest_path: string;
        report_sha256: string;
        report_html_sha256: string;
        manifest_sha256: string;
        report_url: string;
      };
    };

    const reportText = readFileSync(exportData.delivery_pack.report_path, 'utf8');
    const reportHtmlText = readFileSync(exportData.delivery_pack.report_html_path, 'utf8');
    expect(exportData.delivery_pack.report_html_path.endsWith('.html')).toBe(true);
    expect(exportData.delivery_pack.report_url).toMatch(/^http:\/\/127\.0\.0\.1:18799\/reports\/.+\.html$/);
    expect(createHash('sha256').update(reportHtmlText, 'utf8').digest('hex')).toBe(
      exportData.delivery_pack.report_html_sha256,
    );
    expect(reportHtmlText).toContain('一句话方案结论与下一步');
    expect(reportHtmlText).toContain('<details class="tech-details">');
    expect(reportHtmlText).not.toMatch(/<script/i);
    expect(reportHtmlText).not.toMatch(/https?:\/\//i);
    expect(reportHtmlText).not.toMatch(MEMBER_KEY_PATTERN);
    expect(hasNonHashPhonePattern(reportHtmlText)).toBe(false);
    const manifestText = readFileSync(exportData.delivery_pack.manifest_path, 'utf8');
    const manifest = JSON.parse(manifestText) as {
      batch_id: string;
      run_id: string;
      summary_digest: string;
      upstream_ref: { taskCode: string; handoffSequence: number; briefVersion: number } | null;
      origin_matrix_summary?: { sources: { category: string; count: number }[] }[];
      approval: { approver_id: string; summary_digest: string };
      export_requests: { rc_code: string; sha256: string }[];
      report_file: { sha256: string; byte_length: number };
    };

    // Markdown 按需补显示 count=0 来源列，JSON manifest 省略 count=0 列
    expect(reportText).toContain('来源分布呈现');
    expect(reportText).toContain('| 0 | 0.0% |');
    for (const row of manifest.origin_matrix_summary ?? []) {
      for (const s of row.sources) {
        expect(s.count).toBeGreaterThan(0);
      }
    }

    // 验证 I7 & I8
    expect(reportText).not.toMatch(MEMBER_KEY_PATTERN);
    expect(reportText).not.toContain('member_keys');
    expect(hasNonHashPhonePattern(reportText)).toBe(false);
    expect(manifestText).not.toMatch(MEMBER_KEY_PATTERN);
    expect(manifestText).not.toContain('member_keys');
    expect(hasNonHashPhonePattern(manifestText)).toBe(false);
    expect(manifest.batch_id).toBe(issueData.batch_id);
    expect(manifest.run_id).toBe(previewData.run_id);
    expect(manifest.summary_digest).toBe(issueData.summary_digest);
    expect(manifest.approval.approver_id).toBe('local-user-01');
    expect(manifest.upstream_ref).toEqual({ taskCode: 'T-000001', handoffSequence: 1, briefVersion: 1 });
    expect(createHash('sha256').update(reportText, 'utf8').digest('hex')).toBe(
      manifest.report_file.sha256,
    );
    expect(Buffer.byteLength(reportText, 'utf8')).toBe(manifest.report_file.byte_length);
    expect(manifest.export_requests.map((e) => e.sha256)).toEqual(
      exportData.export_files.map((e) => e.sha256),
    );

    // 10. I7 含手机号片段的合法 64 位十六进制指纹放行；真实手机号注入被 PII_LEAK_BLOCKED 拦截且不写盘
    const piiDeliveryDir = join(tempRoot, 'deliveries-pii');
    const hexDeliveryDir = join(tempRoot, 'deliveries-hex64');
    const store2 = openRecallStore(dbPath);
    const hex64Safe = exportRecallDeliveryPack({
      batch_id: issueData.batch_id,
      store: store2,
      env: runtimeEnv({ [AO_RECALL_DELIVERY_DIR_ENV]: hexDeliveryDir }),
      extraNotesForReport: `指纹对照 a13800138000${'b'.repeat(52)}`,
    });
    expect(existsSync(hex64Safe.report_path)).toBe(true);

    // P2-2：导出目录带 ~/ 前缀且与交付目录相同时同样被物理隔离拦截
    expect(() =>
      exportRecallDeliveryPack({
        batch_id: issueData.batch_id,
        store: store2,
        env: {
          ...runtimeEnv({ AO_RECALL_EXPORT_DIR: '~/ao-shared-collision-dir' }),
          [AO_RECALL_DELIVERY_DIR_ENV]: '~/ao-shared-collision-dir/sub',
        },
      }),
    ).toThrow(/隔离/);

    expect(() =>
      exportRecallDeliveryPack({
        batch_id: issueData.batch_id,
        store: store2,
        env: runtimeEnv({ [AO_RECALL_DELIVERY_DIR_ENV]: piiDeliveryDir }),
        extraNotesForReport: '紧急联系人 13800138000',
      }),
    ).toThrow(/PII_LEAK_BLOCKED|敏感/);
    expect(existsSync(join(piiDeliveryDir, `${issueData.batch_id}-report.md`))).toBe(false);

    // P2-1：review 支持可选 T2 upstream_ref 校验并透传至复盘交付包
    const revBadRef = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        batch_id: issueData.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
        upstream_ref: { taskCode: '', handoffSequence: 0, briefVersion: 1 },
      },
    });
    expect(revBadRef.isError).toBe(true);

    const revOkWithT2Ref = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        batch_id: issueData.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
        include_delivery_pack: true,
        upstream_ref: { taskCode: 'T-000002', handoffSequence: 2, briefVersion: 1 },
      },
    });
    expect(revOkWithT2Ref.isError).toBe(false);
    const revManifest = JSON.parse(
      readFileSync(
        (parsedPayload(revOkWithT2Ref)['data'] as { delivery_pack: { manifest_path: string } }).delivery_pack.manifest_path,
        'utf8',
      ),
    ) as { upstream_ref: { taskCode: string } };
    expect(revManifest.upstream_ref.taskCode).toBe('T-000002');

    // 11. I3 / I8 审批后篡改摘要再导出交付包必拒
    store2.unsafeTamperBatchSummaryForTest(issueData.batch_id, 'tampered-digest');
    expect(() =>
      exportRecallDeliveryPack({
        batch_id: issueData.batch_id,
        store: store2,
        env: runtimeEnv(),
      }),
    ).toThrow(/APPROVAL_FINGERPRINT_MISMATCH|指纹/);
    store2.close();

    // 12. ao_recall_review_batch 次月复盘正常执行（另建未篡改批次验证，验证 RH-AUR-04 upstream_ref 省略时为 null）
    const p2 = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-02',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const p2Data = parsedPayload(p2)['data'] as { run_id: string; gate_token: string };
    const i2 = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: p2Data.run_id,
        gate_token: p2Data.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-02',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const i2Data = parsedPayload(i2)['data'] as {
      batch_id: string;
      approval_ticket: string;
      summary_digest: string;
      upstream_ref: unknown;
    };
    expect(i2Data.upstream_ref).toBeNull();
    const store3 = openRecallStore(dbPath);
    recordHumanBatchDecision(
      {
        approval_ticket: i2Data.approval_ticket,
        decision: 'approved',
        approver_id: 'local-user-01',
        expected_summary_digest: i2Data.summary_digest,
      },
      { store: store3, now: NOW },
    );
    store3.close();

    const revRes = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        batch_id: i2Data.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
      },
    });
    expect(revRes.isError).toBe(false);
    const revData = parsedPayload(revRes)['data'] as {
      locked: boolean;
      review_snapshot_id: string;
      strata: {
        treatment_returned: number;
        control_returned: number;
        p_value: number | null;
        statistically_significant: boolean | null;
      }[];
    };
    expect(revData.locked).toBe(true);
    expect(revData.review_snapshot_id).toBe('SNAP-SYN-RECALL-2026-12');
    expect(typeof revData.strata[0]!.treatment_returned).toBe('number');
    expect(typeof revData.strata[0]!.control_returned).toBe('number');
    expect(revData.strata[0]!.p_value === null || typeof revData.strata[0]!.p_value === 'number').toBe(true);
    expect(
      revData.strata[0]!.statistically_significant === null ||
        typeof revData.strata[0]!.statistically_significant === 'boolean',
    ).toBe(true);

    // Issue #54：action="run"（或省略）再次调用已锁定批次仍返回 RECALL_REVIEW_LOCKED
    const revRepeatRun = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'run',
        batch_id: i2Data.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
      },
    });
    expect(revRepeatRun.isError).toBe(true);
    expect(firstText(revRepeatRun)).toContain('RECALL_REVIEW_LOCKED');

    // Issue #54：action="get" 只读查询已锁定结果（不修改锁定记录）并支持对已批准批次补出交付包
    const revGet = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'get',
        batch_id: issueData.batch_id,
      },
    });
    expect(revGet.isError, firstText(revGet)).toBe(false);
    const revGetData = parsedPayload(revGet)['data'] as {
      batch_id: string;
      locked: boolean;
      review_snapshot_id: string;
      strata: { treatment_returned: number; control_returned: number }[];
      doa_validation: { doa_shacl_validated: boolean };
    };
    expect(revGetData.batch_id).toBe(issueData.batch_id);
    expect(revGetData.locked).toBe(true);
    expect(revGetData.review_snapshot_id).toBe('SNAP-SYN-RECALL-2026-12');
    expect(typeof revGetData.strata[0]!.treatment_returned).toBe('number');
    expect(revGetData.doa_validation.doa_shacl_validated).toBe(true);

    const revGetPack = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'get',
        batch_id: i2Data.batch_id,
        include_delivery_pack: true,
      },
    });
    expect(revGetPack.isError, firstText(revGetPack)).toBe(false);
    const revGetPackData = parsedPayload(revGetPack)['data'] as {
      delivery_pack: {
        report_path: string;
        report_html_path: string;
        manifest_path: string;
        report_url: string;
      };
    };
    expect(existsSync(revGetPackData.delivery_pack.report_path)).toBe(true);
    expect(existsSync(revGetPackData.delivery_pack.report_html_path)).toBe(true);
    expect(revGetPackData.delivery_pack.report_url).toMatch(
      /^http:\/\/127\.0\.0\.1:18799\/reports\/.+-review-report\.html$/,
    );
    const revGetHtml = readFileSync(revGetPackData.delivery_pack.report_html_path, 'utf8');
    expect(revGetHtml).toContain('一句话复盘结论与投入建议');
    expect(revGetHtml).toContain('<svg ');
    expect(revGetHtml).not.toMatch(/<script/i);
    expect(existsSync(revGetPackData.delivery_pack.manifest_path)).toBe(true);
    const revGetReport = readFileSync(revGetPackData.delivery_pack.report_path, 'utf8');
    expect(revGetReport).toContain('实验回流数');
    expect(revGetReport).toContain('对照回流数');

    // Issue #54：旧版本已锁定复盘 JSON 缺少新字段时，交付报告渲染降级为 '—' 不崩溃
    const legacyDeliveryDir = join(tempRoot, 'deliveries-legacy-review');
    const storeLegacy = openRecallStore(dbPath);
    const legacyPack = exportRecallDeliveryPack({
      batch_id: i2Data.batch_id,
      store: storeLegacy,
      env: runtimeEnv({ [AO_RECALL_DELIVERY_DIR_ENV]: legacyDeliveryDir }),
      reviewData: {
        batch_id: i2Data.batch_id,
        issue_snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
        observation_month: '2026-12',
        locked: true,
        dda_contract_version: '1.1.0',
        declared_gaps: ['transaction_amount', 'refund', 'coupon_redemption'],
        strata: [
          {
            store_code: 'SHOP-SYN-KM-01',
            bucket: 'B2',
            treatment_count: 10,
            control_count: 3,
            treatment_rate: 0.2,
            control_rate: 0.1,
            lift_pp: 10,
            required_treatment: null,
            required_control: null,
            sample_tier: 'exploratory',
            disclosure: '小样本，仅供观察',
          } as unknown as import('@ao/core').ReviewBatchData['strata'][number],
        ],
      },
    });
    storeLegacy.close();
    const legacyReport = readFileSync(legacyPack.report_path, 'utf8');
    expect(legacyReport).toContain('| SHOP-SYN-KM-01 | B2 | — | — | 20.0% | 10.0% | 10.0pp | — | exploratory | 小样本，仅供观察 |');
    const legacyHtml = readFileSync(legacyPack.report_html_path, 'utf8');
    expect(legacyHtml).toContain('—');
    expect(legacyHtml).not.toMatch(/<script/i);

    // Issue #54：action="get" 切快照被 RECALL_REVIEW_LOCKED 拦截；查 ["roi"] 被 CAPABILITY_GAP_BLOCKED 拦截；非法 action 被拒绝
    const revGetMismatchSnap = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'get',
        batch_id: issueData.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-OTHER',
      },
    });
    expect(revGetMismatchSnap.isError).toBe(true);
    expect(firstText(revGetMismatchSnap)).toContain('RECALL_REVIEW_LOCKED');

    const revGetRoi = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'get',
        batch_id: issueData.batch_id,
        requested_metrics: ['roi'],
      },
    });
    expect(revGetRoi.isError).toBe(true);
    expect(firstText(revGetRoi)).toContain('CAPABILITY_GAP_BLOCKED');

    const revInvalidAction = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'overwrite',
        batch_id: issueData.batch_id,
      },
    });
    expect(revInvalidAction.isError).toBe(true);

    // Issue #54：未复盘批次使用 action="get" 报未找到
    const pUnrev = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-unrev',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const pUnrevData = parsedPayload(pUnrev)['data'] as { run_id: string; gate_token: string };
    const iUnrev = await client.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: pUnrevData.run_id,
        gate_token: pUnrevData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'syn-seed-unrev',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const iUnrevData = parsedPayload(iUnrev)['data'] as { batch_id: string };
    const revGetUnreviewed = await client.callTool({
      name: 'ao_recall_review_batch',
      arguments: {
        action: 'get',
        batch_id: iUnrevData.batch_id,
      },
    });
    expect(revGetUnreviewed.isError).toBe(true);
    expect(firstText(revGetUnreviewed)).toContain('尚未执行次月复盘');

    await rt.close();
  });

  it('R3：issue 默认返回 127.0.0.1 decision_url，支持合法回环覆盖且拒绝非回环地址', async () => {
    const rtDefault = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const cDefault = await connect(rtDefault.server);
    const prevDefault = await cDefault.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r3-url-seed',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const pData = parsedPayload(prevDefault)['data'] as { run_id: string; gate_token: string };
    const issuedDefault = await cDefault.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: pData.run_id,
        gate_token: pData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r3-url-seed',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    expect(issuedDefault.isError).toBe(false);
    const iData = parsedPayload(issuedDefault)['data'] as {
      approval_ticket: string;
      decision_url: string;
    };
    expect(iData.decision_url).toBe(`http://127.0.0.1:18799/decisions/${iData.approval_ticket}`);
    await rtDefault.close();

    // 自定义回环端口生效；非回环地址在 issue 时 Fail-Closed 拒绝
    const rtCustom = createAoRuntimeServer({
      env: { ...runtimeEnv(), AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:19888/' },
      includeRecall: true,
      now: NOW,
    });
    const cCustom = await connect(rtCustom.server);
    const prevCustom = await cCustom.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r3-url-seed-2',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    const pCustomData = parsedPayload(prevCustom)['data'] as { run_id: string; gate_token: string };
    const issuedCustom = await cCustom.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: pCustomData.run_id,
        gate_token: pCustomData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r3-url-seed-2',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    expect(issuedCustom.isError).toBe(false);
    const iCustomData = parsedPayload(issuedCustom)['data'] as {
      approval_ticket: string;
      decision_url: string;
    };
    expect(iCustomData.decision_url).toBe(
      `http://127.0.0.1:19888/decisions/${iCustomData.approval_ticket}`,
    );
    await rtCustom.close();

    const rtBad = createAoRuntimeServer({
      env: { ...runtimeEnv(), AO_RECALL_DECISION_BASE_URL: 'http://0.0.0.0:18799' },
      includeRecall: true,
      now: NOW,
    });
    const cBad = await connect(rtBad.server);
    const issuedBad = await cBad.callTool({
      name: 'ao_recall_issue_batch',
      arguments: {
        action: 'issue',
        run_id: pCustomData.run_id,
        gate_token: pCustomData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r3-url-seed-2',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      },
    });
    expect(issuedBad.isError).toBe(true);
    expect(firstText(issuedBad)).toContain('127.0.0.1');
    await rtBad.close();

    for (const badUrl of [
      'not-a-url',
      'https://127.0.0.1:18799',
      'http://127.0.0.1:18799/subpath',
      'http://127.0.0.1:18799?a=1',
    ]) {
      const rtInvalid = createAoRuntimeServer({
        env: { ...runtimeEnv(), AO_RECALL_DECISION_BASE_URL: badUrl },
        includeRecall: true,
        now: NOW,
      });
      const cInvalid = await connect(rtInvalid.server);
      const resInvalid = await cInvalid.callTool({
        name: 'ao_recall_issue_batch',
        arguments: {
          action: 'issue',
          run_id: pCustomData.run_id,
          gate_token: pCustomData.gate_token,
          snapshot_id: 'SNAP-SYN-RECALL-2026-11',
          stat_month: '2026-11',
          seed: 'r3-url-seed-2',
          holdout_ratio: 0.2,
          segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
        },
      });
      expect(resInvalid.isError, `应拒绝非法 URL: ${badUrl}`).toBe(true);
      await rtInvalid.close();
    }
  });

  it('报告编号重抽避开 DOA 11 位数字/手机号模式，且不改变正常编号格式', () => {
    const values = ['01234567890aaaaa', '13000000000aaaaa', 'abcdef0123456789'];
    const id = createReportId(() => values.shift()!);
    expect(id).toBe('RPT-abcdef0123456789');
    expect(id).toMatch(/^RPT-[0-9a-f]{16}$/);
    expect(createReportId(() => 'abcdef0123456789')).toBe('RPT-abcdef0123456789');
    expect(() => createReportId(() => '01234567890aaaaa')).toThrow(/报告编号生成失败/);
  });

  it('固定合成误报例：重抽编号过 DOA 门，业务字段含手机号仍被拒绝', () => {
    const values = ['01234567890aaaaa', '13000000000aaaaa', 'abcdef0123456789'];
    const id = createReportId(() => values.shift()!);
    const payload = {
      report_id: id,
      stat_month: '2026-10', scope_label: '全网门店', headline_summary: '合成',
      action_suggestions: [], active_total_members: 1, returning_old_count: 1, pure_new_count: 0,
      pool_total_members: 1, pool_pending_review_count: 0, data_readiness: 'full', pending_origin_count: 0,
      pools: [], critical_warning_summary: [],
      report_html_path: `/tmp/${id}-diagnosis-report.html`,
      report_html_sha256: 'a'.repeat(63) + '1',
      report_url: `http://127.0.0.1:18999/reports/${id}-diagnosis-report.html`,
      dda_contract_version: '1.3.1', declared_gaps: ['coupon_redemption'],
    };
    const ctx = resolveDoaShaclContext({});
    expect(() => validateDeliveryManifestWithDoa(payload, ctx)).not.toThrow();
    expect(() => validateDeliveryManifestWithDoa({ ...payload, headline_summary: '联系 13800138000' }, ctx))
      .toThrow(/DOA_SHACL_VALIDATION_FAILED/);
  });

  it('报告随机字段不进入 PII 形状扫描，避免随机摘要触发手机号误报', () => {
    const payload = {
      report_id: 'RPT-11111111111aaaa',
      report_html_path: '/tmp/RPT-11111111111aaaa-diagnosis-report.html',
      report_html_sha256: '1'.repeat(64),
      report_url: 'http://127.0.0.1:18799/reports/RPT-11111111111aaaa-diagnosis-report.html',
      active_total_members: 1,
      pool_total_members: 1,
      pools: [],
      critical_warning_summary: [],
      dda_contract_version: '1.2.2',
      declared_gaps: ['coupon_redemption'],
    };
    const validationPayload = reportManifestForDoaValidation(payload);
    expect(validationPayload).not.toHaveProperty('report_id');
    expect(validationPayload).not.toHaveProperty('report_html_path');
    expect(validationPayload).not.toHaveProperty('report_html_sha256');
    expect(validationPayload).not.toHaveProperty('report_url');
    expect(validationPayload).toMatchObject({ active_total_members: 1, pool_total_members: 1, pools: [] });
  });

  it('Issue #57：ao_recall_diagnosis_report 生成运营白话 HTML 诊断报告，防伪造入参、能力边界与 PII 阻断', async () => {
    const rt = createAoRuntimeServer({ env: runtimeEnv(), includeRecall: true, now: NOW });
    const client = await connect(rt.server);

    const res = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        store_codes: ['SHOP-SYN-KM-01'],
      },
    });
    expect(res.isError, firstText(res)).toBe(false);
    const payload = parsedPayload(res)['data'] as {
      report_id: string;
      headline_summary: string;
      action_suggestions: string[];
      report_html_path: string;
      report_html_sha256: string;
      report_url: string;
      doa_validation: { doa_shacl_validated: boolean };
    };
    expect(payload.report_html_path.endsWith('-diagnosis-report.html')).toBe(true);
    expect(existsSync(payload.report_html_path)).toBe(true);
    expect(payload.report_url).toMatch(/^http:\/\/127\.0\.0\.1:18799\/reports\/.+-diagnosis-report\.html$/);
    expect(payload.headline_summary.length).toBeGreaterThan(10);
    expect(payload.action_suggestions.length).toBeGreaterThan(0);
    expect(payload.doa_validation.doa_shacl_validated).toBe(true);

    const html = readFileSync(payload.report_html_path, 'utf8');
    expect(createHash('sha256').update(html, 'utf8').digest('hex')).toBe(payload.report_html_sha256);
    expect(html).toContain('一句话结论与行动建议');
    expect(html).toContain('本月消费来源构成');
    expect(html).toContain('沉睡存量结构与自然回流率');
    expect(html).toContain('<details class="tech-details">');
    expect(html).toContain('已选 1 家门店');
    expect(html).not.toContain('华东示范单店');
    expect(html).toContain('<svg ');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(MEMBER_KEY_PATTERN);
    expect(hasNonHashPhonePattern(html)).toBe(false);

    // 能力缺口阻断（roi）
    const roiBlocked = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        requested_metrics: ['roi'],
      },
    });
    expect(roiBlocked.isError).toBe(true);
    expect(firstText(roiBlocked)).toContain('CAPABILITY_GAP_BLOCKED');

    // 调用方自报 scope_label 不得作为事实（协议拒绝该参数）
    const scopeLabelRejected = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        scope_label: '紧急联系 13800138000',
      },
    });
    expect(scopeLabelRejected.isError).toBe(true);
    expect(firstText(scopeLabelRejected)).toContain('不支持参数');

    // 显式空数组不得扩大为全店，且拒绝路径不落新报告
    const deliveryDirForEmpty = join(tempRoot, 'delivery');
    const existingReports = existsSync(deliveryDirForEmpty)
      ? readdirSync(deliveryDirForEmpty).length
      : 0;
    const emptyStoresBlocked = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        store_codes: [],
      },
    });
    expect(emptyStoresBlocked.isError).toBe(true);
    expect(firstText(emptyStoresBlocked)).toContain('store_codes 不能为空数组');
    expect(existsSync(deliveryDirForEmpty) ? readdirSync(deliveryDirForEmpty).length : 0).toBe(existingReports);

    // 省略筛选才是全店：范围文字由服务端生成
    const fullStore = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
      },
    });
    expect(fullStore.isError, firstText(fullStore)).toBe(false);
    const fullHtml = readFileSync((parsedPayload(fullStore)['data'] as { report_html_path: string }).report_html_path, 'utf8');
    expect(fullHtml).toContain('全网门店');
    expect(fullHtml).not.toContain('0 家门店');

    // 禁止大模型通过额外字段伪造报告数字
    const forgedArg = await client.callTool({
      name: 'ao_recall_diagnosis_report',
      arguments: {
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        total_members: 999999,
      },
    });
    expect(forgedArg.isError).toBe(true);

    await rt.close();
  });
});
