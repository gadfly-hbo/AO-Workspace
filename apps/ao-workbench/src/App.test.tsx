// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import type {
  ActionResult,
  ActionRequest,
  CardRenderEvent,
  ConnectionStatus,
  PresentationEvent,
  SessionInfo,
  WorkbenchTransport,
} from '@/types';

class FakeTransport implements WorkbenchTransport {
  prompts: string[] = [];
  actions: ActionRequest[] = [];
  reconnects = 0;
  clears = 0;
  private eventHandler: ((event: PresentationEvent) => void) | null = null;
  private statusHandler: ((status: ConnectionStatus) => void) | null = null;

  subscribe(onEvent: (event: PresentationEvent) => void, onStatus: (status: ConnectionStatus) => void): () => void {
    this.eventHandler = onEvent;
    this.statusHandler = onStatus;
    onStatus('open');
    return () => {
      this.eventHandler = null;
      this.statusHandler = null;
    };
  }

  reconnect(): void {
    this.reconnects += 1;
    this.statusHandler?.('open');
  }

  async sendPrompt(text: string): Promise<{ requestId?: string }> {
    this.prompts.push(text);
    return { requestId: 'R1' };
  }

  async runAction(request: ActionRequest): Promise<ActionResult> {
    this.actions.push(request);
    return {
      ok: true,
      kind: request.kind,
      summary: `已完成 ${request.kind}`,
      ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
      status:
        request.kind === 'e0.approve'
          ? 'approved'
          : request.kind === 'q4.release'
            ? 'released'
            : request.kind === 'governance.adopt'
              ? 'adopted'
              : 'pending',
    };
  }

  async getStatus(): Promise<SessionInfo> {
    return {
      skills: ['ao-copilot', 'ao-audience-pls', 'ao-product-fabe', 'ao-merchandise-plan', 'ao-content-workorder', 'ao-reputation-governance'],
      tools: Array.from({ length: 15 }, (_, index) => `tool-${String(index)}`),
      sessionId: 'S1',
      model: 'ao-synthetic-1',
    };
  }

  async clear(): Promise<void> {
    this.clears += 1;
  }

  emit(event: PresentationEvent): void {
    this.eventHandler?.(event);
  }

  close(status: ConnectionStatus): void {
    this.statusHandler?.(status);
  }
}

let seq = 0;
let transport: FakeTransport;

function renderApp(): void {
  render(<App transport={transport} />);
}

function emit(event: PresentationEvent): void {
  act(() => transport.emit(event));
}

function textDelta(text: string): PresentationEvent {
  seq += 1;
  return { type: 'text.delta', seq, sessionId: 'S1', requestId: 'R1', text };
}

function cardEvent(cardType: CardRenderEvent['cardType'], payload: unknown): PresentationEvent {
  seq += 1;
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

function runtimeMutated(recordId = 'CG-2612-00001'): PresentationEvent {
  seq += 1;
  return {
    type: 'runtime.mutated',
    seq,
    table: 'ao_content_work_order',
    recordId,
    action: 'insert',
    summary: `签发工单 ${recordId}`,
    traceability: {
      dda_contract_version: '1.0.0',
      dda_snapshot_id: 'SNAP-SYN-20261207-01',
      doa_contract_version: '1.0.0',
      ao_rule_version: 'ao-rules-v2.0.0',
      external_model_version: 'N/A',
      ao_code_version: '0.1.0',
      executed_at: '2026-12-11T02:00:00.000Z',
    },
  };
}

beforeEach(() => {
  seq = 0;
  transport = new FakeTransport();
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
});

afterEach(() => {
  cleanup();
});

describe('默认智能助手与双模切换', () => {
  it('欢迎引导、6 个快捷入口、默认双侧栏收起', async () => {
    renderApp();
    expect(screen.getByText('今天想处理哪项运营工作？')).toBeTruthy();
    for (const label of ['看客群画像', '新品背书', '选品拦截', '波段排品', '跨店调拨', '口碑复盘']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.getByRole('tab', { name: '智能助手' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: '展开侧栏' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: /轨迹/ }).getAttribute('aria-expanded')).toBe('false');
    expect(transport.prompts).toEqual([]);
    await waitFor(() => expect(screen.getByRole('button', { name: '展开侧栏' })).toBeTruthy());
  });

  it('点击快捷入口发送冻结提示词；双模切换后消息与台账保持', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    expect(transport.prompts[0]).toContain('上市前背书');
    emit(textDelta('已生成草案。'));
    emit({ type: 'message.final', seq: ++seq, sessionId: 'S1', requestId: 'R1', text: '已生成草案。' });
    emit(runtimeMutated());
    await waitFor(() => expect(screen.getByText('已生成草案。')).toBeTruthy());

    await user.click(screen.getByRole('tab', { name: '传统模式' }));
    expect(screen.getAllByText(/详细页后续 Issue 交付/).length).toBeGreaterThan(0);
    expect(screen.getByText('签发工单 CG-2612-00001')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '返回智能助手' }));
    expect(screen.getByText('已生成草案。')).toBeTruthy();
  });

  it('Enter 发送、Shift+Enter 换行、清空仅清会话', async () => {
    const user = userEvent.setup();
    renderApp();
    const input = screen.getByLabelText(/向 AO 运营助手下达指令/);
    await user.type(input, '第一行{Shift>}{Enter}{/Shift}第二行');
    expect((input as HTMLTextAreaElement).value).toContain('\n');
    await user.keyboard('{Enter}');
    expect(transport.prompts[0]).toContain('第一行');
    emit(textDelta('处理中'));
    await user.click(screen.getByRole('button', { name: '清空' }));
    await waitFor(() => expect(screen.getByText('今天想处理哪项运营工作？')).toBeTruthy());
    expect(transport.clears).toBe(1);
  });
});

describe('5 类卡片与 4 类人工审批', () => {
  it('E0 卡片展示草案、合成审批人，批准调用真实动作', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    emit(
      cardEvent('E0ApprovalCard', {
        data: {
          approval_id: 'E0-SYN-0001',
          product_id: 'PROD-SYN-26Q4-001',
          approval_status: 'ai_draft',
          badge_stage: 'V1_E0_ONLY',
          fabrication_check_passed: true,
        },
        input: {
          action: 'save_draft',
          product_id: 'PROD-SYN-26Q4-001',
          draft_payload: {
            physical_inference: '合成·依据客观属性推断版型',
            continuation_proof: '合成·延续款评价可自证',
            live_demo_checklist: ['称重', '泼水', '叠穿'],
          },
        },
      }),
    );
    expect(screen.getByText('上市前背书待审批')).toBeTruthy();
    expect(screen.getByText(/SYN-WORKBENCH-REVIEWER-01/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '批准' }));
    await waitFor(() => expect(transport.actions).toHaveLength(1));
    expect(transport.actions[0]).toMatchObject({
      kind: 'e0.approve',
      reviewerId: 'SYN-WORKBENCH-REVIEWER-01',
      approvalId: 'E0-SYN-0001',
    });
    await waitFor(() => expect(screen.getByText('背书已生效')).toBeTruthy());
  });

  it('Q4 不足 10 字禁用提交并显示原因，足字后放行并带合成操作人', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '选品拦截' }));
    emit(
      cardEvent('Q4InterceptCard', {
        error: { code: 'Q4_INTERCEPT_REQUIRED', message: '需理由' },
        input: { entity_id: 'SHOP-SYN-KM-01', product_id: 'PROD-SYN-26Q4-014' },
        minimum_reason_length: 10,
        data: { m_score: 46, a_score: 38, quadrant: 'Q4', pushed: false },
      }),
    );
    expect(screen.getByText(/款式吸引力 46/)).toBeTruthy();
    const release = screen.getByRole('button', { name: '放行' });
    expect((release as HTMLButtonElement).disabled).toBe(true);
    const input = screen.getByLabelText(/特批理由/);
    await user.type(input, '理由不足十字');
    expect(screen.getByText(/理由不足 10 字/)).toBeTruthy();
    expect((release as HTMLButtonElement).disabled).toBe(true);
    await user.clear(input);
    await user.type(input, '配合户外专场试陈列五件观察转化');
    expect((release as HTMLButtonElement).disabled).toBe(false);
    await user.click(release);
    await waitFor(() => expect(transport.actions).toHaveLength(1));
    expect(transport.actions[0]).toMatchObject({ kind: 'q4.release', operatorId: 'SYN-WORKBENCH-OPERATOR-01' });
    await waitFor(() => expect(screen.getByText('已特批放行')).toBeTruthy());
  });

  it('排品卡展示三颗红灯与补位动作', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '波段排品' }));
    emit(
      cardEvent('AssortmentHealthCard', {
        plan_id: 'PLAN-SYN-0001',
        selected_count: 24,
        target_slots_k: 25,
        quadrant_mix: { Q1: 0.5, Q2_icebreak: 0.2, Q2_scale: 0.2, Q3: 0.1, Q4: 0 },
        risk_lights: { q4_overflow: true, zero_review_overflow: false, size_shortage_detected: true },
        auto_replace_applied: false,
        kicked_and_replaced: [],
        selected_items: [],
      }),
    );
    expect(screen.getByText(/入选 24 \/ 25 坑/)).toBeTruthy();
    expect(screen.getByText('Q4 超标 是')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '补位' }));
    await waitFor(() => expect(transport.actions[0]?.kind).toBe('assortment.replace'));
  });

  it('工单卡展示短码、5 渠道与只读槽位，可切传统 M5', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    emit(
      cardEvent('WorkOrderCard', {
        work_order_code: 'CG-2612-00001',
        evidence_track: 'E0',
        fabe_slot_order: ['F', 'A', 'B', 'E0'],
        manifest: { channel_code: 'douyin_live', prompt_discount_floor: 0.7, selected_benefit_id: 'B-SYN-01' },
        script_blocks: [
          { slot: 'F', readonly: true, content: '面料' },
          { slot: 'A', readonly: true, content: '对比' },
          { slot: 'B', readonly: false, content: '利益' },
          { slot: 'E0', readonly: false, content: '背书' },
        ],
      }),
    );
    expect(screen.getByText('工单 CG-2612-00001')).toBeTruthy();
    expect(screen.getByText('抖音直播')).toBeTruthy();
    expect(screen.getByText('猫京详情')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '看工单' }));
    expect(screen.getByText(/M5 · 执行待办与脚本工单/)).toBeTruthy();
  });

  it('调拨样本不足只阻断；达标建议采纳写合成决策人', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '跨店调拨' }));
    emit(
      cardEvent('TransferAuditCard', {
        error: { code: 'INSUFFICIENT_UV_SAMPLE', message: '样本不足' },
        data: { product_id: 'PROD-SYN-26Q4-302', current_uv: 1420, required_uv: 2000 },
      }),
    );
    expect(screen.getByText('样本不足')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '采纳' })).toBeNull();
    emit(
      cardEvent('TransferAuditCard', {
        product_id: 'PROD-SYN-26Q4-303',
        buyer_uv: 2650,
        transfer_suggestions: [
          {
            ledger_id: 'TRF-SYN-0001',
            source_shop_id: 'SHOP-SYN-KM-01',
            source_match_score: 38,
            source_stock_qty: 12,
            target_shop_id: 'SHOP-SYN-GZ-04',
            target_match_score: 76,
            match_delta: 38,
            suggested_transfer_qty: 6,
            decision_status: 'pending',
          },
        ],
        deviation_eval: null,
      }),
    );
    const adopt = screen.getAllByRole('button', { name: '采纳' }).at(-1);
    expect(adopt).toBeTruthy();
    if (adopt !== undefined) await user.click(adopt);
    await waitFor(() => expect(transport.actions[0]?.kind).toBe('transfer.adopt'));
    expect(transport.actions[0]).toMatchObject({ ledgerId: 'TRF-SYN-0001', decidedBy: 'SYN-WORKBENCH-OPERATOR-01' });
  });

  it('治理复盘工具结果生成治理卡，采纳带 approved_by', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '口碑复盘' }));
    emit({
      type: 'tool.call',
      seq: ++seq,
      sessionId: 'S1',
      requestId: 'R1',
      callId: 'C6',
      server: 'ao-runtime-mcp',
      tool: 'ao_review_e1_and_export_proposal',
      args: { product_id: 'PROD-SYN-26Q4-203', action: 'inspect' },
    });
    emit({
      type: 'tool.result',
      seq: ++seq,
      sessionId: 'S1',
      requestId: 'R1',
      callId: 'C6',
      ok: true,
      durationMs: 9,
      result: {
        ok: true,
        data: {
          product_id: 'PROD-SYN-26Q4-203',
          clustering_unlocked: true,
          anomaly_tag: 'high_score_low_sale',
          new_positive_terms: ['合成·抱娃不勾丝'],
          evolution_id: null,
          governance_proposal_bundle: null,
        },
        error: null,
      },
    });
    expect(screen.getByText('合成·抱娃不勾丝')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '采纳' }));
    await waitFor(() => expect(transport.actions[0]?.kind).toBe('governance.adopt'));
    expect(transport.actions[0]?.approvedBy).toBe('SYN-WORKBENCH-GOV-01');
  });
});

describe('轨迹与台账抽屉', () => {
  it('台账抽屉展示 5 项溯源、7 项明细与 7 类错误码', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '看客群画像' }));
    emit(textDelta('已完成对比'));
    emit(runtimeMutated());
    await user.click(screen.getByRole('button', { name: /^台账/ }));
    const drawer = screen.getByRole('dialog', { name: '契约溯源与运行台账' });
    expect(within(drawer).getByText('5 项强制溯源')).toBeTruthy();
    expect(within(drawer).getByText('DDA 契约')).toBeTruthy();
    expect(within(drawer).getByText('签发工单 CG-2612-00001')).toBeTruthy();
    await user.click(within(drawer).getByText('展开 7 类 Fail-Closed 原始错误码'));
    expect(within(drawer).getByText('Q4_INTERCEPT_REQUIRED')).toBeTruthy();
  });

  it('断线显式提示并可重连', async () => {
    const user = userEvent.setup();
    renderApp();
    act(() => transport.close('closed'));
    expect(screen.getByText(/事件流已断开/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '重连' }));
    expect(transport.reconnects).toBe(1);
  });
});

describe('克制 UI 文案门禁', () => {
  it('渲染全量卡片后所有 button 可见文案 ≤6 字', async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    emit(
      cardEvent('E0ApprovalCard', {
        data: { product_id: 'P', approval_id: 'A', approval_status: 'ai_draft', fabrication_check_passed: true },
        input: { draft_payload: {} },
      }),
    );
    emit(
      cardEvent('WorkOrderCard', {
        work_order_code: 'CG-2612-00001',
        evidence_track: 'E0',
        fabe_slot_order: ['F'],
        manifest: { channel_code: 'douyin_live', prompt_discount_floor: 0.7 },
        script_blocks: [],
      }),
    );
    emit(
      cardEvent('AssortmentHealthCard', {
        plan_id: 'PLAN',
        selected_count: 1,
        target_slots_k: 1,
        quadrant_mix: { Q1: 1, Q2_icebreak: 0, Q2_scale: 0, Q3: 0, Q4: 0 },
        risk_lights: { q4_overflow: false, zero_review_overflow: false, size_shortage_detected: false },
        auto_replace_applied: false,
        kicked_and_replaced: [],
      }),
    );
    for (const button of screen.getAllByRole('button')) {
      const label = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
      expect([...label].length, `按钮「${label}」超过 6 字`).toBeLessThanOrEqual(6);
    }
  });
});