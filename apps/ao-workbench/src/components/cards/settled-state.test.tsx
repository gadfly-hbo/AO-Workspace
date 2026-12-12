// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GovernanceProposalCard } from './GovernanceProposalCard';
import { TransferAuditCard } from './TransferAuditCard';
import type { CardActions } from './actions';
import type { CardInstance } from '@/types';
import { initialState, reducer } from '@/state/reducer';

afterEach(cleanup);

const actions: CardActions = {
  onAction: vi.fn(),
  isPending: () => false,
  onOpenTrace: vi.fn(),
  onJumpModule: vi.fn(),
  onFollowUp: vi.fn(),
  onToast: vi.fn(),
};

function card(overrides: Partial<CardInstance>): CardInstance {
  return {
    key: 'REQ:1',
    cardType: 'GovernanceProposalCard',
    payload: {
      data: {
        product_id: 'PROD-SYN-26Q4-203',
        clustering_unlocked: true,
        new_positive_terms: ['合成·抱娃不勾丝'],
        anomaly_tag: 'high_score_low_sale',
        evolution_id: 'EVOL-SYN-0001',
        governance_proposal_bundle: { proposal_batch_id: 'GOV-E1-SYN-0001' },
      },
    },
    requiresHumanAction: true,
    requestId: 'REQ',
    seq: 1,
    status: 'pending',
    ...overrides,
  };
}

describe('PM-03 / PM-04 前端终态与逐行决策', () => {
  it('治理导出后采纳保持禁用，导出也禁用，不回退到可重复采纳', () => {
    const exportedCard = card({
      status: 'exported',
      payload: {
        data: {
          product_id: 'PROD-SYN-26Q4-203',
          clustering_unlocked: true,
          new_positive_terms: ['合成·抱娃不勾丝'],
          anomaly_tag: 'high_score_low_sale',
          evolution_id: null,
          governance_proposal_bundle: { proposal_batch_id: 'GOV-E1-SYN-0001' },
        },
      },
    });
    render(<GovernanceProposalCard card={exportedCard} actions={actions} />);
    expect((screen.getByRole('button', { name: '采纳' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '导出' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('治理提案已导出，等待人工评审')).toBeTruthy();
  });

  it('治理已采纳但尚未导出时，采纳禁用、导出可用（不依赖 payload evolution_id）', () => {
    const adoptedCard = card({
      status: 'adopted',
      payload: {
        data: {
          product_id: 'PROD-SYN-26Q4-203',
          clustering_unlocked: true,
          new_positive_terms: ['合成·抱娃不勾丝'],
          anomaly_tag: 'high_score_low_sale',
          evolution_id: null,
          governance_proposal_bundle: null,
        },
      },
    });
    render(<GovernanceProposalCard card={adoptedCard} actions={actions} />);
    expect((screen.getByRole('button', { name: '采纳' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '导出' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('调拨卡按 ledger 逐行禁用，已采纳行不影响另一行待决策', () => {
    const transfer: CardInstance = {
      ...card({}),
      cardType: 'TransferAuditCard',
      payload: {
        data: {
          product_id: 'PROD-SYN-26Q4-303',
          buyer_uv: 2650,
          transfer_suggestions: [
            { ledger_id: 'LEDGER-1', source_shop_id: 'A', target_shop_id: 'B', source_match_score: 40, target_match_score: 80, match_delta: 40, suggested_transfer_qty: 10, source_stock_qty: 20, decision_status: 'pending' },
            { ledger_id: 'LEDGER-2', source_shop_id: 'A', target_shop_id: 'C', source_match_score: 40, target_match_score: 70, match_delta: 30, suggested_transfer_qty: 5, source_stock_qty: 20, decision_status: 'pending' },
          ],
        },
      },
      rowStatus: { 'LEDGER-1': 'adopted' },
    };
    render(<TransferAuditCard card={transfer} actions={actions} />);
    const adopts = screen.getAllByRole('button', { name: '采纳' });
    expect((adopts[0] as HTMLButtonElement).disabled).toBe(true);
    expect((adopts[1] as HTMLButtonElement).disabled).toBe(false);
  });

  it('迟到失败响应不得覆盖已经成立的审批成功状态', () => {
    const approved = reducer(initialState, {
      type: 'sse/event',
      time: '10:00',
      event: {
        seq: 1,
        type: 'card.render',
        sessionId: 'S',
        requestId: 'REQ',
        cardType: 'E0ApprovalCard',
        payload: { data: { approval_id: 'APPR-SYN-0001', product_id: 'PROD-SYN-26Q4-001' } },
        requiresHumanAction: true,
      },
    });
    const settled = reducer(approved, {
      type: 'action/succeeded',
      result: { ok: true, kind: 'e0.approve', cardKey: 'REQ:1', status: 'approved', summary: '已批准' },
    });
    const lateFailure = reducer(settled, {
      type: 'action/succeeded',
      result: { ok: false, kind: 'e0.approve', cardKey: 'REQ:1', summary: '迟到失败', error: '迟到失败' },
    });
    const message = lateFailure.messages.find((entry) => entry.role === 'agent');
    expect(message?.cards[0]?.status).toBe('approved');
  });

  it('SSE 回放缺口显式提示，不静默假装完整恢复；初始/清空后首事件不误报', () => {    const initial = reducer(initialState, {
      type: 'sse/event',
      time: '10:00',
      event: { seq: 3, type: 'run.settled', sessionId: 'S', requestId: 'REQ', outcome: 'completed' },
    });
    expect(initial.lastError).toBeNull();

    const seeded = reducer(initialState, {
      type: 'sse/event',
      time: '10:00',
      event: { seq: 1, type: 'run.settled', sessionId: 'S', requestId: 'REQ', outcome: 'completed' },
    });
    const gap = reducer(seeded, {
      type: 'sse/event',
      time: '10:01',
      event: { seq: 3, type: 'run.settled', sessionId: 'S', requestId: 'REQ', outcome: 'completed' },
    });
    expect(gap.lastSeq).toBe(3);
    expect(gap.lastError).toContain('事件流出现缺口');
  });

  it('传统审批只回写同一审批号的 E0 卡，M5 签发不改写 E0 卡', () => {
    let seeded = reducer(initialState, {
      type: 'sse/event',
      time: '10:00',
      event: { seq: 1, type: 'card.render', sessionId: 'S', requestId: 'RA', cardType: 'E0ApprovalCard', payload: { data: { product_id: 'PROD-SYN-26Q4-001', approval_id: 'APPR-A' } }, requiresHumanAction: true },
    });
    seeded = reducer(seeded, {
      type: 'sse/event',
      time: '10:00',
      event: { seq: 2, type: 'card.render', sessionId: 'S', requestId: 'RB', cardType: 'E0ApprovalCard', payload: { data: { product_id: 'PROD-SYN-26Q4-001', approval_id: 'APPR-B' } }, requiresHumanAction: true },
    });
    const approvalOf = (entry: { payload: unknown }): string | undefined => {
      const payload = entry.payload as { data?: { approval_id?: string } };
      return payload.data?.approval_id;
    };
    const approvedA = reducer(seeded, {
      type: 'action/succeeded',
      result: { ok: true, kind: 'classic.m2.approve', objectId: 'PROD-SYN-26Q4-001', status: 'approved', summary: '已批准', data: { approvalId: 'APPR-A' } },
    });
    const cardsA = approvedA.messages.flatMap((message) => message.cards);
    expect(cardsA.find((entry) => approvalOf(entry) === 'APPR-A')?.status).toBe('approved');
    expect(cardsA.find((entry) => approvalOf(entry) === 'APPR-B')?.status).toBe('pending');

    const afterIssue = reducer(approvedA, {
      type: 'action/succeeded',
      result: { ok: true, kind: 'classic.m5.issue', objectId: 'PROD-SYN-26Q4-001', status: 'approved', summary: '已签发' },
    });
    const cardsAfterIssue = afterIssue.messages.flatMap((message) => message.cards);
    expect(cardsAfterIssue.find((entry) => approvalOf(entry) === 'APPR-B')?.status).toBe('pending');
  });
});
