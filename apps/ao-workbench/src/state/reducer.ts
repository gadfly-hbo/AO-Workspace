import type {
  ActionResult,
  ActionRequest,
  CardInstance,
  CardRenderEvent,
  ChatMessage,
  ClassicModule,
  ClassicOutcome,
  ClassicState,
  LedgerEntry,
  PresentationEvent,
  SessionInfo,
  ToolCallEvent,
  ToolResultEvent,
  TraceabilityShape,
  TraceEntry,
  WorkbenchState,
} from '@/types';
import { recoveryActionOf } from '@/lib/scenarios';
import { safeActionError } from '@/lib/safe-error';

export const EMPTY_SESSION: SessionInfo = {
  skills: [],
  tools: [],
  sessionId: null,
  model: null,
};

/** 传统模式选择态初值逐项来自冻结 Demo 的共享 state 段。 */
export const INITIAL_CLASSIC: ClassicState = {
  entityId: 'SH-KM01',
  crowdMode: 'main',
  compareIds: ['SH-KM01', 'CA-DY01', 'SH-GZ02'],
  m2SkuId: 'SM26Q4-D01',
  m2Filter: 'all',
  m3Path: 'A',
  m3EntityId: 'SH-KM01',
  m3SkuId: 'SM26Q4-D08',
  m4EntityId: 'SH-KM01',
  m4Mode: 'store',
  m4Batch: 'all',
  m4TargetSlots: 5,
  m4Ids: ['SM26Q4-D02', 'SM26Q4-D01', 'SM26Q4-D05', 'SM26Q4-J03', 'SM26Q4-D08'],
  m5SkuId: 'SM26Q4-D01',
  m5EntityId: 'SH-KM01',
  m5Channel: 'douyin_live',
  m5Crowd: '备婚孕产·中腰',
  m5MultiCrowds: ['备婚孕产·中腰', '年轻通勤·中坚'],
  m5DraftIdx: 0,
  m5Discount: 7.5,
  m6SkuId: 'SM26Q4-D02',
  m7Tab: 'pathA',
  m7PathASkuId: 'SM26Q4-D01',
  m7PathBSkuId: 'SM26Q4-D02',
  m7DualSkuId: 'SM26Q4-D02',
};

export const initialState: WorkbenchState = {
  mode: 'agent',
  sidebarCollapsed: true,
  sidebarOverlayOpen: false,
  traceCollapsed: true,
  traceOverlayOpen: false,
  traceTab: 'traces',
  ledgerOpen: false,
  messages: [],
  traces: [],
  ledger: [],
  provenance: null,
  lastSeq: 0,
  connection: 'connecting',
  session: EMPTY_SESSION,
  running: false,
  activeSkill: null,
  lastError: null,
  actionStatus: {},
  composer: '',
  classicModule: 'm1',
  classicNoticeSeen: false,
  classic: INITIAL_CLASSIC,
  classicOutcomes: [],
};

export type WorkbenchAction =
  | { readonly type: 'mode/set'; readonly mode: 'agent' | 'classic' }
  | { readonly type: 'sidebar/toggle' }
  | { readonly type: 'sidebar/set'; readonly collapsed: boolean }
  | { readonly type: 'sidebar/overlay'; readonly open: boolean }
  | { readonly type: 'trace/toggle' }
  | { readonly type: 'trace/set'; readonly collapsed: boolean }
  | { readonly type: 'trace/overlay'; readonly open: boolean }
  | { readonly type: 'trace/tab'; readonly tab: 'traces' | 'mcps' }
  | { readonly type: 'ledger/open' }
  | { readonly type: 'ledger/close' }
  | {
      readonly type: 'prompt/start';
      readonly text: string;
      readonly time: string;
      readonly skill: string | null;
    }
  | { readonly type: 'prompt/failed'; readonly message: string; readonly time: string }
  | { readonly type: 'sse/event'; readonly event: PresentationEvent; readonly time: string }
  | { readonly type: 'connection'; readonly status: 'connecting' | 'open' | 'closed' }
  | { readonly type: 'session/status'; readonly session: SessionInfo }
  | { readonly type: 'action/start'; readonly request: ActionRequest }
  | { readonly type: 'action/succeeded'; readonly result: ActionResult }
  | { readonly type: 'action/failed'; readonly request: ActionRequest; readonly message: string }
  | { readonly type: 'chat/clear' }
  | { readonly type: 'run/complete' }
  | { readonly type: 'composer/set'; readonly text: string }
  | { readonly type: 'classic/module'; readonly module: ClassicModule }
  | { readonly type: 'classic/patch'; readonly patch: Partial<ClassicState> }
  | { readonly type: 'error/clear' };

function findAssistant(messages: readonly ChatMessage[], requestId: string): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message !== undefined && message.role === 'agent' && message.requestId === requestId) {
      return index;
    }
  }
  return -1;
}

function withAssistant(
  state: WorkbenchState,
  requestId: string,
  time: string,
  updater: (message: ChatMessage) => ChatMessage,
): readonly ChatMessage[] {
  const index = findAssistant(state.messages, requestId);
  if (index === -1) {
    const created: ChatMessage = {
      id: `A-${requestId}-${String(state.messages.length)}`,
      role: 'agent',
      text: '',
      time,
      requestId,
      ...(state.activeSkill === null ? {} : { skill: state.activeSkill }),
      cards: [],
      settled: false,
    };
    return [...state.messages, updater(created)];
  }
  return state.messages.map((message, position) =>
    position === index ? updater(message) : message,
  );
}

function appendCard(
  state: WorkbenchState,
  requestId: string,
  time: string,
  card: CardInstance,
): readonly ChatMessage[] {
  return withAssistant(state, requestId, time, (message) => {
    if (message.cards.some((entry) => entry.key === card.key)) return message;
    return { ...message, cards: [...message.cards, card] };
  });
}

function readToolError(
  event: ToolResultEvent,
): { readonly code: string; readonly recovery: string | null } | null {
  const result = event.result;
  if (result === null || typeof result !== 'object') {
    return event.ok ? null : { code: 'TOOL_ERROR', recovery: null };
  }
  const record = result as Record<string, unknown>;
  const error = record['error'];
  if (error !== null && typeof error === 'object') {
    const entry = error as Record<string, unknown>;
    if (typeof entry['code'] === 'string' && entry['code'] !== '') {
      const recovery =
        typeof entry['recovery_action'] === 'string' && entry['recovery_action'] !== ''
          ? entry['recovery_action']
          : recoveryActionOf(entry['code']);
      return { code: entry['code'], recovery };
    }
  }
  if (record['ok'] === false || !event.ok) {
    return { code: 'TOOL_ERROR', recovery: null };
  }
  return null;
}

function envelopeData(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (record['ok'] === true && record['data'] !== null && typeof record['data'] === 'object') {
    return record['data'] as Record<string, unknown>;
  }
  return null;
}

function isGovernanceResult(event: ToolResultEvent, trace: TraceEntry | undefined): boolean {
  if (trace?.tool !== 'ao_review_e1_and_export_proposal') return false;
  const data = envelopeData(event.result);
  return data !== null && Array.isArray(data['new_positive_terms']) && data['evolution_id'] === null;
}

function applyTraceCall(state: WorkbenchState, event: ToolCallEvent, time: string): WorkbenchState {
  if (state.traces.some((trace) => trace.callId === event.callId)) return state;
  const entry: TraceEntry = {
    callId: event.callId,
    requestId: event.requestId,
    server: event.server,
    tool: event.tool,
    args: event.args,
    startedSeq: event.seq,
    time,
  };
  return { ...state, traces: [...state.traces, entry] };
}

function applyToolResult(state: WorkbenchState, event: ToolResultEvent, time: string): WorkbenchState {
  const index = state.traces.findIndex((trace) => trace.callId === event.callId);
  const known = index === -1 ? undefined : state.traces[index];
  const error = readToolError(event);
  const updated: TraceEntry = {
    callId: event.callId,
    requestId: known?.requestId ?? event.requestId,
    server: known?.server ?? '',
    tool: known?.tool ?? '',
    args: known?.args ?? null,
    startedSeq: known?.startedSeq ?? event.seq,
    time: known?.time ?? time,
    result: event.result,
    ok: error === null && (event.ok || known !== undefined),
    ...(event.durationMs === undefined ? {} : { durationMs: event.durationMs }),
    ...(error === null ? {} : { errorCode: error.code, ...(error.recovery === null ? {} : { recoveryAction: error.recovery }) }),
    ...(event.traceability === undefined ? {} : { traceability: event.traceability }),
  };
  const traces =
    index === -1
      ? [...state.traces, updated]
      : state.traces.map((trace, position) => (position === index ? updated : trace));

  let messages = state.messages;
  if (isGovernanceResult(event, updated)) {
    const data = envelopeData(event.result);
    if (data !== null) {
      messages = appendCard(state, event.requestId, time, {
        key: `gov:${event.callId}`,
        cardType: 'GovernanceProposalCard',
        payload: data,
        requiresHumanAction: true,
        requestId: event.requestId,
        seq: event.seq,
        status: 'pending',
      });
    }
  }

  return {
    ...state,
    traces,
    messages,
    provenance: event.traceability ?? state.provenance,
  };
}

function enrichQ4Payload(state: WorkbenchState, event: CardRenderEvent): unknown {
  const trace = [...state.traces]
    .reverse()
    .find((entry) => entry.requestId === event.requestId && entry.errorCode === 'Q4_INTERCEPT_REQUIRED');
  const result = trace?.result;
  if (result === null || result === undefined || typeof result !== 'object') return event.payload;
  const data = (result as Record<string, unknown>)['data'];
  if (data === null || data === undefined || typeof data !== 'object') return event.payload;
  const payload = event.payload;
  if (payload === null || typeof payload !== 'object') return event.payload;
  return { ...(payload as Record<string, unknown>), data };
}

function applyEvent(state: WorkbenchState, event: PresentationEvent, time: string): WorkbenchState {
  if (event.seq <= state.lastSeq) return state;
  const gap = state.lastSeq > 0 && event.seq > state.lastSeq + 1;
  const base: WorkbenchState = {
    ...state,
    lastSeq: event.seq,
    ...(gap ? { lastError: '事件流出现缺口，部分轨迹可能缺失；请重新连接或刷新会话。' } : {}),
  };
  switch (event.type) {
    case 'text.delta':
      return {
        ...base,
        messages: withAssistant(base, event.requestId, time, (message) => ({
          ...message,
          text: message.text + event.text,
        })),
      };
    case 'message.final':
      return {
        ...base,
        messages: withAssistant(base, event.requestId, time, (message) => ({
          ...message,
          text: event.text,
          settled: true,
        })),
      };
    case 'tool.call':
      return applyTraceCall(base, event, time);
    case 'tool.result':
      return applyToolResult(base, event, time);
    case 'card.render': {
      const enriched =
        event.cardType === 'Q4InterceptCard' ? enrichQ4Payload(base, event) : event.payload;
      return {
        ...base,
        messages: appendCard(base, event.requestId, time, {
          key: `${event.requestId}:${String(event.seq)}`,
          cardType: event.cardType,
          payload: enriched,
          requiresHumanAction: event.requiresHumanAction,
          requestId: event.requestId,
          seq: event.seq,
          status: 'pending',
        }),
      };
    }
    case 'runtime.mutated': {
      const key = `${event.table}:${event.recordId}:${String(event.seq)}`;
      if (base.ledger.some((entry) => entry.key === key)) return base;
      const entry: LedgerEntry = {
        key,
        table: event.table,
        recordId: event.recordId,
        action: event.action,
        summary: event.summary,
        traceability: event.traceability,
        seq: event.seq,
        time,
      };
      return { ...base, ledger: [...base.ledger, entry], provenance: event.traceability };
    }
    case 'run.settled': {
      const notice =
        event.outcome === 'completed'
          ? null
          : event.outcome === 'cancelled'
            ? '本次执行已停止，可重新发起。'
            : '本次执行未完成，请稍后重试或查看轨迹。';
      const messages =
        notice === null
          ? base.messages
          : withAssistant(base, event.requestId, time, (message) => ({
              ...message,
              text: message.text === '' ? notice : message.text,
              settled: true,
            }));
      return {
        ...base,
        messages,
        running: false,
        ...(notice === null ? {} : { lastError: notice }),
      };
    }
    default:
      return base;
  }
}

const SETTLED_SUCCESS: ReadonlySet<CardInstance['status']> = new Set([
  'approved',
  'rejected',
  'released',
  'replaced',
  'adopted',
  'exported',
]);

function actionKeyOf(cardKey: string | undefined, kind: string): string {
  return cardKey === undefined ? kind : `${cardKey}:${kind}`;
}

function updateCardStatus(
  messages: readonly ChatMessage[],
  cardKey: string | undefined,
  status: CardInstance['status'],
  outcome: string | undefined,
  objectId: string | undefined,
  ok: boolean,
): readonly ChatMessage[] {
  if (cardKey === undefined) return messages;
  return messages.map((message) => ({
    ...message,
    cards: message.cards.map((card) => {
      if (card.key !== cardKey) return card;
      if (card.cardType === 'TransferAuditCard' && objectId !== undefined) {
        const rowStatus = { ...(card.rowStatus ?? {}), [objectId]: status };
        return { ...card, rowStatus, ...(outcome === undefined ? {} : { outcome }) };
      }
      if (!ok && SETTLED_SUCCESS.has(card.status)) return card;
      return { ...card, status, ...(outcome === undefined ? {} : { outcome }) };
    }),
  }));
}

function provenanceOf(state: WorkbenchState): TraceabilityShape | null {
  return state.provenance;
}

function approvalIdOfCard(card: CardInstance): string | null {
  const payload = card.payload;
  if (payload === null || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const nested = record['data'];
  const data =
    nested !== null && nested !== undefined && typeof nested === 'object'
      ? (nested as Record<string, unknown>)
      : record;
  const value = data['approval_id'];
  return typeof value === 'string' && value !== '' ? value : null;
}

/** 传统模式 E0 审批/驳回成功后，只回写同一审批号的待审 E0 卡片。 */
function syncCardsByObject(
  messages: readonly ChatMessage[],
  result: ActionResult,
): readonly ChatMessage[] {
  if (result.kind !== 'classic.m2.approve' && result.kind !== 'classic.m2.reject') return messages;
  const data = result.data;
  const approvalId =
    data !== null && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)['approvalId']
      : undefined;
  if (typeof approvalId !== 'string' || approvalId === '') return messages;
  return messages.map((message) => ({
    ...message,
    cards: message.cards.map((card) => {
      if (card.cardType !== 'E0ApprovalCard') return card;
      if (approvalIdOfCard(card) !== approvalId) return card;
      if (card.status !== 'pending') return card;
      return {
        ...card,
        status: result.status ?? 'pending',
        ...(result.summary === undefined ? {} : { outcome: result.summary }),
      };
    }),
  }));
}

function classicOutcomeOf(result: ActionResult, at: number): ClassicOutcome {
  return {
    kind: result.kind,
    ok: result.ok,
    at,
    ...(result.objectId === undefined ? {} : { objectId: result.objectId }),
    ...(result.status === undefined ? {} : { status: result.status }),
    ...(result.data === undefined ? {} : { data: result.data }),
    ...(result.error === undefined ? {} : { error: result.error }),
    ...(result.errorCode === undefined ? {} : { errorCode: result.errorCode }),
  };
}

function isClassicKind(kind: ActionRequest['kind']): boolean {
  return kind.startsWith('classic.');
}

export function reducer(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  switch (action.type) {
    case 'mode/set':
      return {
        ...state,
        mode: action.mode,
        classicNoticeSeen: action.mode === 'classic' ? true : state.classicNoticeSeen,
      };
    case 'sidebar/toggle':
      return { ...state, sidebarCollapsed: !state.sidebarCollapsed };
    case 'sidebar/set':
      return { ...state, sidebarCollapsed: action.collapsed };
    case 'sidebar/overlay':
      return { ...state, sidebarOverlayOpen: action.open };
    case 'trace/toggle':
      return { ...state, traceCollapsed: !state.traceCollapsed };
    case 'trace/set':
      return { ...state, traceCollapsed: action.collapsed };
    case 'trace/overlay':
      return { ...state, traceOverlayOpen: action.open };
    case 'trace/tab':
      return { ...state, traceTab: action.tab };
    case 'ledger/open':
      return { ...state, ledgerOpen: true };
    case 'ledger/close':
      return { ...state, ledgerOpen: false };
    case 'prompt/start':
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            id: `U-${String(state.messages.length)}-${action.time}`,
            role: 'user',
            text: action.text,
            time: action.time,
            cards: [],
            settled: true,
          },
        ],
        running: true,
        activeSkill: action.skill,
        lastError: null,
        composer: '',
      };
    case 'prompt/failed':
      return {
        ...state,
        running: false,
        lastError: action.message,
        messages: [
          ...state.messages,
          {
            id: `A-failed-${String(state.messages.length)}`,
            role: 'agent',
            text: action.message,
            time: action.time,
            cards: [],
            settled: true,
          },
        ],
      };
    case 'sse/event':
      return applyEvent(state, action.event, action.time);
    case 'connection':
      return { ...state, connection: action.status };
    case 'session/status':
      return { ...state, session: action.session };
    case 'action/start':
      return {
        ...state,
        actionStatus: {
          ...state.actionStatus,
          [actionKeyOf(action.request.cardKey, action.request.kind)]: 'running',
        },
        lastError: null,
      };
    case 'action/succeeded': {
      const classic = isClassicKind(action.result.kind);
      const messages =
        action.result.cardKey === undefined &&
        action.result.ok &&
        action.result.objectId !== undefined
          ? syncCardsByObject(state.messages, action.result)
          : updateCardStatus(
              state.messages,
              action.result.cardKey,
              action.result.ok ? (action.result.status ?? 'pending') : 'failed',
              action.result.summary,
              action.result.objectId,
              action.result.ok,
            );
      return {
        ...state,
        actionStatus: {
          ...state.actionStatus,
          [actionKeyOf(action.result.cardKey, action.result.kind)]: action.result.ok ? 'ok' : 'failed',
        },
        lastError: action.result.ok ? null : safeActionError(action.result.errorCode, action.result.error),
        messages,
        classicOutcomes: classic
          ? [...state.classicOutcomes, classicOutcomeOf(action.result, state.lastSeq)].slice(-24)
          : state.classicOutcomes,
      };
    }
    case 'action/failed': {
      const classic = isClassicKind(action.request.kind);
      return {
        ...state,
        actionStatus: {
          ...state.actionStatus,
          [actionKeyOf(action.request.cardKey, action.request.kind)]: 'failed',
        },
        lastError: action.message,
        messages: updateCardStatus(state.messages, action.request.cardKey, 'failed', undefined, undefined, false),
        classicOutcomes: classic
          ? [
              ...state.classicOutcomes,
              { kind: action.request.kind, ok: false, at: state.lastSeq },
            ].slice(-24)
          : state.classicOutcomes,
      };
    }
    case 'chat/clear':
      return {
        ...state,
        messages: [],
        traces: [],
        running: false,
        activeSkill: null,
        lastError: null,
        actionStatus: {},
        classicOutcomes: [],
      };
    case 'run/complete':
      return { ...state, running: false };
    case 'composer/set':
      return { ...state, composer: action.text };
    case 'classic/module':
      return { ...state, classicModule: action.module };
    case 'classic/patch':
      return { ...state, classic: { ...state.classic, ...action.patch } };
    case 'error/clear':
      return { ...state, lastError: null };
    default:
      return state;
  }
}

export { provenanceOf };