#!/usr/bin/env node
/**
 * `@ao/host` 构建产物真实入口冒烟（Issue #11 / H02-H09）。
 *
 * 使用本地合成 OpenAI-compatible SSE Provider（仅 127.0.0.1），通过公开
 * `createAoPiHost` 完成 open → prompt → executeTool → close，断言：
 * - 6 个 AO Skills 与 15 个真实 MCP 工具进入唯一活动会话；
 * - prompt 产生流式文本、终文与 run.settled；
 * - 真实运行态工具产生 tool.call / tool.result / runtime.mutated；
 * - 所有事件带单调 seq，SSE 使用 AO_EVENT，且合成 API key 不出现在事件中。
 *
 * 运行库、契约与 session 均使用仓库外临时目录；无外网、无真实业务数据。
 */
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNTHETIC_DDA_CONTRACT } from '@ao/mcp';
import { createAoPiHost, toSse } from '../dist/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const HOST_DIR = resolve(HERE, '..');
const REPO_ROOT = resolve(HOST_DIR, '..', '..');
const API_KEY = 'sk-ao-host-smoke-SYNTHETIC-DO-NOT-LEAK';
const OVERALL_TIMEOUT_MS = 60_000;

function fail(message) {
  console.error(`[host-smoke] FAIL: ${message.replaceAll(API_KEY, '[密钥已隐藏]')}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function writeSseChunk(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function completionChunk(delta, finishReason = null) {
  return {
    id: 'chatcmpl-ao-host-smoke',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'ao-smoke-1',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

async function startSyntheticProvider() {
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'not found' } }));
        return;
      }
      void raw;
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      writeSseChunk(res, completionChunk({ role: 'assistant', content: '合成冒烟：' }));
      writeSseChunk(res, completionChunk({ content: 'Host 已连接真实 AO MCP 工具。' }));
      writeSseChunk(res, completionChunk({}, 'stop'));
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  assert(address !== null && typeof address !== 'string', '合成 Provider 未能监听端口');
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolveClose, reject) => {
        server.close((error) => (error ? reject(error) : resolveClose()));
      });
    },
  };
}

const tempRoot = mkdtempSync(join(tmpdir(), 'ao-host-smoke-'));
const overallTimer = setTimeout(() => fail(`整体超时（${OVERALL_TIMEOUT_MS}ms）`), OVERALL_TIMEOUT_MS);
overallTimer.unref?.();
let provider;
let host;

try {
  const contractPath = join(tempRoot, 'dda-contract.json');
  writeFileSync(contractPath, JSON.stringify(SYNTHETIC_DDA_CONTRACT), 'utf8');
  provider = await startSyntheticProvider();
  host = createAoPiHost({
    runtimeDbPath: join(tempRoot, 'runtime.db'),
    ddaContractPath: contractPath,
    skillsDir: join(REPO_ROOT, 'skills'),
    cwd: tempRoot,
    persistSessions: false,
    model: {
      provider: 'ao-smoke-provider',
      modelId: 'ao-smoke-1',
      apiKey: API_KEY,
      providerConfig: {
        name: 'AO Smoke Provider',
        api: 'openai-completions',
        baseUrl: provider.baseUrl,
        models: [
          {
            id: 'ao-smoke-1',
            name: 'AO Smoke 1',
            api: 'openai-completions',
            baseUrl: provider.baseUrl,
            reasoning: false,
            input: ['text'],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: 128_000,
            maxTokens: 4_096,
          },
        ],
      },
    },
  });

  const events = [];
  host.subscribe((event) => events.push(event));
  const opened = await host.open();
  assert(opened.skills.length === 6, `Skill 数量应为 6，实际 ${opened.skills.length}`);
  assert(opened.tools.length === 15, `工具数量应为 15，实际 ${opened.tools.length}`);
  assert(host.status.active && host.status.sessionId === opened.sessionId, 'Host 活动会话状态异常');

  const prompt = await host.prompt('合成冒烟：确认 Host 可访问 AO 工具');
  assert(prompt.outcome === 'completed', `prompt 应 completed，实际 ${prompt.outcome}`);
  assert(events.some((event) => event.type === 'text.delta'), '缺少 text.delta');
  assert(events.some((event) => event.type === 'message.final'), '缺少 message.final');
  assert(events.some((event) => event.type === 'run.settled'), '缺少 run.settled');

  events.length = 0;
  const tool = await host.executeTool({
    server: 'ao-runtime-mcp',
    tool: 'ao_check_audience_and_pls',
    args: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', view_mode: 'sensitive' },
  });
  assert(tool.ok, '真实 M1 工具调用应成功');
  assert(events.some((event) => event.type === 'tool.call'), '缺少 tool.call');
  assert(events.some((event) => event.type === 'tool.result'), '缺少 tool.result');
  assert(events.some((event) => event.type === 'runtime.mutated'), '缺少 runtime.mutated');

  const seqs = events.map((event) => event.seq);
  assert(seqs.every((seq, index) => index === 0 || seq > seqs[index - 1]), '事件 seq 必须严格单调递增');
  assert(!JSON.stringify(events).includes(API_KEY), '事件中泄露了合成 API key');
  assert(toSse(events[0]).startsWith('event: AO_EVENT\ndata: '), 'SSE 事件名应为 AO_EVENT');

  await host.close();
  host = undefined;
  console.log('[host-smoke] OK: 构建产物真实 Host 入口完成 open / prompt / executeTool / close（6 Skills、15 工具、SSE 与共享运行态事件通过）');
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  clearTimeout(overallTimer);
  if (host !== undefined) {
    try {
      await host.close();
    } catch {
      // 清理失败不覆盖原始冒烟错误
    }
  }
  if (provider !== undefined) {
    try {
      await provider.close();
    } catch {
      // 清理失败不覆盖原始冒烟错误
    }
  }
  rmSync(tempRoot, { recursive: true, force: true });
}
