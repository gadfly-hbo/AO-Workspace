/**
 * 7 类 `PresentationEvent` 与 SSE 序列化（spec §5）。
 *
 * 事件字段名与顺序是前端协议的一部分：只允许下列 7 类，统一带单调 `seq`。
 * `toSse` 固定输出 `event: AO_EVENT\ndata: <JSON>\n\n`，并在写出前做密钥脱敏。
 */
import { redactDeep } from './redactor.js';
import type { SecretRedactor } from './redactor.js';

export const PRESENTATION_EVENT_TYPES = Object.freeze([
  'text.delta',
  'tool.call',
  'tool.result',
  'card.render',
  'runtime.mutated',
  'message.final',
  'run.settled',
] as const);

export type PresentationEventType = (typeof PRESENTATION_EVENT_TYPES)[number];

export const CARD_TYPES = Object.freeze([
  'E0ApprovalCard',
  'Q4InterceptCard',
  'AssortmentHealthCard',
  'WorkOrderCard',
  'TransferAuditCard',
] as const);

export type CardType = (typeof CARD_TYPES)[number];

export const RUN_OUTCOMES = Object.freeze(['completed', 'cancelled', 'failed'] as const);

export type RunOutcome = (typeof RUN_OUTCOMES)[number];

export interface SettledError {
  readonly code: string;
  readonly message: string;
}

export interface TraceabilityShape {
  readonly dda_contract_version: string;
  readonly dda_snapshot_id: string;
  readonly doa_contract_version: string;
  readonly ao_rule_version: string;
  readonly external_model_version: string;
  readonly ao_code_version: string;
  readonly executed_at: string;
}

interface EventBase {
  readonly seq: number;
}

export interface TextDeltaEvent extends EventBase {
  readonly type: 'text.delta';
  readonly sessionId: string;
  readonly requestId: string;
  readonly text: string;
}

export interface ToolCallEvent extends EventBase {
  readonly type: 'tool.call';
  readonly sessionId: string;
  readonly requestId: string;
  readonly callId: string;
  readonly server: string;
  readonly tool: string;
  readonly args: unknown;
}

export interface ToolResultEvent extends EventBase {
  readonly type: 'tool.result';
  readonly sessionId: string;
  readonly requestId: string;
  readonly callId: string;
  readonly ok: boolean;
  readonly durationMs?: number;
  readonly result: unknown;
  readonly traceability?: TraceabilityShape;
}

export interface CardRenderEvent extends EventBase {
  readonly type: 'card.render';
  readonly sessionId: string;
  readonly requestId: string;
  readonly cardType: CardType;
  readonly payload: unknown;
  readonly requiresHumanAction: boolean;
}

export interface RuntimeMutatedPresentationEvent extends EventBase {
  readonly type: 'runtime.mutated';
  readonly table: string;
  readonly recordId: string;
  readonly action: 'insert' | 'update' | 'delete';
  readonly summary: string;
  readonly traceability: TraceabilityShape;
}

export interface MessageFinalEvent extends EventBase {
  readonly type: 'message.final';
  readonly sessionId: string;
  readonly requestId: string;
  readonly text: string;
}

export interface RunSettledEvent extends EventBase {
  readonly type: 'run.settled';
  readonly sessionId: string;
  readonly requestId: string;
  readonly outcome: RunOutcome;
  readonly error?: SettledError;
}

export type PresentationEvent =
  | TextDeltaEvent
  | ToolCallEvent
  | ToolResultEvent
  | CardRenderEvent
  | RuntimeMutatedPresentationEvent
  | MessageFinalEvent
  | RunSettledEvent;

/** 未编号的事件输入；Host 统一补 `seq`。 */
export type PresentationEventInput =
  | Omit<TextDeltaEvent, 'seq'>
  | Omit<ToolCallEvent, 'seq'>
  | Omit<ToolResultEvent, 'seq'>
  | Omit<CardRenderEvent, 'seq'>
  | Omit<RuntimeMutatedPresentationEvent, 'seq'>
  | Omit<MessageFinalEvent, 'seq'>
  | Omit<RunSettledEvent, 'seq'>;

export interface ToSseOptions {
  /** 写出前对每个字符串字段应用同一 redactor（spec §5：所有事件字段写出前脱敏）。 */
  readonly redactor?: SecretRedactor;
}

/**
 * SSE 编码：`event: AO_EVENT\ndata: <JSON>\n\n`。
 * 事件已经是纯 JSON 结构；含不可序列化值时按 JSON 语义抛错，不静默丢弃字段。
 */
export function toSse(event: PresentationEvent, options: ToSseOptions = {}): string {
  const redactor = options.redactor;
  const safe =
    redactor === undefined ? event : redactDeep(event, (text) => redactor.redact(text));
  return `event: AO_EVENT\ndata: ${JSON.stringify(safe)}\n\n`;
}

export function isPresentationEventType(value: unknown): value is PresentationEventType {
  return (
    typeof value === 'string' && (PRESENTATION_EVENT_TYPES as readonly string[]).includes(value)
  );
}

export function isCardType(value: unknown): value is CardType {
  return typeof value === 'string' && (CARD_TYPES as readonly string[]).includes(value);
}