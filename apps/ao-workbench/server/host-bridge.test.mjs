import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoundedMap, MAX_SESSION_MAP_ENTRIES, startHostBridge } from './host-bridge.mjs';

const PROMPTS = {
  s1: '帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异',
  s2: '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单',
  s3: '把重工机能羽绒服 D08 推给昆明南屏街店做排品',
  s4: '按 25 坑位给昆明店做 2026Q4 波段排品，剔除断码和不建议推款式',
  s5: '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异',
  s6: '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标',
};

let bridge;

beforeAll(async () => {
  bridge = await startHostBridge();
}, 120_000);

afterAll(async () => {
  await bridge.close();
});

async function post(path, body) {
  const response = await fetch(`${bridge.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function prompt(text) {
  const since = bridge.events().length;
  const result = await post('/api/prompt', { text });
  return { result, events: bridge.events().slice(since) };
}

function toolResult(events, tool) {
  const calls = new Map(
    events.filter((event) => event.type === 'tool.call').map((event) => [event.callId, event.tool]),
  );
  return events.find(
    (event) => event.type === 'tool.result' && calls.get(event.callId) === tool,
  );
}

function cards(events) {
  return events.filter((event) => event.type === 'card.render');
}

describe('真实 Host HTTP/SSE 桥接（W08）', () => {
  it('健康检查与状态返回真实 6 Skill / 15 工具 / 单活动会话', async () => {
    const health = await (await fetch(`${bridge.url}/api/health`)).json();
    expect(health).toMatchObject({ ok: true, ready: true, skills: 6, tools: 15 });
    const status = await (await fetch(`${bridge.url}/api/status`)).json();
    expect(status.sessionId).toBe(bridge.sessionId);
    expect(status.skills).toHaveLength(6);
    expect(status.tools).toHaveLength(15);
    expect(status.model).toBe('ao-synthetic-1');
  });

  it('SSE 端点按 AO_EVENT 协议回放真实 Host 事件', async () => {
    await prompt('今天天气怎么样');
    const controller = new AbortController();
    const response = await fetch(`${bridge.url}/api/events?after=0`, { signal: controller.signal });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (let attempt = 0; attempt < 5 && !text.includes('event: AO_EVENT'); attempt += 1) {
      const { value } = await reader.read();
      text += decoder.decode(value);
    }
    expect(text).toContain('event: AO_EVENT');
    expect(text).toContain('"type":"run.settled"');
    controller.abort();
  }, 20_000);

  it('S3 选品拦截：真实门禁事件 + 卡片 + 理由校验 + 放行写台账', async () => {
    const { result, events } = await prompt(PROMPTS.s3);
    expect(result.status).toBe(200);
    const call = events.find((event) => event.type === 'tool.call');
    expect(call?.tool).toBe('ao_eval_map_and_push');
    const blocked = toolResult(events, 'ao_eval_map_and_push');
    expect(blocked?.ok).toBe(false);
    expect(blocked?.result).toMatchObject({ ok: false, error: { code: 'Q4_INTERCEPT_REQUIRED' } });
    expect(cards(events)).toHaveLength(1);
    expect(cards(events)[0]).toMatchObject({ cardType: 'Q4InterceptCard' });
    expect(cards(events)[0].payload).toMatchObject({ minimum_reason_length: 10 });
    expect(cards(events)[0].payload.input).toMatchObject({ product_id: 'PROD-SYN-26Q4-014' });
    expect(events.some((event) => event.type === 'run.settled' && event.outcome === 'completed')).toBe(true);

    const q4Card = cards(events)[0];
    const q4Key = `${q4Card.requestId}:${String(q4Card.seq)}`;
    const q4Binding = { cardKey: q4Key, productId: 'PROD-SYN-26Q4-014', entityId: 'SHOP-SYN-KM-01' };
    const missingOperator = await post('/api/actions', { kind: 'q4.release', reason: '合成演练特批理由超过十字', ...q4Binding });
    expect(missingOperator.status).toBe(400);
    const shortReason = await post('/api/actions', {
      kind: 'q4.release',
      reason: '不足十字',
      operatorId: 'SYN-WORKBENCH-OPERATOR-01',
      ...q4Binding,
    });
    expect(shortReason.status).toBe(400);
    expect((await post('/api/actions', { kind: 'q4.release', reason: '合成演练特批理由超过十字', operatorId: '   ', ...q4Binding })).status).toBe(400);

    const since = bridge.events().length;
    const released = await post('/api/actions', {
      kind: 'q4.release',
      reason: '合成·配合户外专场试陈列五件观察转化',
      operatorId: 'SYN-WORKBENCH-OPERATOR-01',
      ...q4Binding,
    });
    expect(released.status).toBe(200);
    expect(released.body).toMatchObject({ ok: true, kind: 'q4.release', status: 'released', cardKey: q4Key });
    const actionEvents = bridge.events().slice(since);
    const resultEvent = actionEvents.find((event) => event.type === 'tool.result');
    expect(resultEvent?.ok).toBe(true);
    expect(actionEvents.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_map_soft_override_audit')).toBe(true);
  }, 60_000);

  it('S2 新品背书：E0 待审批卡 → 合成审批人批准 → 真实工单卡 + 台账', async () => {
    const { events } = await prompt(PROMPTS.s2);
    const dka = toolResult(events, 'dka_lookup_benefit_vocab');
    expect(dka?.ok).toBe(true);
    const draft = toolResult(events, 'ao_draft_and_approve_e0');
    expect(draft?.result).toMatchObject({ ok: true, data: { approval_status: 'ai_draft', fabrication_check_passed: true } });
    const e0Card = cards(events).find((event) => event.cardType === 'E0ApprovalCard');
    expect(e0Card).toBeDefined();
    expect(e0Card.payload.data.approval_id).toMatch(/^APPR-SYN-/);

    const e0Key = `${e0Card.requestId}:${String(e0Card.seq)}`;
    const noOperator = await post('/api/actions', { kind: 'e0.approve', cardKey: e0Key });
    expect(noOperator.status).toBe(400);
    const since = bridge.events().length;
    const approved = await post('/api/actions', {
      kind: 'e0.approve',
      cardKey: e0Key,
      productId: 'PROD-SYN-26Q4-001',
      reviewerId: 'SYN-WORKBENCH-REVIEWER-01',
      approvalId: e0Card.payload.data.approval_id,
    });
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ ok: true, kind: 'e0.approve', status: 'approved' });
    const actionEvents = bridge.events().slice(since);
    const orderCard = cards(actionEvents).find((event) => event.cardType === 'WorkOrderCard');
    expect(orderCard).toBeDefined();
    expect(orderCard.payload.work_order_code).toMatch(/^CG-\d{4}-\d{5}$/);
    expect(orderCard.payload.evidence_track).toBe('E0');
    expect(orderCard.payload.manifest.evidence_refs[0]).toBe(e0Card.payload.data.approval_id);
    expect(actionEvents.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_content_work_order')).toBe(true);
  }, 60_000);

  it('经典路径 classic.m5.issue 回执透传折扣数字（工单台账「折扣」列数据源）', async () => {
    const draft = await post('/api/classic/actions', {
      kind: 'classic.m2.draft',
      skuId: 'SM26Q4-D01',
      draftPayload: {
        physical_inference: '合成·90% 鸭绒 145g 三防面料，按蓬松度预估保暖区间',
        continuation_proof: '合成·延续款 KM-D2508 肩宽与衣长满意度高',
        live_demo_checklist: ['合成·矿泉水泼洒滚落测试'],
      },
    });
    expect(draft.status).toBe(200);
    const approvalId = draft.body.data?.approvalId;
    expect(approvalId).toMatch(/^APPR-SYN-/);
    const approved = await post('/api/classic/actions', {
      kind: 'classic.m2.approve',
      skuId: 'SM26Q4-D01',
      approvalId,
      reviewerId: 'SYN-WORKBENCH-REVIEWER-01',
    });
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ ok: true, status: 'approved' });

    const issued = await post('/api/classic/actions', {
      kind: 'classic.m5.issue',
      skuId: 'SM26Q4-D01',
      entityId: 'SH-KM01',
      channel: 'douyin_live',
      discount: 7.5,
      benefitId: 'DKA-B-SYN-2026-0014',
      benefitText: '合成·不勒小腹的立体剪裁',
      crowd: '备婚孕产·中腰',
      operatorId: 'SYN-WORKBENCH-OPERATOR-01',
    });
    expect(issued.status).toBe(200);
    expect(issued.body).toMatchObject({ ok: true, kind: 'classic.m5.issue', status: 'approved' });
    expect(issued.body.data).toMatchObject({
      productId: 'PROD-SYN-26Q4-001',
      channel: 'douyin_live',
      crowd: '备婚孕产·中腰',
      discount: 7.5,
    });
    expect(issued.body.data.workOrderCode).toMatch(/^CG-\d{4}-\d{5}$/);
  }, 90_000);

  it('F-4 两位小数半步折扣：回执取内核实际生效折值（7.55 → 7.6 / 7.45 → 7.4），台账同源', async () => {
    const draft = await post('/api/classic/actions', {
      kind: 'classic.m2.draft',
      skuId: 'SM26Q4-D01',
      draftPayload: {
        physical_inference: '合成·90% 鸭绒 145g 三防面料，按蓬松度预估保暖区间',
        continuation_proof: '合成·延续款 KM-D2508 肩宽与衣长满意度高',
        live_demo_checklist: ['合成·矿泉水泼洒滚落测试'],
      },
    });
    expect(draft.status).toBe(200);
    const approved = await post('/api/classic/actions', {
      kind: 'classic.m2.approve',
      skuId: 'SM26Q4-D01',
      approvalId: draft.body.data?.approvalId,
      reviewerId: 'SYN-WORKBENCH-REVIEWER-01',
    });
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ ok: true, status: 'approved' });

    const issueWith = (discount) =>
      post('/api/classic/actions', {
        kind: 'classic.m5.issue',
        skuId: 'SM26Q4-D01',
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount,
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹的立体剪裁',
        crowd: '备婚孕产·中腰',
        operatorId: 'SYN-WORKBENCH-OPERATOR-01',
      });

    // 回执 = 内核生效折值（prompt_discount 0.76 / 0.74 换算回折值），不是操作人填的请求原值。
    const up = await issueWith(7.55);
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ ok: true, kind: 'classic.m5.issue' });
    expect(up.body.data.discount).toBe(7.6);
    const down = await issueWith(7.45);
    expect(down.status).toBe(200);
    expect(down.body.data.discount).toBe(7.4);

    // 台账同源：回执折值经真实派生层格式化，与工单实际生效折扣一致。
    const { workOrdersOf } = await import('../src/lib/classic-derive');
    const ledgerOf = (response) =>
      workOrdersOf({
        classicOutcomes: [
          { kind: 'classic.m5.issue', ok: true, status: 'approved', data: response.body, at: 0 },
        ],
        traces: [],
      });
    expect(ledgerOf(up)[0]?.discount).toBe('7.6 折');
    expect(ledgerOf(down)[0]?.discount).toBe('7.4 折');
  }, 120_000);

  it('S4 排品：真实方案卡 → 补位重算 → 新方案卡与台账', async () => {
    const { events } = await prompt(PROMPTS.s4);
    const planCard = cards(events).find((event) => event.cardType === 'AssortmentHealthCard');
    expect(planCard).toBeDefined();
    expect(planCard.payload.auto_replace_applied).toBe(false);
    expect(planCard.payload.risk_lights.size_shortage_detected).toBe(true);
    expect(planCard.payload.risk_lights.q4_overflow).toBe(true);

    const since = bridge.events().length;
    const replaced = await post('/api/actions', {
      kind: 'assortment.replace',
      cardKey: `${planCard.requestId}:${String(planCard.seq)}`,
      planId: planCard.payload.plan_id,
      operatorId: 'SYN-WORKBENCH-OPERATOR-01',
    });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({ ok: true, status: 'replaced' });
    const actionEvents = bridge.events().slice(since);
    const newCard = cards(actionEvents).find((event) => event.cardType === 'AssortmentHealthCard');
    expect(newCard).toBeDefined();
    expect(newCard.payload.auto_replace_applied).toBe(true);
    expect(newCard.payload.risk_lights.size_shortage_detected).toBe(false);
    expect(newCard.payload.kicked_and_replaced.length).toBeGreaterThanOrEqual(1);
    expect(actionEvents.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_assortment_plan')).toBe(true);
  }, 60_000);

  it('S5 调拨：样本不足与达标建议两张卡 → 逐条采纳写台账', async () => {
    const { events } = await prompt(PROMPTS.s5);
    const transferCards = cards(events).filter((event) => event.cardType === 'TransferAuditCard');
    expect(transferCards).toHaveLength(2);
    const blocked = transferCards.find((event) => event.payload.error?.code === 'INSUFFICIENT_UV_SAMPLE');
    expect(blocked).toBeDefined();
    expect(blocked.requiresHumanAction).toBe(false);
    expect(blocked.payload.data).toMatchObject({ current_uv: 1420, required_uv: 2000 });
    const success = transferCards.find((event) => event.payload.buyer_uv === 2650);
    expect(success).toBeDefined();
    expect(success.payload.transfer_suggestions[0].decision_status).toBe('pending');
    const ledgerId = success.payload.transfer_suggestions[0].ledger_id;

    const transferKey = `${success.requestId}:${String(success.seq)}`;
    const missing = await post('/api/actions', { kind: 'transfer.adopt', cardKey: transferKey, productId: 'PROD-SYN-26Q4-303', ledgerId, decidedBy: '  ' });
    expect(missing.status).toBe(400);
    const since = bridge.events().length;
    const adopted = await post('/api/actions', {
      kind: 'transfer.adopt',
      cardKey: transferKey,
      productId: 'PROD-SYN-26Q4-303',
      ledgerId,
      decidedBy: 'SYN-WORKBENCH-OPERATOR-01',
    });
    expect(adopted.status).toBe(200);
    expect(adopted.body).toMatchObject({ ok: true, status: 'adopted' });
    const actionEvents = bridge.events().slice(since);
    const result = actionEvents.find((event) => event.type === 'tool.result');
    expect(result?.result).toMatchObject({ ok: true, data: { decision_status: 'adopted', ledger_id: ledgerId } });
    expect(actionEvents.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_transfer_allocation_ledger')).toBe(true);
  }, 60_000);

  it('S6 口碑复盘：治理采纳（approved_by）与提案导出均为真实工具', async () => {
    const { events } = await prompt(PROMPTS.s6);
    const review = toolResult(events, 'ao_review_e1_and_export_proposal');
    expect(review?.result.data.clustering_unlocked).toBe(true);
    expect(review?.result.data.new_positive_terms.length).toBeGreaterThan(0);

    const govKey = `gov:${review.callId}`;
    const noApprover = await post('/api/actions', { kind: 'governance.adopt', cardKey: govKey, productId: 'PROD-SYN-26Q4-203' });
    expect(noApprover.status).toBe(400);
    const since = bridge.events().length;
    const adopted = await post('/api/actions', { kind: 'governance.adopt', cardKey: govKey, productId: 'PROD-SYN-26Q4-203', approvedBy: 'SYN-WORKBENCH-GOV-01' });
    expect(adopted.status).toBe(200);
    expect(adopted.body).toMatchObject({ ok: true, status: 'adopted' });
    const adoptEvents = bridge.events().slice(since);
    const adoptResult = adoptEvents.find((event) => event.type === 'tool.result');
    expect(adoptResult?.result).toMatchObject({ ok: true, data: { evolution_id: expect.any(String) } });
    expect(adoptEvents.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_e1_benefit_evolution')).toBe(true);

    const exportSince = bridge.events().length;
    const exported = await post('/api/actions', { kind: 'governance.export', cardKey: govKey, productId: 'PROD-SYN-26Q4-203', approvedBy: 'SYN-WORKBENCH-GOV-01' });
    expect(exported.status).toBe(200);
    expect(exported.body).toMatchObject({ ok: true, status: 'exported' });
    const exportEvents = bridge.events().slice(exportSince);
    const exportResult = exportEvents.find((event) => event.type === 'tool.result');
    expect(exportResult?.result.data.governance_proposal_bundle.proposal_batch_id).toMatch(/^GOV-E1-SYN-\d{4}$/);
    expect(exportEvents.some((event) => event.type === 'runtime.mutated')).toBe(true);
  }, 60_000);

  it('无上下文动作被拒绝，清空会话不删除运行台账', async () => {
    expect((await post('/api/session/clear', {})).status).toBe(200);
    const rejected = await post('/api/actions', { kind: 'q4.release', cardKey: 'missing:1', reason: '合成演练特批理由超过十字', operatorId: 'SYN-X' });
    expect(rejected.status).toBe(409);
    expect(bridge.events().some((event) => event.type === 'runtime.mutated')).toBe(true);
  });

  it('关闭桥接会主动终止活跃 SSE 连接，不等待长连接自然断开', async () => {
    const isolated = await startHostBridge();
    const controller = new AbortController();
    const response = await fetch(`${isolated.url}/api/events?after=0`, { signal: controller.signal });
    expect(response.status).toBe(200);
    const reader = response.body.getReader();
    await reader.read();
    await isolated.close();
    controller.abort();
  }, 20_000);

  it('S1 客群画像：真实多工具调用链与白话终文', async () => {
    const { events } = await prompt(PROMPTS.s1);
    const calls = events.filter((event) => event.type === 'tool.call');
    expect(calls).toHaveLength(4);
    expect(calls.map((event) => event.tool)).toEqual([
      'dda_get_audience_portrait',
      'ao_check_audience_and_pls',
      'ao_check_audience_and_pls',
      'ao_check_audience_and_pls',
    ]);
    const final = events.find((event) => event.type === 'message.final');
    expect(final?.text).toContain('客群体检');
    expect(final?.text).not.toMatch(/UNSUPPORTED_ENTITY|PROXY_SCORE_DISABLED/);
    expect(events.some((event) => event.type === 'text.delta')).toBe(true);
    expect(events.some((event) => event.type === 'run.settled' && event.outcome === 'completed')).toBe(true);
  }, 90_000);

  it('活动 run 期间 /api/session/clear 返回 409，run 结束后才允许清空', async () => {
    let unsubscribe = () => {};
    const started = new Promise((resolveStarted) => {
      unsubscribe = bridge.onEvent((event) => {
        if (event.type === 'text.delta' || event.type === 'tool.call' || event.type === 'tool.result') {
          unsubscribe();
          resolveStarted();
        }
      });
    });
    const running = post('/api/prompt', { text: PROMPTS.s6 });
    await started;

    const busy = await post('/api/session/clear', {});
    expect(busy.status).toBe(409);
    expect(busy.body.error).toContain('会话忙');

    const settled = await running;
    expect(settled.status).toBe(200);
    const cleared = await post('/api/session/clear', {});
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({ ok: true });
  }, 90_000);
});

describe('会话级 Map 容量上限（A5）', () => {
  it('超过容量上限时按插入序淘汰最旧条目（FIFO）', () => {
    const map = new BoundedMap(3);
    for (const key of ['a', 'b', 'c']) map.set(key, key);
    expect([...map.keys()]).toEqual(['a', 'b', 'c']);
    map.set('d', 'd');
    expect([...map.keys()]).toEqual(['b', 'c', 'd']);
    expect(map.get('a')).toBeUndefined();
    expect(map.get('d')).toBe('d');
    expect(map.size).toBe(3);
  });

  it('重复写入既有键不新增条目，也不改变淘汰顺序', () => {
    const map = new BoundedMap(2);
    map.set('a', 1);
    map.set('b', 2);
    map.set('a', 3);
    expect(map.get('a')).toBe(3);
    expect(map.size).toBe(2);
    map.set('c', 4);
    expect([...map.keys()]).toEqual(['b', 'c']);
  });

  it(`默认上限 ${String(MAX_SESSION_MAP_ENTRIES)} 条：写入 501 条后只保留最新 500 条`, () => {
    expect(MAX_SESSION_MAP_ENTRIES).toBe(500);
    const map = new BoundedMap();
    for (let index = 0; index <= MAX_SESSION_MAP_ENTRIES; index += 1) map.set(`k${String(index)}`, index);
    expect(map.size).toBe(MAX_SESSION_MAP_ENTRIES);
    expect(map.has('k0')).toBe(false);
    expect(map.get(`k${String(MAX_SESSION_MAP_ENTRIES)}`)).toBe(MAX_SESSION_MAP_ENTRIES);
  });

  it('三处会话 Map（actionContexts / decisions / classicDecisions）均使用带上限的实现', async () => {
    const source = await readFile(new URL('./host-bridge.mjs', import.meta.url), 'utf8');
    for (const name of ['actionContexts', 'decisions', 'classicDecisions']) {
      expect(source, `${name} 必须使用 BoundedMap`).toMatch(
        new RegExp(`const ${name} = new BoundedMap\\(`),
      );
    }
    expect(source).not.toMatch(/const (actionContexts|decisions|classicDecisions) = new Map\(/);
  });
});
