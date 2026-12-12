import { useEffect, useReducer, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  ActionRequest,
  ClassicModule,
  Mode,
  PresentationEvent,
  TraceTab,
  WorkbenchTransport,
} from '@/types';
import { initialState, reducer } from '@/state/reducer';
import { routePrompt } from '@/lib/scenarios';
import { nowLabel } from '@/lib/time';
import { createHttpTransport } from '@/lib/transport';
import { safeActionError } from '@/lib/safe-error';
import type { CardActions } from '@/components/cards/actions';
import { AgentWorkspace } from '@/components/AgentWorkspace';
import { ClassicPlaceholder } from '@/components/ClassicPlaceholder';
import { LedgerDrawer } from '@/components/LedgerDrawer';
import { Sidebar } from '@/components/Sidebar';
import { Topbar } from '@/components/Topbar';

function isNarrow(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(max-width: 1279px)').matches;
  }
  return window.innerWidth < 1280;
}

export function App({ transport: injected }: { readonly transport?: WorkbenchTransport }): ReactNode {
  const [transport] = useState<WorkbenchTransport>(() => injected ?? createHttpTransport());
  const [state, dispatch] = useReducer(reducer, initialState);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (message: string): void => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2_400);
  };

  useEffect(() => {
    let cancelled = false;
    void transport
      .getStatus()
      .then((session) => {
        if (!cancelled) dispatch({ type: 'session/status', session });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: 'connection', status: 'closed' });
      });
    const close = transport.subscribe(
      (event: PresentationEvent) => {
        dispatch({ type: 'sse/event', event, time: nowLabel() });
      },
      (status) => {
        dispatch({ type: 'connection', status });
      },
    );
    return () => {
      cancelled = true;
      close();
    };
  }, [transport]);

  const send = (raw: string): void => {
    const text = raw.trim();
    if (text === '' || state.running) return;
    const scenario = routePrompt(text);
    dispatch({ type: 'prompt/start', text, time: nowLabel(), skill: scenario?.skill ?? 'ao-copilot' });
    void transport
      .sendPrompt(text)
      .then(() => dispatch({ type: 'run/complete' }))
      .catch(() => {
        dispatch({
          type: 'prompt/failed',
          message: '消息发送未完成，请稍后重试。',
          time: nowLabel(),
        });
      });
  };

  const isPending = (cardKey: string, kind: ActionRequest['kind']): boolean =>
    state.actionStatus[`${cardKey}:${kind}`] === 'running';

  const isClassicPending = (kind: ActionRequest['kind']): boolean =>
    state.actionStatus[kind] === 'running';

  const runAction = (request: ActionRequest): void => {
    const classic = request.kind.startsWith('classic.');
    const busy =
      request.cardKey !== undefined
        ? isPending(request.cardKey, request.kind)
        : classic && isClassicPending(request.kind);
    if (busy) return;
    dispatch({ type: 'action/start', request });
    void transport
      .runAction(request)
      .then((result) => {
        dispatch({ type: 'action/succeeded', result });
        if (!result.ok) showToast(safeActionError(result.errorCode, result.error));
      })
      .catch((error: unknown) => {
        const message = safeActionError(undefined, error instanceof Error ? error.message : undefined);
        dispatch({
          type: 'action/failed',
          request,
          message,
        });
        showToast(message);
      });
  };

  const openTrace = (tab: TraceTab): void => {
    if (state.mode === 'classic') dispatch({ type: 'mode/set', mode: 'agent' });
    dispatch({ type: 'trace/tab', tab });
    if (isNarrow()) {
      dispatch({ type: 'trace/overlay', open: true });
      dispatch({ type: 'trace/set', collapsed: false });
    } else {
      dispatch({ type: 'trace/set', collapsed: false });
    }
  };

  const openLedger = (): void => {
    dispatch({ type: 'ledger/open' });
    dispatch({ type: 'sidebar/overlay', open: false });
    dispatch({ type: 'trace/overlay', open: false });
  };

  const toggleTrace = (): void => {
    if (state.mode === 'classic') {
      dispatch({ type: 'mode/set', mode: 'agent' });
      openTrace('traces');
      return;
    }
    if (isNarrow()) {
      dispatch({ type: 'trace/overlay', open: !state.traceOverlayOpen });
      return;
    }
    dispatch({ type: 'trace/toggle' });
  };

  const jumpModule = (module: ClassicModule): void => {
    dispatch({ type: 'mode/set', mode: 'classic' });
    dispatch({ type: 'classic/module', module });
  };

  const actions: CardActions = {
    onAction: runAction,
    isPending,
    onOpenTrace: () => openTrace('traces'),
    onJumpModule: jumpModule,
    onFollowUp: (text) => send(text),
    onToast: showToast,
  };

  const setMode = (mode: Mode): void => {
    dispatch({ type: 'mode/set', mode });
    dispatch({ type: 'sidebar/overlay', open: false });
    dispatch({ type: 'trace/overlay', open: false });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (state.ledgerOpen) {
        event.preventDefault();
        dispatch({ type: 'ledger/close' });
      } else if (state.traceOverlayOpen) {
        event.preventDefault();
        dispatch({ type: 'trace/overlay', open: false });
      } else if (state.sidebarOverlayOpen) {
        event.preventDefault();
        dispatch({ type: 'sidebar/overlay', open: false });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.ledgerOpen, state.traceOverlayOpen, state.sidebarOverlayOpen]);

  return (
    <div className="ao-shell" data-mode={state.mode}>
      {state.sidebarOverlayOpen ? (
        <div className="sidebar-backdrop is-open" onClick={() => dispatch({ type: 'sidebar/overlay', open: false })} />
      ) : null}
      {state.traceOverlayOpen ? (
        <div className="trace-backdrop is-open" onClick={() => dispatch({ type: 'trace/overlay', open: false })} />
      ) : null}

      <Sidebar
        state={state}
        onCollapse={() => {
          dispatch({ type: 'sidebar/set', collapsed: true });
          dispatch({ type: 'sidebar/overlay', open: false });
        }}
        onModule={(module) => dispatch({ type: 'classic/module', module })}
      />

      <div className="main-stage">
        <Topbar
          state={state}
          onOpenSidebar={() => dispatch({ type: 'sidebar/overlay', open: true })}
          onToggleSidebar={() => dispatch({ type: 'sidebar/toggle' })}
          onMode={setMode}
          onClear={() => {
            dispatch({ type: 'chat/clear' });
            void transport.clear().catch(() => showToast('清空未同步到 Host'));
          }}
          onTrace={toggleTrace}
          onLedger={openLedger}
        />

        {state.mode === 'agent' ? (
          <AgentWorkspace
            state={state}
            actions={actions}
            onSend={send}
            onComposer={(text) => dispatch({ type: 'composer/set', text })}
            onCloseTrace={() => {
              dispatch({ type: 'trace/set', collapsed: true });
              dispatch({ type: 'trace/overlay', open: false });
            }}
            onTraceTab={(tab) => dispatch({ type: 'trace/tab', tab })}
            onReconnect={() => {
              dispatch({ type: 'connection', status: 'connecting' });
              transport.reconnect();
            }}
            onDismissError={() => dispatch({ type: 'error/clear' })}
          />
        ) : (
          <ClassicPlaceholder
            state={state}
            onBack={() => setMode('agent')}
            onOpenLedger={openLedger}
            onAction={runAction}
            onPatch={(patch) => dispatch({ type: 'classic/patch', patch })}
            onJump={(module) => dispatch({ type: 'classic/module', module })}
          />
        )}
      </div>

      <LedgerDrawer
        open={state.ledgerOpen}
        provenance={state.provenance}
        ledger={state.ledger}
        onClose={() => dispatch({ type: 'ledger/close' })}
      />

      {toast === null ? null : (
        <div className="toast is-open" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}