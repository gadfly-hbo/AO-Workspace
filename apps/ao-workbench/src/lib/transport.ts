import { connectSse } from '@/lib/sse';
import type {
  ActionResult,
  ActionRequest,
  PresentationEvent,
  SessionInfo,
  WorkbenchTransport,
} from '@/types';

export interface HttpTransportOptions {
  readonly baseUrl?: string;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    if (typeof body.error === 'string' && body.error !== '') return body.error;
    if (typeof body.message === 'string' && body.message !== '') return body.message;
  } catch {
    // 非 JSON 错误体回落到状态码
  }
  return `请求失败（HTTP ${String(response.status)}）`;
}

/** 浏览器侧唯一 HTTP/SSE 通道：所有写操作经 Host 桥接，不直连文件或数据库。 */
export function createHttpTransport(options: HttpTransportOptions = {}): WorkbenchTransport {
  const base = options.baseUrl ?? '';
  let controller: AbortController | null = null;
  let eventHandler: ((event: PresentationEvent) => void) | null = null;
  let statusHandler: ((status: 'open' | 'closed') => void) | null = null;
  let lastSeq = 0;

  const open = (): void => {
    if (eventHandler === null || statusHandler === null) return;
    controller?.abort();
    const current = new AbortController();
    controller = current;
    void connectSse({
      url: `${base}/api/events?after=${String(lastSeq)}`,
      signal: current.signal,
      onEvent: (event) => {
        lastSeq = Math.max(lastSeq, event.seq);
        eventHandler?.(event);
      },
      onStatus: (status) => {
        statusHandler?.(status);
      },
    }).finally(() => {
      if (controller === current) controller = null;
    });
  };

  return {
    subscribe(onEvent, onStatus) {
      eventHandler = onEvent;
      statusHandler = onStatus;
      open();
      return () => {
        controller?.abort();
        controller = null;
        eventHandler = null;
        statusHandler = null;
      };
    },
    reconnect() {
      open();
    },
    async sendPrompt(text) {
      const response = await fetch(`${base}/api/prompt`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const body = (await response.json()) as { requestId?: string };
      return body.requestId === undefined ? {} : { requestId: body.requestId };
    },
    async runAction(request: ActionRequest) {
      // 传统模式动作统一走经典动作 API；智能助手卡片动作仍走 /api/actions。
      const path = request.kind.startsWith('classic.') ? '/api/classic/actions' : '/api/actions';
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok) throw new Error(await readError(response));
      return (await response.json()) as ActionResult;
    },
    async getStatus() {
      const response = await fetch(`${base}/api/status`);
      if (!response.ok) throw new Error(await readError(response));
      return (await response.json()) as SessionInfo;
    },
    async clear() {
      const response = await fetch(`${base}/api/session/clear`, { method: 'POST' });
      if (!response.ok) throw new Error(await readError(response));
    },
  };
}