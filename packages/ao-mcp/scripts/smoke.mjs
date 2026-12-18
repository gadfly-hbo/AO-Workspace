/**
 * `ao-mcp` 真实 stdio 冒烟（spec §9.6 / §9.8）。
 *
 * 以子进程方式启动**构建产物** `dist/bin/upstream-readonly-mcp.js` 与
 * `dist/bin/ao-runtime-mcp.js`，走 stdin/stdout JSON-RPC：
 * `initialize` → `notifications/initialized` → `tools/list` → `tools/call`。
 * 断言工具数量（10 / 13，含召回试点工具）与一次成功调用；任一失败即非 0 退出。
 *
 * 全合成数据、临时 `AO_RUNTIME_DB_PATH`（仓库外）并在结束时清理；无网络出网。
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UPSTREAM_BIN = join(HERE, '..', 'dist', 'bin', 'upstream-readonly-mcp.js');
const RUNTIME_BIN = join(HERE, '..', 'dist', 'bin', 'ao-runtime-mcp.js');
const PROTOCOL_VERSION = '2024-11-05';
const REQUEST_TIMEOUT_MS = 15000;
const OVERALL_TIMEOUT_MS = 60000;

function fail(message) {
  console.error(`[smoke] FAIL: ${message}`);
  process.exit(1);
}

const overallTimer = setTimeout(() => {
  fail(`整体超时（${OVERALL_TIMEOUT_MS}ms）`);
}, OVERALL_TIMEOUT_MS);
overallTimer.unref?.();

/** 启动一个 stdio MCP Server 子进程并返回 JSON-RPC 客户端。 */
function startServer(scriptPath, env) {
  const child = spawn(process.execPath, [scriptPath], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = {
    child,
    nextId: 1,
    pending: new Map(),
    stderr: '',
    exited: false,
  };
  child.stdout.setEncoding('utf8');
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let index = buffer.indexOf('\n');
    while (index >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      index = buffer.indexOf('\n');
      if (line.length === 0) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        fail(`stdout 出现非 JSON-RPC 行：${line.slice(0, 200)}`);
      }
      const resolve = client.pending.get(message.id);
      if (resolve !== undefined) {
        client.pending.delete(message.id);
        resolve(message);
      }
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    client.stderr += chunk;
  });
  child.on('exit', (code, signal) => {
    client.exited = true;
    const reason = `子进程提前退出（code=${String(code)}, signal=${String(signal)}; stderr=${client.stderr.slice(0, 400)}）`;
    for (const resolve of client.pending.values()) {
      resolve({ error: { message: reason } });
    }
    client.pending.clear();
  });
  return client;
}

function send(client, message) {
  client.child.stdin.write(`${JSON.stringify(message)}\n`);
}

function request(client, method, params) {
  const id = client.nextId;
  client.nextId += 1;
  return new Promise((resolve, reject) => {
    if (client.exited) {
      reject(new Error(`子进程已退出（${method}；stderr=${client.stderr.slice(0, 400)}）`));
      return;
    }
    const timer = setTimeout(() => {
      client.pending.delete(id);
      reject(new Error(`请求超时（${method}；stderr=${client.stderr.slice(0, 400)}）`));
    }, REQUEST_TIMEOUT_MS);
    client.pending.set(id, (message) => {
      clearTimeout(timer);
      if (message.error !== undefined) {
        reject(new Error(`JSON-RPC 错误（${method}）：${JSON.stringify(message.error)}`));
        return;
      }
      resolve(message.result);
    });
    send(client, { jsonrpc: '2.0', id, method, params });
  });
}

async function stopServer(client) {
  if (client.exited) return;
  client.child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      client.child.kill('SIGKILL');
      resolve();
    }, 5000);
    client.child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const TEXT_PAYLOAD_REQUIRED = 'content[0].text 应为可解析 JSON';

async function probeServer({ label, bin, env, expectedToolCount, call }) {
  const client = startServer(bin, env);
  try {
    await request(client, 'initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'ao-mcp-smoke', version: '0.0.0' },
    });
    send(client, { jsonrpc: '2.0', method: 'notifications/initialized' });

    const listed = await request(client, 'tools/list', {});
    const tools = listed?.tools ?? [];
    if (tools.length !== expectedToolCount) {
      fail(`${label} 工具数量应为 ${expectedToolCount}，实际 ${tools.length}`);
    }

    const calls = Array.isArray(call) ? call : [call];
    for (const item of calls) {
      const result = await request(client, 'tools/call', { name: item.name, arguments: item.arguments });
      if (result?.isError === true) {
        fail(`${label} 工具 ${item.name} 调用返回 isError：${JSON.stringify(result.content)}`);
      }
      const text = result?.content?.[0]?.text;
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        fail(`${label} ${TEXT_PAYLOAD_REQUIRED}：${String(text).slice(0, 200)}`);
      }
      const violations = item.check(parsed);
      if (violations.length > 0) {
        fail(`${label} 工具 ${item.name} 输出不符合预期：${violations.join('；')}`);
      }
    }
  } finally {
    await stopServer(client);
  }
  console.log(`[smoke] OK: ${label}（${expectedToolCount} 工具，initialize / tools/list / tools/call 通过）`);
}

const tempRoot = mkdtempSync(join(tmpdir(), 'ao-mcp-smoke-'));
try {
  await probeServer({
    label: 'upstream-readonly-mcp stdio',
    bin: UPSTREAM_BIN,
    env: {},
    expectedToolCount: 10,
    call: [
      {
        name: 'dda_list_assets',
        arguments: {},
        check: (output) => {
          const problems = [];
          if (output?.contract_id !== 'domain-data-contract') problems.push('contract_id 异常');
          if (!Array.isArray(output?.assets) || output.assets.length === 0) problems.push('assets 为空');
          if (output?.read_only !== true) problems.push('read_only 应为 true');
          return problems;
        },
      },
      {
        name: 'dda_search_stores',
        arguments: { city: '上海' },
        check: (output) => {
          const problems = [];
          if (output?.read_only !== true) problems.push('read_only 应为 true');
          if (!Array.isArray(output?.stores) || output.stores.length === 0) problems.push('stores 为空');
          return problems;
        },
      },
      {
        name: 'dka_get_recall_rules',
        arguments: {},
        check: (output) => {
          const problems = [];
          if (output?.dka_tag !== 'member-recall-2026.12.14') problems.push('dka_tag 异常');
          if (!Array.isArray(output?.anchors) || output.anchors.length !== 4) problems.push('anchors 数量应为 4');
          return problems;
        },
      },
    ],
  });

  await probeServer({
    label: 'ao-runtime-mcp stdio',
    bin: RUNTIME_BIN,
    env: { AO_RUNTIME_DB_PATH: join(tempRoot, 'runtime', 'runtime.db') },
    expectedToolCount: 14,
    call: {
      name: 'ao_check_audience_and_pls',
      arguments: { entity_type: 'shop', entity_id: 'SHOP-SYN-KM-01', persist_snapshot: false },
      check: (envelope) => {
        const problems = [];
        if (envelope?.ok !== true) problems.push('信封 ok 应为 true');
        if (envelope?.data?.gate_status !== 'full') problems.push('gate_status 应为 full');
        if (typeof envelope?.traceability !== 'object') problems.push('缺少 traceability');
        return problems;
      },
    },
  });
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

console.log('[smoke] OK: 两个 MCP Server 均可经真实 stdio 子进程完成 initialize / tools/list / tools/call');