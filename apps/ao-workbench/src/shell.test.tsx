// @vitest-environment jsdom
/**
 * 切片 1 验收：前端底座、设计系统、壳层与共享状态。
 * 断言来源：openspec/changes/ao-workbench-frontend/spec.md §2（1、2、8）、§3、W01/W02/W04/W07，
 * 以及冻结 Demo docs/demo/ao-workbench-v2-dual-mode-demo.html（v2.3，35dbec0）。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type {
  ActionResult,
  ActionRequest,
  ConnectionStatus,
  PresentationEvent,
  RuntimeMutatedPresentationEvent,
  SessionInfo,
  WorkbenchTransport,
} from '@/types';

function locateSrcRoot(): string {
  // 同一份用例既在 apps/ao-workbench 内运行（pnpm test），也在仓库根运行（pnpm test）。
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

const SRC_ROOT = locateSrcRoot();
const TOKENS_CSS = readFileSync(join(SRC_ROOT, 'styles/tokens.css'), 'utf8');
const APP_CSS = readFileSync(join(SRC_ROOT, 'styles/app.css'), 'utf8');

// A6 永久回归：本文件运行期不得出现 React「not wrapped in act(...)」警告。
// 守卫自检（N-1）：根配置（无 `globals`）下 @testing-library/react 不会注册 setReactActEnvironment(true)，
// React 19 也就不会发该警告；这里显式开启，让守卫在根配置与应用配置两种运行下都真实生效。
const actWarnings: string[] = [];
const originalConsoleError = console.error;
const actEnvironmentGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const originalActEnvironment = actEnvironmentGlobal.IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => {
  actEnvironmentGlobal.IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    const text = args.map((argument) => String(argument)).join(' ');
    if (text.includes('not wrapped in act(')) actWarnings.push(text);
    originalConsoleError(...args);
  });
});
afterAll(() => {
  if (originalActEnvironment === undefined) {
    delete actEnvironmentGlobal.IS_REACT_ACT_ENVIRONMENT;
  } else {
    actEnvironmentGlobal.IS_REACT_ACT_ENVIRONMENT = originalActEnvironment;
  }
});
afterEach(() => {
  // 先快照再清空，最后断言：失败不把已记录警告带进后续用例（N-1）。
  const seen = actWarnings.splice(0, actWarnings.length);
  expect(seen, 'shell.test.tsx 不得出现 act(...) 警告（A6）').toEqual([]);
});

class FakeTransport implements WorkbenchTransport {
  prompts: string[] = [];
  clears = 0;
  reconnects = 0;
  actions: ActionRequest[] = [];
  clearError: Error | null = null;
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
    this.reconnects += 1;
    this.statusHandler?.('open');
  }

  async sendPrompt(text: string): Promise<{ requestId?: string }> {
    this.prompts.push(text);
    return { requestId: 'R1' };
  }

  async runAction(request: ActionRequest): Promise<ActionResult> {
    this.actions.push(request);
    return { ok: true, kind: request.kind, summary: `已完成 ${request.kind}` };
  }

  async getStatus(): Promise<SessionInfo> {
    return {
      skills: ['ao-copilot'],
      tools: Array.from({ length: 15 }, (_, index) => `tool_${String(index)}`),
      sessionId: 'S1',
      model: 'ao-synthetic-1',
    };
  }

  async clear(): Promise<void> {
    this.clears += 1;
    if (this.clearError !== null) throw this.clearError;
  }

  emit(event: PresentationEvent): void {
    this.eventHandler?.(event);
  }
}

let seq = 0;
let transport: FakeTransport;

function stubViewport(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  // jsdom 的 matchMedia 恒返回 max-width=true，按视口宽度显式覆写，避免把桌面用例误判成窄屏。
  const narrow = width < 1280;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: narrow && /max-width/.test(query),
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

/**
 * App 挂载后立即发起 `transport.getStatus()`；若不在 act 内等它的 Promise 落定，
 * `session/status` 的 dispatch 会落在 act 之外并触发 React「not wrapped in act(...)」警告。
 * 这里用 async act 等首轮异步状态落定，只改测试装配、不改生产行为。
 */
async function renderApp(): Promise<void> {
  await act(async () => {
    render(<App transport={transport} />);
  });
}

function emit(event: PresentationEvent): void {
  act(() => transport.emit(event));
}

function textDelta(text: string): PresentationEvent {
  seq += 1;
  return { type: 'text.delta', seq, sessionId: 'S1', requestId: 'R1', text };
}

function runtimeMutated(recordId = 'CG-2612-00001'): RuntimeMutatedPresentationEvent {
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

async function openLedger(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: /^台账/ }));
  return screen.getByRole('dialog', { name: '契约溯源与运行台账' });
}

beforeEach(() => {
  seq = 0;
  transport = new FakeTransport();
  stubViewport(1440);
});

afterEach(() => {
  cleanup();
});

describe('W01 默认智能助手与双侧栏 0px', () => {
  it('默认停留智能助手，左右侧栏均处于 0px 收起态，顶栏 52px 且有边框', async () => {
    await renderApp();
    expect(document.querySelector('.ao-shell')?.getAttribute('data-mode')).toBe('agent');
    expect(screen.getByRole('tab', { name: '智能助手' }).getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('sidebar')?.className).toContain('is-collapsed');
    expect(document.querySelector('.agent-workspace')?.className).toContain('is-trace-collapsed');
    expect(document.querySelector('.pi-trace-rail')?.getAttribute('aria-hidden')).toBe('true');

    expect(TOKENS_CSS).toMatch(/--topbar-h:\s*52px;/);
    expect(APP_CSS).toMatch(/\.topbar\s*\{[^}]*height:\s*var\(--topbar-h\);/s);
    expect(APP_CSS).toMatch(/\.sidebar\.is-collapsed\s*\{[^}]*width:\s*0;/s);
    expect(APP_CSS).toMatch(/\.agent-workspace\.is-trace-collapsed\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/s);
  });

  it('左右侧栏独立展开/收起：展开侧栏不改变轨迹状态，打开轨迹不改变侧栏状态', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: '展开侧栏' }));
    expect(document.getElementById('sidebar')?.className).not.toContain('is-collapsed');
    expect(document.querySelector('.agent-workspace')?.className).toContain('is-trace-collapsed');

    await user.click(screen.getByRole('button', { name: /^轨迹/ }));
    expect(document.querySelector('.agent-workspace')?.className).not.toContain('is-trace-collapsed');
    expect(screen.getByRole('button', { name: '收起侧栏' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^轨迹/ }));
    expect(document.querySelector('.agent-workspace')?.className).toContain('is-trace-collapsed');
    expect(document.getElementById('sidebar')?.className).not.toContain('is-collapsed');
  });
});

describe('W01 双模 Tab：点击、方向键、无刷新共享状态', () => {
  it('点击切换双模不丢消息、轨迹与运行台账', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: '新品背书' }));
    emit(textDelta('已生成草案。'));
    emit(runtimeMutated());
    emit({
      type: 'tool.call',
      seq: (seq += 1),
      sessionId: 'S1',
      requestId: 'R1',
      callId: 'C1',
      server: 'ao-runtime-mcp',
      tool: 'ao_draft_and_approve_e0',
      args: { sku_id: 'D01' },
    });

    await user.click(screen.getByRole('tab', { name: '传统模式' }));
    expect(document.querySelector('.ao-shell')?.getAttribute('data-mode')).toBe('classic');
    expect(screen.getByTestId('classic-m1')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: '智能助手' }));
    expect(screen.getByText('已生成草案。')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^轨迹/ }).textContent).toContain('1');
    expect(screen.getByRole('button', { name: /^台账/ }).textContent).toContain('1');
  });

  it('双模 Tab 支持左右方向键与 Home/End，并同步焦点与选中态', async () => {
    const user = userEvent.setup();
    await renderApp();
    const agentTab = screen.getByRole('tab', { name: '智能助手' });
    const classicTab = screen.getByRole('tab', { name: '传统模式' });

    agentTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(classicTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(classicTab);

    await user.keyboard('{ArrowLeft}');
    expect(agentTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(agentTab);

    await user.keyboard('{End}');
    expect(classicTab.getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{Home}');
    expect(agentTab.getAttribute('aria-selected')).toBe('true');
  });
});

describe('W04 智能助手空态严格复刻冻结 Demo', () => {
  it('标题、副标题、6 个快捷入口、输入框与清空按钮与 Demo 一致', async () => {
    await renderApp();
    expect(screen.getByText('今天想处理哪项运营工作？')).toBeTruthy();
    expect(screen.getByText('森马 2026Q4 · 自动核验客群数据、折扣底价与选品规则')).toBeTruthy();
    const chips = Array.from(document.querySelectorAll('.quick-chip')).map((chip) => chip.textContent?.trim());
    expect(chips).toEqual(['看客群画像', '新品背书', '选品拦截', '波段排品', '跨店调拨', '口碑复盘']);

    const input = screen.getByLabelText(/向 AO 运营助手下达指令/) as HTMLTextAreaElement;
    expect(input.getAttribute('placeholder')).toBe(
      '输入店铺、款号或运营需求（如：昆明店画像 / 奥莱店 / 6.8折 / 新品背书 / 不建议推 / 排品 / 调拨 / 口碑复盘）',
    );
    expect(screen.getByRole('button', { name: '发送' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '清空' })).toBeNull();
  });

  it('Enter 发送、Shift+Enter 换行，清空按钮只清会话并调用 Host', async () => {
    const user = userEvent.setup();
    await renderApp();
    const input = screen.getByLabelText(/向 AO 运营助手下达指令/) as HTMLTextAreaElement;
    await user.type(input, '第一行{Shift>}{Enter}{/Shift}第二行');
    expect(input.value).toContain('\n');
    await user.keyboard('{Enter}');
    expect(transport.prompts[0]).toContain('第一行');

    emit(textDelta('处理中'));
    const clear = await screen.findByRole('button', { name: '清空' });
    await user.click(clear);
    expect(screen.getByText('今天想处理哪项运营工作？')).toBeTruthy();
    expect(transport.clears).toBe(1);
  });

  it('壳层所有 button 可见文案 ≤6 字', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: /^轨迹/ }));
    await user.click(screen.getByRole('tab', { name: 'MCP资产' }));
    await openLedger(user);
    for (const button of Array.from(document.querySelectorAll('button'))) {
      expect((button.textContent ?? '').trim().length).toBeLessThanOrEqual(6);
    }
  });
});

/** 主屏可见文本：排除轨迹抽屉、台账抽屉与折叠明细（专业口径允许保留技术词）。 */
function mainScreenText(): string {
  const shell = document.querySelector('.ao-shell');
  if (shell === null) return '';
  const clone = shell.cloneNode(true) as HTMLElement;
  for (const selector of ['.pi-trace-rail', '.trace-backdrop', '.sidebar-backdrop']) {
    for (const node of Array.from(clone.querySelectorAll(selector))) node.remove();
  }
  for (const details of Array.from(clone.querySelectorAll('details'))) details.remove();
  return (clone.textContent ?? '').replace(/\s+/g, ' ');
}

describe('运营白话门禁：主屏零「Host」技术词', () => {
  it('清空失败 toast 为「清空未同步到系统」，主屏不出现「Host」', async () => {
    const user = userEvent.setup();
    transport.clearError = new Error('清空请求失败');
    await renderApp();
    await user.type(screen.getByLabelText(/向 AO 运营助手下达指令/), '看客群画像{Enter}');
    const clear = await screen.findByRole('button', { name: '清空' });
    expect(mainScreenText()).not.toContain('Host');

    await user.click(clear);
    const toast = await screen.findByText('清空未同步到系统');
    expect(toast.getAttribute('role')).toBe('status');
    expect(mainScreenText()).not.toContain('Host');
  });
});

describe('侧栏抽屉、轨迹 / MCP资产 与台账抽屉', () => {
  it('窄屏侧栏以抽屉呈现，backdrop 点击可关闭', async () => {
    stubViewport(900);
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: '打开导航栏' }));
    expect(document.getElementById('sidebar')?.className).toContain('is-open');
    const backdrop = document.querySelector('.sidebar-backdrop');
    expect(backdrop?.className).toContain('is-open');
    await user.click(backdrop as HTMLElement);
    expect(document.getElementById('sidebar')?.className).not.toContain('is-open');
  });

  it('窄屏轨迹抽屉打开后可用 Escape 关闭', async () => {
    stubViewport(900);
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: /^轨迹/ }));
    expect(document.querySelector('.pi-trace-rail')?.className).toContain('is-open');
    expect(document.querySelector('.trace-backdrop')?.className).toContain('is-open');
    await user.keyboard('{Escape}');
    expect(document.querySelector('.pi-trace-rail')?.className).not.toContain('is-open');
  });

  it('轨迹抽屉标题与「轨迹 / MCP资产」Tab 复刻 Demo，MCP资产为静态壳', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: /^轨迹/ }));
    const rail = screen.getByLabelText('执行轨迹与 MCP 资产');
    expect(within(rail).getByText('PI AGENT TRACE')).toBeTruthy();
    expect(within(rail).getByText('执行轨迹与 MCP 资产')).toBeTruthy();
    expect(within(rail).getByRole('tab', { name: /^轨迹/ })).toBeTruthy();

    const mcpTab = within(rail).getByRole('tab', { name: 'MCP资产' });
    await user.click(mcpTab);
    expect(mcpTab.getAttribute('aria-selected')).toBe('true');
    const assets = within(rail).getAllByTestId('mcp-asset');
    expect(assets).toHaveLength(2);
    expect(within(assets[0] as HTMLElement).getByText('upstream-readonly-mcp')).toBeTruthy();
    expect(within(assets[1] as HTMLElement).getByText('ao-runtime-mcp')).toBeTruthy();
    expect(within(rail).getByText(/严格只读/)).toBeTruthy();

    mcpTab.focus();
    await user.keyboard('{ArrowLeft}');
    expect(within(rail).getByRole('tab', { name: /^轨迹/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('台账抽屉独立开合，展示 5 项溯源、7 类错误码与共享运行台账', async () => {
    const user = userEvent.setup();
    await renderApp();
    emit(runtimeMutated());
    const drawer = await openLedger(user);
    expect(within(drawer).getByText('CONTRACT & AO RUNTIME')).toBeTruthy();
    expect(within(drawer).getByText(/写入目标：AO Runtime DB/)).toBeTruthy();
    expect(within(drawer).getByText('5 项强制溯源')).toBeTruthy();
    expect(within(drawer).getByText('DDA 契约')).toBeTruthy();
    expect(within(drawer).getByText('签发工单 CG-2612-00001')).toBeTruthy();

    await user.click(within(drawer).getByText('展开 7 类 Fail-Closed 原始错误码'));
    expect(within(drawer).getByText('Q4_INTERCEPT_REQUIRED')).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '契约溯源与运行台账' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^台账/ }));
  });

  it('台账抽屉 backdrop 可关闭，且不误关智能助手会话', async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(screen.getByRole('button', { name: '看客群画像' }));
    emit(textDelta('已完成对比'));
    await openLedger(user);
    const backdrop = document.querySelector('.drawer-backdrop');
    expect(backdrop?.className).toContain('is-open');
    await user.click(backdrop as HTMLElement);
    expect(screen.queryByRole('dialog', { name: '契约溯源与运行台账' })).toBeNull();
    expect(screen.getByText('已完成对比')).toBeTruthy();
  });
});

describe('传统模式底座', () => {
  it('M1–M7 导航、当前模块标题、共享台账与后续 Issue 说明', async () => {
    const user = userEvent.setup();
    await renderApp();
    emit(runtimeMutated());
    await user.click(screen.getByRole('tab', { name: '传统模式' }));

    const nav = screen.getByRole('navigation', { name: 'AO 七大业务模块' });
    for (const label of ['客群画像', '商品卖点', '货品匹配', '上新试推', '执行工单', '效果复盘', '准确校准']) {
      expect(within(nav).getByRole('button', { name: new RegExp(label) })).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: 'M1 · 店铺与账号客群画像' })).toBeTruthy();

    await user.click(within(nav).getByRole('button', { name: /上新试推/ }));
    expect(screen.getByRole('heading', { name: 'M4 · 上新试推与波段排品' })).toBeTruthy();
    expect(screen.getByText('签发工单 CG-2612-00001')).toBeTruthy();
    expect(screen.getByTestId('classic-m4')).toBeTruthy();
  });
});

describe('设计令牌与克制 UI 静态门禁', () => {
  it('唯一品牌色与两状态色只定义在 tokens.css', () => {
    expect(TOKENS_CSS).toMatch(/--brand:\s*#6d28d9;/i);
    expect(TOKENS_CSS).toMatch(/--ok:\s*#15803d;/i);
    expect(TOKENS_CSS).toMatch(/--err:\s*#b91c1c;/i);
    expect(APP_CSS).not.toMatch(/#[0-9a-f]{3,8}/i);
    for (const file of sourceFiles()) {
      expect(readFileSync(file, 'utf8'), `${file} 散落原始颜色`).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(/i);
    }
  });
});

function sourceFiles(): string[] {
  const root = SRC_ROOT;
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(tsx|css)$/.test(entry.name) && !entry.name.endsWith('.test.tsx') && entry.name !== 'tokens.css') {
        out.push(path);
      }
    }
  };
  walk(root);
  return out;
}