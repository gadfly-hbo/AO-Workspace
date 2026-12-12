/**
 * 传统模式工作区壳层：按模块渲染 M1–M7 页面并共享运行台账。
 * 七个模块都是正式运营白话页面，与智能助手共享同一份 Host 事件流与运行台账。
 */
import type { ReactNode } from 'react';
import type { ClassicModule, ClassicState, WorkbenchState } from '@/types';
import { CLASSIC_MODULES } from '@/lib/scenarios';
import { Badge } from '@/components/ui';
import { M1Audience } from '@/components/classic/M1Audience';
import { M2Fabe } from '@/components/classic/M2Fabe';
import { M3Match } from '@/components/classic/M3Match';
import { M4Plan } from '@/components/classic/M4Plan';
import { M5Workorder } from '@/components/classic/M5Workorder';
import { M6Review } from '@/components/classic/M6Review';
import { M7Calibration } from '@/components/classic/M7Calibration';
import type { ClassicPageProps } from '@/components/classic/shared';

export interface ClassicWorkspaceProps {
  readonly state: WorkbenchState;
  readonly onBack: () => void;
  readonly onOpenLedger: () => void;
  readonly onAction: ClassicPageProps['onAction'];
  readonly onPatch: (patch: Partial<ClassicState>) => void;
  readonly onJump: (module: ClassicModule) => void;
}

function ModulePage({ state, onAction, onPatch, onJump }: ClassicPageProps): ReactNode {
  switch (state.classicModule) {
    case 'm1':
      return <M1Audience state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm2':
      return <M2Fabe state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm3':
      return <M3Match state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm4':
      return <M4Plan state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm5':
      return <M5Workorder state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm6':
      return <M6Review state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    case 'm7':
      return <M7Calibration state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />;
    default:
      return null;
  }
}

export function ClassicPlaceholder({
  state,
  onBack,
  onOpenLedger,
  onAction,
  onPatch,
  onJump,
}: ClassicWorkspaceProps): ReactNode {
  const module = CLASSIC_MODULES.find((entry) => entry.id === state.classicModule) ?? CLASSIC_MODULES[0];
  if (module === undefined) return null;

  return (
    <main className="page-wrap" id="classic-workspace">
      <div className="page-head">
        <div>
          <span className="section-label">传统工作台模式</span>
          <h1 className="page-title">
            {module.id.toUpperCase()} · {module.name}
          </h1>
          <p className="page-sub">与智能助手共享同一份运行台账与系统事件流，切换模式不丢数据。</p>
        </div>
        <div className="flex-row">
          <Badge tone="neutral">双模共享台账</Badge>
          <button type="button" className="ao-btn ao-btn-primary ao-btn-sm" onClick={onBack}>
            返回智能助手
          </button>
        </div>
      </div>

      <section data-testid={`classic-${module.id}`} aria-label={module.name}>
        <ModulePage state={state} onAction={onAction} onPatch={onPatch} onJump={onJump} />
      </section>

      <div className="surface-block stack-md">
        <div className="flex-between">
          <span className="section-label">共享运行台账</span>
          <div className="flex-row">
            <span className="muted-text ao-num">{String(state.ledger.length)} 条</span>
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={onOpenLedger}>
              看台账
            </button>
          </div>
        </div>
        {state.ledger.length === 0 ? (
          <div className="muted-text">暂无记录。先在智能助手完成一次审批或排品，再回到这里核验。</div>
        ) : (
          <div className="ledger-list">
            {state.ledger.map((entry) => (
              <div key={entry.key} className="ledger-row">
                <div className="flex-between">
                  <strong>{entry.summary}</strong>
                  <span className="muted-text ao-num">{entry.time}</span>
                </div>
                <div className="flex-row">
                  <code className="code-tag">{entry.table}</code>
                  <code className="code-tag ao-num">{entry.recordId}</code>
                  <span className="muted-text">{entry.action}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}