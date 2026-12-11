/**
 * 切片 1 验收：单一 reducer/store 管理 appMode、sidebarCollapsed、traceOpen、
 * messages、traces、ledger，并为后续卡片动作提供统一入口（spec §4、W07）。
 */
import { describe, expect, it } from 'vitest';
import { initialState, reducer } from './reducer';
import type {
  ChatMessage,
  PresentationEvent,
  RuntimeMutatedPresentationEvent,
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

let seq = 0;

function runtimeMutated(recordId = 'CG-2612-00001'): RuntimeMutatedPresentationEvent {
  seq += 1;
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

function toolCall(callId = 'C1'): PresentationEvent {
  seq += 1;
  return {
    type: 'tool.call',
    seq,
    sessionId: 'S1',
    requestId: 'R1',
    callId,
    server: 'ao-runtime-mcp',
    tool: 'ao_draft_and_approve_e0',
    args: { sku_id: 'D01' },
  };
}

function seeded(): WorkbenchState {
  seq = 0;
  return [runtimeMutated(), toolCall()].reduce(
    (state, event) => reducer(state, { type: 'sse/event', event, time: TIME }),
    reducer(initialState, {
      type: 'prompt/start',
      text: '帮我给未上市新品 D01 准备上市前背书',
      time: TIME,
      skill: 'ao-product-fabe',
    }),
  );
}

function shared(state: WorkbenchState): {
  readonly messages: readonly ChatMessage[];
  readonly traces: WorkbenchState['traces'];
  readonly ledger: WorkbenchState['ledger'];
} {
  return { messages: state.messages, traces: state.traces, ledger: state.ledger };
}

describe('切片 1 · 单一 reducer/store', () => {
  it('初始化：默认智能助手、双侧栏收起、轨迹与台账抽屉关闭、共享集合为空', () => {
    expect(initialState.mode).toBe('agent');
    expect(initialState.sidebarCollapsed).toBe(true);
    expect(initialState.traceCollapsed).toBe(true);
    expect(initialState.ledgerOpen).toBe(false);
    expect(initialState.traceTab).toBe('traces');
    expect(initialState.messages).toEqual([]);
    expect(initialState.traces).toEqual([]);
    expect(initialState.ledger).toEqual([]);
  });

  it('双模切换只改模式，消息、轨迹与台账全部保留', () => {
    const state = seeded();
    const agentSnapshot = shared(state);
    const classic = reducer(state, { type: 'mode/set', mode: 'classic' });
    expect(classic.mode).toBe('classic');
    expect(shared(classic)).toEqual(agentSnapshot);
    const back = reducer(classic, { type: 'mode/set', mode: 'agent' });
    expect(shared(back)).toEqual(agentSnapshot);
  });

  it('侧栏、轨迹与台账抽屉各自独立开合', () => {
    let state = reducer(initialState, { type: 'sidebar/toggle' });
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.traceCollapsed).toBe(true);

    state = reducer(state, { type: 'trace/toggle' });
    expect(state.traceCollapsed).toBe(false);
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.ledgerOpen).toBe(false);

    state = reducer(state, { type: 'ledger/open' });
    expect(state.ledgerOpen).toBe(true);
    expect(state.traceCollapsed).toBe(false);
    state = reducer(state, { type: 'ledger/close' });
    expect(state.ledgerOpen).toBe(false);
  });

  it('轨迹面板在「轨迹 / MCP资产」之间切换，默认轨迹', () => {
    let state = reducer(initialState, { type: 'trace/tab', tab: 'mcps' });
    expect(state.traceTab).toBe('mcps');
    state = reducer(state, { type: 'trace/tab', tab: 'traces' });
    expect(state.traceTab).toBe('traces');
  });

  it('后续卡片动作走同一 store：动作开始/成功只更新目标卡片与动作状态', () => {
    let state = reducer(seeded(), {
      type: 'sse/event',
      event: {
        type: 'card.render',
        seq: (seq += 1),
        sessionId: 'S1',
        requestId: 'R1',
        cardType: 'E0ApprovalCard',
        payload: { data: { product_id: 'P1' } },
        requiresHumanAction: true,
      },
      time: TIME,
    });
    const card = state.messages.flatMap((message) => message.cards)[0];
    expect(card).toBeDefined();
    const cardKey = card?.key ?? '';

    state = reducer(state, {
      type: 'action/start',
      request: { kind: 'e0.approve', cardKey },
    });
    expect(state.actionStatus[`${cardKey}:e0.approve`]).toBe('running');

    state = reducer(state, {
      type: 'action/succeeded',
      result: { ok: true, kind: 'e0.approve', summary: '已批准', cardKey, status: 'approved' },
    });
    const updated = state.messages.flatMap((message) => message.cards)[0];
    expect(updated?.status).toBe('approved');
    expect(updated?.outcome).toBe('已批准');
    expect(state.ledger).toHaveLength(1);
  });
});