import type { ReactNode } from 'react';
import type { ClassicModule, WorkbenchState } from '@/types';
import { CLASSIC_MODULES, MCP_SERVERS, SKILLS } from '@/lib/scenarios';

export function Sidebar({
  state,
  onCollapse,
  onModule,
}: {
  readonly state: WorkbenchState;
  readonly onCollapse: () => void;
  readonly onModule: (module: ClassicModule) => void;
}): ReactNode {
  const classes = [
    'sidebar',
    state.sidebarCollapsed ? 'is-collapsed' : '',
    state.sidebarOverlayOpen ? 'is-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside id="sidebar" className={classes} aria-label="主导航与资产侧栏">
      <div className="brand-row">
        <div className="brand-wrap">
          <span className="brand-mark" aria-hidden="true">AO</span>
          <div>
            <strong className="brand-title">AO Workbench</strong>
            <span className="brand-sub">森马服饰 2026Q4</span>
          </div>
        </div>
        <button type="button" className="sidebar-icon-btn" aria-label="收起导航栏" onClick={onCollapse}>
          ‹
        </button>
      </div>

      {state.mode === 'agent' ? (
        <div id="sidebar-agent-nav">
          <div className="side-section-head">
            <span>常用运营能力</span>
            <span className="ao-num">{String(SKILLS.length)}</span>
          </div>
          <div className="skill-nav-list">
            {SKILLS.map((skill) => (
              <div
                key={skill.id}
                className={`skill-btn ${state.activeSkill === skill.id ? 'is-active' : ''}`}
                title={`${skill.name} · ${skill.id}`}
              >
                <span className="skill-code">{skill.code}</span>
                <span className="skill-name">{skill.name}</span>
              </div>
            ))}
          </div>

          <div className="side-section-head">
            <span>数据与工具源</span>
            <span className="ao-num">2 · 15项</span>
          </div>
          <div className="mcp-nav-list">
            {MCP_SERVERS.map((server) => (
              <div key={server.id} className="mcp-btn" title={server.id}>
                <span className="status-dot-static" aria-hidden="true" />
                <span className="mcp-name">{server.plainName}</span>
                <span className="mcp-count ao-num">{String(server.tools)}</span>
              </div>
            ))}
          </div>
          <div className="sidebar-footer">
            <div>上游 DDA / DKA / DOA 只读</div>
            <div>写入仅落 AO 运行库</div>
          </div>
        </div>
      ) : (
        <div id="sidebar-classic-nav">
          <div className="side-section-head">
            <span>传统模式模块</span>
            <span className="ao-num">7</span>
          </div>
          <nav className="nav-group" aria-label="AO 七大业务模块">
            {CLASSIC_MODULES.map((module) => (
              <button
                key={module.id}
                type="button"
                className={`nav-btn ${state.classicModule === module.id ? 'is-active' : ''}`}
                title={module.name}
                aria-current={state.classicModule === module.id ? 'page' : undefined}
                onClick={() => onModule(module.id)}
              >
                <span className="nav-code">{module.id.toUpperCase()}</span>
                <span className="nav-label">{module.label}</span>
              </button>
            ))}
          </nav>
          <div className="sidebar-footer">
            <div>与智能助手共享运行台账</div>
            <div>详细页后续 Issue 交付</div>
          </div>
        </div>
      )}
    </aside>
  );
}