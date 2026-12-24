#!/usr/bin/env node
/**
 * WorkBuddy Skill 幂等同步与 MCP / 构建版本漂移体检脚本（OPS-C2-01..05）。
 *
 * - `sync-skill`：将仓库 `skills/ao-member-recall/SKILL.md` 原子复制到宿主目录（默认）或建软链；
 * - `doctor`：纯只读 5 项体检（Skill SHA-256、构建新鲜度、mcp.json/隔离/HMAC、
 *   stdio MCP 工具握手 + 运行中进程新鲜度、127.0.0.1:18799 终审与报告服务健康）。
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  accessSync,
  constants as fsConstants,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DECISION_HOST,
  DEFAULT_DECISION_PORT,
  checkDecisionHealth,
  isPathInsideRoot,
  parseLoopbackBaseUrl,
  resolveCanonicalPath,
} from './decision-service.mjs';

const MODULE_PATH = fileURLToPath(import.meta.url);
const DEFAULT_REPO_ROOT = resolve(dirname(MODULE_PATH), '../..');
const DEFAULT_MCP_CONFIG_PATH = join(homedir(), '.workbuddy', 'mcp.json');
const DEFAULT_SKILL_TARGET_PATH = join(
  homedir(),
  '.workbuddy',
  'skills',
  'ao-member-recall',
  'SKILL.md',
);

export const SKILL_REL_PATH = join('skills', 'ao-member-recall', 'SKILL.md');

export const EXPECTED_UPSTREAM_TOOLS = {
  count: 10,
  required: ['dda_get_member_snapshot_meta', 'dda_search_stores', 'dka_get_recall_rules'],
};

export const EXPECTED_RUNTIME_TOOLS = {
  count: 14,
  required: [
    'ao_recall_origin_matrix',
    'ao_recall_dormant_pool',
    'ao_recall_anomaly_review',
    'ao_recall_issue_batch',
    'ao_recall_review_batch',
    'ao_recall_diagnosis_report',
  ],
};

const BUILD_CHECK_TARGETS = [
  {
    name: 'ao-core',
    srcDir: 'packages/ao-core/src',
    distFile: 'packages/ao-core/dist/index.js',
    excludeDirs: new Set(['fixtures']),
    isMcp: false,
  },
  {
    name: 'ao-mcp-upstream',
    srcDir: 'packages/ao-mcp/src',
    distFile: 'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js',
    excludeDirs: new Set(),
    isMcp: true,
  },
  {
    name: 'ao-mcp-runtime',
    srcDir: 'packages/ao-mcp/src',
    distFile: 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js',
    excludeDirs: new Set(),
    isMcp: true,
  },
  {
    name: 'ao-recall-decision',
    srcDir: 'packages/ao-recall-decision/src',
    distFile: 'packages/ao-recall-decision/dist/bin/decision-server.js',
    excludeDirs: new Set(),
    isMcp: false,
  },
];

const VALID_ACTIONS = new Set(['sync-skill', 'doctor']);
const VALID_SYNC_MODES = new Set(['copy', 'symlink']);

function realpathSafe(targetPath) {
  const fn = realpathSync.native ?? realpathSync;
  return fn(targetPath);
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function safeUnlink(filePath) {
  try {
    if (existsSync(filePath) || lstatSync(filePath).isSymbolicLink()) unlinkSync(filePath);
  } catch {
    // 清理临时文件尽力而为，不覆盖主错误
  }
}

export function syncRecallSkill({
  repoRoot = DEFAULT_REPO_ROOT,
  targetPath = DEFAULT_SKILL_TARGET_PATH,
  mode = 'copy',
} = {}) {
  if (!VALID_SYNC_MODES.has(mode)) {
    throw new Error(`未知同步 mode：${String(mode)}；仅支持 copy / symlink`);
  }
  const canonicalRepo = resolveCanonicalPath(repoRoot);
  const sourcePath = join(canonicalRepo, SKILL_REL_PATH);
  if (!existsSync(sourcePath)) {
    throw new Error(`未找到源 Skill 文件：${sourcePath}`);
  }
  if (!isAbsolute(targetPath)) {
    throw new Error(`Skill 目标路径必须是绝对路径：${targetPath}`);
  }
  // 拦截 targetPath 等于仓库根目录或其父目录位于仓库内（同时允许仓外指向仓内合法软链被幂等替换）。
  if (
    resolveCanonicalPath(dirname(targetPath)) === canonicalRepo ||
    isPathInsideRoot(dirname(targetPath), canonicalRepo) ||
    resolve(targetPath) === canonicalRepo ||
    resolve(targetPath) === resolve(repoRoot)
  ) {
    throw new Error(`Skill 目标路径不得位于代码仓库目录内：${targetPath}`);
  }

  const sourceSha = sha256File(sourcePath);
  mkdirSync(dirname(targetPath), { recursive: true });

  let targetStat = null;
  try {
    targetStat = lstatSync(targetPath);
  } catch {
    targetStat = null;
  }

  if (mode === 'symlink') {
    if (
      targetStat?.isSymbolicLink() &&
      resolveCanonicalPath(resolve(dirname(targetPath), readlinkSync(targetPath))) ===
        resolveCanonicalPath(sourcePath)
    ) {
      return {
        ok: true,
        mode,
        changed: false,
        source_path: sourcePath,
        target_path: targetPath,
        source_sha256: sourceSha,
        target_sha256: sourceSha,
      };
    }
    const tmpLink = `${targetPath}.tmp-${String(process.pid)}-${String(Date.now())}`;
    symlinkSync(sourcePath, tmpLink);
    try {
      renameSync(tmpLink, targetPath);
    } catch (error) {
      safeUnlink(tmpLink);
      throw error;
    }
    return {
      ok: true,
      mode,
      changed: true,
      source_path: sourcePath,
      target_path: targetPath,
      source_sha256: sourceSha,
      target_sha256: sha256File(targetPath),
    };
  }

  // copy 模式：若目标已是常规文件且 SHA-256 相同，幂等跳过；若是软链或内容不同，原子替换。
  if (targetStat?.isFile() && !targetStat.isSymbolicLink() && sha256File(targetPath) === sourceSha) {
    return {
      ok: true,
      mode,
      changed: false,
      source_path: sourcePath,
      target_path: targetPath,
      source_sha256: sourceSha,
      target_sha256: sourceSha,
    };
  }
  const tmpFile = `${targetPath}.tmp-${String(process.pid)}-${String(Date.now())}`;
  writeFileSync(tmpFile, readFileSync(sourcePath));
  try {
    renameSync(tmpFile, targetPath);
  } catch (error) {
    safeUnlink(tmpFile);
    throw error;
  }
  return {
    ok: true,
    mode,
    changed: true,
    source_path: sourcePath,
    target_path: targetPath,
    source_sha256: sourceSha,
    target_sha256: sha256File(targetPath),
  };
}

function newestSrcMtimeMs(dirPath, excludeDirs = new Set()) {
  if (!existsSync(dirPath)) return null;
  let newest = 0;
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (excludeDirs.has(entry.name)) continue;
      const sub = newestSrcMtimeMs(join(dirPath, entry.name), excludeDirs);
      if (sub !== null) newest = Math.max(newest, sub);
    } else if (
      entry.isFile() &&
      /\.(ts|tsx|mjs|js)$/.test(entry.name) &&
      !/\.test\.(ts|tsx|mjs|js)$/.test(entry.name)
    ) {
      newest = Math.max(newest, statSync(join(dirPath, entry.name)).mtimeMs);
    }
  }
  return newest;
}

export function checkBuildFreshness({ repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const canonicalRepo = resolveCanonicalPath(repoRoot);
  const missing = [];
  const stale = [];
  let maxDistMtimeMs = 0;
  let mcpDistMtimeMs = 0;

  for (const target of BUILD_CHECK_TARGETS) {
    const distPath = join(canonicalRepo, target.distFile);
    if (!existsSync(distPath)) {
      missing.push(target.distFile);
      continue;
    }
    const distMtimeMs = statSync(distPath).mtimeMs;
    maxDistMtimeMs = Math.max(maxDistMtimeMs, distMtimeMs);
    if (target.isMcp) {
      mcpDistMtimeMs = Math.max(mcpDistMtimeMs, distMtimeMs);
    }
    const srcMtimeMs = newestSrcMtimeMs(join(canonicalRepo, target.srcDir), target.excludeDirs);
    if (srcMtimeMs === null) {
      missing.push(target.srcDir);
      continue;
    }
    if (srcMtimeMs > distMtimeMs + 1000) {
      stale.push(target.name);
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      status: 'missing',
      missing,
      stale,
      dist_mtime_ms: maxDistMtimeMs,
      mcp_dist_mtime_ms: mcpDistMtimeMs,
    };
  }
  if (stale.length > 0) {
    return {
      ok: false,
      status: 'stale',
      missing,
      stale,
      dist_mtime_ms: maxDistMtimeMs,
      mcp_dist_mtime_ms: mcpDistMtimeMs,
    };
  }
  return {
    ok: true,
    status: 'fresh',
    missing: [],
    stale: [],
    dist_mtime_ms: maxDistMtimeMs,
    mcp_dist_mtime_ms: mcpDistMtimeMs,
  };
}

function safeIsOverlap(pathA, pathB, errors, label) {
  try {
    return isPathInsideRoot(pathA, pathB) || isPathInsideRoot(pathB, pathA);
  } catch (error) {
    errors.push(`${label} 路径解析失败：${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

function safeCanonicalEqual(pathA, pathB, errors, label) {
  try {
    return resolveCanonicalPath(pathA) === resolveCanonicalPath(pathB);
  } catch (error) {
    errors.push(`${label} 路径解析失败：${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

function isExecutableFile(filePath) {
  if (!existsSync(filePath)) return false;
  try {
    if (!statSync(filePath).isFile()) return false;
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function validateMcpConfig({
  mcpConfigPath = DEFAULT_MCP_CONFIG_PATH,
  repoRoot = DEFAULT_REPO_ROOT,
} = {}) {
  const errors = [];
  const canonicalRepo = resolveCanonicalPath(repoRoot);

  if (!existsSync(mcpConfigPath)) {
    return { ok: false, route: 'unknown', errors: [`未找到 MCP 配置文件：${mcpConfigPath}`], config: null };
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(mcpConfigPath, 'utf8'));
  } catch (error) {
    return {
      ok: false,
      route: 'unknown',
      errors: [`MCP 配置文件 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`],
      config: null,
    };
  }

  const servers = parsed?.mcpServers ?? {};
  const upstream = servers['ao-upstream-readonly'];
  const runtime = servers['ao-runtime'];
  if (!upstream) errors.push('mcp.json 缺少 mcpServers.ao-upstream-readonly');
  if (!runtime) errors.push('mcp.json 缺少 mcpServers.ao-runtime');

  const expectedUpstreamScript = join(
    canonicalRepo,
    'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js',
  );
  const expectedRuntimeScript = join(
    canonicalRepo,
    'packages/ao-mcp/dist/bin/ao-runtime-mcp.js',
  );

  for (const [name, srv, expectedScript] of [
    ['ao-upstream-readonly', upstream, expectedUpstreamScript],
    ['ao-runtime', runtime, expectedRuntimeScript],
  ]) {
    if (!srv) continue;
    if (typeof srv.command !== 'string' || !isAbsolute(srv.command)) {
      errors.push(`${name}.command 必须是绝对路径（当前：${String(srv.command)}）`);
    } else if (!isExecutableFile(srv.command)) {
      errors.push(`${name}.command 指向的文件不存在或不可执行：${srv.command}`);
    }
    const arg0 = srv.args?.[0];
    if (typeof arg0 !== 'string' || !isAbsolute(arg0)) {
      errors.push(`${name}.args[0] 必须是绝对路径`);
    } else if (!safeCanonicalEqual(arg0, expectedScript, errors, `${name}.args[0]`)) {
      errors.push(`${name}.args[0] 未指向当前仓库构建产物（预期：${expectedScript}）`);
    }
  }

  const upEnv = upstream?.env ?? {};
  const rtEnv = runtime?.env ?? {};

  // 必填运行态环境变量
  for (const key of [
    'AO_RUNTIME_DB_PATH',
    'AO_RECALL_DECISION_BASE_URL',
    'AO_RECALL_EXPORT_DIR',
    'AO_RECALL_DELIVERY_DIR',
    'AO_RECALL_HMAC_KEY_PATH',
  ]) {
    if (typeof rtEnv[key] !== 'string' || rtEnv[key].trim() === '') {
      errors.push(`ao-runtime.env 缺少必填项：${key}`);
    }
  }

  // 复用 C1 parseLoopbackBaseUrl 严格校验（禁止 userinfo/路径/查询/片段/非回环/非法端口）
  if (
    typeof rtEnv.AO_RECALL_DECISION_BASE_URL === 'string' &&
    rtEnv.AO_RECALL_DECISION_BASE_URL.trim() !== ''
  ) {
    try {
      parseLoopbackBaseUrl(rtEnv.AO_RECALL_DECISION_BASE_URL, DEFAULT_DECISION_PORT);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  for (const [label, value] of [
    ['ao-runtime.env.AO_RUNTIME_DB_PATH', rtEnv.AO_RUNTIME_DB_PATH],
    ['ao-runtime.env.AO_RECALL_EXPORT_DIR', rtEnv.AO_RECALL_EXPORT_DIR],
    ['ao-runtime.env.AO_RECALL_DELIVERY_DIR', rtEnv.AO_RECALL_DELIVERY_DIR],
    ['ao-runtime.env.AO_RECALL_HMAC_KEY_PATH', rtEnv.AO_RECALL_HMAC_KEY_PATH],
    ['ao-runtime.env.AO_RECALL_SNAPSHOTS_DIR', rtEnv.AO_RECALL_SNAPSHOTS_DIR],
    ['ao-upstream-readonly.env.AO_RECALL_SNAPSHOTS_DIR', upEnv.AO_RECALL_SNAPSHOTS_DIR],
  ]) {
    if (typeof value !== 'string' || value.trim() === '') continue;
    if (!isAbsolute(value)) {
      errors.push(`${label} 必须是绝对路径`);
    } else if (safeIsOverlap(value, canonicalRepo, errors, label)) {
      errors.push(`${label} 不得位于代码仓库目录内或包含仓库`);
    }
  }

  if (
    typeof rtEnv.AO_RECALL_EXPORT_DIR === 'string' &&
    isAbsolute(rtEnv.AO_RECALL_EXPORT_DIR) &&
    typeof rtEnv.AO_RECALL_DELIVERY_DIR === 'string' &&
    isAbsolute(rtEnv.AO_RECALL_DELIVERY_DIR)
  ) {
    if (
      safeIsOverlap(
        rtEnv.AO_RECALL_EXPORT_DIR,
        rtEnv.AO_RECALL_DELIVERY_DIR,
        errors,
        'export/delivery 隔离',
      )
    ) {
      errors.push('AO_RECALL_EXPORT_DIR 与 AO_RECALL_DELIVERY_DIR 必须物理隔离，不得重合或嵌套');
    }
  }

  // HMAC 密钥：存在、常规文件、32 字节、权限 0400
  if (typeof rtEnv.AO_RECALL_HMAC_KEY_PATH === 'string' && isAbsolute(rtEnv.AO_RECALL_HMAC_KEY_PATH)) {
    const keyPath = rtEnv.AO_RECALL_HMAC_KEY_PATH;
    if (!existsSync(keyPath)) {
      errors.push(`HMAC 密钥文件不存在：${keyPath}`);
    } else {
      const st = statSync(keyPath);
      if (!st.isFile()) {
        errors.push(`HMAC 密钥必须是常规文件：${keyPath}`);
      } else {
        if (st.size !== 32) {
          errors.push(`HMAC 密钥长度应为 32 字节（当前：${String(st.size)}）`);
        }
        const mode = st.mode & 0o777;
        if (mode !== 0o400) {
          errors.push(`HMAC 密钥权限应为 0400（当前：0${mode.toString(8)}）`);
        }
      }
    }
  }

  // 路线 B 判定：配置了 AO_RECALL_SNAPSHOTS_DIR 即按生产受控路线严格核验上游三仓配置与双服务一致性
  const isRouteB =
    (typeof upEnv.AO_RECALL_SNAPSHOTS_DIR === 'string' && upEnv.AO_RECALL_SNAPSHOTS_DIR.trim() !== '') ||
    (typeof rtEnv.AO_RECALL_SNAPSHOTS_DIR === 'string' && rtEnv.AO_RECALL_SNAPSHOTS_DIR.trim() !== '');

  if (isRouteB) {
    for (const [label, value] of [
      ['ao-upstream-readonly.env.DDA_CONTRACT_PATH', upEnv.DDA_CONTRACT_PATH],
      ['ao-upstream-readonly.env.DKA_ROOT', upEnv.DKA_ROOT],
      ['ao-upstream-readonly.env.DOA_ROOT', upEnv.DOA_ROOT],
      ['ao-upstream-readonly.env.AO_RECALL_SNAPSHOTS_DIR', upEnv.AO_RECALL_SNAPSHOTS_DIR],
      ['ao-upstream-readonly.env.AO_DUCKDB_PYTHON', upEnv.AO_DUCKDB_PYTHON],
      ['ao-runtime.env.DDA_CONTRACT_PATH', rtEnv.DDA_CONTRACT_PATH],
      ['ao-runtime.env.DKA_ROOT', rtEnv.DKA_ROOT],
      ['ao-runtime.env.DOA_ROOT', rtEnv.DOA_ROOT],
      ['ao-runtime.env.AO_RECALL_SNAPSHOTS_DIR', rtEnv.AO_RECALL_SNAPSHOTS_DIR],
      ['ao-runtime.env.AO_DUCKDB_PYTHON', rtEnv.AO_DUCKDB_PYTHON],
    ]) {
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`路线 B 缺少配置：${label}`);
      } else if (!isAbsolute(value)) {
        errors.push(`路线 B 配置必须是绝对路径：${label}`);
      } else if (!existsSync(value)) {
        errors.push(`路线 B 配置路径不存在：${label}`);
      } else if (safeIsOverlap(value, canonicalRepo, errors, label)) {
        errors.push(`路线 B 配置不得位于代码仓库目录内或包含仓库：${label}`);
      }
    }

    // 双服务共享配置一致性检查
    for (const sharedKey of ['DDA_CONTRACT_PATH', 'DKA_ROOT', 'DOA_ROOT', 'AO_RECALL_SNAPSHOTS_DIR', 'AO_DUCKDB_PYTHON']) {
      const upVal = upEnv[sharedKey];
      const rtVal = rtEnv[sharedKey];
      if (
        typeof upVal === 'string' &&
        isAbsolute(upVal) &&
        typeof rtVal === 'string' &&
        isAbsolute(rtVal) &&
        !safeCanonicalEqual(upVal, rtVal, errors, sharedKey)
      ) {
        errors.push(`路线 B 双服务 ${sharedKey} 配置不一致`);
      }
    }

    // 隔离候选资格注入（可选）：任一端配置即要求双端同源、绝对路径存在且位于仓库外
    for (const key of ['AO_RECALL_QUALIFICATION_PATH', 'AO_G03_HANDOVER_ROOT']) {
      const upVal = upEnv[key];
      const rtVal = rtEnv[key];
      const upSet = typeof upVal === 'string' && upVal.trim() !== '';
      const rtSet = typeof rtVal === 'string' && rtVal.trim() !== '';
      if (!upSet && !rtSet) continue;
      for (const [label, value] of [
        [`ao-upstream-readonly.env.${key}`, upVal],
        [`ao-runtime.env.${key}`, rtVal],
      ]) {
        if (typeof value !== 'string' || value.trim() === '') {
          errors.push(`路线 B 缺少配置：${label}`);
        } else if (!isAbsolute(value)) {
          errors.push(`路线 B 配置必须是绝对路径：${label}`);
        } else if (!existsSync(value)) {
          errors.push(`路线 B 配置路径不存在：${label}`);
        } else if (safeIsOverlap(value, canonicalRepo, errors, label)) {
          errors.push(`路线 B 配置不得位于代码仓库目录内或包含仓库：${label}`);
        }
      }
      if (
        typeof upVal === 'string' && isAbsolute(upVal) &&
        typeof rtVal === 'string' && isAbsolute(rtVal) &&
        !safeCanonicalEqual(upVal, rtVal, errors, key)
      ) {
        errors.push(`路线 B 双服务 ${key} 配置不一致`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    route: isRouteB ? 'B' : 'A',
    errors,
    config: parsed,
  };
}

export function detectStaleRunningMcpProcesses({
  distMtimeMs,
  psRunner = () =>
    execFileSync('ps', ['-eo', 'pid,lstart,command'], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
} = {}) {
  const output = psRunner();
  const lines = output.split(/\r?\n/).slice(1);
  const stale = [];
  const fresh = [];
  const unknown = [];
  // 仅匹配实际由 node 启动的 MCP 进程，避免 grep/vim/cat 误报
  const execCmdRe = /^(?:\S*\/)?node\s+.*?\b(upstream-readonly-mcp|ao-runtime-mcp)\.js(?:\s|$)/;
  const lineRe = /^\s*(\d+)\s+([A-Za-z]{3}\s+[A-Za-z]{3}\s+\d+\s+\d+:\d+:\d+\s+\d{4})\s+(.*)$/;
  const genericLineRe = /^\s*(\d+)\s+(.+)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = lineRe.exec(line);
    if (!match) {
      // 非英文 locale / 异常时间格式下如命中 node MCP 命令，绝不静默 Fail-Open
      const generic = genericLineRe.exec(line);
      if (generic && /\bnode\s+.*?\b(upstream-readonly-mcp|ao-runtime-mcp)\.js(?:\s|$)/.test(generic[2])) {
        unknown.push({
          pid: Number(generic[1]),
          server: generic[2].includes('ao-runtime-mcp.js') ? 'ao-runtime' : 'ao-upstream-readonly',
          started_at: null,
        });
      }
      continue;
    }
    const pid = Number(match[1]);
    const command = match[3].trim();
    const cmdMatch = execCmdRe.exec(command);
    if (!cmdMatch) continue;

    const startedMs = Date.parse(match[2]);
    const serverName = cmdMatch[1] === 'ao-runtime-mcp' ? 'ao-runtime' : 'ao-upstream-readonly';
    if (Number.isNaN(startedMs)) {
      unknown.push({ pid, server: serverName, started_at: null });
      continue;
    }
    const entry = {
      pid,
      server: serverName,
      started_at: new Date(startedMs).toISOString(),
    };
    if (Number.isFinite(distMtimeMs) && startedMs + 1000 < distMtimeMs) {
      stale.push(entry);
    } else {
      fresh.push(entry);
    }
  }

  return { ok: stale.length === 0 && unknown.length === 0, stale, fresh, unknown };
}

export function probeMcpTools({
  nodeBin = process.execPath,
  scriptPath,
  env = {},
  expectedCount,
  requiredTools = [],
  timeoutMs = 8000,
} = {}) {
  return new Promise((resolvePromise) => {
    if (!existsSync(scriptPath)) {
      resolvePromise({ ok: false, error: `MCP 脚本不存在：${scriptPath}`, tool_count: 0, tools: [] });
      return;
    }

    // 仅透传最小系统变量 + mcp.json 显式 env，避免当前 shell 残留上游变量掩盖缺失配置
    const minimalBaseEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      USER: process.env.USER,
      TMPDIR: process.env.TMPDIR,
      LANG: process.env.LANG,
    };
    const child = spawn(nodeBin, [scriptPath], {
      env: { ...minimalBaseEnv, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    let stdoutBuf = '';
    let stderrBuf = '';
    let settled = false;

    const safeWrite = (payload) => {
      try {
        if (!child.stdin.destroyed && child.stdin.writable) {
          child.stdin.write(payload);
        }
      } catch {
        // exit/error 事件负责兜底
      }
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.stdin.destroy();
      } catch {
        // ignore
      }
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        const killTimer = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }, 500);
        if (typeof killTimer.unref === 'function') killTimer.unref();
      }
      resolvePromise(result);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, error: `MCP 握手超时（${String(timeoutMs)}ms）`, tool_count: 0, tools: [] });
    }, timeoutMs);

    child.stdin.on('error', () => {
      // 忽略子进程提前退出导致的 EPIPE，由 exit/error 报告
    });

    child.on('error', (error) => {
      finish({ ok: false, error: error.message, tool_count: 0, tools: [] });
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk;
    });

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let msg;
        try {
          msg = JSON.parse(trimmed);
        } catch {
          continue;
        }
        if (msg.id === 1) {
          if (msg.error) {
            finish({
              ok: false,
              error: `initialize 失败：${JSON.stringify(msg.error)}`,
              tool_count: 0,
              tools: [],
            });
            return;
          }
          if (msg.result) {
            safeWrite(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
            safeWrite(
              `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`,
            );
          }
        } else if (msg.id === 2) {
          if (msg.error) {
            finish({
              ok: false,
              error: `tools/list 失败：${JSON.stringify(msg.error)}`,
              tool_count: 0,
              tools: [],
            });
            return;
          }
          const tools = Array.isArray(msg.result?.tools)
            ? msg.result.tools.map((t) => t.name)
            : [];
          const missing = requiredTools.filter((name) => !tools.includes(name));
          const countOk = expectedCount === undefined || tools.length === expectedCount;
          finish({
            ok: countOk && missing.length === 0,
            tool_count: tools.length,
            expected_count: expectedCount,
            missing_tools: missing,
            tools,
            ...(countOk && missing.length === 0
              ? {}
              : {
                  error: `工具集合不匹配（actual=${String(tools.length)}, expected=${String(expectedCount)}, missing=${missing.join(',')}）`,
                }),
          });
        }
      }
    });

    child.on('exit', (code) => {
      if (!settled) {
        finish({
          ok: false,
          error: `MCP 进程提前退出（code=${String(code)}）${stderrBuf ? `：${stderrBuf.trim().slice(0, 200)}` : ''}`,
          tool_count: 0,
          tools: [],
        });
      }
    });

    safeWrite(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'ao-host-doctor', version: '1.0.0' },
        },
      })}\n`,
    );
  });
}

async function defaultProbeBothMcp({ mcpCheck, repoRoot }) {
  const servers = mcpCheck.config?.mcpServers ?? {};
  const specs = [
    {
      server: 'ao-upstream-readonly',
      script: join(repoRoot, 'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js'),
      expected: EXPECTED_UPSTREAM_TOOLS,
    },
    {
      server: 'ao-runtime',
      script: join(repoRoot, 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js'),
      expected: EXPECTED_RUNTIME_TOOLS,
    },
  ];
  const results = [];
  for (const spec of specs) {
    const srv = servers[spec.server];
    const nodeBin =
      typeof srv?.command === 'string' && isAbsolute(srv.command) ? srv.command : process.execPath;
    const env = srv?.env && typeof srv.env === 'object' ? srv.env : {};
    const probe = await probeMcpTools({
      nodeBin,
      scriptPath: spec.script,
      env,
      expectedCount: spec.expected.count,
      requiredTools: spec.expected.required,
    });
    results.push({ server: spec.server, ...probe });
  }
  return { ok: results.every((r) => r.ok), checks: results };
}

export async function runHostDoctor({
  repoRoot = DEFAULT_REPO_ROOT,
  mcpConfigPath = DEFAULT_MCP_CONFIG_PATH,
  skillTargetPath = DEFAULT_SKILL_TARGET_PATH,
  probeToolsFn = defaultProbeBothMcp,
  psRunner,
  checkDecisionHealthFn = checkDecisionHealth,
} = {}) {
  const canonicalRepo = resolveCanonicalPath(repoRoot);
  const checks = [];

  // 1. Skill SHA-256 一致性
  const skillSrc = join(canonicalRepo, SKILL_REL_PATH);
  let skillOk = false;
  let skillDetail = '';
  let sourceSha = null;
  let targetSha = null;
  if (!existsSync(skillSrc)) {
    skillDetail = `源 Skill 缺失：${skillSrc}`;
  } else {
    sourceSha = sha256File(skillSrc);
    let targetIsBrokenLink = false;
    if (!existsSync(skillTargetPath)) {
      try {
        targetIsBrokenLink = lstatSync(skillTargetPath).isSymbolicLink();
      } catch {
        targetIsBrokenLink = false;
      }
      skillDetail = targetIsBrokenLink
        ? `宿主 Skill 软链损坏：${skillTargetPath}（请运行 pnpm headless:sync-skill）`
        : `宿主 Skill 未安装：${skillTargetPath}`;
    } else {
      targetSha = sha256File(skillTargetPath);
      skillOk = sourceSha === targetSha;
      skillDetail = skillOk
        ? `SHA-256 一致（${sourceSha.slice(0, 12)}）`
        : `SHA-256 不一致（源 ${sourceSha.slice(0, 12)} vs 宿主 ${targetSha.slice(0, 12)}，请运行 pnpm headless:sync-skill）`;
    }
  }
  checks.push({
    name: 'skill_sync',
    ok: skillOk,
    source_sha256: sourceSha,
    target_sha256: targetSha,
    detail: skillDetail,
  });

  // 2. 构建新鲜度
  const buildCheck = checkBuildFreshness({ repoRoot: canonicalRepo });
  checks.push({
    name: 'build_freshness',
    ok: buildCheck.ok,
    status: buildCheck.status,
    detail:
      buildCheck.status === 'fresh'
        ? '构建产物均为最新'
        : `构建产物状态为 ${buildCheck.status}（missing=${buildCheck.missing.join(',') || 'none'}, stale=${buildCheck.stale.join(',') || 'none'}）`,
    ...buildCheck,
  });

  // 3. mcp.json、隔离边界与 HMAC 密钥
  const mcpCheck = validateMcpConfig({ mcpConfigPath, repoRoot: canonicalRepo });
  checks.push({
    name: 'mcp_config',
    ok: mcpCheck.ok,
    route: mcpCheck.route,
    errors: mcpCheck.errors,
    detail: mcpCheck.ok
      ? `mcp.json 与隔离边界/HMAC 校验通过（路线 ${mcpCheck.route}）`
      : mcpCheck.errors.join('；'),
  });

  // 4. MCP stdio 握手与运行中进程版本新鲜度（仅比对 MCP 自身产物 mtime）
  const toolProbe = await probeToolsFn({ mcpCheck, repoRoot: canonicalRepo });
  const procCheck = detectStaleRunningMcpProcesses({
    distMtimeMs: buildCheck.mcp_dist_mtime_ms || buildCheck.dist_mtime_ms,
    ...(psRunner ? { psRunner } : {}),
  });
  const mcpRuntimeOk = Boolean(toolProbe.ok && procCheck.ok);
  const mcpRuntimeDetails = [];
  if (!toolProbe.ok) {
    const failed = (toolProbe.checks ?? [])
      .filter((c) => !c.ok)
      .map((c) => `${c.server}: ${c.error ?? 'failed'}`)
      .join(', ');
    mcpRuntimeDetails.push(`stdio 工具握手失败${failed ? `（${failed}）` : ''}`);
  } else {
    mcpRuntimeDetails.push('stdio 工具握手通过（10 / 14 工具）');
  }
  if (procCheck.stale.length > 0) {
    const staleDesc = procCheck.stale.map((p) => `${p.server}(pid=${String(p.pid)})`).join(', ');
    mcpRuntimeDetails.push(`运行中 MCP 进程旧于最新构建，请在 WorkBuddy 重载：${staleDesc}`);
  }
  if ((procCheck.unknown ?? []).length > 0) {
    const unknownDesc = procCheck.unknown.map((p) => `${p.server}(pid=${String(p.pid)})`).join(', ');
    mcpRuntimeDetails.push(`无法解析启动时间的运行中 MCP 进程：${unknownDesc}`);
  }
  checks.push({
    name: 'mcp_runtime',
    ok: mcpRuntimeOk,
    handshake: toolProbe,
    processes: procCheck,
    detail: mcpRuntimeDetails.join('；'),
  });

  // 5. 127.0.0.1:18799 终审与报告预览服务健康
  const decisionBaseUrl =
    mcpCheck.config?.mcpServers?.['ao-runtime']?.env?.AO_RECALL_DECISION_BASE_URL ??
    `http://${DEFAULT_DECISION_HOST}:${String(DEFAULT_DECISION_PORT)}`;
  const decisionHealth = await checkDecisionHealthFn({ baseUrl: decisionBaseUrl });
  checks.push({
    name: 'decision_service',
    ok: Boolean(decisionHealth.ok),
    base_url: decisionBaseUrl,
    reports_enabled: Boolean(decisionHealth.reports_enabled),
    detail: decisionHealth.ok
      ? '本机终审与报告预览服务在线且就绪'
      : `终审服务未就绪：${decisionHealth.error ?? '检查未全部通过'}`,
  });

  return {
    ok: checks.every((c) => c.ok),
    checks,
  };
}

function readFlagValue(argv, index, flagName) {
  const next = argv[index + 1];
  if (next === undefined || next.trim() === '' || next.startsWith('-')) {
    throw new Error(`参数 ${flagName} 缺少有效取值`);
  }
  return next;
}

export function parseCliArgs(argv) {
  const result = {
    action: 'doctor',
    json: false,
    mode: 'copy',
    mcpConfigPath: DEFAULT_MCP_CONFIG_PATH,
    skillTargetPath: DEFAULT_SKILL_TARGET_PATH,
  };
  let actionSet = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      result.json = true;
    } else if (arg === '--mode') {
      const value = readFlagValue(argv, i, '--mode');
      if (!VALID_SYNC_MODES.has(value)) {
        throw new Error(`非法 --mode 取值：${value}；可选 copy / symlink`);
      }
      result.mode = value;
      i += 1;
    } else if (arg === '--mcp-config') {
      result.mcpConfigPath = readFlagValue(argv, i, '--mcp-config');
      i += 1;
    } else if (arg === '--skill-target') {
      result.skillTargetPath = readFlagValue(argv, i, '--skill-target');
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

async function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCliArgs(argv);
  if (parsed.action === 'sync-skill') {
    const res = syncRecallSkill({
      repoRoot: DEFAULT_REPO_ROOT,
      targetPath: parsed.skillTargetPath,
      mode: parsed.mode,
    });
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    } else {
      process.stdout.write(
        `[host-sync-skill] PASS mode=${res.mode} changed=${String(res.changed)} sha256=${res.target_sha256.slice(0, 12)}\n`,
      );
    }
    process.exitCode = res.ok ? 0 : 1;
    return;
  }

  const report = await runHostDoctor({
    repoRoot: DEFAULT_REPO_ROOT,
    mcpConfigPath: parsed.mcpConfigPath,
    skillTargetPath: parsed.skillTargetPath,
  });
  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`[host-doctor] ${report.ok ? 'PASS' : 'FAIL'}\n`);
    for (const check of report.checks) {
      process.stdout.write(`  - ${check.ok ? 'OK' : 'FAIL'} ${check.name}: ${check.detail}\n`);
    }
  }
  process.exitCode = report.ok ? 0 : 1;
}

const isMainModule =
  process.argv[1] && realpathSafe(resolve(process.argv[1])) === realpathSafe(MODULE_PATH);
if (isMainModule) {
  runCli().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[host-sync-doctor] ERROR: ${message}\n`);
    process.exitCode = 1;
  });
}
