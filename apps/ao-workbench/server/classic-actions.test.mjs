/**
 * 经典动作 API 验收：对象身份、人工字段、幂等、本地准入与双模共享。
 * 断言来源：openspec/changes/ao-workbench-classic-m1-m7/spec.md §3 与 C02–C08。
 */
import { request as httpRequest } from 'node:http';
import { describe, expect, it } from 'vitest';
import { startHostBridge } from './host-bridge.mjs';

const S2 = '帮我给未上市新品 D01 准备上市前背书，并生成抖音直播间脚本工单';
const S5 = '巡检满 2,000 人购买的错配库存给跨店调拨建议，并对比 D02 预测与真实买家差异';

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

async function classic(bridge, body, headers = {}) {
  return post(bridge, '/api/classic/actions', body, headers);
}

async function prompt(bridge, text) {
  const since = bridge.events().length;
  const result = await post(bridge, '/api/prompt', { text });
  return { result, events: bridge.events().slice(since) };
}

function toolCalls(events, tool) {
  return events.filter((event) => event.type === 'tool.call' && event.tool === tool);
}

function mutations(events, table) {
  return events.filter((event) => event.type === 'runtime.mutated' && event.table === table);
}

const D01 = 'SM26Q4-D01';
const D02 = 'SM26Q4-D02';
const D08 = 'SM26Q4-D08';

const DRAFT = {
  physical_inference: '合成·依据客观面料属性推断保暖与版型',
  continuation_proof: '合成·延续款历史评价可自证',
  live_demo_checklist: ['合成·称重展示轻量', '合成·泼水演示三防'],
};

describe('经典动作：对象绑定、人工字段、幂等与准入', () => {
  it('非法来源/媒体类型/未知动作在触碰 Host 前被拒绝；未映射对象被拒绝', async () => {
    await withBridge(async (bridge) => {
      const before = bridge.events().length;
      const badOrigin = await classic(
        bridge,
        { kind: 'classic.m2.draft', skuId: D01, draftPayload: DRAFT },
        { origin: 'https://attacker.invalid' },
      );
      expect(badOrigin.status).toBe(403);
      const badHostStatus = await new Promise((resolve, reject) => {
        const request = httpRequest(
          `${bridge.url}/api/classic/actions`,
          { method: 'POST', headers: { host: 'attacker.invalid', 'content-type': 'application/json' } },
          (response) => {
            response.resume();
            resolve(response.statusCode);
          },
        );
        request.on('error', reject);
        request.end(JSON.stringify({ kind: 'classic.m2.draft', skuId: D01 }));
      });
      expect(badHostStatus).toBe(403);
      const badType = await fetch(`${bridge.url}/api/classic/actions`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ kind: 'classic.m2.draft', skuId: D01 }),
      });
      expect(badType.status).toBe(415);
      expect((await classic(bridge, { kind: 'classic.nope' })).status).toBe(400);
      expect((await classic(bridge, { kind: 'classic.m2.draft', skuId: 'SM26Q4-K05', draftPayload: DRAFT })).status).toBe(409);
      expect((await classic(bridge, { kind: 'classic.m5.issue', skuId: 'SM26Q4-K05' })).status).toBe(409);
      expect(bridge.events().length).toBe(before);
    });
  }, 120_000);

  it('M2 起草 → 批准 → 驳回；人工字段必填；重复批准零二次写入', async () => {
    await withBridge(async (bridge) => {
      const draft = await classic(bridge, { kind: 'classic.m2.draft', skuId: D01, draftPayload: DRAFT });
      expect(draft.status).toBe(200);
      expect(draft.body).toMatchObject({ ok: true, kind: 'classic.m2.draft', objectId: 'PROD-SYN-26Q4-001', status: 'pending' });
      const approvalId = draft.body.data.approvalId;
      expect(approvalId).toMatch(/^APPR-SYN-/);

      const noReviewer = await classic(bridge, { kind: 'classic.m2.approve', skuId: D01, approvalId });
      expect(noReviewer.status).toBe(400);
      const badReviewer = await classic(bridge, { kind: 'classic.m2.approve', skuId: D01, approvalId, reviewerId: 'someone' });
      expect(badReviewer.status).toBe(400);
      const forgedSku = await classic(bridge, { kind: 'classic.m2.approve', skuId: D08, approvalId, reviewerId: 'SYN-REVIEWER-01' });
      expect(forgedSku.status).toBe(409);
      expect(toolCalls(bridge.events(), 'ao_draft_and_approve_e0').length).toBeGreaterThan(0);

      const since = bridge.events().length;
      const approved = await classic(bridge, { kind: 'classic.m2.approve', skuId: D01, approvalId, reviewerId: 'SYN-REVIEWER-01' });
      expect(approved.status).toBe(200);
      expect(approved.body).toMatchObject({ ok: true, status: 'approved', objectId: 'PROD-SYN-26Q4-001' });
      const approveCalls = toolCalls(bridge.events().slice(since), 'ao_draft_and_approve_e0');
      expect(approveCalls).toHaveLength(1);
      expect(approveCalls[0].args).toMatchObject({ action: 'approve', approval_id: approvalId, reviewer_id: 'SYN-REVIEWER-01' });
      expect(mutations(bridge.events().slice(since), 'ao_e0_ai_draft_approval').length).toBeGreaterThan(0);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, { kind: 'classic.m2.approve', skuId: D01, approvalId, reviewerId: 'SYN-REVIEWER-01' });
      expect(repeat.status).toBe(200);
      expect(repeat.body.objectId).toBe('PROD-SYN-26Q4-001');
      expect(toolCalls(bridge.events().slice(repeatSince), 'ao_draft_and_approve_e0')).toHaveLength(0);

      const rejectDraft = await classic(bridge, { kind: 'classic.m2.draft', skuId: D01, draftPayload: DRAFT });
      const rejectId = rejectDraft.body.data.approvalId;
      const rejected = await classic(bridge, { kind: 'classic.m2.reject', skuId: D01, approvalId: rejectId, reviewerId: 'SYN-REVIEWER-01' });
      expect(rejected.status).toBe(200);
      expect(rejected.body.status).toBe('rejected');
    });
  }, 120_000);

  it('M2 含禁止表述的草案被显式拒绝，不进入可审批状态', async () => {
    await withBridge(async (bridge) => {
      const since = bridge.events().length;
      const blocked = await classic(bridge, {
        kind: 'classic.m2.draft',
        skuId: D01,
        draftPayload: {
          ...DRAFT,
          live_demo_checklist: ['合成·禁止编造第三方检测编号或素人实拍'],
        },
      });
      expect(blocked.status).toBe(200);
      expect(blocked.body).toMatchObject({ ok: false, errorCode: 'E0_FABRICATION_BLOCKED' });
      expect(toolCalls(bridge.events().slice(since), 'ao_draft_and_approve_e0')).toHaveLength(1);
    });
  }, 120_000);

  it('M5 E0 前置、折扣红线、签发与重复提交幂等', async () => {
    await withBridge(async (bridge) => {
      const blockedSince = bridge.events().length;
      const blocked = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount: 7.5,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(blocked.status).toBe(200);
      expect(blocked.body.ok).toBe(false);
      expect(blocked.body.errorCode).toBe('E0_NOT_APPROVED');
      expect(mutations(bridge.events().slice(blockedSince), 'ao_content_work_order')).toHaveLength(0);

      const draft = await classic(bridge, { kind: 'classic.m2.draft', skuId: D01, draftPayload: DRAFT });
      await classic(bridge, {
        kind: 'classic.m2.approve',
        skuId: D01,
        approvalId: draft.body.data.approvalId,
        reviewerId: 'SYN-REVIEWER-01',
      });

      const lowSince = bridge.events().length;
      const low = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount: 6.5,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(low.status).toBe(400);
      expect(mutations(bridge.events().slice(lowSince), 'ao_content_work_order')).toHaveLength(0);

      const missingOperator = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount: 7.5,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·x',
      });
      expect(missingOperator.status).toBe(400);

      const since = bridge.events().length;
      const issued = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount: 7.5,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(issued.status).toBe(200);
      expect(issued.body.ok).toBe(true);
      expect(issued.body.data.workOrderCode).toMatch(/^CG-\d{4}-\d{5}$/);
      expect(mutations(bridge.events().slice(since), 'ao_content_work_order')).toHaveLength(1);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_live',
        discount: 7.5,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(repeat.status).toBe(200);
      expect(repeat.body.data.workOrderCode).toBe(issued.body.data.workOrderCode);
      expect(mutations(bridge.events().slice(repeatSince), 'ao_content_work_order')).toHaveLength(0);
    });
  }, 120_000);

  it('M3 Q4 特批：短理由拒绝、对象不一致拒绝、足字放行且重复提交零二次审计', async () => {
    await withBridge(async (bridge) => {
      const short = await classic(bridge, {
        kind: 'classic.m3.release',
        skuId: D08,
        entityId: 'SH-KM01',
        reason: '太短',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(short.status).toBe(400);
      const mismatch = await classic(bridge, {
        kind: 'classic.m3.release',
        skuId: D08,
        entityId: 'CA-DY01',
        reason: '配合户外专场试陈列五件观察转化',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(mismatch.status).toBe(409);
      const reason = '配合户外专场试陈列五件观察转化';
      const since = bridge.events().length;
      const released = await classic(bridge, {
        kind: 'classic.m3.release',
        skuId: D08,
        entityId: 'SH-KM01',
        reason,
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(released.status).toBe(200);
      expect(released.body).toMatchObject({ ok: true, status: 'released', objectId: 'PROD-SYN-26Q4-014' });
      expect(released.body.data.auditId).toMatch(/^OVR-SYN-/);
      expect(toolCalls(bridge.events().slice(since), 'ao_eval_map_and_push')).toHaveLength(1);
      expect(mutations(bridge.events().slice(since), 'ao_map_soft_override_audit').length).toBeGreaterThan(0);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, {
        kind: 'classic.m3.release',
        skuId: D08,
        entityId: 'SH-KM01',
        reason,
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(repeat.status).toBe(200);
      expect(repeat.body.data.auditId).toBe(released.body.data.auditId);
      expect(toolCalls(bridge.events().slice(repeatSince), 'ao_eval_map_and_push')).toHaveLength(0);
    });
  }, 120_000);

  it('M4 踢出补位经真实计划工具，重复提交不再生成新计划', async () => {
    await withBridge(async (bridge) => {
      const request = {
        kind: 'classic.m4.replace',
        entityId: 'SH-KM01',
        targetSlots: 5,
        operatorId: 'SYN-OPERATOR-01',
      };
      const since = bridge.events().length;
      const replaced = await classic(bridge, request);
      expect(replaced.status).toBe(200);
      expect(replaced.body).toMatchObject({ ok: true, status: 'replaced' });
      expect(replaced.body.data.planId).toMatch(/^PLAN-SYN-/);
      expect(toolCalls(bridge.events().slice(since), 'ao_optimize_assortment')).toHaveLength(1);
      expect(mutations(bridge.events().slice(since), 'ao_assortment_plan').length).toBeGreaterThan(0);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, request);
      expect(repeat.status).toBe(200);
      expect(repeat.body.data.planId).toBe(replaced.body.data.planId);
      expect(toolCalls(bridge.events().slice(repeatSince), 'ao_optimize_assortment')).toHaveLength(0);
    });
  }, 120_000);

  it('M4 页面货盘与直播场景可重算，返回真实方案号', async () => {
    await withBridge(async (bridge) => {
      const replaced = await classic(bridge, {
        kind: 'classic.m4.replace',
        entityId: 'SH-KM01',
        targetSlots: 5,
        scene: 'live_normal',
        productIds: ['SM26Q4-D02', 'SM26Q4-D01', 'SM26Q4-D05', 'SM26Q4-J03', 'SM26Q4-D08'],
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(replaced.status).toBe(200);
      expect(replaced.body).toMatchObject({ ok: true, status: 'replaced' });
      expect(replaced.body.data.planId).toMatch(/^PLAN-SYN-/);
    });
  }, 120_000);

  it('M6 好评词采纳与提案导出：词必须在真实好评词内，重复零二次写入', async () => {
    await withBridge(async (bridge) => {
      const missingApprover = await classic(bridge, { kind: 'classic.m6.adopt', skuId: D02, word: '抱娃不勾丝' });
      expect(missingApprover.status).toBe(400);
      const unknown = await classic(bridge, {
        kind: 'classic.m6.adopt',
        skuId: D02,
        word: '不存在的词',
        approvedBy: 'SYN-GOV-01',
      });
      expect(unknown.status).toBe(409);
      const since = bridge.events().length;
      const adopted = await classic(bridge, {
        kind: 'classic.m6.adopt',
        skuId: D02,
        word: '抱娃不勾丝',
        approvedBy: 'SYN-GOV-01',
      });
      expect(adopted.status).toBe(200);
      expect(adopted.body.data.evolutionId).toMatch(/^EVOL-SYN-/);
      expect(mutations(bridge.events().slice(since), 'ao_e1_benefit_evolution').length).toBeGreaterThan(0);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, {
        kind: 'classic.m6.adopt',
        skuId: D02,
        word: '抱娃不勾丝',
        approvedBy: 'SYN-GOV-01',
      });
      expect(repeat.status).toBe(200);
      expect(repeat.body.data.evolutionId).toBe(adopted.body.data.evolutionId);
      expect(toolCalls(bridge.events().slice(repeatSince), 'ao_review_e1_and_export_proposal')).toHaveLength(0);

      const exported = await classic(bridge, { kind: 'classic.m6.export', skuId: D02, approvedBy: 'SYN-GOV-01' });
      expect(exported.status).toBe(200);
      expect(exported.body.data.proposalBatchId).toMatch(/^GOV-E1-SYN-/);
      const exportSince = bridge.events().length;
      const exportRepeat = await classic(bridge, { kind: 'classic.m6.export', skuId: D02, approvedBy: 'SYN-GOV-01' });
      expect(exportRepeat.body.data.proposalBatchId).toBe(exported.body.data.proposalBatchId);
      expect(toolCalls(bridge.events().slice(exportSince), 'ao_review_e1_and_export_proposal')).toHaveLength(0);
    });
  }, 120_000);

  it('M7 预测失败闭环、调拨采纳幂等与终态拒绝；跨模式已决策阻断', async () => {
    await withBridge(async (bridge) => {
      expect((await classic(bridge, { kind: 'classic.m7.predict', skuId: D08 })).status).toBe(409);
      const predict = await classic(bridge, { kind: 'classic.m7.predict', skuId: D01 });
      expect(predict.status).toBe(200);
      expect(predict.body.ok).toBe(false);
      expect(predict.body.errorCode).toBe('M7_EXTERNAL_MODEL_UNAVAILABLE');

      const missingDecider = await classic(bridge, { kind: 'classic.m7.transferAdopt', skuId: D02 });
      expect(missingDecider.status).toBe(400);
      const since = bridge.events().length;
      const adopted = await classic(bridge, {
        kind: 'classic.m7.transferAdopt',
        skuId: D02,
        decidedBy: 'SYN-DECIDER-01',
      });
      expect(adopted.status).toBe(200);
      expect(adopted.body.data.ledgerId).toMatch(/^LEDGER-SYN-/);
      expect(mutations(bridge.events().slice(since), 'ao_transfer_allocation_ledger').length).toBeGreaterThan(0);

      const repeatSince = bridge.events().length;
      const repeat = await classic(bridge, {
        kind: 'classic.m7.transferAdopt',
        skuId: D02,
        decidedBy: 'SYN-DECIDER-01',
      });
      expect(repeat.status).toBe(200);
      expect(repeat.body.data.ledgerId).toBe(adopted.body.data.ledgerId);
      expect(mutations(bridge.events().slice(repeatSince), 'ao_transfer_allocation_ledger')).toHaveLength(0);

      const reject = await classic(bridge, {
        kind: 'classic.m7.transferReject',
        skuId: D02,
        decidedBy: 'SYN-DECIDER-01',
      });
      expect(reject.status).toBe(409);
    });
  }, 120_000);
});

describe('双模共享：智能助手决策对经典动作生效', () => {
  it('智能助手 E0 批准后经典 M5 可签发；传统 E0 批准写入同一 Host 事件流', async () => {
    await withBridge(async (bridge) => {
      const run = await prompt(bridge, S2);
      const e0Card = run.events.find((event) => event.type === 'card.render' && event.cardType === 'E0ApprovalCard');
      expect(e0Card).toBeDefined();
      const approved = await post(bridge, '/api/actions', {
        kind: 'e0.approve',
        cardKey: `${e0Card.requestId}:${String(e0Card.seq)}`,
        approvalId: e0Card.payload.data.approval_id,
        productId: 'PROD-SYN-26Q4-001',
        reviewerId: 'SYN-WORKBENCH-REVIEWER-01',
      });
      expect(approved.status).toBe(200);
      expect(approved.body.ok).toBe(true);

      const issued = await classic(bridge, {
        kind: 'classic.m5.issue',
        skuId: D01,
        entityId: 'SH-KM01',
        channel: 'douyin_short_video',
        discount: 8,
        crowd: '备婚孕产·中腰',
        benefitId: 'DKA-B-SYN-2026-0014',
        benefitText: '合成·不勒小腹好打理，孕期产后通勤都能穿',
        operatorId: 'SYN-OPERATOR-01',
      });
      expect(issued.status).toBe(200);
      expect(issued.body.ok).toBe(true);

      const classicSince = bridge.events().length;
      const draft = await classic(bridge, { kind: 'classic.m2.draft', skuId: D01, draftPayload: DRAFT });
      const classicApproved = await classic(bridge, {
        kind: 'classic.m2.approve',
        skuId: D01,
        approvalId: draft.body.data.approvalId,
        reviewerId: 'SYN-CLASSIC-REVIEWER',
      });
      expect(classicApproved.status).toBe(200);
      const events = bridge.events().slice(classicSince);
      expect(events.some((event) => event.type === 'tool.call' && event.server === 'ao-runtime-mcp')).toBe(true);
      expect(mutations(events, 'ao_e0_ai_draft_approval').length).toBeGreaterThan(0);
    });
  }, 120_000);

  it('智能助手调拨采纳后传统重复推进被阻断（跨模式终态）', async () => {
    await withBridge(async (bridge) => {
      const run = await prompt(bridge, S5);
      const card = run.events.find(
        (event) =>
          event.type === 'card.render' &&
          event.cardType === 'TransferAuditCard' &&
          typeof event.payload?.buyer_uv === 'number',
      );
      expect(card).toBeDefined();
      const ledgerId = card.payload.transfer_suggestions[0].ledger_id;
      const adopted = await post(bridge, '/api/actions', {
        kind: 'transfer.adopt',
        cardKey: `${card.requestId}:${String(card.seq)}`,
        productId: 'PROD-SYN-26Q4-303',
        ledgerId,
        decidedBy: 'SYN-WORKBENCH-OPERATOR-01',
      });
      expect(adopted.status).toBe(200);
      expect(adopted.body.ok).toBe(true);

      const classicRepeat = await classic(bridge, {
        kind: 'classic.m7.transferAdopt',
        skuId: D02,
        decidedBy: 'SYN-DECIDER-01',
      });
      expect(classicRepeat.status).toBe(409);
    });
  }, 120_000);
});