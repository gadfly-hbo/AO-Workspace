import { describe, expect, it } from 'vitest';
import { RECOVERY_ACTIONS } from '@ao/core';
import { initialState, reducer } from './reducer';
import type { WorkbenchAction } from './reducer';
import type {
  CardRenderEvent,
  ChatMessage,
  PresentationEvent,
  RuntimeMutatedPresentationEvent,
  ToolCallEvent,
  ToolResultEvent,
  TraceabilityShape,
  WorkbenchState,
} from '@/types';

const TIME = '2026-12-11 10:00';
const TRACE: TraceabilityShape = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-20261207-01',
  doa_contract_version: '1.0.0',
  ao_rule_version: 'ao-rules-v2.0.0',
  external_model_version: 'N/A',
  ao_code_version: '0.1.0',
  executed_at: '2026-12-11T02:00:00.000Z',
};

function apply(state: WorkbenchState, ...actions: WorkbenchAction[]): WorkbenchState {
  return actions.reduce(reducer, state);
}

function sse(state: WorkbenchState, event: PresentationEvent): WorkbenchState {
  return reducer(state, { type: 'sse/event', event, time: TIME });
}

function started(): WorkbenchState {
  return apply(initialState, {
    type: 'prompt/start',
    text: '帮我给未上市新品 D01 准备上市前背书',
    time: TIME,
    skill: 'ao-product-fabe',
  });
}

function toolCall(seq: number, tool = 'ao_draft_and_approve_e0'): ToolCallEvent {
  return {
    type: 'tool.call',
    seq,
    sessionId: 'S1',
    requestId: 'R1',
    callId: 'C1',
    server: 'ao-runtime-mcp',
    tool,
    args: { action: 'save_draft', product_id: 'PROD-SYN-26Q4-001' },
  };
}

function toolResult(seq: number, result: unknown, ok = true): ToolResultEvent {
  return {
    type: 'tool.result',
    seq,
    sessionId: 'S1',
    requestId: 'R1',
    callId: 'C1',
    ok,
    durationMs: 12,
    result,
    traceability: TRACE,
  };
}

function card(seq: number, cardType: CardRenderEvent['cardType'], payload: unknown): CardRenderEvent {
  return {
    type: 'card.render',
    seq,
    sessionId: 'S1',
    requestId: 'R1',
    cardType,
    payload,
    requiresHumanAction: true,
  };
}

function mutated(seq: number, recordId = 'CG-2612-00001'): RuntimeMutatedPresentationEvent {
  return {
    type: 'runtime.mutated',
    seq,
    table: 'ao_content_work_order',
    recordId,
    action: 'insert',
    summary: `签发工单 ${recordId}`,
    traceability: TRACE,
  };
}

describe('默认落点与双模状态保持', () => {
  it('默认智能助手模式，左右侧栏均收起', () => {
    expect(initialState.mode).toBe('agent');
    expect(initialState.sidebarCollapsed).toBe(true);
    expect(initialState.traceCollapsed).toBe(true);
    expect(initialState.connection).toBe('connecting');
  });

  it('切换传统模式再切回，不丢消息、轨迹与台账', () => {
    let state = started();
    state = sse(state, { type: 'text.delta', seq: 1, sessionId: 'S1', requestId: 'R1', text: '草稿已生成' });
    state = sse(state, toolCall(2));
    state = sse(state, toolResult(3, { ok: true, data: { approval_status: 'ai_draft' }, error: null, traceability: TRACE }));
    state = sse(state, mutated(4));
    state = apply(state, { type: 'mode/set', mode: 'classic' });
    expect(state.mode).toBe('classic');
    expect(state.messages).toHaveLength(2);
    expect(state.traces).toHaveLength(1);
    expect(state.ledger).toHaveLength(1);
    state = apply(state, { type: 'mode/set', mode: 'agent' });
    expect(state.mode).toBe('agent');
    expect(state.messages[1]?.text).toBe('草稿已生成');
    expect(state.ledger[0]?.recordId).toBe('CG-2612-00001');
  });

  it('侧栏与轨迹可独立展开/收起，移动端抽屉状态独立', () => {
    let state = apply(initialState, { type: 'sidebar/toggle' }, { type: 'trace/toggle' });
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.traceCollapsed).toBe(false);
    state = apply(state, { type: 'sidebar/overlay', open: true }, { type: 'trace/overlay', open: true });
    expect(state.sidebarOverlayOpen).toBe(true);
    expect(state.traceOverlayOpen).toBe(true);
    state = apply(state, { type: 'trace/tab', tab: 'mcps' });
    expect(state.traceTab).toBe('mcps');
  });
});

describe('对话流、工具轨迹与卡片', () => {
  it('prompt 写入用户消息并进入运行态；文本增量归属同一 requestId', () => {
    let state = started();
    expect(state.running).toBe(true);
    expect(state.activeSkill).toBe('ao-product-fabe');
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({ role: 'user', text: '帮我给未上市新品 D01 准备上市前背书' });
    state = sse(state, { type: 'text.delta', seq: 1, sessionId: 'S1', requestId: 'R1', text: '已' });
    state = sse(state, { type: 'text.delta', seq: 2, sessionId: 'S1', requestId: 'R1', text: '完成' });
    expect(state.messages).toHaveLength(2);
    expect(state.messages[1]).toMatchObject({ role: 'agent', text: '已完成', requestId: 'R1' });
    state = sse(state, { type: 'message.final', seq: 3, sessionId: 'S1', requestId: 'R1', text: '已完成（终文）' });
    expect(state.messages[1]?.text).toBe('已完成（终文）');
    expect(state.messages[1]?.settled).toBe(true);
    state = sse(state, { type: 'run.settled', seq: 4, sessionId: 'S1', requestId: 'R1', outcome: 'completed' });
    expect(state.running).toBe(false);
  });

  it('tool.call/tool.result 写同一轨迹，并提取 Fail-Closed 原始错误码与恢复动作', () => {
    let state = started();
    state = sse(state, toolCall(1));
    expect(state.traces[0]).toMatchObject({
      callId: 'C1',
      tool: 'ao_draft_and_approve_e0',
      server: 'ao-runtime-mcp',
    });
    state = sse(
      state,
      toolResult(
        2,
        {
          ok: false,
          data: { quadrant: 'Q4', min_reason_chars: 10 },
          error: { code: 'Q4_INTERCEPT_REQUIRED', message: '需理由' },
          traceability: TRACE,
        },
        false,
      ),
    );
    expect(state.traces[0]).toMatchObject({
      ok: false,
      errorCode: 'Q4_INTERCEPT_REQUIRED',
      recoveryAction: RECOVERY_ACTIONS.Q4_INTERCEPT_REQUIRED,
      durationMs: 12,
    });
    expect(state.provenance).toEqual(TRACE);
  });

  it('card.render 挂到对应助手消息；治理复盘工具结果生成前端治理卡', () => {
    let state = started();
    state = sse(state, card(1, 'E0ApprovalCard', { data: { approval_id: 'E0-SYN-0001' }, input: {} }));
    const message = state.messages.find((entry) => entry.role === 'agent') as ChatMessage;
    expect(message.cards).toHaveLength(1);
    expect(message.cards[0]).toMatchObject({ cardType: 'E0ApprovalCard', status: 'pending' });

    state = apply(
      state,
      { type: 'prompt/start', text: '口碑复盘', time: TIME, skill: 'ao-reputation-governance' },
      { type: 'sse/event', event: toolCall(2, 'ao_review_e1_and_export_proposal'), time: TIME },
      {
        type: 'sse/event',
        event: toolResult(3, {
          ok: true,
          data: {
            product_id: 'PROD-SYN-26Q4-203',
            clustering_unlocked: true,
            new_positive_terms: ['合成·抱娃不勾丝'],
            anomaly_tag: 'high_score_low_sale',
            evolution_id: null,
          },
          error: null,
          traceability: TRACE,
        }),
        time: TIME,
      },
    );
    const governance = state.messages
      .flatMap((entry) => entry.cards)
      .find((entry) => entry.cardType === 'GovernanceProposalCard');
    expect(governance?.payload).toMatchObject({ clustering_unlocked: true });
  });

  it('卡片动作成功只更新对应卡片，不重复写入 runtime 台账', () => {
    let state = sse(started(), card(1, 'E0ApprovalCard', { data: { approval_id: 'E0-SYN-0001' }, input: {} }));
    const key = state.messages[1]?.cards[0]?.key;
    expect(key).toBeDefined();
    state = apply(state, {
      type: 'action/succeeded',
      result: {
        ok: true,
        kind: 'e0.approve',
        summary: '已批准并签发',
        status: 'approved',
        ...(key === undefined ? {} : { cardKey: key }),
      },
    });
    expect(state.messages[1]?.cards[0]?.status).toBe('approved');
    expect(state.ledger).toHaveLength(0);
    state = sse(state, mutated(2));
    expect(state.ledger).toHaveLength(1);
    state = sse(state, mutated(2));
    expect(state.ledger).toHaveLength(1);
  });
});

describe('运行台账、清空与错误', () => {
  it('runtime.mutated 写入共享台账并按 seq 去重，保留完整 7 项溯源', () => {
    let state = sse(started(), mutated(1));
    state = sse(state, mutated(1));
    expect(state.ledger).toHaveLength(1);
    expect(state.ledger[0]).toMatchObject({
      table: 'ao_content_work_order',
      recordId: 'CG-2612-00001',
      action: 'insert',
    });
    expect(Object.keys(state.ledger[0]?.traceability ?? {})).toHaveLength(7);
  });

  it('清空只清会话与轨迹，保留运行台账与已推进 seq', () => {
    let state = sse(started(), { type: 'text.delta', seq: 1, sessionId: 'S1', requestId: 'R1', text: 'hi' });
    state = sse(state, mutated(2));
    state = apply(state, { type: 'chat/clear' });
    expect(state.messages).toHaveLength(0);
    expect(state.traces).toHaveLength(0);
    expect(state.ledger).toHaveLength(1);
    expect(state.lastSeq).toBe(2);
    expect(state.running).toBe(false);
  });

  it('重复 seq 或旧 seq 事件被忽略（断线回放不重复渲染）', () => {
    let state = sse(started(), { type: 'text.delta', seq: 5, sessionId: 'S1', requestId: 'R1', text: 'A' });
    state = sse(state, { type: 'text.delta', seq: 4, sessionId: 'S1', requestId: 'R1', text: 'B' });
    state = sse(state, { type: 'text.delta', seq: 5, sessionId: 'S1', requestId: 'R1', text: 'C' });
    expect(state.messages[1]?.text).toBe('A');
    expect(state.lastSeq).toBe(5);
  });

  it('断线状态与行动失败写可见错误，不伪造成功', () => {
    let state = apply(initialState, { type: 'connection', status: 'closed' });
    expect(state.connection).toBe('closed');
    state = apply(
      state,
      { type: 'action/failed', request: { kind: 'q4.release', cardKey: 'K' }, message: '理由不足 10 字' },
    );
    expect(state.lastError).toBe('理由不足 10 字');
    expect(state.actionStatus['K:q4.release']).toBe('failed');
  });
});