import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAoPiHost } from './host.js';
import type { AoPiHost, AoPiOpenResult, AoPiPromptResult } from './host.js';
import type { PresentationEvent } from './events.js';
import {
  REPO_ROOT,
  TEST_API_KEY,
  createHostFixture,
  mockModelConfig,
  startMockModelServer,
} from './test-support.js';
import type { HostFixture, MockModelServer } from './test-support.js';

const SCENARIOS = JSON.parse(
  readFileSync(join(REPO_ROOT, 'skills/drill/scenarios.json'), 'utf8'),
) as {
  scenarios: Array<{ id: string; steps: Array<{ id: string; tool: string; arguments: unknown }> }>;
};

function drillArgs(stepId: string): Record<string, unknown> {
  for (const scenario of SCENARIOS.scenarios) {
    for (const step of scenario.steps) {
      if (step.id === stepId) return step.arguments as Record<string, unknown>;
    }
  }
  throw new Error(`drill step 不存在：${stepId}`);
}

describe('真实 Host 入口（H02 / H03 / H06 / H07 / H08）', () => {
  let server: MockModelServer;
  let fixture: HostFixture;
  let host: AoPiHost;
  let opened: AoPiOpenResult;
  let promptResult: AoPiPromptResult;
  let promptEvents: PresentationEvent[];
  let allEvents: PresentationEvent[];
  let vocab: { benefit_rule_id: string; translated_b_templates: readonly string[] };

  beforeAll(async () => {
    server = await startMockModelServer('complete');
    fixture = createHostFixture(REPO_ROOT);
    fixture.setModel(mockModelConfig(server));
    host = createAoPiHost(fixture.options());
    allEvents = [];
    host.subscribe((event) => allEvents.push(event));
    opened = await host.open();
    allEvents.length = 0;
    promptResult = await host.prompt('请用一句话说明当前可以做什么');
    promptEvents = [...allEvents];
    const lookup = await host.executeTool({
      server: 'upstream-readonly-mcp',
      tool: 'dka_lookup_benefit_vocab',
      args: { pls_p2_role: '备婚孕产·中腰', pls_l_focus: '潮流实用·国货新品' },
    });
    const data = lookup.result as { entries: readonly { benefit_rule_id: string; translated_b_templates: readonly string[] }[] };
    const first = data.entries[0];
    if (first === undefined) throw new Error('合成 DKA 词库缺少 entries[0]');
    vocab = first;
  }, 120_000);

  afterAll(async () => {
    await host.close();
    await fixture.cleanup();
    await server.close();
  });

  it('open 返回 6 个 Skill 与 15 个真实可调用工具，单活动会话', () => {
    expect(opened.skills).toEqual([
      'ao-copilot',
      'ao-audience-pls',
      'ao-product-fabe',
      'ao-merchandise-plan',
      'ao-content-workorder',
      'ao-reputation-governance',
    ]);
    expect(opened.tools).toHaveLength(15);
    expect(opened.generation).toBe(1);
    expect(opened.sessionId).not.toBe('');
    expect(host.status.active).toBe(true);
    expect(host.status.sessionId).toBe(opened.sessionId);
  });

  it('无痕模式不写 session/凭据/模型目录，运行库只落在仓库外夹具目录', () => {
    const entries = readdirSync(fixture.dir).sort();
    expect(entries).toContain('runtime.db');
    expect(entries).not.toContain('ao-pi-sessions');
    expect(entries).not.toContain('ao-pi-agent');
    expect(existsSync(join(fixture.dir, 'ao-pi-sessions'))).toBe(false);
    expect(existsSync(join(fixture.sessionDir, 'mcp.log'))).toBe(false);
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? walk(join(dir, entry.name)) : [entry.name],
      );
    const files = walk(fixture.dir);
    expect(files.some((name) => name === 'auth.json' || name === 'models.json')).toBe(false);
    expect(files.some((name) => name.endsWith('.jsonl'))).toBe(false);
  });

  it('prompt 声明且仅声明 15 个 AO MCP 工具，流式文本与终文全程脱敏', () => {
    const request = server.requests[0];
    expect(request).toBeDefined();
    const tools = (request?.body['tools'] as Array<{ function?: { name?: string } }> | undefined) ?? [];
    const names = tools.map((tool) => tool.function?.name).sort();
    expect(names).toHaveLength(15);
    expect(names).not.toContain('read');
    expect(names).not.toContain('bash');
    expect(names).toContain('mcp__ao_runtime_mcp__ao_check_audience_and_pls');
    expect(names).toContain('mcp__upstream_readonly_mcp__dka_lookup_benefit_vocab');

    expect(promptResult.outcome).toBe('completed');
    const deltas = promptEvents.filter((event) => event.type === 'text.delta');
    expect(deltas.length).toBeGreaterThan(0);
    const streamed = deltas.map((event) => (event as { text: string }).text).join('');
    expect(streamed).toContain('合成回复');
    expect(streamed).not.toContain(TEST_API_KEY);
    const final = promptEvents.find((event) => event.type === 'message.final') as
      | { text: string; requestId: string }
      | undefined;
    expect(final).toBeDefined();
    expect(final?.text).toContain('合成回复');
    expect(final?.text).toContain('[密钥已隐藏]');
    expect(final?.text).not.toContain(TEST_API_KEY);
    const settled = promptEvents.at(-1);
    expect(settled).toMatchObject({ type: 'run.settled', outcome: 'completed' });
    expect(JSON.stringify(promptEvents)).not.toContain(TEST_API_KEY);
    const seqs = promptEvents.map((event) => event.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('7 类 Fail-Closed 从真实 @ao/mcp 经 Pi 到 SSE，保留恢复动作与 7 项溯源并渲染对应卡片', async () => {
    allEvents.length = 0;
    const cases: Array<{ code: string; run: () => Promise<{ ok: boolean; result: unknown }> }> = [
      {
        code: 'UNSUPPORTED_ENTITY',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_check_audience_and_pls',
            args: { entity_type: 'shop', entity_id: 'SHOP-SYN-GZ-04' },
          }),
      },
      {
        code: 'PROXY_SCORE_DISABLED',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_check_audience_and_pls',
            args: { entity_type: 'channel_account', entity_id: 'ACC-SYN-DY-003' },
          }),
      },
      {
        code: 'Q4_INTERCEPT_REQUIRED',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_eval_map_and_push',
            args: drillArgs('s3-q4-blocked'),
          }),
      },
      {
        code: 'DISCOUNT_BELOW_70',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_eval_map_and_push',
            args: {
              direction: 'person_to_product',
              entity_type: 'shop',
              entity_id: 'SHOP-SYN-KM-01',
              product_id: 'PROD-SYN-26Q4-012',
              proposed_discount: 0.65,
              push_target: 'M4',
            },
          }),
      },
      {
        code: 'CLUSTERING_GATE_UNMET',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_review_e1_and_export_proposal',
            args: { product_id: 'PROD-SYN-26Q4-201', action: 'inspect' },
          }),
      },
      {
        code: 'INSUFFICIENT_UV_SAMPLE',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_audit_channel_transfer_and_eval',
            args: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
          }),
      },
      {
        code: 'E0_NOT_APPROVED',
        run: () =>
          host.executeTool({
            server: 'ao-runtime-mcp',
            tool: 'ao_issue_content_workorder',
            args: {
              product_id: 'PROD-SYN-26Q4-001',
              target_entity_type: 'channel_account',
              target_entity_id: 'ACC-SYN-DY-003',
              channel_code: 'douyin_live',
              selected_benefit_id: vocab.benefit_rule_id,
              selected_benefit_text: vocab.translated_b_templates[0],
              prompt_discount: 0.78,
            },
          }),
      },
    ];

    for (const testCase of cases) {
      const result = await testCase.run();
      expect(result.ok, testCase.code).toBe(false);
      const envelope = result.result as {
        error: { code: string; recovery_action?: string };
        traceability: Record<string, string>;
      };
      expect(envelope.error.code, testCase.code).toBe(testCase.code);
      expect(envelope.error.recovery_action, testCase.code).toBeTruthy();
      expect(Object.keys(envelope.traceability), testCase.code).toHaveLength(7);
    }

    const results = allEvents.filter((event) => event.type === 'tool.result');
    const codes = results.map((event) => (event as { result: { error: { code: string } } }).result.error.code);
    for (const code of [
      'UNSUPPORTED_ENTITY',
      'PROXY_SCORE_DISABLED',
      'Q4_INTERCEPT_REQUIRED',
      'DISCOUNT_BELOW_70',
      'CLUSTERING_GATE_UNMET',
      'INSUFFICIENT_UV_SAMPLE',
      'E0_NOT_APPROVED',
    ]) {
      expect(codes).toContain(code);
    }
    for (const event of results) {
      const payload = (event as { result: { traceability: Record<string, string> } }).result;
      expect(Object.keys(payload.traceability)).toHaveLength(7);
    }
    const cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.map((event) => (event as { cardType: string }).cardType)).toEqual(
      expect.arrayContaining(['Q4InterceptCard', 'E0ApprovalCard', 'TransferAuditCard']),
    );
    expect(allEvents.some((event) => event.type === 'tool.call')).toBe(true);
    expect(JSON.stringify(allEvents)).not.toContain(TEST_API_KEY);
  }, 60_000);

  it('M1 真实写操作保留 call/result 耗时与溯源，runtime.mutated 从共享 store 到达 SSE', async () => {
    allEvents.length = 0;
    const result = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_check_audience_and_pls',
      args: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', view_mode: 'sensitive' },
    });
    expect(result.ok).toBe(true);
    expect(result.durationMs).toBeTypeOf('number');
    const data = (result.result as { data: { assessment_id: string; gate_status: string } }).data;
    expect(data.gate_status).toBe('full');
    expect(Object.keys(result.traceability ?? {})).toHaveLength(7);

    const call = allEvents.find((event) => event.type === 'tool.call') as
      | { server: string; tool: string; callId: string }
      | undefined;
    expect(call).toMatchObject({
      server: 'ao-runtime-mcp',
      tool: 'ao_check_audience_and_pls',
      callId: result.callId,
    });
    const settled = allEvents.find((event) => event.type === 'tool.result') as
      | { ok: boolean; durationMs?: number; callId: string; traceability?: object }
      | undefined;
    expect(settled?.ok).toBe(true);
    expect(settled?.callId).toBe(result.callId);
    expect(settled?.durationMs).toBeTypeOf('number');
    expect(Object.keys(settled?.traceability ?? {})).toHaveLength(7);

    const mutated = allEvents.find((event) => event.type === 'runtime.mutated') as
      | { table: string; recordId: string; action: string; summary: string; traceability: object }
      | undefined;
    expect(mutated).toBeDefined();
    expect(mutated?.table).toBe('ao_pls_assessment_snapshot');
    expect(mutated?.recordId).toBe(data.assessment_id);
    expect(mutated?.action).toBe('insert');
    expect(mutated?.summary.length).toBeGreaterThan(0);
    expect(Object.keys(mutated?.traceability ?? {})).toHaveLength(7);
  }, 30_000);

  it('5 类卡片经真实工具触发：货盘体检、E0 草稿、工单、调拨审计', async () => {
    allEvents.length = 0;
    const assortment = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_optimize_assortment',
      args: drillArgs('s4-optimize'),
    });
    expect(assortment.ok).toBe(true);
    let cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.at(-1)).toMatchObject({
      cardType: 'AssortmentHealthCard',
      requiresHumanAction: true,
    });

    allEvents.length = 0;
    const draft = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_draft_and_approve_e0',
      args: drillArgs('s2-save-draft'),
    });
    expect(draft.ok).toBe(true);
    const approvalId = (draft.result as { data: { approval_id: string } }).data.approval_id;
    cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.at(-1)).toMatchObject({ cardType: 'E0ApprovalCard', requiresHumanAction: true });

    allEvents.length = 0;
    await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_draft_and_approve_e0',
      args: {
        action: 'approve',
        product_id: 'PROD-SYN-26Q4-001',
        approval_id: approvalId,
        reviewer_id: 'SYN-TEST-REVIEWER-01',
        review_note: '合成·测试审批，非真实业务审批',
      },
    });
    const workorder = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_issue_content_workorder',
      args: {
        product_id: 'PROD-SYN-26Q4-001',
        target_entity_type: 'channel_account',
        target_entity_id: 'ACC-SYN-DY-003',
        channel_code: 'douyin_live',
        selected_benefit_id: vocab.benefit_rule_id,
        selected_benefit_text: vocab.translated_b_templates[0],
        prompt_discount: 0.78,
      },
    });
    expect(workorder.ok).toBe(true);
    cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.at(-1)).toMatchObject({ cardType: 'WorkOrderCard', requiresHumanAction: false });

    allEvents.length = 0;
    const audit = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_audit_channel_transfer_and_eval',
      args: { product_id: 'PROD-SYN-26Q4-303', action: 'audit' },
    });
    expect(audit.ok).toBe(true);
    cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.at(-1)).toMatchObject({ cardType: 'TransferAuditCard', requiresHumanAction: true });

    allEvents.length = 0;
    const lowUv = await host.executeTool({
      server: 'ao-runtime-mcp',
      tool: 'ao_audit_channel_transfer_and_eval',
      args: { product_id: 'PROD-SYN-26Q4-302', action: 'audit' },
    });
    expect(lowUv.ok).toBe(false);
    cards = allEvents.filter((event) => event.type === 'card.render');
    expect(cards.at(-1)).toMatchObject({
      cardType: 'TransferAuditCard',
      requiresHumanAction: false,
    });
  }, 60_000);

  it('工具执行异常经 redactedError 脱敏后再抛出：密钥不随消息外泄且语义保留', async () => {
    // 构造「工具执行抛异常且异常文本携带密钥字面量」：参数对象上的取值器在 SDK 序列化时抛错。
    const leakingArgs: Record<string, unknown> = {
      entity_type: 'shop',
      get entity_id(): string {
        throw new Error(`synthetic tool crash with ${TEST_API_KEY}`);
      },
    };
    const thrown = await host
      .executeTool({ server: 'ao-runtime-mcp', tool: 'ao_check_audience_and_pls', args: leakingArgs })
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(thrown, '工具异常必须显式抛出，不得静默吞掉').toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message).not.toContain(TEST_API_KEY);
    expect(message).toContain('[密钥已隐藏]');
    expect(message, '原错误语义（非密钥部分）必须保留').toContain('synthetic tool crash');

    // 宿主在异常后仍可用：一次脱敏抛出不得破坏后续真实工具调用。
    const after = await host.executeTool({
      server: 'upstream-readonly-mcp',
      tool: 'dka_lookup_benefit_vocab',
      args: { pls_p2_role: '备婚孕产·中腰', pls_l_focus: '潮流实用·国货新品' },
    });
    expect(after.ok).toBe(true);
  });

  it('工具异常脱敏的防御不变量：原始异常不挂 cause，inspect 输出不含密钥', async () => {
    const { inspect } = await import('node:util');
    const leakingArgs: Record<string, unknown> = {
      entity_type: 'shop',
      get entity_id(): string {
        throw new Error(`synthetic tool crash with ${TEST_API_KEY}`);
      },
    };
    const thrown = await host
      .executeTool({ server: 'ao-runtime-mcp', tool: 'ao_check_audience_and_pls', args: leakingArgs })
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as { cause?: unknown }).cause, '原始异常不得挂到 cause 上（会沿 cause 链二次外泄）').toBeUndefined();
    expect(inspect(thrown), 'inspect 输出不得含密钥').not.toContain(TEST_API_KEY);
    expect(inspect(thrown)).toContain('[密钥已隐藏]');
  });

  it('非 Error 抛出值（字符串）同样脱敏：密钥不外泄且保持显式失败', async () => {
    const leakingArgs: Record<string, unknown> = {
      entity_type: 'shop',
      get entity_id(): string {
        throw `synthetic plain crash with ${TEST_API_KEY}`;
      },
    };
    const thrown = await host
      .executeTool({ server: 'ao-runtime-mcp', tool: 'ao_check_audience_and_pls', args: leakingArgs })
      .then(
        () => null,
        (error: unknown) => error,
      );

    expect(thrown, '非 Error 抛出值也必须显式失败，不得静默吞掉').toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message, '字符串抛出值里的密钥同样不得外泄').not.toContain(TEST_API_KEY);
    expect(message).toContain('[密钥已隐藏]');
    expect(message, '原错误语义（非密钥部分）必须保留').toContain('synthetic plain crash');
  });

  it('拒绝非 AO server 与非白名单工具', async () => {
    await expect(
      host.executeTool({ server: 'ao-runtime-mcp', tool: 'read_file', args: {} }),
    ).rejects.toMatchObject({ code: 'tool_not_allowed' });
    await expect(
      host.executeTool({
        server: 'other-server' as never,
        tool: 'ao_check_audience_and_pls',
        args: {},
      }),
    ).rejects.toMatchObject({ code: 'invalid_server' });
  });
});