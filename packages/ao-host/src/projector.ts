/**
 * Pi 会话事件 / 运行态事件 → 7 类 PresentationEvent 的投影（spec §5）。
 *
 * - 文本增量经滑动窗口 redactor，跨 chunk 的密钥不会漏出；
 * - 工具 call/result 只投影 15 个 AO MCP 工具，保留耗时与完整溯源；
 * - 卡片在工具结果后按 5 类映射追加；
 * - `runtime.mutated` 直接来自注入/自建的共享事件总线；
 * - 中断丢弃 pending 前缀，正常结束 flush 占位。
 */
import type { RuntimeMutatedEvent } from '@ao/core';
import type { AgentSessionEvent } from './sdk.js';
import type {
  CardRender,
  ParsedToolResult,
} from './result.js';
import { parseMcpToolName, parseToolResult, toCardRender } from './result.js';
import type { PresentationEventInput, RunOutcome, SettledError } from './events.js';
import { createSecretRedactor } from './redactor.js';
import type { SecretRedactor } from './redactor.js';

export interface ProjectorRunContext {
  readonly sessionId: string;
  readonly requestId: string;
}

export interface PresentationProjector {
  bindSession(sessionId: string): void;
  unbindSession(): void;
  startRun(context: ProjectorRunContext): void;
  discardRun(): void;
  settleRun(outcome: RunOutcome, error?: SettledError): void;
  handleSessionEvent(event: AgentSessionEvent): void;
  handleRuntimeEvent(event: RuntimeMutatedEvent): void;
  readonly hasActiveRun: boolean;
}

export interface PresentationProjectorOptions {
  readonly emit: (event: PresentationEventInput) => void;
  readonly secrets: readonly string[];
}

interface ActiveRun extends ProjectorRunContext {
  readonly redactor: SecretRedactor;
  finalText: string | null;
}

interface CallContext extends ProjectorRunContext {
  readonly server: 'upstream-readonly-mcp' | 'ao-runtime-mcp';
  readonly tool: string;
  readonly args: unknown;
}

const EXTERNAL_CALL_ID = /^host-(.+)\/\d+$/;

function assistantText(message: unknown): string | null {
  if (message === null || typeof message !== 'object') return null;
  const record = message as Record<string, unknown>;
  if (record['role'] !== 'assistant' || !Array.isArray(record['content'])) return null;
  let text = '';
  for (const block of record['content']) {
    if (block !== null && typeof block === 'object') {
      const entry = block as Record<string, unknown>;
      if (entry['type'] === 'text' && typeof entry['text'] === 'string') {
        text += entry['text'];
      }
    }
  }
  return text;
}

function resultPayload(parsed: ParsedToolResult): unknown {
  if (!parsed.envelope) return parsed.data;
  return {
    ok: parsed.ok,
    data: parsed.data,
    error: parsed.error,
    traceability: parsed.traceability,
  };
}

export function createPresentationProjector(
  options: PresentationProjectorOptions,
): PresentationProjector {
  const { emit, secrets } = options;
  let run: ActiveRun | null = null;
  let boundSessionId: string | null = null;
  const calls = new Map<string, CallContext>();

  const resolveContext = (callId: string): ProjectorRunContext | null => {
    const external = EXTERNAL_CALL_ID.exec(callId);
    if (external !== null && external[1] !== undefined) {
      const sessionId = run?.sessionId ?? boundSessionId;
      return sessionId === null ? null : { sessionId, requestId: external[1] };
    }
    return run === null ? null : { sessionId: run.sessionId, requestId: run.requestId };
  };

  const emitCard = (card: CardRender, context: ProjectorRunContext): void => {
    emit({
      type: 'card.render',
      sessionId: context.sessionId,
      requestId: context.requestId,
      cardType: card.cardType,
      payload: card.payload,
      requiresHumanAction: card.requiresHumanAction,
    });
  };

  return {
    get hasActiveRun(): boolean {
      return run !== null;
    },

    bindSession(sessionId: string): void {
      boundSessionId = sessionId;
    },

    unbindSession(): void {
      boundSessionId = null;
      calls.clear();
    },

    startRun(context: ProjectorRunContext): void {
      if (run !== null) {
        throw new Error('已有活动 run，不能重复 startRun');
      }
      run = {
        sessionId: context.sessionId,
        requestId: context.requestId,
        redactor: createSecretRedactor(secrets),
        finalText: null,
      };
    },

    discardRun(): void {
      if (run === null) return;
      run.redactor.discard();
      run = null;
      calls.clear();
    },

    settleRun(outcome: RunOutcome, error?: SettledError): void {
      if (run === null) return;
      const active = run;
      run = null;
      for (const [callId, context] of calls) {
        if (context.requestId === active.requestId) calls.delete(callId);
      }
      if (outcome === 'completed') {
        const tail = active.redactor.flush();
        if (tail !== '') {
          emit({
            type: 'text.delta',
            sessionId: active.sessionId,
            requestId: active.requestId,
            text: tail,
          });
        }
        const text = createSecretRedactor(secrets).redact(active.finalText ?? '');
        emit({
          type: 'message.final',
          sessionId: active.sessionId,
          requestId: active.requestId,
          text,
        });
      } else {
        active.redactor.discard();
      }
      emit({
        type: 'run.settled',
        sessionId: active.sessionId,
        requestId: active.requestId,
        outcome,
        ...(error === undefined ? {} : { error }),
      });
    },

    handleSessionEvent(event: AgentSessionEvent): void {
      const type = (event as { type?: string }).type;
      if (type === 'message_update') {
        if (run === null) return;
        const update = event as unknown as {
          assistantMessageEvent?: { type?: string; delta?: unknown };
        };
        if (update.assistantMessageEvent?.type !== 'text_delta') return;
        const delta = update.assistantMessageEvent.delta;
        if (typeof delta !== 'string' || delta === '') return;
        const safe = run.redactor.push(delta);
        if (safe === '') return;
        emit({
          type: 'text.delta',
          sessionId: run.sessionId,
          requestId: run.requestId,
          text: safe,
        });
        return;
      }

      if (type === 'message_end') {
        if (run === null) return;
        const text = assistantText((event as { message?: unknown }).message);
        if (text !== null) run.finalText = text;
        return;
      }

      if (type === 'tool_execution_start') {
        const eventShape = event as unknown as {
          toolCallId: string;
          toolName: string;
          args: unknown;
        };
        const parsed = parseMcpToolName(eventShape.toolName);
        if (parsed === null) return;
        const context = resolveContext(eventShape.toolCallId);
        if (context === null) return;
        calls.set(eventShape.toolCallId, {
          sessionId: context.sessionId,
          requestId: context.requestId,
          server: parsed.server,
          tool: parsed.tool,
          args: eventShape.args,
        });
        emit({
          type: 'tool.call',
          sessionId: context.sessionId,
          requestId: context.requestId,
          callId: eventShape.toolCallId,
          server: parsed.server,
          tool: parsed.tool,
          args: eventShape.args,
        });
        return;
      }

      if (type === 'tool_execution_end') {
        const eventShape = event as unknown as {
          toolCallId: string;
          toolName: string;
          result: unknown;
          isError: boolean;
          durationMs?: number;
        };
        const parsedName = parseMcpToolName(eventShape.toolName);
        if (parsedName === null) return;
        const known = calls.get(eventShape.toolCallId);
        const context = known ?? resolveContext(eventShape.toolCallId);
        if (context === null) return;
        calls.delete(eventShape.toolCallId);
        const server = known?.server ?? parsedName.server;
        const tool = known?.tool ?? parsedName.tool;
        const parsed = parseToolResult(eventShape.result, eventShape.isError);
        emit({
          type: 'tool.result',
          sessionId: context.sessionId,
          requestId: context.requestId,
          callId: eventShape.toolCallId,
          ok: parsed.ok,
          ...(eventShape.durationMs === undefined ? {} : { durationMs: eventShape.durationMs }),
          result: resultPayload(parsed),
          ...(parsed.traceability === null ? {} : { traceability: parsed.traceability }),
        });
        const card = toCardRender({
          server,
          tool,
          args: known?.args ?? null,
          parsed,
        });
        if (card !== null) emitCard(card, context);
      }
    },

    handleRuntimeEvent(event: RuntimeMutatedEvent): void {
      emit({
        type: 'runtime.mutated',
        table: event.table,
        recordId: event.recordId,
        action: event.action,
        summary: event.summary,
        traceability: event.traceability,
      });
    },
  };
}