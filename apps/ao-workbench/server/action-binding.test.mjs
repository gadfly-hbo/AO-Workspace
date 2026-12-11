import { request as httpRequest } from 'node:http';
import { describe, expect, it } from 'vitest';
import { startHostBridge } from './host-bridge.mjs';

const S2 = '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单';
const S1 = '帮我看一下昆明南屏街店和抖音测试号的客群画像，对比广州北京路店差异';
const S3 = '把重工机能羽绒服 D08 推给昆明南屏街店做排品';
const S6 = '复盘 D02 买家好评并采纳抱娃不勾丝升级卖点，顺便检查 J03 评价是否达标';

async function withBridge(run) {
  const bridge = await startHostBridge();
  try {
    await run(bridge);
  } finally {
    await bridge.close();
  }
}

async function post(bridge, path, body, headers = {}) {
  const response = await fetch(`${bridge.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function prompt(bridge, text) {
  const since = bridge.events().length;
  const result = await post(bridge, '/api/prompt', { text });
  return { result, events: bridge.events().slice(since) };
}

function cardKey(event) {
  return `${event.requestId}:${String(event.seq)}`;
}

function e0Cards(events) {
  return events.filter((event) => event.type === 'card.render' && event.cardType === 'E0ApprovalCard');
}

function toolCalls(events, tool) {
  return events.filter((event) => event.type === 'tool.call' && event.tool === tool);
}

describe('PM 返工：动作对象绑定、跨轮次上下文、幂等与本地准入', () => {
  it('PM-02：E0 A → 画像 → 批准 A 仍可成功，且批准对象就是 A', async () => {
    await withBridge(async (bridge) => {
      const a = await prompt(bridge, S2);
      const cardA = e0Cards(a.events)[0];
      expect(cardA).toBeDefined();
      const approvalA = cardA.payload.data.approval_id;

      await prompt(bridge, S1);

      const since = bridge.events().length;
      const approved = await post(bridge, '/api/actions', {
        kind: 'e0.approve',
        cardKey: cardKey(cardA),
        approvalId: approvalA,
        productId: 'PROD-SYN-26Q4-001',
        reviewerId: 'SYN-PM-REVIEWER',
      });
      expect(approved.status).toBe(200);
      expect(approved.body.ok).toBe(true);
      const events = bridge.events().slice(since);
      const approveCall = toolCalls(events, 'ao_draft_and_approve_e0')[0];
      expect(approveCall.args.approval_id).toBe(approvalA);
      expect(events.some((event) => event.type === 'card.render' && event.cardType === 'WorkOrderCard')).toBe(true);
    });
  }, 120_000);

  it('PM-01：两张在途草案 A/B，驳回 A 不得改动 B；伪造 approvalId 无副作用', async () => {
    await withBridge(async (bridge) => {
      const a = await prompt(bridge, S2);
      const cardA = e0Cards(a.events)[0];
      const approvalA = cardA.payload.data.approval_id;
      const b = await prompt(bridge, S2);
      const cardB = e0Cards(b.events)[0];
      const approvalB = cardB.payload.data.approval_id;
      expect(approvalA).not.toBe(approvalB);

      const forgedSince = bridge.events().length;
      const forged = await post(bridge, '/api/actions', {
        kind: 'e0.reject',
        cardKey: cardKey(cardA),
        approvalId: approvalB,
        productId: 'PROD-SYN-26Q4-001',
        reviewerId: 'SYN-PM-REVIEWER',
      });
      expect(forged.status).toBeGreaterThanOrEqual(400);
      expect(forged.body.ok).not.toBe(true);
      const forgedEvents = bridge.events().slice(forgedSince);
      expect(toolCalls(forgedEvents, 'ao_draft_and_approve_e0')).toHaveLength(0);
      expect(forgedEvents.some((event) => event.type === 'runtime.mutated')).toBe(false);

      const since = bridge.events().length;
      const rejected = await post(bridge, '/api/actions', {
        kind: 'e0.reject',
        cardKey: cardKey(cardA),
        approvalId: approvalA,
        productId: 'PROD-SYN-26Q4-001',
        reviewerId: 'SYN-PM-REVIEWER',
      });
      expect(rejected.status).toBe(200);
      expect(rejected.body.ok).toBe(true);
      const events = bridge.events().slice(since);
      const rejectCall = toolCalls(events, 'ao_draft_and_approve_e0')[0];
      expect(rejectCall.args.action).toBe('reject');
      expect(rejectCall.args.approval_id).toBe(approvalA);

      const approveB = await post(bridge, '/api/actions', {
        kind: 'e0.approve',
        cardKey: cardKey(cardB),
        approvalId: approvalB,
        productId: 'PROD-SYN-26Q4-001',
        reviewerId: 'SYN-PM-REVIEWER',
      });
      expect(approveB.status).toBe(200);
      expect(approveB.body.ok).toBe(true);
    });
  }, 120_000);

  it('PM-04：同一 Q4 卡片顺序重试不产生第二条放行审计', async () => {
    await withBridge(async (bridge) => {
      const run = await prompt(bridge, S3);
      const card = run.events.find((event) => event.type === 'card.render' && event.cardType === 'Q4InterceptCard');
      expect(card).toBeDefined();
      const request = {
        kind: 'q4.release',
        cardKey: cardKey(card),
        reason: '合成·配合户外专场试陈列五件观察转化',
        operatorId: 'SYN-PM-OPERATOR',
        productId: 'PROD-SYN-26Q4-014',
        entityId: 'SHOP-SYN-KM-01',
      };
      const first = await post(bridge, '/api/actions', request);
      expect(first.status).toBe(200);
      expect(first.body.ok).toBe(true);
      const since = bridge.events().length;
      const second = await post(bridge, '/api/actions', request);
      expect(second.status === 200 || second.status === 409).toBe(true);
      const events = bridge.events().slice(since);
      expect(toolCalls(events, 'ao_eval_map_and_push')).toHaveLength(0);
      expect(events.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_map_soft_override_audit')).toBe(false);
    });
  }, 120_000);

  it('PM-03：治理采纳后导出，重复采纳不再次写入升级台账', async () => {
    await withBridge(async (bridge) => {
      const run = await prompt(bridge, S6);
      const review = run.events.find((event) => event.type === 'tool.result' && event.result?.data?.new_positive_terms);
      expect(review).toBeDefined();
      const key = `gov:${review.callId}`;
      const adopted = await post(bridge, '/api/actions', {
        kind: 'governance.adopt',
        cardKey: key,
        approvedBy: 'SYN-PM-GOV',
        productId: 'PROD-SYN-26Q4-203',
      });
      expect(adopted.status).toBe(200);
      expect(adopted.body.ok).toBe(true);
      const exported = await post(bridge, '/api/actions', {
        kind: 'governance.export',
        cardKey: key,
        approvedBy: 'SYN-PM-GOV',
        productId: 'PROD-SYN-26Q4-203',
      });
      expect(exported.status).toBe(200);
      expect(exported.body.ok).toBe(true);

      const since = bridge.events().length;
      const again = await post(bridge, '/api/actions', {
        kind: 'governance.adopt',
        cardKey: key,
        approvedBy: 'SYN-PM-GOV',
        productId: 'PROD-SYN-26Q4-203',
      });
      expect(again.status === 200 || again.status === 409).toBe(true);
      const events = bridge.events().slice(since);
      expect(toolCalls(events, 'ao_review_e1_and_export_proposal')).toHaveLength(0);
      expect(events.some((event) => event.type === 'runtime.mutated' && event.table === 'ao_e1_benefit_evolution')).toBe(false);
    });
  }, 120_000);

  it('PM-05：非法 Origin/Host 与 text/plain 写请求在触碰 Host 前被拒绝', async () => {
    await withBridge(async (bridge) => {
      const before = bridge.events().length;
      const badOrigin = await post(bridge, '/api/prompt', { text: S2 }, { origin: 'https://attacker.invalid' });
      expect(badOrigin.status).toBe(403);
      const badHostStatus = await new Promise((resolve, reject) => {
        const req = httpRequest(
          `${bridge.url}/api/prompt`,
          { method: 'POST', headers: { host: 'attacker.invalid', 'content-type': 'application/json' } },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on('error', reject);
        req.end(JSON.stringify({ text: S2 }));
      });
      expect(badHostStatus).toBe(403);
      const badType = await fetch(`${bridge.url}/api/prompt`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ text: S2 }),
      });
      expect(badType.status).toBe(415);
      expect(bridge.events().length).toBe(before);
    });
  }, 120_000);
});
