import type { ReactNode } from 'react';
import type { TraceTab, WorkbenchState } from '@/types';
import type { CardActions } from '@/components/cards/actions';
import { ChatStream } from './ChatStream';
import { Composer } from './Composer';
import { TraceRail } from './TraceRail';

export function AgentWorkspace({
  state,
  actions,
  onSend,
  onComposer,
  onCloseTrace,
  onTraceTab,
  onReconnect,
  onDismissError,
}: {
  readonly state: WorkbenchState;
  readonly actions: CardActions;
  readonly onSend: (text: string) => void;
  readonly onComposer: (text: string) => void;
  readonly onCloseTrace: () => void;
  readonly onTraceTab: (tab: TraceTab) => void;
  readonly onReconnect: () => void;
  readonly onDismissError: () => void;
}): ReactNode {
  const empty = state.messages.length === 0;
  const traceOpen = !state.traceCollapsed || state.traceOverlayOpen;
  return (
    <section
      className={`agent-workspace ${traceOpen ? '' : 'is-trace-collapsed'}`}
      aria-label="智能助手对话与执行工作区"
    >
      <div className={`agent-chat-col ${empty ? 'is-empty' : ''}`} id="agent-chat-col">
        {state.connection === 'closed' ? (
          <div className="workspace-banner">
            <span>事件流已断开，轨迹与台账暂停更新。</span>
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={onReconnect}>
              重连
            </button>
          </div>
        ) : null}
        {state.lastError === null ? null : (
          <div className="workspace-banner workspace-banner-err">
            <span>{state.lastError}</span>
            <button type="button" className="ao-btn ao-btn-secondary ao-btn-sm" onClick={onDismissError}>
              关闭
            </button>
          </div>
        )}

        <div
          id="agent-stream"
          className="agent-stream"
          tabIndex={-1}
          aria-live="polite"
          aria-relevant="additions text"
        >
          <div id="agent-stream-inner" className="agent-stream-inner">
            {empty ? (
              <>
                <h1 className="empty-stage-title">今天想处理哪项运营工作？</h1>
                <p className="empty-stage-sub">森马 2026Q4 · 自动核验客群数据、折扣底价与选品规则</p>
              </>
            ) : (
              <ChatStream messages={state.messages} actions={actions} />
            )}
          </div>
        </div>

        <Composer
          value={state.composer}
          running={state.running}
          empty={empty}
          onValue={onComposer}
          onSend={onSend}
        />
      </div>

      <TraceRail state={state} onClose={onCloseTrace} onTab={onTraceTab} />
    </section>
  );
}