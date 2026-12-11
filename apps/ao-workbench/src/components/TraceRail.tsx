import type { ReactNode } from 'react';
import type { TraceTab, WorkbenchState } from '@/types';
import { McpAssets } from './McpAssets';
import { TraceList } from './TraceList';
import { onTablistKeyDown } from './tablist';

const TABS: readonly TraceTab[] = ['traces', 'mcps'];

export function TraceRail({
  state,
  onClose,
  onTab,
}: {
  readonly state: WorkbenchState;
  readonly onClose: () => void;
  readonly onTab: (tab: TraceTab) => void;
}): ReactNode {
  const hidden = state.traceCollapsed && !state.traceOverlayOpen;
  const classes = ['pi-trace-rail', hidden ? 'is-collapsed' : '', state.traceOverlayOpen ? 'is-open' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <aside
      id="pi-trace-rail"
      className={classes}
      aria-label="执行轨迹与 MCP 资产"
      aria-hidden={hidden}
    >
      <div className="trace-rail-head">
        <div>
          <span className="section-label">PI AGENT TRACE</span>
          <strong className="rail-title">执行轨迹与 MCP 资产</strong>
        </div>
        <button type="button" className="topbar-icon-btn trace-close-btn" aria-label="关闭执行轨迹" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="trace-rail-summary">
        <span className="muted-text ao-num">
          {String(state.session.skills.length)} 个 Skill · {String(state.session.tools.length)} 项工具
        </span>
        <span className="muted-text">{state.activeSkill ?? '未激活 Skill'}</span>
      </div>

      <div
        className="trace-rail-tabs"
        role="tablist"
        aria-label="轨迹面板切换"
        onKeyDown={(event) => onTablistKeyDown(event, TABS, state.traceTab, onTab)}
      >
        <button
          type="button"
          className="trace-tab-btn"
          role="tab"
          data-tab="traces"
          aria-selected={state.traceTab === 'traces'}
          onClick={() => onTab('traces')}
        >
          轨迹 <span className="ao-num">{String(state.traces.length)}</span>
        </button>
        <button
          type="button"
          className="trace-tab-btn"
          role="tab"
          data-tab="mcps"
          aria-selected={state.traceTab === 'mcps'}
          onClick={() => onTab('mcps')}
        >
          MCP资产
        </button>
      </div>

      <div id="trace-rail-body" className="trace-rail-body">
        {state.traceTab === 'traces' ? <TraceList traces={state.traces} /> : <McpAssets session={state.session} />}
      </div>
    </aside>
  );
}