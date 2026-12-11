import type { PresentationEvent } from '@/types';

export interface SseFrame {
  readonly event: string;
  readonly data: string;
  readonly id?: string;
}

const EVENT_TYPES = new Set([
  'text.delta',
  'tool.call',
  'tool.result',
  'card.render',
  'runtime.mutated',
  'message.final',
  'run.settled',
]);

/** 增量 SSE 行解析：兼容任意 chunk 边界、CRLF、多行 data 与注释心跳。 */
export function createSseParser(onFrame: (frame: SseFrame) => void): {
  push(chunk: string): void;
  end(): void;
} {
  let buffer = '';
  let eventName = 'message';
  let dataLines: string[] = [];
  let id: string | undefined;

  const dispatch = (): void => {
    if (dataLines.length > 0) {
      onFrame({ event: eventName, data: dataLines.join('\n'), ...(id === undefined ? {} : { id }) });
    }
    eventName = 'message';
    dataLines = [];
    id = undefined;
  };

  const consumeLine = (rawLine: string): void => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value;
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id') id = value;
  };

  return {
    push(chunk: string): void {
      buffer += chunk;
      for (;;) {
        const newline = buffer.indexOf('\n');
        if (newline === -1) break;
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        consumeLine(line);
      }
    },
    end(): void {
      buffer = '';
      eventName = 'message';
      dataLines = [];
      id = undefined;
    },
  };
}

export function parseAoEvent(data: string): PresentationEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record['seq'] !== 'number' || !Number.isInteger(record['seq']) || record['seq'] <= 0) {
    return null;
  }
  if (typeof record['type'] !== 'string' || !EVENT_TYPES.has(record['type'])) return null;
  return parsed as PresentationEvent;
}

/** 按 seq 连续释放并去重：乱序/重放事件不会打乱对话与台账。 */
export class SeqGate {
  private last: number;
  private readonly pending = new Map<number, PresentationEvent>();

  constructor(lastSeq = 0) {
    this.last = lastSeq;
  }

  get lastSeq(): number {
    return this.last;
  }

  push(event: PresentationEvent): PresentationEvent[] {
    if (event.seq <= this.last || this.pending.has(event.seq)) return [];
    this.pending.set(event.seq, event);
    const ready: PresentationEvent[] = [];
    for (;;) {
      const next = this.pending.get(this.last + 1);
      if (next === undefined) break;
      this.pending.delete(this.last + 1);
      this.last += 1;
      ready.push(next);
    }
    return ready;
  }

  reset(lastSeq: number): void {
    this.last = lastSeq;
    this.pending.clear();
  }
}

export interface ConnectSseOptions {
  readonly url: string;
  readonly signal: AbortSignal;
  readonly onEvent: (event: PresentationEvent) => void;
  readonly onStatus: (status: 'open' | 'closed') => void;
  readonly onError?: (message: string) => void;
  readonly retryDelayMs?: number;
  readonly fetchImpl?: typeof fetch;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** 浏览器 SSE 消费：显式状态、断线重连；不静默伪造任何 Host 事件。 */
export async function connectSse(options: ConnectSseOptions): Promise<void> {
  const { url, signal, onEvent, onStatus, onError } = options;
  const doFetch = options.fetchImpl ?? fetch;
  const retryDelayMs = options.retryDelayMs ?? 1_500;

  while (!signal.aborted) {
    try {
      const response = await doFetch(url, {
        signal,
        headers: { accept: 'text/event-stream' },
        cache: 'no-store',
      });
      if (!response.ok || response.body === null) {
        throw new Error(`SSE HTTP ${String(response.status)}`);
      }
      onStatus('open');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser((frame) => {
        if (frame.event !== 'AO_EVENT') return;
        const event = parseAoEvent(frame.data);
        if (event === null) {
          onError?.('收到无法解析的 Host 事件，已忽略');
          return;
        }
        onEvent(event);
      });
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.end();
    } catch (error) {
      if (signal.aborted) return;
      onError?.(error instanceof Error ? error.message : String(error));
    }
    if (signal.aborted) return;
    onStatus('closed');
    await abortableSleep(retryDelayMs, signal);
  }
}