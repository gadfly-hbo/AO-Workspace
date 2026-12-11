/**
 * 前端协议类型：直接复用 `@ao/host` 的 7 类 PresentationEvent 与卡片类型，
 * 只做类型导入（编译期擦除），避免把 Node Host 运行时代码打进浏览器包。
 */
import type {
  CardRenderEvent,
  CardType,
  MessageFinalEvent,
  PresentationEvent,
  RunSettledEvent,
  RuntimeMutatedPresentationEvent,
  TextDeltaEvent,
  ToolCallEvent,
  ToolResultEvent,
  TraceabilityShape,
} from '@ao/host';

export type {
  CardRenderEvent,
  CardType,
  MessageFinalEvent,
  PresentationEvent,
  RunSettledEvent,
  RuntimeMutatedPresentationEvent,
  TextDeltaEvent,
  ToolCallEvent,
  ToolResultEvent,
  TraceabilityShape,
};

export type Mode = 'agent' | 'classic';

export type ConnectionStatus = 'connecting' | 'open' | 'closed';

export type TraceTab = 'traces' | 'mcps';

export type ClassicModule = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';

export type ActionKind =
  | 'e0.approve'
  | 'e0.reject'
  | 'q4.release'
  | 'assortment.replace'
  | 'transfer.adopt'
  | 'transfer.reject'
  | 'governance.adopt'
  | 'governance.export';

export interface CardInstance {
  readonly key: string;
  readonly cardType: CardType | 'GovernanceProposalCard';
  readonly payload: unknown;
  readonly requiresHumanAction: boolean;
  readonly requestId: string;
  readonly seq: number;
  status: 'pending' | 'approved' | 'rejected' | 'released' | 'replaced' | 'adopted' | 'exported' | 'failed';
  outcome?: string;
  rowStatus?: Readonly<Record<string, CardInstance['status']>>;
}

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'agent';
  readonly text: string;
  readonly time: string;
  readonly requestId?: string;
  readonly skill?: string;
  cards: CardInstance[];
  settled: boolean;
}

export interface TraceEntry {
  readonly callId: string;
  readonly requestId: string;
  readonly server: string;
  readonly tool: string;
  readonly args: unknown;
  readonly startedSeq: number;
  readonly time: string;
  result?: unknown;
  ok?: boolean;
  durationMs?: number;
  errorCode?: string;
  recoveryAction?: string;
  traceability?: TraceabilityShape;
}

export interface LedgerEntry {
  readonly key: string;
  readonly table: string;
  readonly recordId: string;
  readonly action: 'insert' | 'update' | 'delete';
  readonly summary: string;
  readonly traceability: TraceabilityShape;
  readonly seq: number;
  readonly time: string;
}

export interface SessionInfo {
  readonly skills: readonly string[];
  readonly tools: readonly string[];
  readonly sessionId: string | null;
  readonly model: string | null;
}

export interface WorkbenchState {
  readonly mode: Mode;
  readonly sidebarCollapsed: boolean;
  readonly sidebarOverlayOpen: boolean;
  readonly traceCollapsed: boolean;
  readonly traceOverlayOpen: boolean;
  readonly ledgerOpen: boolean;
  readonly traceTab: TraceTab;
  readonly messages: readonly ChatMessage[];
  readonly traces: readonly TraceEntry[];
  readonly ledger: readonly LedgerEntry[];
  readonly provenance: TraceabilityShape | null;
  readonly lastSeq: number;
  readonly connection: ConnectionStatus;
  readonly session: SessionInfo;
  readonly running: boolean;
  readonly activeSkill: string | null;
  readonly lastError: string | null;
  readonly actionStatus: Readonly<Record<string, string>>;
  readonly composer: string;
  readonly classicModule: ClassicModule;
  readonly classicNoticeSeen: boolean;
}

export interface ActionResult {
  readonly ok: boolean;
  readonly kind: ActionKind;
  readonly summary: string;
  readonly cardKey?: string;
  readonly status?: CardInstance['status'];
  readonly objectId?: string;
  readonly error?: string;
}

export interface ActionRequest {
  readonly kind: ActionKind;
  readonly cardKey?: string;
  readonly reason?: string;
  readonly reviewerId?: string;
  readonly operatorId?: string;
  readonly decidedBy?: string;
  readonly approvedBy?: string;
  readonly ledgerId?: string;
  readonly approvalId?: string;
  readonly productId?: string;
  readonly entityId?: string;
  readonly planId?: string;
}

export interface WorkbenchTransport {
  subscribe(
    onEvent: (event: PresentationEvent) => void,
    onStatus: (status: ConnectionStatus) => void,
  ): () => void;
  reconnect(): void;
  sendPrompt(text: string): Promise<{ readonly requestId?: string }>;
  runAction(request: ActionRequest): Promise<ActionResult>;
  getStatus(): Promise<SessionInfo>;
  clear(): Promise<void>;
}