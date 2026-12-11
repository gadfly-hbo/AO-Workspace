import { describe, expect, it } from 'vitest';
import type { RuntimeMutatedEvent } from '@ao/core';
import type { AgentSessionEvent } from './sdk.js';
import { createPresentationProjector } from './projector.js';
import type { PresentationEventInput } from './events.js';

const TRACE = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-01',
  doa_contract_version: '1.0.0',
  ao_rule_version: 'ao-rules-v2.0.0',
  external_model_version: 'N/A',
  ao_code_version: '0.1.0',
  executed_at: '2026-12-11T00:00:00.000Z',
} as const;

function failureEnvelope(code: string, data: unknown = null) {
  return {
    ok: false,
    data,
    error: { code, message: `合成 ${code}`, recovery_action: 'RECOVERY' },
    traceability: TRACE,
  };
}

function piFailure(code: string, data: unknown = null): unknown {
  const text = JSON.stringify(failureEnvelope(code, data));
  return {
    content: [{ type: 'text', text }],
    details: {},
    structuredContent: { content: [{ type: 'text', text }], isError: true },
    isError: true,
  };
}

function sessionEvent(value: unknown): AgentSessionEvent {
  return value as AgentSessionEvent;
}

describe('事件投影（H04/H05/H07）', () => {
  it('文本增量跨 chunk 脱敏；completed 先出 message.final 再出 run.settled', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({
      emit: (event) => emitted.push(event),
      secrets: ['sk-proj-SECRET-123456'],
    });
    projector.bindSession('SESSION-1');
    projector.startRun({ sessionId: 'SESSION-1', requestId: 'REQ-1' });
    projector.handleSessionEvent(
      sessionEvent({
        type: 'message_update',
        message: { role: 'assistant', content: [] },
        assistantMessageEvent: { type: 'text_delta', delta: '你好 sk-proj-' },
      }),
    );
    projector.handleSessionEvent(
      sessionEvent({
        type: 'message_update',
        message: { role: 'assistant', content: [] },
        assistantMessageEvent: { type: 'text_delta', delta: 'SECRET-123456 结束' },
      }),
    );
    projector.handleSessionEvent(
      sessionEvent({
        type: 'message_end',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: '你好 sk-proj-SECRET-123456 结束' }],
        },
      }),
    );
    projector.settleRun('completed');

    const deltas = emitted.filter((event) => event.type === 'text.delta');
    expect(deltas.map((event) => (event as { text: string }).text).join('')).toBe(
      '你好 [密钥已隐藏] 结束',
    );
    const final = emitted.find((event) => event.type === 'message.final');
    expect(final).toEqual({
      type: 'message.final',
      sessionId: 'SESSION-1',
      requestId: 'REQ-1',
      text: '你好 [密钥已隐藏] 结束',
    });
    const settled = emitted.at(-1);
    expect(settled).toEqual({
      type: 'run.settled',
      sessionId: 'SESSION-1',
      requestId: 'REQ-1',
      outcome: 'completed',
    });
    expect(JSON.stringify(emitted)).not.toContain('SECRET-123456');
  });

  it('cancelled 丢弃 pending，不输出 message.final', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({
      emit: (event) => emitted.push(event),
      secrets: ['sk-proj-SECRET-123456'],
    });
    projector.startRun({ sessionId: 'S', requestId: 'R' });
    projector.handleSessionEvent(
      sessionEvent({
        type: 'message_update',
        message: {},
        assistantMessageEvent: { type: 'text_delta', delta: '尾部 sk-proj-SEC' },
      }),
    );
    projector.settleRun('cancelled');
    expect(emitted.some((event) => event.type === 'message.final')).toBe(false);
    expect(emitted.at(-1)).toEqual({
      type: 'run.settled',
      sessionId: 'S',
      requestId: 'R',
      outcome: 'cancelled',
    });
    expect(JSON.stringify(emitted)).not.toContain('sk-proj-SEC');
  });

  it('工具 call/result 保留耗时、完整 7 项溯源，并追加 Q4 卡片', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({ emit: (event) => emitted.push(event), secrets: [] });
    projector.bindSession('SESSION-1');
    projector.startRun({ sessionId: 'SESSION-1', requestId: 'REQ-1' });
    const toolName = 'mcp__ao_runtime_mcp__ao_eval_map_and_push';
    projector.handleSessionEvent(
      sessionEvent({
        type: 'tool_execution_start',
        toolCallId: 'call-1',
        toolName,
        args: { product_id: 'PROD-SYN-26Q4-014', push_target: 'M5' },
      }),
    );
    projector.handleSessionEvent(
      sessionEvent({
        type: 'tool_execution_end',
        toolCallId: 'call-1',
        toolName,
        result: piFailure('Q4_INTERCEPT_REQUIRED', { min_reason_chars: 10 }),
        isError: true,
        durationMs: 42,
      }),
    );

    const call = emitted.find((event) => event.type === 'tool.call');
    expect(call).toMatchObject({
      sessionId: 'SESSION-1',
      requestId: 'REQ-1',
      callId: 'call-1',
      server: 'ao-runtime-mcp',
      tool: 'ao_eval_map_and_push',
    });
    const result = emitted.find((event) => event.type === 'tool.result') as unknown as {
      ok: boolean;
      durationMs: number;
      result: { error: { code: string; recovery_action: string } };
      traceability: Record<string, string>;
    };
    expect(result.ok).toBe(false);
    expect(result.durationMs).toBe(42);
    expect(result.result.error.code).toBe('Q4_INTERCEPT_REQUIRED');
    expect(result.result.error.recovery_action).toBe('RECOVERY');
    expect(Object.keys(result.traceability)).toHaveLength(7);
    const card = emitted.find((event) => event.type === 'card.render') as {
      cardType: string;
      requiresHumanAction: boolean;
    };
    expect(card.cardType).toBe('Q4InterceptCard');
    expect(card.requiresHumanAction).toBe(true);
  });

  it('只投影 15 个 AO MCP 工具，忽略非 AO 工具事件', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({ emit: (event) => emitted.push(event), secrets: [] });
    projector.startRun({ sessionId: 'S', requestId: 'R' });
    projector.handleSessionEvent(
      sessionEvent({
        type: 'tool_execution_start',
        toolCallId: 'call-read',
        toolName: 'read',
        args: { path: 'x' },
      }),
    );
    projector.handleSessionEvent(
      sessionEvent({
        type: 'tool_execution_end',
        toolCallId: 'call-read',
        toolName: 'read',
        result: { content: [] },
        isError: false,
      }),
    );
    expect(emitted).toEqual([]);
  });

  it('人工卡片动作（host-<requestId>/n）归属到外部 requestId，并绑定当前 session', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({ emit: (event) => emitted.push(event), secrets: [] });
    projector.bindSession('SESSION-EXT');
    const toolName = 'mcp__ao_runtime_mcp__ao_check_audience_and_pls';
    projector.handleSessionEvent(
      sessionEvent({
        type: 'tool_execution_start',
        toolCallId: 'host-REQ-EXT/1',
        toolName,
        args: { entity_type: 'shop' },
      }),
    );
    expect(emitted[0]).toMatchObject({
      type: 'tool.call',
      sessionId: 'SESSION-EXT',
      requestId: 'REQ-EXT',
    });
  });

  it('runtime.mutated 原样投影（table/recordId/action/summary/traceability）', () => {
    const emitted: PresentationEventInput[] = [];
    const projector = createPresentationProjector({ emit: (event) => emitted.push(event), secrets: [] });
    const event: RuntimeMutatedEvent = {
      type: 'runtime.mutated',
      table: 'ao_pls_assessment_snapshot',
      recordId: 'ASSESS-SYN-0001',
      action: 'insert',
      summary: '写入快照',
      traceability: TRACE,
    };
    projector.handleRuntimeEvent(event);
    expect(emitted).toEqual([
      {
        type: 'runtime.mutated',
        table: 'ao_pls_assessment_snapshot',
        recordId: 'ASSESS-SYN-0001',
        action: 'insert',
        summary: '写入快照',
        traceability: TRACE,
      },
    ]);
  });
});