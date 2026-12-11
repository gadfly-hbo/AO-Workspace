import { describe, expect, it } from 'vitest';
import {
  CARD_TYPES,
  PRESENTATION_EVENT_TYPES,
  RUN_OUTCOMES,
  isCardType,
  isPresentationEventType,
  toSse,
} from './events.js';
import type { PresentationEvent } from './events.js';
import { createSecretRedactor } from './redactor.js';

const BASE = { sessionId: 'SESSION-1', requestId: 'REQ-1' } as const;
const TRACE = {
  dda_contract_version: '1.0.0',
  dda_snapshot_id: 'SNAP-SYN-01',
  doa_contract_version: '1.0.0',
  ao_rule_version: 'ao-rules-v2.0.0',
  external_model_version: 'N/A',
  ao_code_version: '0.1.0',
  executed_at: '2026-12-11T00:00:00.000Z',
} as const;

const EVENTS: readonly PresentationEvent[] = [
  { seq: 1, type: 'text.delta', ...BASE, text: '你好' },
  {
    seq: 2,
    type: 'tool.call',
    ...BASE,
    callId: 'c1',
    server: 'ao-runtime-mcp',
    tool: 'ao_check_audience_and_pls',
    args: { entity_type: 'shop' },
  },
  {
    seq: 3,
    type: 'tool.result',
    ...BASE,
    callId: 'c1',
    ok: true,
    durationMs: 12,
    result: { ok: true, data: {} },
    traceability: TRACE,
  },
  {
    seq: 4,
    type: 'card.render',
    ...BASE,
    cardType: 'WorkOrderCard',
    payload: { workorder_code: 'WO-1' },
    requiresHumanAction: false,
  },
  {
    seq: 5,
    type: 'runtime.mutated',
    table: 'ao_pls_assessment_snapshot',
    recordId: 'ASSESS-SYN-0001',
    action: 'insert',
    summary: '写入快照',
    traceability: TRACE,
  },
  { seq: 6, type: 'message.final', ...BASE, text: '完成' },
  {
    seq: 7,
    type: 'run.settled',
    ...BASE,
    outcome: 'failed',
    error: { code: 'configuration_changed', message: '配置切换' },
  },
];

describe('PresentationEvent 协议（H05）', () => {
  it('只允许 7 类事件与 5 类卡片', () => {
    expect(PRESENTATION_EVENT_TYPES).toEqual([
      'text.delta',
      'tool.call',
      'tool.result',
      'card.render',
      'runtime.mutated',
      'message.final',
      'run.settled',
    ]);
    expect(CARD_TYPES).toEqual([
      'E0ApprovalCard',
      'Q4InterceptCard',
      'AssortmentHealthCard',
      'WorkOrderCard',
      'TransferAuditCard',
    ]);
    expect(RUN_OUTCOMES).toEqual(['completed', 'cancelled', 'failed']);
    expect(isPresentationEventType('text.delta')).toBe(true);
    expect(isPresentationEventType('assistant.thinking')).toBe(false);
    expect(isCardType('Q4InterceptCard')).toBe(true);
    expect(isCardType('UnknownCard')).toBe(false);
  });

  it('toSse 固定输出 event: AO_EVENT + 单行 JSON + 空行', () => {
    for (const event of EVENTS) {
      const output = toSse(event);
      expect(output.startsWith('event: AO_EVENT\ndata: ')).toBe(true);
      expect(output.endsWith('\n\n')).toBe(true);
      const dataLine = output.slice('event: AO_EVENT\ndata: '.length, -2);
      expect(dataLine.includes('\n')).toBe(false);
      expect(JSON.parse(dataLine)).toEqual(event);
    }
  });

  it('toSse 在写出前对所有字段脱敏', () => {
    const secret = 'sk-sse-SECRET-123';
    const event: PresentationEvent = {
      seq: 9,
      type: 'tool.result',
      ...BASE,
      callId: 'c9',
      ok: false,
      result: { error: { message: `token=${secret}` } },
    };
    const output = toSse(event, { redactor: createSecretRedactor([secret]) });
    expect(output).not.toContain(secret);
    expect(output).toContain('[密钥已隐藏]');
    const parsed = JSON.parse(output.slice('event: AO_EVENT\ndata: '.length, -2)) as PresentationEvent;
    expect(JSON.stringify(parsed)).not.toContain(secret);
  });

  it('7 类事件序号单调递增且类型不重复', () => {
    const seqs = EVENTS.map((event) => event.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(EVENTS.map((event) => event.type)).size).toBe(7);
  });
});