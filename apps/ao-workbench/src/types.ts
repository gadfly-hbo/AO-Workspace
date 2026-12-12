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

/** 传统模式经 Host/MCP 的经典动作；统一走 `/api/classic/actions`。 */
export type ClassicActionKind =
  | 'classic.m2.draft'
  | 'classic.m2.approve'
  | 'classic.m2.reject'
  | 'classic.m3.release'
  | 'classic.m4.replace'
  | 'classic.m5.issue'
  | 'classic.m6.adopt'
  | 'classic.m6.export'
  | 'classic.m7.predict'
  | 'classic.m7.transferAdopt'
  | 'classic.m7.transferReject';

export type ActionKind =
  | 'e0.approve'
  | 'e0.reject'
  | 'q4.release'
  | 'assortment.replace'
  | 'transfer.adopt'
  | 'transfer.reject'
  | 'governance.adopt'
  | 'governance.export'
  | ClassicActionKind;

export type Quadrant = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type CrowdMode = 'main' | 'seed';

export type M2Filter = 'all' | 'v1' | 'v2';

export type M4Mode = 'store' | 'live';

export type M7Tab = 'pathA' | 'pathB' | 'dual';

export interface ClassicDraftPayload {
  readonly physical_inference: string;
  readonly continuation_proof: string | null;
  readonly live_demo_checklist: readonly string[];
}

/** 传统模式选择态：与共享台账/轨迹/消息并存于同一 store。 */
export interface ClassicState {
  readonly entityId: string;
  readonly crowdMode: CrowdMode;
  readonly compareIds: readonly string[];
  readonly m2SkuId: string;
  readonly m2Filter: M2Filter;
  readonly m3Path: 'A' | 'B';
  readonly m3EntityId: string;
  readonly m3SkuId: string;
  readonly m4EntityId: string;
  readonly m4Mode: M4Mode;
  readonly m4Batch: string;
  readonly m4TargetSlots: number;
  readonly m4Ids: readonly string[];
  readonly m5SkuId: string;
  readonly m5EntityId: string;
  readonly m5Channel: string;
  readonly m5Crowd: string;
  readonly m5MultiCrowds: readonly string[];
  readonly m5DraftIdx: number;
  readonly m5Discount: number;
  readonly m6SkuId: string;
  readonly m7Tab: M7Tab;
  readonly m7PathASkuId: string;
  readonly m7PathBSkuId: string;
  readonly m7DualSkuId: string;
}

/** 传统模式动作的 Host 回执摘要：用于把审批/放行/签发结果同步回两套视图。 */
export interface ClassicOutcome {
  readonly kind: ActionKind;
  readonly ok: boolean;
  readonly objectId?: string;
  readonly status?: CardInstance['status'];
  readonly data?: unknown;
  /** 失败语义：前台只折叠展示，主屏保持运营白话。 */
  readonly error?: string;
  readonly errorCode?: string;
  /** 回执落地时的共享事件序号，用于和工具轨迹比较先后。 */
  readonly at: number;
}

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
  readonly classic: ClassicState;
  /** 传统模式动作回执（只保存最近 24 条，用于跨视图同步与单款状态判定）。 */
  readonly classicOutcomes: readonly ClassicOutcome[];
}

export interface ActionResult {
  readonly ok: boolean;
  readonly kind: ActionKind;
  readonly summary: string;
  readonly cardKey?: string;
  readonly status?: CardInstance['status'];
  readonly objectId?: string;
  readonly error?: string;
  readonly errorCode?: string;
  readonly data?: unknown;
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
  readonly skuId?: string;
  readonly targetSlots?: number;
  readonly channel?: string;
  readonly discount?: number;
  readonly crowd?: string;
  readonly benefitId?: string;
  readonly benefitText?: string;
  readonly word?: string;
  readonly draftPayload?: ClassicDraftPayload;
  readonly scene?: string;
  readonly productIds?: readonly string[];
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