import { describe, expect, it } from 'vitest';
import { SeqGate, createSseParser, parseAoEvent } from './sse';
import type { SseFrame } from './sse';
import type { PresentationEvent } from '@/types';

function delta(seq: number, text: string): PresentationEvent {
  return { type: 'text.delta', seq, sessionId: 'S', requestId: 'R', text };
}

function framesOf(chunks: readonly string[]): SseFrame[] {
  const frames: SseFrame[] = [];
  const parser = createSseParser((frame) => frames.push(frame));
  for (const chunk of chunks) parser.push(chunk);
  parser.end();
  return frames;
}

describe('SSE 解析器', () => {
  it('跨任意 chunk 边界解析 event/data，并支持 CRLF 与多行 data', () => {
    const raw =
      'event: AO_EVENT\r\ndata: {"type":"text.delta","seq":1,\r\ndata: "sessionId":"S","requestId":"R","text":"你"}\r\n\r\n';
    const chunks = raw.match(/[\s\S]{1,7}/g) ?? [];
    const frames = framesOf(chunks);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.event).toBe('AO_EVENT');
    expect(JSON.parse(frames[0]?.data ?? '')).toMatchObject({ type: 'text.delta', seq: 1 });
  });

  it('忽略注释与心跳，不把非 AO_EVENT 帧当业务事件', () => {
    const frames = framesOf([': ping\n\n', 'event: OTHER\ndata: {"x":1}\n\n', 'data: no-event\n\n']);
    expect(frames.map((frame) => frame.event)).toEqual(['OTHER', 'message']);
  });

  it('无 data 的帧不产生回调，尾部残帧在 end() 后丢弃', () => {
    const frames = framesOf(['event: AO_EVENT\n\n', 'event: AO_EVENT\ndata: {"type":"x"']);
    expect(frames).toEqual([]);
  });

  it('解析合法 AO 事件，拒绝非法 JSON 与非对象', () => {
    expect(parseAoEvent('{"type":"text.delta","seq":2}')).toMatchObject({ type: 'text.delta', seq: 2 });
    expect(parseAoEvent('not-json')).toBeNull();
    expect(parseAoEvent('{"type":"text.delta"}')).toBeNull();
    expect(parseAoEvent('[1,2]')).toBeNull();
  });
});

describe('SeqGate 顺序与去重', () => {
  it('乱序到达时按 seq 连续释放，重复 seq 只释放一次', () => {
    const gate = new SeqGate(0);
    expect(gate.push(delta(3, 'c'))).toEqual([]);
    expect(gate.push(delta(1, 'a')).map((event) => event.seq)).toEqual([1]);
    expect(gate.push(delta(1, 'a'))).toEqual([]);
    const flushed = gate.push(delta(2, 'b'));
    expect(flushed.map((event) => event.seq)).toEqual([2, 3]);
    expect(gate.lastSeq).toBe(3);
  });

  it('重连回放中旧事件被丢弃，新事件继续推进', () => {
    const gate = new SeqGate(5);
    expect(gate.push(delta(4, 'old'))).toEqual([]);
    expect(gate.push(delta(6, 'new')).map((event) => event.seq)).toEqual([6]);
    gate.reset(10);
    expect(gate.push(delta(11, 'after-reset')).map((event) => event.seq)).toEqual([11]);
  });
});