import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, parse } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_WORKBENCH_PORT,
  MIN_NODE_VERSION,
  isNodeVersionSupported,
  isTrustedOrigin,
  matchesProcess,
  missingBuildArtifacts,
  normalizeMacSystemPath,
  processIdentityEnvironment,
  validatePort,
  validateStateDirectory,
} from './guards.mjs';
import { openProductPage, productUrl, verifyWorkbenchHealth } from './open-product.mjs';
import { runBuild, runInstallAndBuild } from './setup-process.mjs';

const repo = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '../..'));
const action = process.argv[2];
let locked = false;
let preserveLock = false;
let lockDir;
let stateDir;
let port;

const say = (value) => console.log(JSON.stringify(value));
const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8'));

function git(...args) {
  return execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

function checkStateFile(path) {
  try {
    const info = lstatSync(path);
    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error('Launcher state/log must be regular files; existing paths preserved.');
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code !== 'ENOENT') {
      throw error;
    }
  }
}

function safeDirectory(inputPath) {
  if (!isAbsolute(inputPath)) throw new Error('Launcher state directory must be absolute.');
  const path = normalizeMacSystemPath(inputPath);
  let current = parse(path).root;
  for (const part of path.slice(current.length).split('/').filter(Boolean)) {
    current = join(current, part);
    let exists = false;
    try {
      lstatSync(current);
      exists = true;
    } catch {
      exists = false;
    }
    if (exists) {
      const info = lstatSync(current);
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new Error('Launcher state path must contain only real directories (no symlinks).');
      }
    }
  }
  mkdirSync(path, { recursive: true, mode: 0o700 });
  return path;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ESRCH') {
      return false;
    }
    throw error;
  }
}

function snapshot(pid) {
  try {
    return execFileSync('/bin/ps', ['-ww', '-p', String(pid), '-o', 'lstart=', '-o', 'command='], {
      encoding: 'utf8',
      env: processIdentityEnvironment(),
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function processState(pid) {
  try {
    const output = execFileSync(
      '/bin/ps',
      ['-ww', '-p', String(pid), '-o', 'stat=', '-o', 'lstart=', '-o', 'command='],
      {
        encoding: 'utf8',
        env: processIdentityEnvironment(),
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ).trim();
    const match = output.match(/^(\S+)\s+(.+)$/);
    if (match) return { status: match[1], snapshot: match[2] };
  } catch {
    // A failed observation is not evidence of exit.
  }
  if (!alive(pid)) return null;
  throw new Error('Process observation failed while PID may still exist; receipt and lock preserved.');
}

function resolvePnpm() {
  try {
    const version = execFileSync('pnpm', ['--version'], {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!version) throw new Error('empty version');
    return 'pnpm';
  } catch {
    throw new Error('未找到 pnpm，请先安装 pnpm（如 brew install pnpm 或 corepack enable）。');
  }
}

function verifyNodeRuntime() {
  if (!isNodeVersionSupported(process.version, MIN_NODE_VERSION)) {
    throw new Error(`当前 Node.js 版本 ${process.version} 过低，AO 需要 >= ${MIN_NODE_VERSION.join('.')}。`);
  }
}

function cleanMain() {
  const fetchUrls = git('remote', 'get-url', '--all', 'origin').split('\n').filter(Boolean);
  const pushUrls = git('remote', 'get-url', '--push', '--all', 'origin').split('\n').filter(Boolean);
  if (
    fetchUrls.length !== 1 ||
    pushUrls.length !== 1 ||
    !isTrustedOrigin(fetchUrls[0]) ||
    !isTrustedOrigin(pushUrls[0])
  ) {
    throw new Error('origin 必须指向唯一的 AO 权威 HTTPS 仓库（https://github.com/gadfly-hbo/AO-Workspace.git）。');
  }
  if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain', '--untracked-files=all')) {
    throw new Error('更新要求当前处于干净的 main 分支；本地改动已原样保留。');
  }
  for (const marker of ['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply']) {
    if (existsSync(git('rev-parse', '--git-path', marker))) {
      throw new Error(`检测到未完成的 Git 操作（${marker}），已停止并保留现场。`);
    }
  }
}

function record() {
  const path = join(stateDir, 'instance.json');
  checkStateFile(path);
  if (!existsSync(path)) return null;
  const value = readJSON(path);
  if (!Number.isInteger(value.pid) || value.pid <= 1) {
    throw new Error('Invalid instance receipt preserved.');
  }
  if (!alive(value.pid) || processState(value.pid)?.status.startsWith('Z')) {
    return null;
  }
  if (!matchesProcess(value, snapshot(value.pid)) || value.repo !== repo || value.stateDir !== stateDir) {
    throw new Error('Live PID identity differs; no process was signalled. Inspect instance.json.');
  }
  return value;
}

async function health(value) {
  const body = await verifyWorkbenchHealth(value.port, { expectedCommit: value.commit ?? null });
  if (!matchesProcess(value, snapshot(value.pid))) {
    throw new Error('AO Workbench process identity changed during health verification.');
  }
  return {
    event: 'running',
    pid: value.pid,
    commit: value.commit ?? null,
    port: value.port,
    skills: body.skills,
    tools: body.tools,
    sessionId: body.sessionId,
    url: productUrl(value.port),
    logPath: join(stateDir, 'host.log'),
  };
}

function writeOwner(extra = {}) {
  writeFileSync(
    join(lockDir, 'owner.json'),
    JSON.stringify({
      pid: process.pid,
      repo,
      snapshot: snapshot(process.pid),
      ...extra,
    }),
    { mode: 0o600 },
  );
}

async function ensurePortFree(targetPort) {
  await new Promise((resolvePort, rejectPort) => {
    const probe = createServer();
    probe.once('error', () => {
      rejectPort(new Error(`端口 ${String(targetPort)} 已被占用；已有服务保持未动。可通过 AO_WORKBENCH_PORT 指定其他端口。`));
    });
    probe.listen(targetPort, '127.0.0.1', () => probe.close(resolvePort));
  });
}

async function stop() {
  const value = record();
  const receiptPath = join(stateDir, 'instance.json');
  if (!value) {
    // Clean up a stale receipt only when the recorded PID is confirmed dead.
    if (existsSync(receiptPath)) {
      const stale = readJSON(receiptPath);
      if (Number.isInteger(stale.pid) && stale.pid > 1 && !alive(stale.pid)) {
        unlinkSync(receiptPath);
      }
    }
    say({ event: 'already_stopped' });
    return;
  }
  if (!matchesProcess(value, snapshot(value.pid))) {
    throw new Error('Process identity changed; stop refused.');
  }
  process.kill(value.pid, 'SIGTERM');
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const currentProcess = processState(value.pid);
    if (!currentProcess || currentProcess.status.startsWith('Z')) {
      if (existsSync(receiptPath)) unlinkSync(receiptPath);
      say({ event: 'stopped', pid: value.pid });
      return;
    }
    await delay(100);
  }
  throw new Error(`优雅停止超时，未强杀进程（PID ${String(value.pid)}）；请查看 ${join(stateDir, 'host.log')}。`);
}

async function start() {
  const current = record();
  if (current) {
    const running = await health(current);
    const browser = await openProductPage({ port: current.port, commit: current.commit ?? null });
    say({ ...running, reused: true, browser });
    return;
  }

  // Option 2A: auto-build when any required dist artifact is missing (without touching Git).
  const missingBefore = missingBuildArtifacts(repo);
  if (missingBefore.length > 0) {
    const pnpmBin = resolvePnpm();
    say({ event: 'auto_build_started', missing: missingBefore });
    preserveLock = true;
    await runBuild(
      repo,
      (setupPID, phase) => {
        writeOwner({ phase, setupPID, setupProcessGroup: setupPID });
      },
      { pnpmBin },
    );
    preserveLock = false;
    const missingAfter = missingBuildArtifacts(repo);
    if (missingAfter.length > 0) {
      throw new Error(`自动构建后仍缺少产物：${missingAfter.join(', ')}`);
    }
  }

  await ensurePortFree(port);

  let headCommit = null;
  try {
    headCommit = git('rev-parse', 'HEAD');
  } catch {
    headCommit = null;
  }

  const token = randomUUID();
  const logPath = join(stateDir, 'host.log');
  checkStateFile(logPath);
  const logFd = openSync(logPath, 'a', 0o600);
  const child = spawn(
    process.execPath,
    [join(repo, 'scripts/macos/instance.mjs'), token, repo, stateDir],
    {
      cwd: repo,
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env: {
        ...process.env,
        AO_WORKBENCH_PORT: String(port),
        ...(headCommit !== null ? { AO_WORKBENCH_COMMIT: headCommit } : {}),
      },
    },
  );
  closeSync(logFd);

  let spawnError = null;
  child.on('error', (error) => {
    spawnError = error;
  });
  child.unref();

  for (let attempt = 0; attempt < 300; attempt += 1) {
    await delay(100);
    if (spawnError || child.exitCode !== null) {
      throw new Error(`AO Workbench 启动失败，请查看日志 ${logPath}；现场与数据已保留。`);
    }
    const live = record();
    if (live?.token === token) {
      try {
        const running = await health(live);
        const browser = await openProductPage({ port: live.port, commit: live.commit ?? null });
        say({ ...running, reused: false, browser });
        return;
      } catch {
        // Still booting Host / MCP servers; continue bounded readiness poll.
      }
    }
  }

  // Only this invocation's positively identified child may be stopped on readiness timeout.
  const failedInstance = record();
  if (failedInstance?.token === token) {
    await stop();
  }
  throw new Error(`AO Workbench 就绪核验超时，请查看日志 ${logPath}。`);
}

async function update() {
  cleanMain();
  const pnpmBin = resolvePnpm();
  const currentHead = git('rev-parse', 'HEAD');
  const advertisedLine = git('ls-remote', '--exit-code', 'origin', 'refs/heads/main');
  const advertised = advertisedLine.split(/\s+/)[0];
  if (!/^[a-f0-9]{40}$/.test(advertised)) {
    throw new Error('远端 origin/main 未返回有效的 40 位提交哈希。');
  }
  git('fetch', '--no-tags', 'origin', 'refs/heads/main');
  const target = git('rev-parse', 'FETCH_HEAD');
  if (target !== advertised) {
    throw new Error('预检期间远端 main 发生变化，请重试。');
  }
  try {
    git('merge-base', '--is-ancestor', 'HEAD', target);
  } catch {
    throw new Error('本地 main 领先或与远端分叉，已拒绝更新并保留现场。');
  }

  // Recheck local state after network calls, before stopping any running service.
  cleanMain();
  record();
  say({ event: 'update_preflight_passed', currentHead, target });

  await stop();
  git('merge', '--ff-only', target);
  if (git('rev-parse', 'HEAD') !== target) {
    throw new Error('快进合并后的 HEAD 与目标提交不一致。');
  }

  preserveLock = true;
  await runInstallAndBuild(
    repo,
    (setupPID, phase) => {
      writeOwner({ phase, setupPID, setupProcessGroup: setupPID });
    },
    { pnpmBin },
  );
  preserveLock = false;

  await start();
}

try {
  verifyNodeRuntime();
  if (!['start', 'stop', 'update'].includes(action)) {
    throw new Error('用法：node scripts/macos/launcher.mjs <start|stop|update>');
  }

  const configPath = join(repo, '.local/macos/config.json');
  const config = existsSync(configPath) ? readJSON(configPath) : {};

  const defaultStateDir = join(
    homedir(),
    process.platform === 'darwin'
      ? 'Library/Application Support/AO-Workbench/launcher'
      : '.local/share/AO-Workbench/launcher',
  );
  const configuredStateDir = process.env.AO_LAUNCHER_STATE_DIR ?? config.stateDir ?? defaultStateDir;
  stateDir = safeDirectory(validateStateDirectory(configuredStateDir, repo));
  port = validatePort(process.env.AO_WORKBENCH_PORT ?? config.port ?? DEFAULT_WORKBENCH_PORT);

  lockDir = join(stateDir, 'operation.lock');
  try {
    mkdirSync(lockDir, { mode: 0o700 });
    locked = true;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
      throw new Error(
        `已有另一个 AO-Workbench 操作正在运行，或上次异常中断保留了锁目录：${lockDir}。确认其属主进程停止前请勿手动删除。`,
      );
    }
    throw error;
  }

  writeOwner({ action });

  if (action === 'start') await start();
  else if (action === 'stop') await stop();
  else await update();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  const failure = {
    event: 'failed',
    action: action ?? null,
    message: action === 'update' ? `更新并启动失败；未自动回滚或重放。${message}` : message,
  };
  if (action === 'update') {
    try {
      failure.currentHead = git('rev-parse', 'HEAD');
    } catch {
      failure.currentHead = 'unknown';
    }
    try {
      const current = stateDir ? record() : null;
      failure.running = current ? await health(current) : { event: locked ? 'stopped' : 'unknown' };
    } catch {
      failure.running = { event: 'unknown' };
    }
    failure.lockPreserved = preserveLock || Boolean(!locked && lockDir && existsSync(lockDir));
    if (failure.lockPreserved) failure.lockDirectory = lockDir;
  }
  say(failure);
  process.exitCode = 1;
} finally {
  if (locked && !preserveLock) {
    try {
      unlinkSync(join(lockDir, 'owner.json'));
    } catch {
      // Ignore already removed owner file.
    }
    try {
      rmdirSync(lockDir);
    } catch {
      // Ignore non-empty lock dir.
    }
  }
}
