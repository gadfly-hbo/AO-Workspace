/**
 * 测试支撑：本地合成模型端点 + Host 夹具。
 *
 * 这里不是产品代码：只被 `*.test.ts` 引用。
 * - 启动 127.0.0.1 上的 OpenAI-compatible SSE 端点，绝不访问外网；
 * - 运行库、契约、session 目录都在系统临时目录（仓库工作树之外），测试结束删除。
 */
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNTHETIC_DDA_CONTRACT } from '@ao/mcp';
import type { AoPiHostOptions, AoPiModelConfig } from './host.js';

export const TEST_API_KEY = 'sk-ao-host-TESTKEY-DO-NOT-LEAK-9f3c';

export type MockModelMode = 'complete' | 'hold' | 'error';

export interface MockModelRequest {
  readonly url: string;
  readonly body: Record<string, unknown>;
}

export interface MockModelServer {
  readonly baseUrl: string;
  readonly requests: readonly MockModelRequest[];
  readonly mode: MockModelMode;
  setMode(mode: MockModelMode): void;
  release(): void;
  close(): Promise<void>;
}

function writeSseChunk(res: ServerResponse, payload: Record<string, unknown>): void {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function completionChunk(delta: Record<string, unknown>, finishReason: string | null): Record<string, unknown> {
  return {
    id: 'chatcmpl-ao-mock',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'ao-mock-1',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

export async function startMockModelServer(
  initialMode: MockModelMode = 'complete',
): Promise<MockModelServer> {
  let mode = initialMode;
  let releaseHold: (() => void) | null = null;
  const requests: MockModelRequest[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (chunk: Buffer | string) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'not found' } }));
        return;
      }
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        body = {};
      }
      requests.push({ url: req.url, body });
      if (mode === 'error') {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'synthetic provider failure' } }));
        return;
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      writeSseChunk(res, completionChunk({ role: 'assistant', content: '合成回复：' }, null));
      writeSseChunk(
        res,
        completionChunk({ content: `已按 AO 合成数据完成检查。密钥回声：${TEST_API_KEY}` }, null),
      );
      if (mode === 'hold') {
        releaseHold = () => {
          writeSseChunk(res, completionChunk({}, 'stop'));
          res.write('data: [DONE]\n\n');
          res.end();
        };
        return;
      }
      writeSseChunk(res, completionChunk({}, 'stop'));
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('mock model server 未能监听端口');
  }
  return {
    baseUrl: `http://127.0.0.1:${String(address.port)}/v1`,
    requests,
    get mode(): MockModelMode {
      return mode;
    },
    setMode(next: MockModelMode): void {
      mode = next;
    },
    release(): void {
      releaseHold?.();
      releaseHold = null;
    },
    async close(): Promise<void> {
      releaseHold?.();
      releaseHold = null;
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    },
  };
}

export function mockModelConfig(server: MockModelServer, apiKey: string = TEST_API_KEY): AoPiModelConfig {
  return {
    provider: 'ao-test-provider',
    modelId: 'ao-mock-1',
    apiKey,
    providerConfig: {
      name: 'AO Test Provider',
      api: 'openai-completions',
      baseUrl: server.baseUrl,
      models: [
        {
          id: 'ao-mock-1',
          name: 'AO Mock 1',
          api: 'openai-completions',
          baseUrl: server.baseUrl,
          reasoning: false,
          input: ['text'],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 128_000,
          maxTokens: 4_096,
        },
      ],
    },
  };
}

export interface HostFixture {
  readonly dir: string;
  readonly runtimeDbPath: string;
  readonly contractPath: string;
  readonly skillsDir: string;
  readonly sessionDir: string;
  setModel(next: AoPiModelConfig): void;
  options(overrides?: Partial<AoPiHostOptions>): AoPiHostOptions;
  cleanup(): Promise<void>;
}

export function createHostFixture(repoRoot: string): HostFixture {
  const dir = mkdtempSync(join(tmpdir(), 'ao-host-it-'));
  const runtimeDbPath = join(dir, 'runtime.db');
  const contractPath = join(dir, 'dda-contract.json');
  writeFileSync(contractPath, JSON.stringify(SYNTHETIC_DDA_CONTRACT), 'utf8');
  const skillsDir = join(repoRoot, 'skills');
  const sessionDir = join(dir, 'ao-pi-sessions');
  let model: AoPiModelConfig | null = null;

  return {
    dir,
    runtimeDbPath,
    contractPath,
    skillsDir,
    sessionDir,
    setModel(next: AoPiModelConfig): void {
      model = next;
    },
    options(overrides: Partial<AoPiHostOptions> = {}): AoPiHostOptions {
      if (model === null) throw new Error('测试未设置 model');
      return {
        runtimeDbPath,
        ddaContractPath: contractPath,
        skillsDir,
        model,
        cwd: dir,
        sessionDir,
        persistSessions: false,
        ...overrides,
      };
    },
    async cleanup(): Promise<void> {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));