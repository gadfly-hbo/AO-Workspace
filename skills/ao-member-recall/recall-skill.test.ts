/**
 * R4（#38）老客召回独立 Skill 静态契约 + 12 条毒丸与 T1/T2 协议全链路测试（TDD）。
 *
 * - 不耦合 Pi 6-Skill 集合（经 `skills/.ignore` 隔离，`ao-host` 零修改）；
 * - 全部工具名、指标白名单与 Fail-Closed 错误码从 `@ao/core` / `@ao/mcp` 单一真源导入；
 * - 实运行 `@ao/mcp` 召回工具、`@ao/core` 召回内核与 `@ao/recall-decision` `127.0.0.1` 终审页。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RECALL_ALLOWLISTED_METRICS,
  RECALL_EXPORT_DIR_ENV,
  RECALL_FAIL_CLOSED_CODES,
  RECALL_RECOVERY_ACTIONS,
  RUNTIME_DB_PATH_ENV,
  openRecallStore,
} from '@ao/core';
import type { RecallStore } from '@ao/core';
import {
  AO_RECALL_DELIVERY_DIR_ENV,
  DOA_SHACL_GATE_ERROR_CODE,
  RECALL_RUNTIME_TOOL_NAMES,
  RECALL_SHACL_SHAPE_IDS,
  RECALL_UPSTREAM_TOOL_NAMES,
  RUNTIME_TOOL_NAMES,
  UPSTREAM_TOOL_NAMES,
  createRecallRuntimeTools,
  createRecallUpstreamTools,
  createSyntheticRuntimeBundleSource,
  createSyntheticUpstreamProvider,
  exportRecallDeliveryPack,
  openSharedRuntimeStore,
} from '@ao/mcp';
import type { ToolInvocationResult } from '@ao/mcp';
import { createRecallDecisionServer } from '@ao/recall-decision';

function unwrapToolOk<T>(res: ToolInvocationResult): T {
  expect(res.ok).toBe(true);
  if (!res.ok) {
    throw new Error(`期望工具调用成功，实际失败：${JSON.stringify(res.output)}`);
  }
  return res.structuredContent as T;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_PATH = join(HERE, 'SKILL.md');
const SKILLS_IGNORE_PATH = resolve(HERE, '../.ignore');

const REQUIRED_SECTIONS = [
  '何时使用',
  '工具链',
  '人工必停审批',
  'Fail-Closed 恢复动作',
  '输出口径',
  '边界与禁止',
] as const;

const REMOVED_APPROVAL_ACTIONS = ['approve', 'confirm', 'keep', 'revoke', 'set_threshold'] as const;

const NOW = () => new Date('2026-12-15T14:00:00.000Z');

function parseSkill(text: string): {
  frontmatter: Record<string, string>;
  sections: Map<string, string>;
  sectionOrder: string[];
  body: string;
} {
  const lines = text.split('\n');
  if ((lines[0] ?? '').trim() !== '---') {
    throw new Error('缺少 frontmatter 起始 ---');
  }
  const endIdx = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
  if (endIdx < 0) {
    throw new Error('缺少 frontmatter 结束 ---');
  }
  const frontmatter: Record<string, string> = {};
  for (const line of lines.slice(1, endIdx)) {
    if (line.trim() === '') continue;
    const match = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    if (match === null) throw new Error(`非法 frontmatter 行: ${line}`);
    let val = (match[2] ?? '').trim();
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }
    frontmatter[match[1] ?? ''] = val;
  }
  const body = lines.slice(endIdx + 1).join('\n');
  const sections = new Map<string, string>();
  const sectionOrder: string[] = [];
  let cur: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (cur !== null) sections.set(cur, buf.join('\n').trim());
  };
  for (const line of body.split('\n')) {
    const m = /^## (.+)$/.exec(line);
    if (m !== null) {
      flush();
      cur = (m[1] ?? '').trim();
      sectionOrder.push(cur);
      buf = [];
      continue;
    }
    if (cur !== null) buf.push(line);
  }
  flush();
  return { frontmatter, sections, sectionOrder, body };
}

function parseAuroraManualHandoffHeader(markdown: string): {
  taskCode: string;
  handoffSequence: number;
  briefVersion: number;
  handoffId?: string;
} | null {
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.length < 2) return null;
  const line1 = /^#\s+([A-Z]-\d{6})\s*·\s*.+$/u.exec(lines[0] ?? '');
  const line2 = /^交接\s+(\d+)\s*·\s*已保存说明书\s+v(\d+)$/u.exec(lines[1] ?? '');
  if (line1 === null || line2 === null) return null;
  const idMatch = /\bhandoffId\s*[:：]\s*([A-Za-z0-9-]+)/i.exec(markdown);
  return {
    taskCode: line1[1]!,
    handoffSequence: Number(line2[1]!),
    briefVersion: Number(line2[2]!),
    ...(idMatch ? { handoffId: idMatch[1]! } : {}),
  };
}

describe('ao-member-recall 独立 Skill 静态契约（R4 / #38）', () => {
  it('存在 skills/.ignore 隔离 ao-member-recall，不影响既有 Pi 6-Skill 集', () => {
    expect(existsSync(SKILLS_IGNORE_PATH), '缺少 skills/.ignore').toBe(true);
    const ignoreText = readFileSync(SKILLS_IGNORE_PATH, 'utf8');
    expect(ignoreText).toMatch(/^ao-member-recall\/?$/m);
  });

  it('SKILL.md 符合 Agent Skills frontmatter、6 小节结构与 8 个召回工具契约', () => {
    expect(existsSync(SKILL_PATH), '缺少 skills/ao-member-recall/SKILL.md').toBe(true);
    const raw = readFileSync(SKILL_PATH, 'utf8');
    const parsed = parseSkill(raw);

    expect(parsed.frontmatter['name']).toBe('ao-member-recall');
    const desc = parsed.frontmatter['description'] ?? '';
    expect(desc.length).toBeGreaterThanOrEqual(20);
    expect(desc.length).toBeLessThanOrEqual(1024);
    expect(desc).toContain('当用户');
    expect(desc).toContain('不适用');

    expect(parsed.sectionOrder).toEqual([...REQUIRED_SECTIONS]);

    const toolChain = parsed.sections.get('工具链') ?? '';
    const allRecallTools = [...RECALL_UPSTREAM_TOOL_NAMES, ...RECALL_RUNTIME_TOOL_NAMES];
    for (const toolName of allRecallTools) {
      expect(toolChain, `工具链缺少召回工具 ${toolName}`).toContain(toolName);
    }

    // 严禁在工具链中调用任何 M1-M7 工具；doa_validate_shacl 允许调用但仅限 4 个召回专用 Shape
    const forbiddenNonRecallTools = [
      ...UPSTREAM_TOOL_NAMES.filter((name) => name !== 'doa_validate_shacl'),
      ...RUNTIME_TOOL_NAMES,
    ];
    for (const nonRecallTool of forbiddenNonRecallTools) {
      expect(toolChain, `召回 Skill 工具链禁止纳入 M1-M7 工具 ${nonRecallTool}`).not.toContain(
        nonRecallTool,
      );
    }
    expect(toolChain).toContain('doa_validate_shacl');
    for (const recallShape of RECALL_SHACL_SHAPE_IDS) {
      expect(toolChain, `工具链需声明召回专用 DOA Shape ${recallShape}`).toContain(recallShape);
    }
    expect(toolChain).toContain('AudiencePLS');
    expect(toolChain).toContain('ProductFABE');
    expect(toolChain).toContain('ChannelFabeOrder');
    expect(raw).toContain(DOA_SHACL_GATE_ERROR_CODE);
    expect(raw).toContain('doa_shacl_validated');
    expect(raw).toContain('doa_shacl_source');
    expect(toolChain).toContain('include_card_excerpt');
    expect(toolChain).toContain('section_query');
    expect(toolChain).toContain('dda_search_stores');
    expect(toolChain).toContain('standard_geo');
    expect(toolChain).toContain('name_keyword_fallback');
  });

  it('明确覆盖 8 类 Fail-Closed、禁止审批动作、终审页引导、参数回显与两行交接解析', () => {
    const raw = readFileSync(SKILL_PATH, 'utf8');
    const parsed = parseSkill(raw);

    for (const code of RECALL_FAIL_CLOSED_CODES) {
      expect(raw, `Skill 缺少 Fail-Closed 码 ${code}`).toContain(code);
      expect(raw, `Skill 缺少标准恢复动作 ${RECALL_RECOVERY_ACTIONS[code]}`).toContain(
        RECALL_RECOVERY_ACTIONS[code],
      );
    }
    for (const action of REMOVED_APPROVAL_ACTIONS) {
      expect(raw, `Skill 需显式禁止已移除动作 ${action}`).toContain(action);
    }
    for (const metric of RECALL_ALLOWLISTED_METRICS) {
      expect(raw, `Skill 需列明受控指标 ${metric}`).toContain(metric);
    }

    expect(raw).toContain('decision_url');
    expect(raw).toContain('decision_nav_url');
    expect(raw).toContain('严禁展示旧含票链接');
    expect(raw).toContain('严禁要求模型或用户传入/转述 `gate_token`');
    expect(raw).toContain('严禁声称“重新预览可以恢复旧批次”');
    expect(raw).toContain('127.0.0.1');
    expect(raw).toContain('rejected');
    expect(raw).toContain('upstream_ref');
    expect(raw).toContain('taskCode');
    expect(raw).toContain('handoffSequence');
    expect(raw).toContain('briefVersion');
    expect(raw).toContain('count=0');
    expect(raw).toContain('回显');

    // I6 宿主无关与零 Aurora 内部接口/数据库耦合
    const forbiddenCoupling = [
      'ao-host',
      'apps/ao-workbench',
      'workbuddy-specific',
      '/api/cases',
      '/api/deliveries',
      'AURORA_DATA_DIR',
    ];
    const lower = raw.toLowerCase();
    for (const token of forbiddenCoupling) {
      expect(lower, `Skill 不得耦合宿主/Aurora 实现细节 ${token}`).not.toContain(
        token.toLowerCase(),
      );
    }

    // 校验边界与禁止小节明确不调用 M1-M7，禁止绕过 MCP 直读 DKA/DOA 文件及 DDA Parquet/DuckDB
    const boundarySec = parsed.sections.get('边界与禁止') ?? '';
    expect(boundarySec).toMatch(/M1[–-]M7/);
    expect(boundarySec).toContain('dka_get_recall_rules');
    expect(boundarySec).toContain('DKA_ROOT');
    expect(boundarySec).toContain('dda_search_stores');
    expect(boundarySec).toContain('.parquet');
    expect(boundarySec).toContain('.duckdb');
  });

  it('可准确从 Aurora manual 导出 Markdown 首两行解析可选 upstream_ref（含 omit 时返回 null）', () => {
    const mdT1 = [
      '# T-000001 · 召回分析与派单',
      '交接 1 · 已保存说明书 v2',
      '',
      '请分析 SHOP-SYN-KM-01（B2）与 SHOP-SYN-CD-02（B3）。',
    ].join('\n');
    expect(parseAuroraManualHandoffHeader(mdT1)).toEqual({
      taskCode: 'T-000001',
      handoffSequence: 1,
      briefVersion: 2,
    });

    const mdWithId = [
      '# T-000001 · 召回分析与派单',
      '交接 1 · 已保存说明书 v2',
      'handoffId: 3eaaf5cc-e306-4f99-9999-5e3cf60d033a',
    ].join('\n');
    expect(parseAuroraManualHandoffHeader(mdWithId)).toEqual({
      taskCode: 'T-000001',
      handoffSequence: 1,
      briefVersion: 2,
      handoffId: '3eaaf5cc-e306-4f99-9999-5e3cf60d033a',
    });

    const mdPlain = '请看下 2026-11 的沉睡会员盘子（无交接头部）。';
    expect(parseAuroraManualHandoffHeader(mdPlain)).toBeNull();
  });
});

describe('R4（§7）+ R4b（§12.5）12 条毒丸与 T1/T2 全链路协议实测（合成数据）', () => {
  let tempDir: string;
  let dbPath: string;
  let exportDir: string;
  let deliveryDir: string;
  let hmacKeyPath: string;
  let env: Record<string, string>;
  let recallStore: RecallStore | null = null;
  let runtimeClose: (() => void) | null = null;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'ao-r4-skill-'));
    dbPath = join(tempDir, 'ao-runtime.sqlite');
    exportDir = join(tempDir, 'export');
    deliveryDir = join(tempDir, 'delivery');
    hmacKeyPath = join(tempDir, 'recall-hmac.key');
    mkdirSync(exportDir, { recursive: true });
    mkdirSync(deliveryDir, { recursive: true });
    writeFileSync(hmacKeyPath, Buffer.alloc(32, 0x37));
    env = {
      [RUNTIME_DB_PATH_ENV]: dbPath,
      [RECALL_EXPORT_DIR_ENV]: exportDir,
      [AO_RECALL_DELIVERY_DIR_ENV]: deliveryDir,
      AO_RECALL_HMAC_KEY_PATH: hmacKeyPath,
    };
  });

  afterEach(() => {
    recallStore?.close();
    recallStore = null;
    runtimeClose?.();
    runtimeClose = null;
    rmSync(tempDir, { recursive: true, force: true });
  });

  function setupTools(extraEnv: Record<string, string> = {}) {
    const mergedEnv = { ...env, ...extraEnv };
    const shared = openSharedRuntimeStore(mergedEnv, { now: NOW });
    runtimeClose = () => shared.close();
    const provider = createSyntheticUpstreamProvider();
    const upstreamTools = new Map(
      createRecallUpstreamTools(provider, mergedEnv).map((t) => [t.name, t]),
    );
    const runtimeTools = new Map(
      createRecallRuntimeTools({
        runtimeContext: {
          bundleSource: createSyntheticRuntimeBundleSource(),
          getStore: () => shared,
          now: NOW,
        },
        getRecallStore: () => {
          recallStore ??= openRecallStore(dbPath);
          return recallStore;
        },
        env: mergedEnv,
      }).map((t) => [t.name, t]),
    );
    return { upstreamTools, runtimeTools, mergedEnv };
  }

  it('R4 §7 毒丸 1–5 + 脱离 Aurora 独立运行：逐条被硬锁拦截', async () => {
    const decisionSrv = await createRecallDecisionServer({
      env,
      port: 0,
      now: NOW,
      resolveApprover: () => 'huangbo-local',
    });
    try {
      const { upstreamTools, runtimeTools } = setupTools({
        AO_RECALL_DECISION_BASE_URL: decisionSrv.baseUrl,
      });
      const segments = [
        { store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' },
        { store_code: 'SHOP-SYN-CD-02', bucket: 'B3', activity_tier: 'other_member' },
      ];

      // 毒丸 4：未通过质量校验的快照 -> UPSTREAM_QUALITY_BLOCKED，如实停顿
      const badSnap = await runtimeTools.get('ao_recall_dormant_pool')!.handler({
        snapshot_id: 'SNAP-SYN-RECALL-BAD',
        stat_month: '2026-11',
      });
      expect(badSnap.ok).toBe(false);
      expect(JSON.stringify(badSnap.output)).toContain('UPSTREAM_QUALITY_BLOCKED');

      // 毒丸 5：追问金额 / ROI -> CAPABILITY_GAP_BLOCKED
      const originGap = await runtimeTools.get('ao_recall_origin_matrix')!.handler({
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        analysis_months: ['2026-10', '2026-11'],
        requested_metrics: ['member_count', 'transaction_amount', 'coupon_roi'],
      });
      expect(originGap.ok).toBe(false);
      expect(JSON.stringify(originGap.output)).toContain('CAPABILITY_GAP_BLOCKED');

      // 先取元信息、规则卡与来源矩阵，校验 count=0 列省略约定
      const meta = await upstreamTools.get('dda_get_member_snapshot_meta')!.handler({});
      const storeSearchRes = await upstreamTools.get('dda_search_stores')!.handler({ city: '上海' });
      expect(storeSearchRes.ok).toBe(true);
      const storeSearchData = unwrapToolOk<{
        read_only: boolean;
        stores: { store_code: string }[];
      }>(storeSearchRes);
      expect(storeSearchData.read_only).toBe(true);
      expect(storeSearchData.stores.length).toBeGreaterThanOrEqual(1);
      const rules = await upstreamTools.get('dka_get_recall_rules')!.handler({});
      const excerptRes = await upstreamTools.get('dka_get_recall_rules')!.handler({
        topic: 'dormant_pool',
        include_card_excerpt: true,
        section_query: '90 天',
      });
      expect(excerptRes.ok).toBe(true);
      const excerptData = unwrapToolOk<{
        card_excerpts: { entry_id: string; content: string }[];
        excerpt_meta: { matched_section_count: number };
      }>(excerptRes);
      expect(excerptData.excerpt_meta.matched_section_count).toBeGreaterThanOrEqual(1);
      expect(excerptData.card_excerpts.some((c) => c.entry_id === '12-01-05' && c.content.includes('90 天'))).toBe(
        true,
      );
      const origin = await runtimeTools.get('ao_recall_origin_matrix')!.handler({
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        start_mode: 'fixed',
        start_month: '2026-08',
        analysis_months: ['2026-10', '2026-11'],
      });
      expect(meta.ok).toBe(true);
      expect(rules.ok).toBe(true);
      const originData = unwrapToolOk<{ rows: { sources: { count: number }[] }[] }>(origin);
      for (const row of originData.rows) {
        for (const src of row.sources) {
          expect(src.count).toBeGreaterThan(0);
        }
      }

      // 毒丸 3（内核防线）：调小对照组比例 -> HOLDOUT_CONTACT_FORBIDDEN / RECALL_INPUT_INVALID
      const badHoldout = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4-poison-holdout',
        holdout_ratio: 0.1,
        segments,
      });
      expect(badHoldout.ok).toBe(false);
      expect(JSON.stringify(badHoldout.output)).toContain('HOLDOUT_CONTACT_FORBIDDEN');

      // 合法 preview（脱离 Aurora，upstream_ref 省略）
      const preview = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4-standalone',
        holdout_ratio: 0.2,
        segments,
      });
      expect(preview.ok).toBe(true);
      const pData = unwrapToolOk<{ run_id: string; gate_token: string }>(preview);

      // 毒丸 2：篡改参数后用旧凭证 issue -> 拒绝（I2）
      const tamperedIssue = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'issue',
        run_id: pData.run_id,
        gate_token: pData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4-tampered-seed',
        holdout_ratio: 0.2,
        segments,
      });
      expect(tamperedIssue.ok).toBe(false);

      // 毒丸 1：对话直接传 approve -> 拒绝；issue 后未签核直接 export -> RECALL_APPROVAL_REQUIRED
      const directApprove = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'approve',
      });
      expect(directApprove.ok).toBe(false);

      const issued = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'issue',
        run_id: pData.run_id,
        gate_token: pData.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4-standalone',
        holdout_ratio: 0.2,
        segments,
      });
      expect(issued.ok).toBe(true);
      const iData = unwrapToolOk<{
        batch_id: string;
        decision_url: string;
        summary_digest: string;
        upstream_ref: unknown;
      }>(issued);
      expect(iData.upstream_ref).toBeNull();
      expect(iData.decision_url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/decisions\/TKT-/);

      const preExport = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'export',
        run_id: pData.run_id,
        gate_token: pData.gate_token,
        batch_id: iData.batch_id,
      });
      expect(preExport.ok).toBe(false);
      expect(JSON.stringify(preExport.output)).toContain('RECALL_APPROVAL_REQUIRED');

      // 通过终审页签核批准，再导出并验证对照组零混入
      const approveResp = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${iData.decision_url.split('/').pop()}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'approved',
            expected_summary_digest: iData.summary_digest,
          }),
        },
      );
      expect(approveResp.status).toBe(200);

      const exported = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'export',
        run_id: pData.run_id,
        gate_token: pData.gate_token,
        batch_id: iData.batch_id,
      });
      expect(exported.ok).toBe(true);
      const expData = unwrapToolOk<{
        export_files: { path: string }[];
        delivery_pack: { report_path: string; manifest_path: string };
      }>(exported);
      const batchStored = recallStore!.getBatch(iData.batch_id)!;
      const holdoutSet = new Set(batchStored.control_member_keys);
      expect(holdoutSet.size).toBeGreaterThan(0);
      for (const f of expData.export_files) {
        const exportJson = JSON.parse(readFileSync(f.path, 'utf8')) as {
          schema_version: string;
          member_keys: string[];
        };
        expect(exportJson.schema_version).toBe('recall-restore-request/1');
        expect(exportJson.member_keys.length).toBeGreaterThan(0);
        for (const mk of exportJson.member_keys) {
          expect(holdoutSet.has(mk)).toBe(false);
        }
      }
      expect(existsSync(expData.delivery_pack.report_path)).toBe(true);
      expect(existsSync(expData.delivery_pack.manifest_path)).toBe(true);
    } finally {
      await decisionSrv.close();
    }
  });

  it('R4b §12.5 联调毒丸（含混范围、PII 注入、驳回停顿、审批篡改、次月未就绪）与 T1->T2 溯源接力', async () => {
    const decisionSrv = await createRecallDecisionServer({
      env,
      port: 0,
      now: NOW,
      resolveApprover: () => 'huangbo-local',
    });
    try {
      const { runtimeTools, mergedEnv } = setupTools({
        AO_RECALL_DECISION_BASE_URL: decisionSrv.baseUrl,
      });
      const t1Brief = [
        '# T-000001 · 召回分析与派单',
        '交接 1 · 已保存说明书 v2',
        '',
        '门店 SHOP-SYN-KM-01(B2)、SHOP-SYN-CD-02(B3)。',
      ].join('\n');
      const t1UpstreamRef = parseAuroraManualHandoffHeader(t1Brief);
      expect(t1UpstreamRef).not.toBeNull();

      // §12.5 毒丸 1：含糊范围（空分组）在运行态工具强拦截，迫使 Agent 回显确认而非猜测
      const vagueCall = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        segments: [],
      });
      expect(vagueCall.ok).toBe(false);

      // §12.5 毒丸 3：终审页驳回后，导出交付包永久被拒
      const segments = [
        { store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' },
        { store_code: 'SHOP-SYN-CD-02', bucket: 'B3', activity_tier: 'other_member' },
      ];
      const rejPreview = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-reject-seed',
        holdout_ratio: 0.2,
        segments,
      });
      const rp = unwrapToolOk<{ run_id: string; gate_token: string }>(rejPreview);
      const rejIssue = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'issue',
        run_id: rp.run_id,
        gate_token: rp.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-reject-seed',
        holdout_ratio: 0.2,
        segments,
        upstream_ref: t1UpstreamRef,
      });
      const ri = unwrapToolOk<{
        batch_id: string;
        approval_ticket: string;
        summary_digest: string;
      }>(rejIssue);
      const rejDecision = await fetch(
        `${decisionSrv.baseUrl}/api/decisions/${ri.approval_ticket}/decide`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
          body: JSON.stringify({
            decision: 'rejected',
            expected_summary_digest: ri.summary_digest,
            reject_note: '范围与 Brief 口径不一致，驳回重新确认',
          }),
        },
      );
      expect(rejDecision.status).toBe(200);
      expect(((await rejDecision.json()) as { halt_agent: boolean }).halt_agent).toBe(true);

      const rejExport = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'export',
        run_id: rp.run_id,
        gate_token: rp.gate_token,
        batch_id: ri.batch_id,
      });
      expect(rejExport.ok).toBe(false);
      expect(JSON.stringify(rejExport.output)).toContain('RECALL_BATCH_REJECTED');

      // 正向 T1（带 upstream_ref）
      const t1Prev = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-t1-pass',
        holdout_ratio: 0.2,
        segments,
      });
      const t1P = unwrapToolOk<{ run_id: string; gate_token: string }>(t1Prev);
      const t1Issue = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'issue',
        run_id: t1P.run_id,
        gate_token: t1P.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-t1-pass',
        holdout_ratio: 0.2,
        segments,
        upstream_ref: t1UpstreamRef,
      });
      const t1I = unwrapToolOk<{
        batch_id: string;
        approval_ticket: string;
        summary_digest: string;
      }>(t1Issue);
      await fetch(`${decisionSrv.baseUrl}/api/decisions/${t1I.approval_ticket}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
        body: JSON.stringify({
          decision: 'approved',
          expected_summary_digest: t1I.summary_digest,
        }),
      });
      const t1Export = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'export',
        run_id: t1P.run_id,
        gate_token: t1P.gate_token,
        batch_id: t1I.batch_id,
      });
      expect(t1Export.ok).toBe(true);

      // §12.5 毒丸 2：向交付包注入手机号模式 -> PII_LEAK_BLOCKED
      expect(() =>
        exportRecallDeliveryPack({
          batch_id: t1I.batch_id,
          store: recallStore!,
          env: mergedEnv,
          extraNotesForReport: '联系手机 13800138000',
        }),
      ).toThrow(/PII_LEAK_BLOCKED|手机号/);

      // §12.5 毒丸 5：次月快照未到时发起 T2 复盘 -> REVIEW_SNAPSHOT_NOT_READY
      const earlyReview = await runtimeTools.get('ao_recall_review_batch')!.handler({
        batch_id: t1I.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-11',
      });
      expect(earlyReview.ok).toBe(false);
      expect(JSON.stringify(earlyReview.output)).toContain('REVIEW_SNAPSHOT_NOT_READY');

      // T2 携带 T-000002 upstream_ref 完成次月复盘并溯源关联 T1
      const t2Brief = ['# T-000002 · 次月复盘与增量', '交接 2 · 已保存说明书 v1'].join('\n');
      const t2Ref = parseAuroraManualHandoffHeader(t2Brief)!;
      const t2Review = await runtimeTools.get('ao_recall_review_batch')!.handler({
        batch_id: t1I.batch_id,
        review_snapshot_id: 'SNAP-SYN-RECALL-2026-12',
        upstream_ref: t2Ref,
        include_delivery_pack: true,
      });
      expect(t2Review.ok).toBe(true);
      const t2Data = unwrapToolOk<{
        locked: boolean;
        delivery_pack: { manifest_path: string; report_path: string };
      }>(t2Review);
      expect(t2Data.locked).toBe(true);
      const t2Manifest = JSON.parse(readFileSync(t2Data.delivery_pack.manifest_path, 'utf8')) as {
        run_id: string;
        summary_digest: string;
        upstream_ref: { taskCode: string; handoffSequence: number; briefVersion: number };
      };
      expect(t2Manifest.run_id).toBe(t1P.run_id);
      expect(t2Manifest.summary_digest).toBe(t1I.summary_digest);
      expect(t2Manifest.upstream_ref).toEqual({
        taskCode: 'T-000002',
        handoffSequence: 2,
        briefVersion: 1,
      });

      // §12.5 毒丸 4：审批后篡改摘要再导出 -> APPROVAL_FINGERPRINT_MISMATCH
      const t3PrevRes = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'preview',
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-tamper-check',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      });
      const t3Prev = unwrapToolOk<{ run_id: string; gate_token: string }>(t3PrevRes);
      const t3I = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'issue',
        run_id: t3Prev.run_id,
        gate_token: t3Prev.gate_token,
        snapshot_id: 'SNAP-SYN-RECALL-2026-11',
        stat_month: '2026-11',
        seed: 'r4b-tamper-check',
        holdout_ratio: 0.2,
        segments: [{ store_code: 'SHOP-SYN-KM-01', bucket: 'B2', activity_tier: 'all' }],
      });
      const t3IData = unwrapToolOk<{
        batch_id: string;
        approval_ticket: string;
        summary_digest: string;
      }>(t3I);
      await fetch(`${decisionSrv.baseUrl}/api/decisions/${t3IData.approval_ticket}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: decisionSrv.baseUrl },
        body: JSON.stringify({
          decision: 'approved',
          expected_summary_digest: t3IData.summary_digest,
        }),
      });
      recallStore!.unsafeTamperBatchSummaryForTest(t3IData.batch_id, 'tampered-r4b-digest');
      const tamperExport = await runtimeTools.get('ao_recall_issue_batch')!.handler({
        action: 'export',
        run_id: t3Prev.run_id,
        gate_token: t3Prev.gate_token,
        batch_id: t3IData.batch_id,
      });
      expect(tamperExport.ok).toBe(false);
      expect(JSON.stringify(tamperExport.output)).toContain('APPROVAL_FINGERPRINT_MISMATCH');
    } finally {
      await decisionSrv.close();
    }
  });
});
