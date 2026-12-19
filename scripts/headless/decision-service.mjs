#!/usr/bin/env node
/**
 * 本机 127.0.0.1:18799 终审与报告预览服务托管与健康自检脚本（OPS-C1-02..05）。
 *
 * 仅绑定回环地址 127.0.0.1；默认从 ~/.workbuddy/mcp.json 读取 ao-runtime 配置，
 * 避免与 WorkBuddy 运行态配置漂移；所有路径均拒绝位于代码仓库内部。
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DECISION_HOST = '127.0.0.1';
export const DEFAULT_DECISION_PORT = 18799;
export const DEFAULT_TICKET_TTL_SECONDS = 1800;
export const LAUNCHD_LABEL = 'com.ao.recall-decision';

const MODULE_PATH = fileURLToPath(import.meta.url);
const DEFAULT_REPO_ROOT = resolve(dirname(MODULE_PATH), '../..');
const DEFAULT_MCP_CONFIG_PATH = join(homedir(), '.workbuddy', 'mcp.json');
const DEFAULT_PLIST_PATH = join(homedir(), 'Library', 'LaunchAgents', `${LAUNCHD_LABEL}.plist`);

const VALID_ACTIONS = new Set([
  'status',
  'check',
  'start',
  'stop',
  'restart',
  'install-launchd',
  'uninstall-launchd',
]);

function realpathSafe(targetPath) {
  const fn = realpathSync.native ?? realpathSync;
  return fn(targetPath);
}

const MAX_SYMLINK_DEPTH = 40;

/**
 * 解析目标路径的规范真实路径。
 * 逐段使用 lstatSync 检查，确保包括悬空符号链接（broken symlink）在内的每一层软链
 * 都会展开目标路径，并以深度上限防循环引用，避免 macOS /var -> private/var 误判。
 */
export function resolveCanonicalPath(targetPath, depth = 0) {
  const abs = resolve(targetPath);
  const { root } = parse(abs);
  const segments = abs.slice(root.length).split(sep).filter(Boolean);
  let current = root;

  for (let i = 0; i < segments.length; i += 1) {
    const next = join(current, segments[i]);
    let st;
    try {
      st = lstatSync(next);
    } catch {
      const rest = segments.slice(i);
      return join(current, ...rest);
    }

    if (st.isSymbolicLink()) {
      if (depth >= MAX_SYMLINK_DEPTH) {
        throw new Error(`检测到循环或过深符号链接：${next}`);
      }
      const linkTarget = readlinkSync(next);
      const resolvedTarget = isAbsolute(linkTarget)
        ? linkTarget
        : resolve(current, linkTarget);
      const rest = segments.slice(i + 1);
      const combined = rest.length === 0 ? resolvedTarget : join(resolvedTarget, ...rest);
      return resolveCanonicalPath(combined, depth + 1);
    }
    current = next;
  }

  return existsSync(current) ? realpathSafe(current) : current;
}

export function isPathInsideRoot(candidatePath, rootPath) {
  const canonicalCandidate = resolveCanonicalPath(candidatePath);
  const canonicalRoot = resolveCanonicalPath(rootPath);
  return (
    canonicalCandidate === canonicalRoot || canonicalCandidate.startsWith(`${canonicalRoot}${sep}`)
  );
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  const raw = readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

export function parseLoopbackBaseUrl(rawUrl, fallbackPort) {
  if (rawUrl === undefined || rawUrl.trim() === '') {
    return { host: DEFAULT_DECISION_HOST, port: fallbackPort };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`终审服务 URL 非法：${rawUrl}`);
  }
  if (parsed.protocol !== 'http:') {
    throw new Error(`终审服务仅允许 http://127.0.0.1：${rawUrl}`);
  }
  if (parsed.hostname !== DEFAULT_DECISION_HOST) {
    throw new Error(`终审服务严禁使用非回环地址：${parsed.hostname}；仅允许 127.0.0.1`);
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new Error(`终审服务 URL 不得包含凭据信息：${rawUrl}`);
  }
  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw new Error(`终审服务 URL 仅允许根地址（无路径/查询/片段）：${rawUrl}`);
  }
  const port = parsed.port === '' ? DEFAULT_DECISION_PORT : parsePortValue(parsed.port);
  return { host: DEFAULT_DECISION_HOST, port };
}

function parsePortValue(rawPort) {
  const text = String(rawPort).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`终审服务端口无效：${String(rawPort)}`);
  }
  const num = Number(text);
  if (!Number.isInteger(num) || num < 1 || num > 65535) {
    throw new Error(`终审服务端口无效：${String(rawPort)}`);
  }
  return num;
}

function parseTtlValue(rawTtl) {
  if (rawTtl === undefined || String(rawTtl).trim() === '') return DEFAULT_TICKET_TTL_SECONDS;
  const text = String(rawTtl).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`AO_RECALL_TICKET_TTL_SECONDS 无效：${String(rawTtl)}`);
  }
  const num = Number(text);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`AO_RECALL_TICKET_TTL_SECONDS 无效：${String(rawTtl)}`);
  }
  return num;
}

function pickValue(overrideValue, envValue, mcpEnvValue) {
  for (const candidate of [overrideValue, envValue, mcpEnvValue]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate.trim();
  }
  return undefined;
}

export function loadDecisionConfig(options = {}) {
  const env = options.env ?? process.env;
  const repoRoot = resolveCanonicalPath(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const mcpConfigPath = options.mcpConfigPath ?? DEFAULT_MCP_CONFIG_PATH;
  const overrides = options.overrides ?? {};

  const mcpJson = readJsonIfExists(mcpConfigPath);
  const runtimeServer = mcpJson?.mcpServers?.['ao-runtime'];
  const mcpEnv = runtimeServer?.env && typeof runtimeServer.env === 'object' ? runtimeServer.env : {};

  const dbPath = pickValue(overrides.dbPath, env.AO_RUNTIME_DB_PATH, mcpEnv.AO_RUNTIME_DB_PATH);
  if (!dbPath) {
    throw new Error(`缺少必填配置 AO_RUNTIME_DB_PATH（请检查环境变量或 ${mcpConfigPath}）`);
  }
  if (!isAbsolute(dbPath)) {
    throw new Error(`AO_RUNTIME_DB_PATH 必须是绝对路径：${dbPath}`);
  }
  if (isPathInsideRoot(dbPath, repoRoot)) {
    throw new Error(`AO_RUNTIME_DB_PATH 不得位于代码仓库目录内：${dbPath}`);
  }

  const deliveryDir = pickValue(
    overrides.deliveryDir,
    env.AO_RECALL_DELIVERY_DIR,
    mcpEnv.AO_RECALL_DELIVERY_DIR,
  );
  if (!deliveryDir) {
    throw new Error(`缺少必填配置 AO_RECALL_DELIVERY_DIR（请检查环境变量或 ${mcpConfigPath}）`);
  }
  if (!isAbsolute(deliveryDir)) {
    throw new Error(`AO_RECALL_DELIVERY_DIR 必须是绝对路径：${deliveryDir}`);
  }
  if (isPathInsideRoot(deliveryDir, repoRoot)) {
    throw new Error(`AO_RECALL_DELIVERY_DIR 不得位于代码仓库目录内：${deliveryDir}`);
  }

  const rawBaseUrl = pickValue(
    overrides.baseUrl,
    env.AO_RECALL_DECISION_BASE_URL,
    mcpEnv.AO_RECALL_DECISION_BASE_URL,
  );
  const fromBaseUrl = parseLoopbackBaseUrl(rawBaseUrl, DEFAULT_DECISION_PORT);

  const rawPort = pickValue(
    overrides.port !== undefined ? String(overrides.port) : undefined,
    env.AO_RECALL_DECISION_PORT,
    mcpEnv.AO_RECALL_DECISION_PORT,
  );
  const port = rawPort === undefined ? fromBaseUrl.port : parsePortValue(rawPort);

  const rawTtl = pickValue(
    overrides.ticketTtlSeconds !== undefined ? String(overrides.ticketTtlSeconds) : undefined,
    env.AO_RECALL_TICKET_TTL_SECONDS,
    mcpEnv.AO_RECALL_TICKET_TTL_SECONDS,
  );
  const ticketTtlSeconds = parseTtlValue(rawTtl);

  const nodeBin =
    pickValue(overrides.nodeBin, env.AO_NODE_BIN, runtimeServer?.command) ?? process.execPath;
  if (!isAbsolute(nodeBin)) {
    throw new Error(`node 可执行路径必须是绝对路径：${nodeBin}`);
  }

  const serverScript = join(repoRoot, 'packages/ao-recall-decision/dist/bin/decision-server.js');
  const stateDir = dirname(dbPath);

  return {
    label: LAUNCHD_LABEL,
    host: DEFAULT_DECISION_HOST,
    port,
    baseUrl: `http://${DEFAULT_DECISION_HOST}:${String(port)}`,
    nodeBin,
    serverScript,
    dbPath,
    deliveryDir,
    ticketTtlSeconds,
    stateDir,
    logPath: join(stateDir, 'decision-server.log'),
    pidPath: join(stateDir, 'decision-server.pid'),
    mcpConfigPath,
    repoRoot,
  };
}

export function renderLaunchAgentPlist(config) {
  const envEntries = [
    ['AO_RUNTIME_DB_PATH', config.dbPath],
    ['AO_RECALL_DELIVERY_DIR', config.deliveryDir],
    ['AO_RECALL_DECISION_PORT', String(config.port)],
    ['AO_RECALL_TICKET_TTL_SECONDS', String(config.ticketTtlSeconds)],
  ]
    .map(([k, v]) => `    <key>${escapeXml(k)}</key>\n    <string>${escapeXml(v)}</string>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${escapeXml(config.label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(config.nodeBin)}</string>
    <string>${escapeXml(config.serverScript)}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${envEntries}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(config.logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(config.logPath)}</string>
</dict>
</plist>
`;
}

export async function checkDecisionHealth({
  baseUrl = `http://${DEFAULT_DECISION_HOST}:${String(DEFAULT_DECISION_PORT)}`,
  fetchImpl = fetch,
  timeoutMs = 3000,
} = {}) {
  const checks = [];
  let healthJson = null;

  const getWithTimeout = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const healthRes = await getWithTimeout(`${baseUrl}/health`);
    healthJson = await healthRes.json();
    const healthOk =
      healthRes.status === 200 &&
      healthJson?.ok === true &&
      healthJson?.service === 'ao-recall-decision' &&
      healthJson?.host === '127.0.0.1' &&
      healthJson?.reports_enabled === true;
    checks.push({
      name: 'health',
      ok: healthOk,
      status: healthRes.status,
      detail: healthOk
        ? '服务在线且报告预览已启用'
        : `健康检查未完全就绪（ok=${String(healthJson?.ok)}, service=${String(healthJson?.service)}, host=${String(healthJson?.host)}, reports_enabled=${String(healthJson?.reports_enabled)}）`,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      base_url: baseUrl,
      reports_enabled: false,
      error: msg,
      checks: [{ name: 'health', ok: false, detail: msg }],
    };
  }

  try {
    const probeRes = await getWithTimeout(`${baseUrl}/reports/__ao_health_probe__.html`);
    const probeBody = await probeRes.json().catch(() => null);
    const errCode = String(probeBody?.error?.code ?? '');
    const errMsg = String(probeBody?.error?.message ?? '');
    const probeOk =
      probeRes.status === 404 &&
      errCode === 'NOT_FOUND' &&
      errMsg.includes('未找到请求的 HTML 报告');
    checks.push({
      name: 'reports_probe',
      ok: probeOk,
      status: probeRes.status,
      detail: probeOk
        ? '交付报告目录路由已就绪'
        : `报告路由异常（status=${String(probeRes.status)}, code=${errCode || 'none'}, message=${errMsg || 'empty'}）`,
    });
  } catch (error) {
    checks.push({
      name: 'reports_probe',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    const rejectRes = await getWithTimeout(`${baseUrl}/reports/bad..name.txt`);
    const rejectBody = await rejectRes.json().catch(() => null);
    const rejectOk =
      rejectRes.status === 400 && rejectBody?.error?.code === 'RECALL_INPUT_INVALID';
    checks.push({
      name: 'reports_reject_invalid',
      ok: rejectOk,
      status: rejectRes.status,
      detail: rejectOk ? '非法报告文件名拦截正常' : '非法文件名拦截结果异常',
    });
  } catch (error) {
    checks.push({
      name: 'reports_reject_invalid',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  return {
    ok: checks.every((item) => item.ok),
    base_url: baseUrl,
    delivery_dir_configured: Boolean(healthJson?.delivery_dir_configured),
    reports_enabled: Boolean(healthJson?.reports_enabled),
    checks,
  };
}

function readRequiredFlagValue(argv, index, flagName) {
  const next = argv[index + 1];
  if (next === undefined || next.trim() === '' || next.startsWith('-')) {
    throw new Error(`参数 ${flagName} 缺少有效取值`);
  }
  return next;
}

export function parseCliArgs(argv) {
  const result = {
    action: 'status',
    json: false,
    mcpConfigPath: DEFAULT_MCP_CONFIG_PATH,
    plistPath: DEFAULT_PLIST_PATH,
  };
  let actionSet = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      result.json = true;
    } else if (arg === '--mcp-config') {
      result.mcpConfigPath = readRequiredFlagValue(argv, i, '--mcp-config');
      i += 1;
    } else if (arg === '--plist-path') {
      result.plistPath = readRequiredFlagValue(argv, i, '--plist-path');
      i += 1;
    } else if (!arg.startsWith('-') && !actionSet) {
      result.action = arg;
      actionSet = true;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!VALID_ACTIONS.has(result.action)) {
    throw new Error(`未知操作：${result.action}；可选：${[...VALID_ACTIONS].join(' / ')}`);
  }
  return result;
}

function getLaunchdStatus(label = LAUNCHD_LABEL) {
  if (process.platform !== 'darwin') return { supported: false, loaded: false, pid: null };
  try {
    const output = execFileSync('launchctl', ['list', label], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const pidMatch = /"PID"\s*=\s*(\d+)/.exec(output);
    return { supported: true, loaded: true, pid: pidMatch ? Number(pidMatch[1]) : null };
  } catch {
    return { supported: true, loaded: false, pid: null };
  }
}

function readPidFile(pidPath) {
  if (!existsSync(pidPath)) return null;
  const raw = readFileSync(pidPath, 'utf8').trim();
  const pid = Number(raw);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForHealth(baseUrl, expectUp, attempts = 15) {
  for (let i = 0; i < attempts; i += 1) {
    const res = await checkDecisionHealth({ baseUrl, timeoutMs: 1500 });
    if (expectUp && res.ok) return res;
    if (!expectUp && res.error) return res;
    await delay(300);
  }
  return checkDecisionHealth({ baseUrl, timeoutMs: 1500 });
}

function ensureRuntimeArtifacts(config) {
  if (!existsSync(config.nodeBin)) {
    throw new Error(`未找到 node 可执行文件：${config.nodeBin}`);
  }
  if (!existsSync(config.serverScript)) {
    throw new Error(`未找到构建产物：${config.serverScript}（请先运行 pnpm build）`);
  }
}

function startDetached(config) {
  ensureRuntimeArtifacts(config);
  mkdirSync(config.stateDir, { recursive: true });
  const logFd = openSync(config.logPath, 'a');
  try {
    const child = spawn(config.nodeBin, [config.serverScript], {
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env: {
        ...process.env,
        AO_RUNTIME_DB_PATH: config.dbPath,
        AO_RECALL_DELIVERY_DIR: config.deliveryDir,
        AO_RECALL_DECISION_PORT: String(config.port),
        AO_RECALL_TICKET_TTL_SECONDS: String(config.ticketTtlSeconds),
      },
    });
    child.unref();
    writeFileSync(config.pidPath, `${String(child.pid)}\n`, 'utf8');
    return child.pid;
  } finally {
    closeSync(logFd);
  }
}

async function stopDetached(config) {
  const pid = readPidFile(config.pidPath);
  if (!pid) {
    if (existsSync(config.pidPath)) unlinkSync(config.pidPath);
    return null;
  }
  if (isProcessAlive(pid)) {
    process.kill(pid, 'SIGTERM');
    for (let i = 0; i < 15; i += 1) {
      if (!isProcessAlive(pid)) break;
      await delay(200);
    }
  }
  if (!isProcessAlive(pid) && existsSync(config.pidPath)) {
    unlinkSync(config.pidPath);
  }
  return pid;
}

function getLaunchdDomainTarget(label = LAUNCHD_LABEL) {
  return `gui/${String(process.getuid())}/${label}`;
}

function runLaunchctlQuiet(args) {
  return execFileSync('launchctl', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCliArgs(argv);
  const config = loadDecisionConfig({ mcpConfigPath: parsed.mcpConfigPath });
  const launchd = getLaunchdStatus(config.label);
  let output;

  if (parsed.action === 'check' || parsed.action === 'status') {
    const health = await checkDecisionHealth({ baseUrl: config.baseUrl });
    output = {
      ok: health.ok,
      action: parsed.action,
      base_url: config.baseUrl,
      launchd,
      plist_exists: existsSync(parsed.plistPath),
      health,
    };
  } else if (parsed.action === 'start') {
    if (launchd.loaded) {
      runLaunchctlQuiet(['kickstart', '-k', getLaunchdDomainTarget(config.label)]);
    } else {
      startDetached(config);
    }
    const health = await waitForHealth(config.baseUrl, true);
    output = {
      ok: health.ok,
      action: 'start',
      base_url: config.baseUrl,
      launchd: getLaunchdStatus(config.label),
      health,
    };
  } else if (parsed.action === 'stop') {
    if (launchd.loaded) {
      runLaunchctlQuiet(['bootout', getLaunchdDomainTarget(config.label)]);
    } else {
      await stopDetached(config);
    }
    const health = await waitForHealth(config.baseUrl, false, 10);
    output = { ok: Boolean(health.error), action: 'stop', base_url: config.baseUrl, health };
  } else if (parsed.action === 'restart') {
    if (launchd.loaded) {
      runLaunchctlQuiet(['kickstart', '-k', getLaunchdDomainTarget(config.label)]);
    } else {
      await stopDetached(config);
      await delay(300);
      startDetached(config);
    }
    const health = await waitForHealth(config.baseUrl, true);
    output = { ok: health.ok, action: 'restart', base_url: config.baseUrl, health };
  } else if (parsed.action === 'install-launchd') {
    if (process.platform !== 'darwin') {
      throw new Error('install-launchd 仅支持 macOS');
    }
    ensureRuntimeArtifacts(config);
    // 先清理 PID 文件记录的旧非托管进程；若仍被未知进程占用端口且 launchd 未接管，Fail-Closed 拒绝误报成功。
    if (!launchd.loaded) {
      await stopDetached(config);
      const preCheck = await checkDecisionHealth({ baseUrl: config.baseUrl, timeoutMs: 1000 });
      if (!preCheck.error) {
        throw new Error(
          `端口 ${String(config.port)} 已被非 launchd 进程占用，请先停止旧进程后重试 install-launchd`,
        );
      }
    }
    mkdirSync(config.stateDir, { recursive: true });
    mkdirSync(dirname(parsed.plistPath), { recursive: true });

    const prevPlist = existsSync(parsed.plistPath) ? readFileSync(parsed.plistPath, 'utf8') : null;
    const tmpPlist = `${parsed.plistPath}.tmp-${String(process.pid)}`;
    writeFileSync(tmpPlist, renderLaunchAgentPlist(config), 'utf8');
    renameSync(tmpPlist, parsed.plistPath);

    const domain = `gui/${String(process.getuid())}`;
    try {
      try {
        runLaunchctlQuiet(['bootout', `${domain}/${config.label}`]);
      } catch {
        // 未加载过时忽略
      }
      runLaunchctlQuiet(['bootstrap', domain, parsed.plistPath]);
    } catch (error) {
      if (prevPlist !== null) {
        writeFileSync(parsed.plistPath, prevPlist, 'utf8');
      } else if (existsSync(parsed.plistPath)) {
        unlinkSync(parsed.plistPath);
      }
      throw error;
    }

    const health = await waitForHealth(config.baseUrl, true);
    const afterLaunchd = getLaunchdStatus(config.label);
    const ok = Boolean(health.ok && afterLaunchd.loaded && afterLaunchd.pid !== null);
    output = {
      ok,
      action: 'install-launchd',
      plist_path: parsed.plistPath,
      launchd: afterLaunchd,
      health,
    };
  } else if (parsed.action === 'uninstall-launchd') {
    if (process.platform === 'darwin') {
      try {
        runLaunchctlQuiet(['bootout', getLaunchdDomainTarget(config.label)]);
      } catch {
        // 未加载过时忽略
      }
    }
    if (existsSync(parsed.plistPath)) unlinkSync(parsed.plistPath);
    output = { ok: true, action: 'uninstall-launchd', plist_path: parsed.plistPath };
  }

  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  } else {
    const statusText = output.ok ? 'PASS' : 'FAIL';
    process.stdout.write(`[decision-service] ${statusText} (${parsed.action}) ${config.baseUrl}\n`);
    if (output.health?.checks) {
      for (const item of output.health.checks) {
        process.stdout.write(`  - ${item.ok ? 'OK' : 'FAIL'} ${item.name}: ${item.detail}\n`);
      }
    }
    if (output.launchd?.supported) {
      process.stdout.write(
        `  - launchd: loaded=${String(output.launchd.loaded)}, pid=${String(output.launchd.pid)}\n`,
      );
    }
  }
  process.exitCode = output.ok ? 0 : 1;
}

const isMainModule =
  process.argv[1] && realpathSafe(resolve(process.argv[1])) === realpathSafe(MODULE_PATH);
if (isMainModule) {
  runCli().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[decision-service] ERROR: ${message}\n`);
    process.exitCode = 1;
  });
}
