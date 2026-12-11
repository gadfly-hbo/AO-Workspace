import type { ReactNode } from 'react';
import type { WorkbenchState } from '@/types';
import { CLASSIC_MODULES } from '@/lib/scenarios';
import { Alert, Badge } from '@/components/ui';

export function ClassicPlaceholder({
  state,
  onBack,
  onOpenLedger,
}: {
  readonly state: WorkbenchState;
  readonly onBack: () => void;
  readonly onOpenLedger: () => void;
}): ReactNode {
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
          <p className="page-sub">
            当前仅交付 M1–M7 导航、模块标题与共享运行台账底座；详细业务页后续 Issue 交付。
          </p>
        </div>
        <div className="flex-row">
          <Badge tone="neutral">双模共享台账</Badge>
          <button type="button" className="ao-btn ao-btn-primary ao-btn-sm" onClick={onBack}>
            返回智能助手
          </button>
        </div>
      </div>

      <Alert tone="neutral">
        详细页后续 Issue 交付。智能助手模式产生的审批、放行、排品、工单与调拨记录已写入同一份 AO 运行库，
        切回智能助手不会丢失。
      </Alert>

      <div className="stack-md">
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