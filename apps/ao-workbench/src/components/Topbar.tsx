import type { ReactNode } from 'react';
import type { Mode, WorkbenchState } from '@/types';
import { onTablistKeyDown } from './tablist';

const MODES: readonly Mode[] = ['agent', 'classic'];

export function Topbar({
  state,
  onOpenSidebar,
  onToggleSidebar,
  onMode,
  onClear,
  onTrace,
  onLedger,
}: {
  readonly state: WorkbenchState;
  readonly onOpenSidebar: () => void;
  readonly onToggleSidebar: () => void;
  readonly onMode: (mode: Mode) => void;
  readonly onClear: () => void;
  readonly onTrace: () => void;
  readonly onLedger: () => void;
}): ReactNode {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-icon-btn mobile-menu-btn"
          aria-label="打开导航栏"
          aria-expanded={state.sidebarOverlayOpen}
          aria-controls="sidebar"
          onClick={onOpenSidebar}
        >
          ≡
        </button>
        <button
          type="button"
          className="topbar-icon-btn desktop-sidebar-toggle-btn"
          aria-label={state.sidebarCollapsed ? '展开侧栏' : '收起侧栏'}
          aria-expanded={!state.sidebarCollapsed}
          aria-controls="sidebar"
          onClick={onToggleSidebar}
        >
          ≡
        </button>

        <div
          className="mode-switcher"
          role="tablist"
          aria-label="工作台模式切换"
          onKeyDown={(event) => onTablistKeyDown(event, MODES, state.mode, onMode)}
        >
          <button
            type="button"
            className="mode-tab"
            role="tab"
            id="tab-mode-agent"
            data-tab="agent"
            aria-selected={state.mode === 'agent'}
            aria-controls="agent-workspace"
            onClick={() => onMode('agent')}
          >
            智能助手
          </button>
          <button
            type="button"
            className="mode-tab"
            role="tab"
            id="tab-mode-classic"
            data-tab="classic"
            aria-selected={state.mode === 'classic'}
            aria-controls="classic-workspace"
            onClick={() => onMode('classic')}
          >
            传统模式
          </button>
        </div>
      </div>

      <div className="topbar-right">
        {state.messages.length === 0 ? null : (
          <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" disabled={state.running} onClick={onClear}>
            清空
          </button>
        )}
        <button
          type="button"
          className="ao-btn ao-btn-secondary ao-btn-sm"
          aria-expanded={!state.traceCollapsed || state.traceOverlayOpen}
          aria-controls="pi-trace-rail"
          onClick={onTrace}
        >
          轨迹 <span className="ao-num">{String(state.traces.length)}</span>
        </button>
        <button
          type="button"
          className="ao-btn ao-btn-secondary ao-btn-sm"
          aria-expanded={state.ledgerOpen}
          aria-controls="ledger-drawer"
          onClick={onLedger}
        >
          台账 <span className="ao-num">{String(state.ledger.length)}</span>
        </button>
      </div>
    </header>
  );
}