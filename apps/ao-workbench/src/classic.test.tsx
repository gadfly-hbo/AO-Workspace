// @vitest-environment jsdom
/**
 * 传统模式 M1–M7 与双模同步 DOM 验收（C01–C08）。
 * 断言来源：openspec/changes/ao-workbench-classic-m1-m7/spec.md §2，
 * 冻结 Demo docs/demo/ao-workbench-v2-dual-mode-demo.html（v2.3）。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import type {
  ActionResult,
  ActionRequest,
  ConnectionStatus,
  PresentationEvent,
  SessionInfo,
  WorkbenchTransport,
} from '@/types';

function locateSrcRoot(): string {
  let dir = process.cwd();
  for (let depth = 0; depth < 4; depth += 1) {
    const nested = resolve(dir, 'apps/ao-workbench/src');
    if (existsSync(join(nested, 'styles/tokens.css'))) return nested;
    const local = resolve(dir, 'src');
    if (existsSync(join(local, 'styles/tokens.css'))) return local;
    dir = dirname(dir);
  }
  throw new Error('无法定位 apps/ao-workbench/src');
}

const SRC = locateSrcRoot();
const FORBIDDEN_FIRST_SCREEN = /PLS|P3|S1|S2|MAP/;

class FakeTransport implements WorkbenchTransport {
  prompts: string[] = [];
  actions: ActionRequest[] = [];
  clears = 0;
  resultFactory: (request: ActionRequest) => Promise<ActionResult> | ActionResult = (request) => ({
    ok: true,
    kind: request.kind,
    summary: '已提交',
    ...(request.kind === 'classic.m2.draft' ? { data: { approvalId: 'APPR-SYN-TEST' } } : {}),
    ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
  });
  private eventHandler: ((event: PresentationEvent) => void) | null = null;
  private statusHandler: ((status: ConnectionStatus) => void) | null = null;

  subscribe(
    onEvent: (event: PresentationEvent) => void,
    onStatus: (status: ConnectionStatus) => void,
  ): () => void {
    this.eventHandler = onEvent;
    this.statusHandler = onStatus;
    onStatus('open');
    return () => {
      this.eventHandler = null;
      this.statusHandler = null;
    };
  }

  reconnect(): void {
    this.statusHandler?.('open');
  }

  async sendPrompt(text: string): Promise<{ requestId?: string }> {
    this.prompts.push(text);
    return { requestId: 'R1' };
  }

  async runAction(request: ActionRequest): Promise<ActionResult> {
    this.actions.push(request);
    return this.resultFactory(request);
  }

  async getStatus(): Promise<SessionInfo> {
    return { skills: ['ao-copilot'], tools: [], sessionId: 'S1', model: 'ao-synthetic-1' };
  }

  async clear(): Promise<void> {
    this.clears += 1;
  }

  emit(event: PresentationEvent): void {
    this.eventHandler?.(event);
  }
}

let seq = 0;
let transport: FakeTransport;

function stubViewport(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: width < 1280 && /max-width/.test(query),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

function emit(event: PresentationEvent): void {
  act(() => transport.emit(event));
}

function toolResult(
  _tool: string,
  _args: unknown,
  data: unknown,
  ok = true,
  callId = `C-${String((seq += 1))}`,
): PresentationEvent {
  seq += 1;
  return {
    type: 'tool.result',
    seq,
    sessionId: 'S1',
    requestId: 'R1',
    callId,
    ok,
    result: { ok, data, error: null },
  } as PresentationEvent;
}

async function openClassic(module: 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7'): Promise<HTMLElement> {
  const user = userEvent.setup();
  render(<App transport={transport} />);
  await user.click(screen.getByRole('tab', { name: '传统模式' }));
  const nav = screen.getByRole('navigation', { name: 'AO 七大业务模块' });
  await user.click(within(nav).getByRole('button', { name: new RegExp(`M${module.slice(1)}`) }));
  return screen.getByTestId(`classic-${module}`);
}

function visibleText(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  for (const details of Array.from(clone.querySelectorAll('details'))) details.remove();
  return (clone.textContent ?? '').replace(/\s+/g, ' ');
}

beforeEach(() => {
  seq = 0;
  transport = new FakeTransport();
  stubViewport(1440);
});

afterEach(() => {
  cleanup();
});

describe('C01 · M1 客群画像首屏', () => {
  it('白话速写、3 指标、3 栏标签与中文五维雷达；首屏零旧术语', async () => {
    const page = await openClassic('m1');
    expect(within(page).getByRole('heading', { name: '客群画像' })).toBeTruthy();
    expect(within(page).getByText('森马昆明南屏街一店')).toBeTruthy();
    expect(within(page).getByText('全店客群速写')).toBeTruthy();
    expect(visibleText(page)).not.toMatch(FORBIDDEN_FIRST_SCREEN);
    expect(within(page).getAllByTestId('m1-metric-card')).toHaveLength(3);
    for (const label of ['消费力', '优惠敏感度', '下单犹豫度']) {
      expect(within(page).getByText(label)).toBeTruthy();
    }
    for (const label of ['人群特征', '风格偏好', '购买习惯']) {
      expect(within(page).getByText(label)).toBeTruthy();
    }
    const radar = within(page).getByTestId('m1-radar');
    for (const axis of ['消费力', '重颜值', '爱尝鲜', '爱领券', '易犹豫']) {
      expect(within(radar).getByText(axis)).toBeTruthy();
    }
    expect(page.querySelectorAll('.radar-series')).toHaveLength(3);

    const user = userEvent.setup();
    await user.click(within(page).getByRole('tab', { name: '新品尝鲜客' }));
    expect(within(page).getByText('新品尝鲜客速写')).toBeTruthy();
    await user.click(within(page).getByRole('tab', { name: '全店客群' }));
    expect(visibleText(page)).not.toMatch(FORBIDDEN_FIRST_SCREEN);
  });

  it('数据异常实体顶部红字阻断并禁用去选品；单平台实体显式降级', async () => {
    const page = await openClassic('m1');
    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: /森马抖音轻户外测试号/ }));
    const alert = within(page).getByTestId('m1-unsupported-alert');
    expect(alert.textContent).toContain('暂不支持直接选品');
    expect((within(page).getByRole('button', { name: '去选品' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(page).getByText('暂不可用')).toBeTruthy();

    await user.click(within(page).getByRole('button', { name: /森马华东奥莱特卖店/ }));
    expect(within(page).getByText(/仅有京东单平台样本/)).toBeTruthy();
    expect(within(page).getAllByTestId('m1-metric-card').some((card) => card.textContent?.includes('—'))).toBe(true);

    const checked = within(page).getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked);
    for (const box of checked) await user.click(box);
    const remaining = within(page).getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked);
    expect(remaining.length).toBeGreaterThanOrEqual(1);
  });
});

describe('C02 · M2 商品卖点与背书', () => {
  it('D01 草案展示与 AI起草 / 批准 / 驳回均经经典动作', async () => {
    const page = await openClassic('m2');
    expect(within(page).getByRole('heading', { name: '商品卖点与背书' })).toBeTruthy();
    expect(within(page).getByText('审批状态：')).toBeTruthy();
    expect(within(page).getByText('待审批')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: 'AI起草' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m2.draft'));
    expect(transport.actions.at(-1)?.draftPayload?.live_demo_checklist.length).toBeGreaterThan(0);
    await user.click(within(page).getByRole('button', { name: '批准' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m2.approve'));
    expect(transport.actions.at(-1)?.reviewerId).toMatch(/^SYN-/);
    await user.click(within(page).getByRole('button', { name: '驳回' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m2.reject'));
  });

  it('无草案（审批号为空）时「驳回」禁用，AI起草回执后才可驳回', async () => {
    const page = await openClassic('m2');
    expect(within(page).getByText('待审批')).toBeTruthy();
    expect((within(page).getByRole('button', { name: '驳回' }) as HTMLButtonElement).disabled).toBe(true);

    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: 'AI起草' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m2.draft'));
    await waitFor(() =>
      expect((within(page).getByRole('button', { name: '驳回' }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('智能助手 E0 批准后切传统立即生效；未映射 Host 对象的款式显式禁用', async () => {
    const page = await openClassic('m2');
    expect(within(page).getByText('待审批')).toBeTruthy();
    emit(
      toolResult('ao_draft_and_approve_e0', { product_id: 'PROD-SYN-26Q4-001' }, {
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'approved',
        approval_id: 'APPR-SYN-0001',
      }),
    );
    await waitFor(() => expect(within(page).getByText('已生效')).toBeTruthy());

    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: /SM26Q4-D08/ }));
    expect(within(page).getByText(/未接入系统审批对象/)).toBeTruthy();
    expect((within(page).getByRole('button', { name: '批准' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('传统批准同步智能助手已有 E0 卡片状态', async () => {
    const user = userEvent.setup();
    render(<App transport={transport} />);
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    seq += 1;
    emit({
      type: 'card.render',
      seq,
      sessionId: 'S1',
      requestId: 'R1',
      cardType: 'E0ApprovalCard',
      requiresHumanAction: true,
      payload: {
        data: {
          product_id: 'PROD-SYN-26Q4-001',
          approval_id: 'APPR-SYN-0009',
          approval_status: 'ai_draft',
          fabrication_check_passed: true,
        },
        input: { draft_payload: { physical_inference: 'a', continuation_proof: 'b', live_demo_checklist: ['c'] } },
      },
    });
    expect(screen.getByText('上市前背书待审批')).toBeTruthy();
    transport.resultFactory = (request) => ({
      ok: true,
      kind: request.kind,
      objectId: 'PROD-SYN-26Q4-001',
      status: 'approved',
      summary: '已批准',
      data: { approvalId: 'APPR-SYN-0009' },
      ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
    });
    await user.click(screen.getByRole('tab', { name: '传统模式' }));
    const nav = screen.getByRole('navigation', { name: 'AO 七大业务模块' });
    await user.click(within(nav).getByRole('button', { name: /M2/ }));
    await user.click(within(screen.getByTestId('classic-m2')).getByRole('button', { name: '批准' }));
    await waitFor(() => expect(screen.getByText('背书已生效')).toBeTruthy());
  });
});

describe('C03 · M3 货品匹配评估', () => {
  it('四象限展示 D08 不建议推，Q4 特批理由 ≥10 字才可放行并留痕', async () => {
    const page = await openClassic('m3');
    expect(within(page).getByRole('heading', { name: '货品匹配评估' })).toBeTruthy();
    expect(within(page).getByText('不建议推', { selector: '.ao-badge' })).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: '特批放行' }));
    const dialog = within(page).getByTestId('m3-dialog');
    expect(document.activeElement).toBe(within(dialog).getByRole('textbox'));
    await user.keyboard('{Escape}');
    expect(within(page).queryByTestId('m3-dialog')).toBeNull();

    await user.click(within(page).getByRole('button', { name: '特批放行' }));
    const reopened = within(page).getByTestId('m3-dialog');
    const confirm = within(reopened).getByRole('button', { name: '确认放行' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    const reason = within(reopened).getByRole('textbox');
    await user.type(reason, '太短');
    expect(within(reopened).getByText(/理由不足 10 字/)).toBeTruthy();
    await user.clear(reason);
    await user.type(reason, '配合户外专场试陈列五件观察转化');
    expect(confirm.disabled).toBe(false);
    await user.click(confirm);
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m3.release'));
    expect(transport.actions.at(-1)?.reason).toBe('配合户外专场试陈列五件观察转化');
    expect(transport.actions.at(-1)?.operatorId).toMatch(/^SYN-/);

    emit(
      toolResult('ao_eval_map_and_push', { product_id: 'PROD-SYN-26Q4-014', entity_id: 'SHOP-SYN-KM-01', q4_override_reason: 'x' }, {
        product_id: 'PROD-SYN-26Q4-014',
        pushed: true,
        override_audit_id: 'OVR-SYN-0001',
        m_score: 46,
        a_score: 38,
      }),
    );
    await user.click(within(page).getByText(/不建议推款特批留痕/));
    expect(within(page).getByText('OVR-SYN-0001')).toBeTruthy();
  });

  it('以货找人屏蔽数据异常账号', async () => {
    const page = await openClassic('m3');
    const user = userEvent.setup();
    await user.click(within(page).getByRole('tab', { name: '以货找人' }));
    expect(within(page).getByText(/已自动屏蔽数据异常账号/)).toBeTruthy();
    expect(within(page).queryByText(/森马抖音轻户外测试号/, { selector: 'option' })).toBeNull();
  });
});

describe('C04 · M4 上新试推方案', () => {
  it('配比、风险灯与踢出补位重算', async () => {
    const page = await openClassic('m4');
    expect(within(page).getByRole('heading', { name: '上新试推方案' })).toBeTruthy();
    expect(within(page).getByTestId('m4-selected-count').textContent).toContain('5 / 5');
    expect(within(page).getByText(/SM26Q4-D05\(42%\)/)).toBeTruthy();
    expect(within(page).getByTestId('m4-risk-q4').textContent).toContain('超限 1 款');
    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: '踢出补位' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m4.replace'));
    await waitFor(() => {
      const plan = within(page).getByTestId('m4-plan-table');
      expect(plan.textContent).not.toContain('SM26Q4-D08');
      expect(plan.textContent).not.toContain('SM26Q4-D05');
      expect(under(plan).getAllByRole('row')).toHaveLength(6);
    });
    expect(within(page).getByTestId('m4-risk-q4').textContent).toContain('通过');
  });
});

function under(root: HTMLElement) {
  return within(root);
}

describe('C05 · M5 执行待办与工单', () => {
  it('E0 前置、折扣红线与签发脚本工单', async () => {
    const page = await openClassic('m5');
    expect(within(page).getByRole('heading', { name: '执行待办与工单' })).toBeTruthy();
    expect(within(page).getByTestId('m5-e0-alert').textContent).toContain('上市前背书未审批');
    const issue = within(page).getByRole('button', { name: '签发工单' }) as HTMLButtonElement;
    expect(issue.disabled).toBe(true);

    const user = userEvent.setup();
    const discount = within(page).getByLabelText(/执行折扣/);
    await user.clear(discount);
    await user.type(discount, '6.5');
    expect(within(page).getByTestId('m5-discount-error').textContent).toContain('7.0 折底价红线');
    expect((within(page).getByRole('button', { name: '签发工单' }) as HTMLButtonElement).disabled).toBe(true);
    await user.clear(discount);
    await user.type(discount, '7.5');

    await user.click(within(page).getByRole('button', { name: '去审批' }));
    expect(within(screen.getByTestId('classic-m2')).getByRole('heading', { name: '商品卖点与背书' })).toBeTruthy();

    const nav = screen.getByRole('navigation', { name: 'AO 七大业务模块' });
    await user.click(within(nav).getByRole('button', { name: /M5/ }));
    const m5 = screen.getByTestId('classic-m5');
    emit(
      toolResult('ao_draft_and_approve_e0', { product_id: 'PROD-SYN-26Q4-001' }, {
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'approved',
      }),
    );
    await waitFor(() => expect((within(m5).getByRole('button', { name: '签发工单' }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(within(m5).getByRole('button', { name: '签发工单' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m5.issue'));
    expect(transport.actions.at(-1)).toMatchObject({
      skuId: 'SM26Q4-D01',
      channel: 'douyin_live',
      discount: 7.5,
      benefitId: 'DKA-B-SYN-2026-0014',
    });
    expect(transport.actions.at(-1)?.operatorId).toMatch(/^SYN-/);

    emit(
      toolResult('ao_issue_content_workorder', { product_id: 'PROD-SYN-26Q4-001', channel_code: 'douyin_live' }, {
        work_order_code: 'CG-2612-00001',
        evidence_track: 'E0',
        manifest: { channel_code: 'douyin_live', prompt_discount_floor: 0.7 },
      }),
    );
    await user.click(within(m5).getByText(/已签发脚本工单/));
    expect(within(m5).getByText('CG-2612-00001')).toBeTruthy();
  });

  it('经典路径签发的工单台账折扣列显示「X 折」，与工具轨迹同口径', async () => {
    transport.resultFactory = (request) => ({
      ok: true,
      kind: request.kind,
      summary: '已签发脚本工单 CG-2612-90001',
      ...(request.kind === 'classic.m5.issue'
        ? {
            data: {
              workOrderCode: 'CG-2612-90001',
              productId: 'PROD-SYN-26Q4-001',
              crowd: '备婚孕产·中腰',
              benefitId: 'DKA-B-SYN-2026-0014',
              channel: 'douyin_live',
              discount: 7.5,
            },
          }
        : {}),
      ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
    });
    const page = await openClassic('m5');
    const user = userEvent.setup();
    emit(
      toolResult('ao_draft_and_approve_e0', { product_id: 'PROD-SYN-26Q4-001' }, {
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'approved',
      }),
    );
    await waitFor(() => expect((within(page).getByRole('button', { name: '签发工单' }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(within(page).getByRole('button', { name: '签发工单' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m5.issue'));

    await user.click(within(page).getByText(/已签发脚本工单/));
    const ledger = within(page).getByRole('table');
    expect(ledger.textContent).toContain('CG-2612-90001');
    expect(ledger.textContent).toContain('7.5 折');
    expect(ledger.textContent).not.toContain('—');
  });
});

describe('C06 · M6 上线效果复盘', () => {
  it('聚类门槛、好评词采纳与提案导出', async () => {
    const page = await openClassic('m6');
    expect(within(page).getByRole('heading', { name: '上线效果复盘' })).toBeTruthy();
    expect(within(page).getByTestId('m6-gate').textContent).toContain('已解锁');
    const user = userEvent.setup();
    const adopt = within(page).getAllByRole('button', { name: '采纳' })[0] as HTMLButtonElement;
    await user.click(adopt);
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m6.adopt'));
    expect(transport.actions.at(-1)?.word).toBe('抱娃不勾丝');
    expect(transport.actions.at(-1)?.approvedBy).toMatch(/^SYN-/);

    emit(
      toolResult('ao_review_e1_and_export_proposal', { product_id: 'PROD-SYN-26Q4-203', action: 'adopt_v2_b' }, {
        product_id: 'PROD-SYN-26Q4-203',
        evolution_id: 'EVOL-SYN-0001',
        adopted_v2_benefit: [{ term: '合成·抱娃不勾丝' }],
      }),
    );
    await waitFor(() => expect(within(page).getByText('已采纳')).toBeTruthy());

    await user.click(within(page).getByRole('button', { name: '导出提案' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m6.export'));

    const select = within(page).getByLabelText(/选择在售复盘商品/) as HTMLSelectElement;
    await user.selectOptions(select, 'SM26Q4-J03');
    expect(within(page).getByTestId('m6-gate').textContent).toContain('暂锁定');
    expect(within(page).getByText(/评价不足 20 条/)).toBeTruthy();
    expect(within(page).getByText('低分高销 · 连带刚需')).toBeTruthy();
    expect(within(page).getByText('高分低销 · 9.1折偏贵')).toBeTruthy();
  });
});

describe('C07 · M7 匹配准确度校准', () => {
  it('路径 A 外部模型未接入时展示合成样例与限制；路径 B 采纳后同步置灰', async () => {
    transport.resultFactory = (request) => {
      if (request.kind === 'classic.m7.predict') {
        return {
          ok: false,
          kind: request.kind,
          summary: '外部预测模型未接入',
          error: '合成上游候选池无此商品（该错误码为内核模块错误，不在规格 §2.6 的 7 类 Fail-Closed 码内；参见 Issue #16）',
          errorCode: 'M7_EXTERNAL_MODEL_UNAVAILABLE',
          ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
        };
      }
      return {
        ok: true,
        kind: request.kind,
        summary: '已提交',
        ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
      };
    };
    let page = await openClassic('m7');
    expect(within(page).getByRole('heading', { name: '匹配准确度校准' })).toBeTruthy();
    const user = userEvent.setup();
    await user.click(within(page).getByTestId('m7-tab-pathA').querySelector('button') as HTMLElement);
    await user.click(within(page).getByRole('button', { name: '推理' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m7.predict'));
    await waitFor(() => expect(within(page).getByTestId('m7-predict-note').textContent).toContain('外部预测模型未接入'));
    expect(page.textContent).not.toMatch(/Issue #16|规格 §2\.6|Fail-Closed/);
    await user.click(screen.getByRole('tab', { name: '智能助手' }));
    expect(document.body.textContent).not.toMatch(/Issue #16|规格 §2\.6|Fail-Closed|Failed to fetch/);
    await user.click(screen.getByRole('tab', { name: '传统模式' }));
    await user.click(within(screen.getByRole('navigation', { name: 'AO 七大业务模块' })).getByRole('button', { name: /M7/ }));
    page = screen.getByTestId('classic-m7');
    expect(within(page).getByTestId('m7-alloc-table').textContent).toContain('森马抖音官方旗舰直播间');

    await user.click(within(page).getByTestId('m7-tab-pathB').querySelector('button') as HTMLElement);
    expect(within(page).getByTestId('m7-plan').textContent).toContain('森马华东奥莱特卖店');
    await user.click(within(page).getByRole('button', { name: '采纳' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m7.transferAdopt'));
    expect(transport.actions.at(-1)?.decidedBy).toMatch(/^SYN-/);
    emit(
      toolResult('ao_audit_channel_transfer_and_eval', { product_id: 'PROD-SYN-26Q4-303', action: 'adopt' }, {
        product_id: 'PROD-SYN-26Q4-303',
        ledger_id: 'LEDGER-SYN-0001',
        decision_status: 'adopted',
      }),
    );
    await waitFor(() => expect(within(page).getByText(/已采纳 · LEDGER-SYN-0001/)).toBeTruthy());
    expect((within(page).getByRole('button', { name: '已处理' }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(within(page).getByTestId('m7-tab-dual').querySelector('button') as HTMLElement);
    expect(within(page).getByText('评分偏差率 7.15 pp')).toBeTruthy();
    expect(within(page).getByText('推荐重合度 33.3% (1/3)')).toBeTruthy();
    expect(within(page).getByText('孕产育儿客群占比')).toBeTruthy();
  });
});

describe('C08 · 防重复提交与克制 UI 文案', () => {
  it('同一经典动作处理中再次点击不产生第二次提交', async () => {
    let release: ((result: ActionResult) => void) | null = null;
    transport.resultFactory = (request) => {
      if (request.kind !== 'classic.m2.approve') {
        return {
          ok: true,
          kind: request.kind,
          summary: '已提交',
          ...(request.kind === 'classic.m2.draft' ? { data: { approvalId: 'APPR-SYN-TEST' } } : {}),
          ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
        };
      }
      return new Promise<ActionResult>((resolve) => {
        release = resolve;
      }).then((result) => ({ ...result, kind: request.kind, ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }) }));
    };
    const page = await openClassic('m2');
    const user = userEvent.setup();
    await user.click(within(page).getByRole('button', { name: 'AI起草' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m2.draft'));
    const approve = within(page).getByRole('button', { name: '批准' });
    await user.click(approve);
    await user.click(approve);
    expect(transport.actions.filter((action) => action.kind === 'classic.m2.approve')).toHaveLength(1);
    act(() => release?.({ ok: true, kind: 'classic.m2.approve', summary: '已批准' }));
    await waitFor(() => expect(within(page).getByText('已生效')).toBeTruthy());
  });

  it('M1–M7 所有 button 可见文案 ≤6 字且无渐变色值', async () => {
    const user = userEvent.setup();
    render(<App transport={transport} />);
    await user.click(screen.getByRole('tab', { name: '传统模式' }));
    const nav = screen.getByRole('navigation', { name: 'AO 七大业务模块' });
    for (const module of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const) {
      await user.click(within(nav).getByRole('button', { name: new RegExp(`M${module.slice(1)}`) }));
      for (const button of Array.from(document.querySelectorAll('button'))) {
        const label = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
        expect([...label].length, `按钮「${label}」超过 6 字`).toBeLessThanOrEqual(6);
      }
    }
    const css = readFileSync(join(SRC, 'styles/app.css'), 'utf8');
    expect(css).not.toMatch(/linear-gradient|radial-gradient|box-shadow|text-shadow|drop-shadow|animation:/i);
    for (const file of readdirSync(join(SRC, 'components/classic'))) {
      if (!file.endsWith('.tsx')) continue;
      const content = readFileSync(join(SRC, 'components/classic', file), 'utf8');
      expect(content, `${file} 出现渐变/阴影`).not.toMatch(/gradient|boxShadow|textShadow/i);
    }
  });
});

describe('C05 · M5 台账折扣口径（保留 1 位小数 / 缺失回退 / 轨迹行同口径）', () => {
  const issueResultWith =
    (data: Record<string, unknown>) =>
    (request: ActionRequest): ActionResult => ({
      ok: true,
      kind: request.kind,
      summary: '已签发脚本工单',
      ...(request.kind === 'classic.m5.issue'
        ? {
            data: {
              workOrderCode: 'CG-2612-91001',
              productId: 'PROD-SYN-26Q4-001',
              crowd: '备婚孕产·中腰',
              benefitId: 'DKA-B-SYN-2026-0014',
              channel: 'douyin_live',
              ...data,
            },
          }
        : {}),
      ...(request.cardKey === undefined ? {} : { cardKey: request.cardKey }),
    });

  async function issueAndOpenLedger() {
    const page = await openClassic('m5');
    const user = userEvent.setup();
    emit(
      toolResult('ao_draft_and_approve_e0', { product_id: 'PROD-SYN-26Q4-001' }, {
        product_id: 'PROD-SYN-26Q4-001',
        approval_status: 'approved',
      }),
    );
    await waitFor(() => expect((within(page).getByRole('button', { name: '签发工单' }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(within(page).getByRole('button', { name: '签发工单' }));
    await waitFor(() => expect(transport.actions.at(-1)?.kind).toBe('classic.m5.issue'));
    await user.click(within(page).getByText(/已签发脚本工单台账/));
    return within(page).findByRole('table');
  }

  it('经典行折扣保留 1 位小数：7.555 →「7.6 折」', async () => {
    transport.resultFactory = issueResultWith({ discount: 7.555 });
    const ledger = await issueAndOpenLedger();
    expect(ledger.textContent).toContain('7.6 折');
    expect(ledger.textContent).not.toContain('7.555');
  });

  it('经典回执缺 discount 时折扣列回退「—」（R2），其余列不受影响', async () => {
    transport.resultFactory = issueResultWith({});
    const ledger = await issueAndOpenLedger();
    const cells = Array.from(within(ledger).getAllByRole('row').at(-1)?.querySelectorAll('td') ?? []);
    expect(cells[1]?.textContent).toBe('SM26Q4-D01');
    expect(cells[5]?.textContent).toBe('—');
  });

  it('轨迹行折扣由比率转折值并保留 1 位小数：prompt_discount 0.78 →「7.8 折」', async () => {
    const page = await openClassic('m5');
    emit(
      toolResult('ao_issue_content_workorder', { product_id: 'PROD-SYN-26Q4-001' }, {
        work_order_code: 'CG-2612-91002',
        evidence_track: 'E0',
        manifest: { channel_code: 'douyin_live', prompt_discount: 0.78 },
      }),
    );
    await userEvent.setup().click(within(page).getByText(/已签发脚本工单台账/));
    const ledger = await within(page).findByRole('table');
    expect(ledger.textContent).toContain('7.8 折');
  });

  it('回执携带内核生效折值 7.6（请求 7.55 的两位小数半步输入）：台账「7.6 折」，不回退到请求值', async () => {
    transport.resultFactory = issueResultWith({ discount: 7.6 });
    const ledger = await issueAndOpenLedger();
    expect(ledger.textContent).toContain('7.6 折');
    expect(ledger.textContent).not.toContain('7.5 折');
  });

  it('回执携带内核生效折值 7.4（请求 7.45 的两位小数半步输入）：台账「7.4 折」，不回退到请求值', async () => {
    transport.resultFactory = issueResultWith({ discount: 7.4 });
    const ledger = await issueAndOpenLedger();
    expect(ledger.textContent).toContain('7.4 折');
    expect(ledger.textContent).not.toContain('7.5 折');
  });

  it('整数折值归一为「7 折」（不带 .0，N-4 钉住现行为）', async () => {
    transport.resultFactory = issueResultWith({ discount: 7 });
    const ledger = await issueAndOpenLedger();
    expect(ledger.textContent).toContain('7 折');
    expect(ledger.textContent).not.toContain('7.0 折');
  });
});

describe('传统模式主屏零「Host」技术词（M1–M7 全模块）', () => {
  /** 口径同 shell.test.tsx 的 mainScreenText()：排除轨迹抽屉、Sidebar 遮罩与折叠明细。 */
  function classicMainScreenText(): string {
    const shell = document.querySelector('.ao-shell');
    if (shell === null) return '';
    const clone = shell.cloneNode(true) as HTMLElement;
    for (const selector of ['.pi-trace-rail', '.trace-backdrop', '.sidebar-backdrop']) {
      for (const node of Array.from(clone.querySelectorAll(selector))) node.remove();
    }
    for (const details of Array.from(clone.querySelectorAll('details'))) details.remove();
    return (clone.textContent ?? '').replace(/\s+/g, ' ');
  }

  // 七个模块各一条用例（失败互不掩盖）；覆盖范围只到各模块的默认状态（不点 Tab、不做动作）。
  it.each(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const)(
    '%s 默认状态：主屏可见文本非空且不含「Host」技术词',
    async (module) => {
      await openClassic(module);
      const text = classicMainScreenText();
      expect(text.length, `${module} 主屏文本为空`).toBeGreaterThan(0);
      expect(text, `${module} 主屏出现「Host」技术词`).not.toContain('Host');
    },
  );
});