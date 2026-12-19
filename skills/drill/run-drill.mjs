#!/usr/bin/env node
/**
 * AO 6 场景「一句话闭环」stdio 回放运行器（Issue #10 · 分段 B / AO-P3-03）。
 *
 * 启动来源：只解析仓库内 `skills/mcp-template.json`，按其 `command` / `args` / `cwd` / `env`
 * 原样拉起两个本地 stdio MCP Server（`command` 不做任何替换），env 值做 `${VAR}` 插值。
 *
 * 每个场景独立一对子进程 + 独立临时运行态库（仓库工作树之外）：
 * - `DDA_CONTRACT_PATH` 指向运行器写出的合成契约（取自 `@ao/mcp` 的 `SYNTHETIC_DDA_CONTRACT`）；
 * - `AO_RUNTIME_DB_PATH` 指向系统临时目录下的运行库；
 * - 场景结束（含失败）必关闭子进程（SIGTERM → 超时 SIGKILL）并删除临时目录。
 *
 * 断言：场景声明在 `scenarios.json`（单一真源）。成功/失败信封、Fail-Closed 恢复动作、
 * 工具层错误、结构不变量与「无伪造值」均机器可判定；4 类人工必停以 `humanStop` 步骤显式建模，
 * 运行器不替人类编造业务理由（Q4 理由为固定合成占位并在日志标注）。
 *
 * 只用 Node 内置模块；不引入三方 MCP SDK；不出网；无真实业务数据。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const DRILL_ROOT = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(DRILL_ROOT, '..', '..');
const CONFIG_PATH = join(REPO_ROOT, 'skills', 'mcp-template.json');
const SCENARIOS_PATH = join(DRILL_ROOT, 'scenarios.json');
const MCP_DIST = join(REPO_ROOT, 'packages', 'ao-mcp', 'dist', 'index.js');
const CORE_DIST = join(REPO_ROOT, 'packages', 'ao-core', 'dist', 'index.js');

const PROTOCOL_VERSION = '2024-11-05';
const REQUEST_TIMEOUT_MS = 15000;
const OVERALL_TIMEOUT_MS = 240000;

function prefix(message) {
  console.log(`[drill] ${message}`);
}

function fail(message) {
  throw new Error(message);
}

function loadDistModules() {
  for (const path of [MCP_DIST, CORE_DIST]) {
    if (!existsSync(path)) {
      console.error(`[drill] FAIL: 缺少构建产物 ${path}；请先在仓库根执行 pnpm build`);
      process.exit(1);
    }
  }
}

loadDistModules();

const mcpModule = await import(MCP_DIST);
const coreModule = await import(CORE_DIST);

const {
  AO_RUNTIME_MCP_SERVER_NAME,
  DDA_CONTRACT_PATH_ENV,
  RUNTIME_TOOL_NAMES,
  SYNTHETIC_DDA_CONTRACT,
  UPSTREAM_READONLY_MCP_SERVER_NAME,
  UPSTREAM_TOOL_NAMES,
} = mcpModule;
const { RECOVERY_ACTIONS, RUNTIME_DB_PATH_ENV } = coreModule;

const SERVER_NAMES = [UPSTREAM_READONLY_MCP_SERVER_NAME, AO_RUNTIME_MCP_SERVER_NAME];
const EXPECTED_TOOLS = new Map([
  [UPSTREAM_READONLY_MCP_SERVER_NAME, [...UPSTREAM_TOOL_NAMES]],
  [AO_RUNTIME_MCP_SERVER_NAME, [...RUNTIME_TOOL_NAMES]],
]);
const EXPECTED_ENV = new Map([
  [UPSTREAM_READONLY_MCP_SERVER_NAME, DDA_CONTRACT_PATH_ENV],
  [AO_RUNTIME_MCP_SERVER_NAME, RUNTIME_DB_PATH_ENV],
]);

const activeClients = new Set();
const overallTimer = setTimeout(() => {
  console.error(`[drill] FAIL: 整体超时（${OVERALL_TIMEOUT_MS}ms），强制结束全部子进程`);
  for (const client of activeClients) {
    try {
      client.child.kill('SIGKILL');
    } catch {
      // 忽略：进程可能已退出
    }
  }
  process.exit(1);
}, OVERALL_TIMEOUT_MS);
overallTimer.unref?.();

// ---------------------------------------------------------------------------
// stdio JSON-RPC 客户端（原始协议，不依赖三方 SDK）
// ---------------------------------------------------------------------------

function startClient(serverName, entry, vars, cwd) {
  const env = { ...process.env };
  for (const [key, raw] of Object.entries(entry.env ?? {})) {
    env[key] = interpolateString(raw, vars);
  }
  const child = spawn(entry.command, entry.args, {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const client = {
    serverName,
    child,
    nextId: 1,
    pending: new Map(),
    stderr: '',
    exited: false,
    fatal: null,
  };
  activeClients.add(client);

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
        rejectAll(client, `stdout 出现非 JSON-RPC 行：${line.slice(0, 200)}`);
        continue;
      }
      const waiting = client.pending.get(message.id);
      if (waiting === undefined) continue;
      clearTimeout(waiting.timer);
      client.pending.delete(message.id);
      if (message.error !== undefined || message.result === undefined) {
        waiting.reject(
          new Error(
            `${serverName} JSON-RPC 错误（${waiting.method}）：${JSON.stringify(message.error ?? message)}`,
          ),
        );
        continue;
      }
      waiting.resolve(message.result);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    client.stderr += chunk;
  });
  child.on('error', (error) => {
    client.exited = true;
    rejectAll(client, `子进程启动失败：${error.message}`);
  });
  child.on('exit', (code, signal) => {
    client.exited = true;
    activeClients.delete(client);
    rejectAll(
      client,
      `子进程提前退出（code=${String(code)}, signal=${String(signal)}; stderr=${client.stderr.slice(0, 500)}）`,
    );
  });
  return client;
}

function rejectAll(client, reason) {
  client.fatal = reason;
  for (const waiting of client.pending.values()) {
    clearTimeout(waiting.timer);
    waiting.reject(new Error(`${client.serverName}：${reason}`));
  }
  client.pending.clear();
}

function send(client, message) {
  if (client.exited) fail(`${client.serverName} 子进程已退出，无法发送 ${String(message.method)}`);
  try {
    client.child.stdin.write(`${JSON.stringify(message)}\n`);
  } catch (error) {
    fail(`${client.serverName} 写入失败：${error.message}`);
  }
}

function request(client, method, params) {
  if (client.fatal !== null) {
    return Promise.reject(new Error(`${client.serverName}：${client.fatal}`));
  }
  const id = client.nextId;
  client.nextId += 1;
  return new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      client.pending.delete(id);
      rejectPromise(
        new Error(
          `${client.serverName} 请求超时（${method}；stderr=${client.stderr.slice(0, 500)}）`,
        ),
      );
    }, REQUEST_TIMEOUT_MS);
    client.pending.set(id, {
      method,
      timer,
      resolve: resolvePromise,
      reject: rejectPromise,
    });
    try {
      client.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    } catch (error) {
      client.pending.delete(id);
      clearTimeout(timer);
      rejectPromise(new Error(`${client.serverName} 写入失败（${method}）：${error.message}`));
    }
  });
}

async function stopClient(client) {
  activeClients.delete(client);
  if (client.exited || client.child.exitCode !== null) return;
  const exited = new Promise((resolvePromise) => {
    client.child.once('exit', () => resolvePromise());
  });
  client.child.kill('SIGTERM');
  const timer = setTimeout(() => {
    try {
      client.child.kill('SIGKILL');
    } catch {
      // 忽略：进程可能已退出
    }
  }, 3000);
  await exited;
  clearTimeout(timer);
}

// ---------------------------------------------------------------------------
// 配置、路径与模板
// ---------------------------------------------------------------------------

function interpolateString(text, vars) {
  return String(text).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_match, name) => vars[name] ?? '');
}

function loadConfig() {
  if (!existsSync(CONFIG_PATH)) fail(`缺少 ${CONFIG_PATH}`);
  let config;
  try {
    config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch (error) {
    fail(`skills/mcp-template.json 不是合法 JSON：${error.message}`);
  }
  const servers = config.mcpServers ?? {};
  const names = Object.keys(servers).sort();
  if (!isDeepStrictEqual(names, [...SERVER_NAMES].sort())) {
    fail(`skills/mcp-template.json 的 server 名必须恰为 ${SERVER_NAMES.join(' / ')}，实际 ${names.join(' / ')}`);
  }
  for (const serverName of SERVER_NAMES) {
    const entry = servers[serverName];
    if (typeof entry.command !== 'string' || entry.command.trim() === '') {
      fail(`${serverName}: command 必须是非空可执行文件名`);
    }
    if (!Array.isArray(entry.args) || entry.args.length === 0) {
      fail(`${serverName}: args 必须是非空字符串数组`);
    }
    if (entry.cwd !== '.') fail(`${serverName}: cwd 必须为 .（按仓库根解析）`);
    const envNames = Object.keys(entry.env ?? {}).sort();
    const expected = EXPECTED_ENV.get(serverName);
    if (!isDeepStrictEqual(envNames, [expected])) {
      fail(`${serverName}: env 必须且只能包含 ${expected}，实际 ${envNames.join(', ')}`);
    }
    if (entry.env[expected] !== `\${${expected}}`) {
      fail(`${serverName}: env.${expected} 必须是 \${${expected}} 插值形态`);
    }
    const cwd = resolve(REPO_ROOT, entry.cwd);
    const binPath = resolve(cwd, entry.args[0]);
    if (!existsSync(binPath)) fail(`${serverName}: 构建产物不存在 ${binPath}；请先 pnpm build`);
  }
  return servers;
}

function tokensOf(path) {
  return path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter((token) => token !== '');
}

function resolvePath(root, path) {
  let current = root;
  for (const token of tokensOf(path)) {
    if (current === null || typeof current !== 'object' || !(token in current)) {
      return { found: false, value: undefined };
    }
    current = current[token];
  }
  return { found: true, value: current };
}

function requirePath(payload, path, label) {
  const resolved = resolvePath(payload, path);
  if (!resolved.found) fail(`${label}: 路径 ${path} 不存在`);
  return resolved.value;
}

function resolveReference(reference, steps) {
  const dot = reference.indexOf('.');
  if (dot <= 0) fail(`模板引用格式非法：{{${reference}}}`);
  const stepId = reference.slice(0, dot);
  const path = reference.slice(dot + 1);
  const step = steps.get(stepId);
  if (step === undefined) fail(`模板引用了尚未执行的步骤：{{${reference}}}`);
  const resolved = resolvePath(step, path);
  if (!resolved.found) fail(`模板引用路径不存在：{{${reference}}}`);
  return resolved.value;
}

function resolveTemplate(value, steps) {
  if (typeof value !== 'string') return value;
  const whole = /^\{\{([^{}]+)\}\}$/.exec(value);
  if (whole !== null) return resolveReference(whole[1], steps);
  return value.replace(/\{\{([^{}]+)\}\}/g, (_match, reference) =>
    String(resolveReference(reference, steps)),
  );
}

function resolveDeep(value, steps) {
  if (typeof value === 'string') return resolveTemplate(value, steps);
  if (Array.isArray(value)) return value.map((item) => resolveDeep(item, steps));
  if (value !== null && typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value)) output[key] = resolveDeep(item, steps);
    return output;
  }
  return value;
}

function preview(value) {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

// ---------------------------------------------------------------------------
// 断言
// ---------------------------------------------------------------------------

class AssertionFailure extends Error {}

function assert(condition, message) {
  if (!condition) throw new AssertionFailure(message);
}

function asNumber(value, label) {
  assert(typeof value === 'number' && Number.isFinite(value), `${label} 必须是有限数字，实际 ${preview(value)}`);
  return value;
}

function asArray(value, label) {
  assert(Array.isArray(value), `${label} 必须是数组，实际 ${preview(value)}`);
  return value;
}

function expectedValue(assertion, steps) {
  if (assertion.valueFrom !== undefined) {
    return resolveReference(
      String(assertion.valueFrom).replace(/^\{\{|\}\}$/g, ''),
      steps,
    );
  }
  return assertion.value;
}

function evaluateAssertion(assertion, payload, steps) {
  const label = assertion.path === undefined ? assertion.kind : `${assertion.kind} ${assertion.path}`;
  switch (assertion.kind) {
    case 'envelopeOk': {
      assert(payload !== null && typeof payload === 'object', `${label}: 载荷必须是对象`);
      assert(payload.ok === true, `${label}: payload.ok 必须为 true`);
      assert(payload.error === null, `${label}: payload.error 必须为 null`);
      assert(Object.hasOwn(payload, 'data'), `${label}: 缺少 data`);
      const traceability = payload.traceability;
      assert(
        traceability !== null && typeof traceability === 'object',
        `${label}: 缺少 traceability 对象`,
      );
      for (const key of [
        'dda_contract_version',
        'dda_snapshot_id',
        'doa_contract_version',
        'ao_rule_version',
        'external_model_version',
        'ao_code_version',
        'executed_at',
      ]) {
        assert(typeof traceability[key] === 'string', `${label}: traceability.${key} 必须是字符串`);
      }
      return `${label}: ok=true，traceability 七键齐备`;
    }
    case 'failClosed': {
      assert(payload !== null && typeof payload === 'object', `${label}: 载荷必须是对象`);
      assert(payload.ok === false, `${label}: Fail-Closed 信封 payload.ok 必须为 false`);
      assert(Object.hasOwn(payload, 'data'), `${label}: 失败信封缺少 data`);
      const error = payload.error;
      assert(error !== null && typeof error === 'object', `${label}: 缺少 error`);
      assert(error.code === assertion.code, `${label}: 错误码 ${String(error.code)} ≠ ${assertion.code}`);
      const expectedAction = RECOVERY_ACTIONS[assertion.code];
      assert(expectedAction !== undefined, `${label}: ${assertion.code} 不在 @ao/core 恢复动作表内`);
      assert(
        error.recovery_action === expectedAction,
        `${label}: recovery_action ${String(error.recovery_action)} ≠ ${expectedAction}`,
      );
      assert(typeof error.message === 'string' && error.message.length > 0, `${label}: 缺少 message`);
      assert(
        payload.traceability !== null && typeof payload.traceability === 'object',
        `${label}: 失败信封缺少 traceability`,
      );
      return `${label}: ${assertion.code} / ${expectedAction}`;
    }
    case 'toolError': {
      assert(payload !== null && typeof payload === 'object', `${label}: 载荷必须是对象`);
      assert(
        isDeepStrictEqual(Object.keys(payload).sort(), ['error']),
        `${label}: 工具错误载荷必须只有 error 键，实际 ${preview(Object.keys(payload))}`,
      );
      const error = payload.error;
      assert(error !== null && typeof error === 'object', `${label}: 缺少 error`);
      assert(error.code === assertion.code, `${label}: 错误码 ${String(error.code)} ≠ ${assertion.code}`);
      assert(typeof error.message === 'string' && error.message.length > 0, `${label}: 缺少 message`);
      assert(
        error.recovery_action === undefined,
        `${label}: 工具层错误不得携带标准恢复动作`,
      );
      if (assertion.messageContains !== undefined) {
        assert(
          error.message.includes(assertion.messageContains),
          `${label}: message 未包含「${assertion.messageContains}」：${error.message}`,
        );
      }
      return `${label}: ${assertion.code}`;
    }
    case 'equal': {
      const actual = requirePath(payload, assertion.path, label);
      const expected = expectedValue(assertion, steps);
      assert(
        isDeepStrictEqual(actual, expected),
        `${label}: 实际 ${preview(actual)} ≠ 期望 ${preview(expected)}`,
      );
      return `${label} = ${preview(actual)}`;
    }
    case 'notEqual': {
      const actual = requirePath(payload, assertion.path, label);
      const expected = expectedValue(assertion, steps);
      assert(
        !isDeepStrictEqual(actual, expected),
        `${label}: 实际值不应等于 ${preview(expected)}`,
      );
      return `${label} ≠ ${preview(expected)}`;
    }
    case 'present': {
      const actual = requirePath(payload, assertion.path, label);
      assert(actual !== null && actual !== undefined, `${label}: 值必须存在且非 null`);
      return `${label} 存在（${preview(actual)}）`;
    }
    case 'absent': {
      const resolved = resolvePath(payload, assertion.path);
      assert(!resolved.found, `${label}: 字段必须缺失，实际 ${preview(resolved.value)}`);
      return `${label} 缺失（符合预期）`;
    }
    case 'matches': {
      const actual = requirePath(payload, assertion.path, label);
      const text = String(actual);
      assert(new RegExp(assertion.pattern).test(text), `${label}: ${text} 不匹配 ${assertion.pattern}`);
      return `${label}: ${text} 匹配 ${assertion.pattern}`;
    }
    case 'contains': {
      const actual = requirePath(payload, assertion.path, label);
      const expected = expectedValue(assertion, steps);
      if (Array.isArray(actual)) {
        assert(
          actual.some((item) => isDeepStrictEqual(item, expected)),
          `${label}: 数组不含 ${preview(expected)}`,
        );
      } else {
        assert(
          typeof actual === 'string' && actual.includes(String(expected)),
          `${label}: 字符串不含 ${String(expected)}`,
        );
      }
      return `${label} 包含 ${preview(expected)}`;
    }
    case 'length': {
      const actual = requirePath(payload, assertion.path, label);
      const length = typeof actual === 'string' || Array.isArray(actual) ? actual.length : undefined;
      assert(length !== undefined, `${label}: 目标不是数组或字符串`);
      assert(length === assertion.value, `${label}: 长度 ${String(length)} ≠ ${String(assertion.value)}`);
      return `${label}: 长度 ${String(length)}`;
    }
    case 'lengthEquals': {
      const actual = requirePath(payload, assertion.path, label);
      const expected = asNumber(requirePath(payload, assertion.otherPath, label), `${label}.otherPath`);
      assert(Array.isArray(actual), `${label}: 目标不是数组`);
      assert(
        actual.length === expected,
        `${label}: 长度 ${String(actual.length)} ≠ ${assertion.otherPath}=${String(expected)}`,
      );
      return `${label}: 长度 ${String(actual.length)} = ${assertion.otherPath}`;
    }
    case 'atMost': {
      const actual = asNumber(requirePath(payload, assertion.path, label), label);
      assert(actual <= assertion.value, `${label}: ${String(actual)} > 上限 ${String(assertion.value)}`);
      return `${label} = ${String(actual)} ≤ ${String(assertion.value)}`;
    }
    case 'atLeast': {
      const actual = asNumber(requirePath(payload, assertion.path, label), label);
      assert(actual >= assertion.value, `${label}: ${String(actual)} < 下限 ${String(assertion.value)}`);
      return `${label} = ${String(actual)} ≥ ${String(assertion.value)}`;
    }
    case 'atLeastLength': {
      const actual = asArray(requirePath(payload, assertion.path, label), label);
      assert(
        actual.length >= assertion.value,
        `${label}: 长度 ${String(actual.length)} < 下限 ${String(assertion.value)}`,
      );
      return `${label}: 长度 ${String(actual.length)} ≥ ${String(assertion.value)}`;
    }
    case 'allEqual': {
      const actual = asArray(requirePath(payload, assertion.path, label), label);
      assert(actual.length > 0, `${label}: 数组为空`);
      for (const [index, item] of actual.entries()) {
        assert(item !== null && typeof item === 'object', `${label}[${index}] 必须是对象`);
        assert(
          isDeepStrictEqual(item[assertion.field], assertion.value),
          `${label}[${index}].${assertion.field} = ${preview(item[assertion.field])} ≠ ${preview(assertion.value)}`,
        );
      }
      return `${label}: ${String(actual.length)} 项的 ${assertion.field} 全为 ${preview(assertion.value)}`;
    }
    case 'allIn': {
      const actual = asArray(requirePath(payload, assertion.path, label), label);
      assert(actual.length > 0, `${label}: 数组为空`);
      for (const [index, item] of actual.entries()) {
        assert(item !== null && typeof item === 'object', `${label}[${index}] 必须是对象`);
        assert(
          assertion.values.some((value) => isDeepStrictEqual(item[assertion.field], value)),
          `${label}[${index}].${assertion.field} = ${preview(item[assertion.field])} 不在 ${preview(assertion.values)}`,
        );
      }
      return `${label}: ${String(actual.length)} 项的 ${assertion.field} ∈ ${preview(assertion.values)}`;
    }
    case 'allDistinct': {
      const values = assertion.paths.map((path) => requirePath(payload, path, label));
      const serialized = values.map((value) => JSON.stringify(value));
      assert(new Set(serialized).size === values.length, `${label}: 取值不互异 ${preview(values)}`);
      return `${label}: ${String(values.length)} 个取值互异`;
    }
    case 'sumApprox': {
      const values = assertion.paths.map((path) => asNumber(requirePath(payload, path, label), path));
      for (const [index, value] of values.entries()) {
        assert(value >= 0 && value <= 1, `${label}: ${assertion.paths[index]} = ${String(value)} 不在 [0,1]`);
      }
      const numerator = asNumber(requirePath(payload, assertion.numeratorPath, label), assertion.numeratorPath);
      const denominator = asNumber(
        requirePath(payload, assertion.denominatorPath, label),
        assertion.denominatorPath,
      );
      assert(denominator > 0, `${label}: 分母必须为正`);
      const target = numerator / denominator;
      const sum = values.reduce((total, value) => total + value, 0);
      const tolerance = assertion.tolerance ?? 0.0005;
      assert(
        Math.abs(sum - target) <= tolerance,
        `${label}: 和 ${sum.toFixed(6)} ≠ ${numerator}/${denominator}=${target.toFixed(6)}（容差 ${String(tolerance)}）`,
      );
      return `${label}: 和 ${sum.toFixed(4)} = selected_count/target_slots_k（容差内）`;
    }
    case 'lessThanOrEqualPath': {
      const first = asNumber(requirePath(payload, assertion.path, label), assertion.path);
      const second = asNumber(requirePath(payload, assertion.otherPath, label), assertion.otherPath);
      assert(first <= second, `${label}: ${String(first)} > ${assertion.otherPath}=${String(second)}`);
      return `${label}: ${String(first)} ≤ ${String(second)}`;
    }
    case 'noOverlap': {
      const first = asArray(requirePath(payload, assertion.pathA, label), assertion.pathA);
      const second = asArray(requirePath(payload, assertion.pathB, label), assertion.pathB);
      const secondIds = new Set(second.map((item) => item?.[assertion.fieldB]));
      for (const item of first) {
        assert(
          !secondIds.has(item?.[assertion.fieldA]),
          `${label}: ${String(item?.[assertion.fieldA])} 同时出现在 ${assertion.pathB}`,
        );
      }
      return `${label}: 被剔除项均不在最终货盘`;
    }
    case 'jsonNotMatches': {
      const text = JSON.stringify(payload);
      const match = text.match(new RegExp(assertion.pattern));
      assert(match === null, `${label}: 出现禁止内容「${match?.[0] ?? ''}」`);
      return `${label}: 未出现 /${assertion.pattern}/`;
    }
    case 'jsonNotContains': {
      const text = JSON.stringify(payload);
      assert(!text.includes(assertion.text), `${label}: 出现禁止内容「${assertion.text}」`);
      return `${label}: 未出现「${assertion.text}」`;
    }
    default:
      fail(`未实现的断言种类：${assertion.kind}`);
  }
}

// ---------------------------------------------------------------------------
// 场景执行
// ---------------------------------------------------------------------------

async function probeServer(client, serverName) {
  const initialized = await request(client, 'initialize', {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'ao-drill', version: '0.0.0' },
  });
  const actualName = initialized?.serverInfo?.name;
  if (actualName !== serverName) {
    fail(`${serverName}: initialize.serverInfo.name = ${String(actualName)}，与 @ao/mcp 导出的 server 名不一致`);
  }
  send(client, { jsonrpc: '2.0', method: 'notifications/initialized' });
  const listed = await request(client, 'tools/list', {});
  const tools = listed?.tools;
  if (!Array.isArray(tools)) fail(`${serverName}: tools/list 未返回 tools 数组`);
  const actualTools = tools.map((tool) => tool.name);
  const expected = EXPECTED_TOOLS.get(serverName);
  if (!isDeepStrictEqual([...actualTools].sort(), [...expected].sort())) {
    fail(
      `${serverName}: tools/list 与 @ao/mcp 导出不一致；实际 ${actualTools.join(', ')}；期望 ${expected.join(', ')}`,
    );
  }
  return actualTools;
}

function parseCallPayload(result, serverName, toolName) {
  const text = result?.content?.[0]?.text;
  if (typeof text !== 'string') fail(`${serverName}/${toolName}: 缺少 content[0].text`);
  try {
    return JSON.parse(text);
  } catch (error) {
    fail(`${serverName}/${toolName}: content[0].text 不是合法 JSON（${error.message}）：${text.slice(0, 200)}`);
  }
}

async function runStep(step, clients, steps, counters) {
  const client = clients.get(step.server);
  if (client === undefined) fail(`${step.id}: 未启动 server ${step.server}`);
  const args = resolveDeep(step.arguments, steps);
  if (step.humanStop !== undefined) {
    prefix(`  [人工停顿 ${step.humanStop}] ${step.note ?? '由人类提供业务输入后放行'}`);
    if (Object.hasOwn(args, 'q4_override_reason')) {
      prefix('      注意：q4_override_reason 为演练固定合成占位，非真实业务判断');
    }
  }
  const result = await request(client, 'tools/call', { name: step.tool, arguments: args });
  const isError = result?.isError === true;
  const hasStructured = Object.hasOwn(result ?? {}, 'structuredContent');
  const payload = parseCallPayload(result, step.server, step.tool);

  if (step.expect.isError) {
    if (!isError) fail(`${step.id}: 期望 isError=true，实际 false；载荷 ${preview(payload)}`);
    if (hasStructured) fail(`${step.id}: 失败结果不得携带 structuredContent（R1）`);
  } else {
    if (isError) fail(`${step.id}: 期望 isError=false，实际 true；载荷 ${preview(payload)}`);
    if (!hasStructured) fail(`${step.id}: 成功结果缺少 structuredContent`);
    if (step.server === AO_RUNTIME_MCP_SERVER_NAME) {
      if (payload?.ok !== true) fail(`${step.id}: 运行态成功信封 payload.ok 必须为 true`);
      if (!isDeepStrictEqual(result.structuredContent, payload.data)) {
        fail(`${step.id}: structuredContent 必须等于信封 data（R2）`);
      }
    } else if (!isDeepStrictEqual(result.structuredContent, payload)) {
      fail(`${step.id}: 上游 structuredContent 必须等于 content 载荷`);
    }
  }

  const record = {
    payload,
    structuredContent: result?.structuredContent,
    isError,
    stepId: step.id,
    tool: step.tool,
    server: step.server,
  };
  steps.set(step.id, record);

  for (const assertion of step.expect.assertions) {
    const detail = evaluateAssertion(assertion, payload, steps);
    counters.assertions += 1;
    prefix(`      - ${detail}`);
  }
  counters.steps += 1;
  prefix(`    ${step.id} ${step.server}/${step.tool} → PASS（${step.expect.assertions.length} 断言）`);
  return record;
}

async function runScenario(scenario, servers) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'ao-drill-'));
  const contractPath = join(tempRoot, 'dda-contract.json');
  const dbPath = join(tempRoot, 'runtime', 'runtime.db');
  writeFileSync(contractPath, `${JSON.stringify(SYNTHETIC_DDA_CONTRACT, null, 2)}\n`, 'utf8');
  const vars = {
    ...process.env,
    [DDA_CONTRACT_PATH_ENV]: contractPath,
    [RUNTIME_DB_PATH_ENV]: dbPath,
  };
  const clients = new Map();
  const steps = new Map();
  const counters = { steps: 0, assertions: 0 };
  const codes = new Set();
  const stops = new Set();
  for (const step of scenario.steps) {
    if (step.humanStop !== undefined) stops.add(step.humanStop);
    for (const assertion of step.expect.assertions) {
      if (assertion.kind === 'failClosed') codes.add(assertion.code);
    }
  }

  prefix(`=== ${scenario.id}（${scenario.primarySkills.join(' → ')}）===`);
  prefix(`  指令：${scenario.instruction}`);
  prefix(`  临时目录（仓库外）：${tempRoot}`);
  try {
    for (const serverName of SERVER_NAMES) {
      const entry = servers[serverName];
      const cwd = resolve(REPO_ROOT, entry.cwd);
      clients.set(serverName, startClient(serverName, entry, vars, cwd));
    }
    for (const serverName of SERVER_NAMES) {
      const tools = await probeServer(clients.get(serverName), serverName);
      prefix(`  预检 ${serverName}：${String(tools.length)} 个工具与 @ao/mcp 导出一致`);
    }
    for (const step of scenario.steps) {
      await runStep(step, clients, steps, counters);
    }
    prefix(
      `  ${scenario.id} PASS（${String(counters.steps)} 步骤 / ${String(counters.assertions)} 断言；Fail-Closed：${
        codes.size === 0 ? '无' : [...codes].join(', ')
      }；人工停顿：${stops.size === 0 ? '无' : [...stops].join(', ')}）`,
    );
    return { ok: true, counters, codes: [...codes], stops: [...stops] };
  } catch (error) {
    prefix(`  ${scenario.id} FAIL：${error.message}`);
    return {
      ok: false,
      counters,
      codes: [...codes],
      stops: [...stops],
      error: error.message,
    };
  } finally {
    for (const serverName of SERVER_NAMES) {
      const client = clients.get(serverName);
      if (client !== undefined) await stopClient(client);
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

if (!existsSync(SCENARIOS_PATH)) {
  console.error(`[drill] FAIL: 缺少 ${SCENARIOS_PATH}`);
  process.exit(1);
}

let scenariosFile;
try {
  scenariosFile = JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8'));
} catch (error) {
  console.error(`[drill] FAIL: scenarios.json 不是合法 JSON：${error.message}`);
  process.exit(1);
}

let servers;
try {
  servers = loadConfig();
} catch (error) {
  console.error(`[drill] FAIL: skills/mcp-template.json 不可用于启动：${error.message}`);
  process.exit(1);
}

prefix(`读取 ${CONFIG_PATH}：${SERVER_NAMES.join(' + ')}；场景数 ${String(scenariosFile.scenarios.length)}`);

const results = [];
for (const scenario of scenariosFile.scenarios) {
  results.push({ scenario, ...(await runScenario(scenario, servers)) });
}

prefix('===== 汇总 =====');
let failed = 0;
for (const result of results) {
  const status = result.ok ? 'PASS' : 'FAIL';
  if (!result.ok) failed += 1;
  prefix(
    `${result.scenario.id} ${status}（${String(result.counters.steps)} 步骤 / ${String(
      result.counters.assertions,
    )} 断言；Fail-Closed：${result.codes.length === 0 ? '无' : result.codes.join(', ')}；人工停顿：${
      result.stops.length === 0 ? '无' : result.stops.join(', ')
    }）${result.ok ? '' : ` — ${result.error}`}`,
  );
}
prefix(`${String(results.length - failed)}/${String(results.length)} 场景 PASS`);
clearTimeout(overallTimer);
process.exit(failed === 0 ? 0 : 1);