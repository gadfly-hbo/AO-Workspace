#!/usr/bin/env node
/**
 * 一键三端（origin/main、本机、sync.targets 对端）纯只读验机脚本（OPS-C3-03..05）。
 *
 * - 不执行任何 git 写操作、不切换分支、不修改任何业务/源码文件
 *   （注：`--with-real-check` 调用的 `verify_repository_boundary.py` 按其既有自检逻辑会在运行瞬间创建并清理 `.boundary-self-test/`）；
 * - 读取本地 `.git/config` 的 `sync.targets`（格式 `host:/abs/path`）；
 * - SSH 内置 `--` 分隔符防选项注入、`ssh -G -- <host>` 解析真实 hostname + `Tailscale ping -c 2` 唤醒与退避重试；
 * - 可选 `--with-real-check` 仅输出边界 PASS/违例数、duckdb 版本与 DOA_ROOT 布尔存在性，绝不打印真实业务数据或本机私密路径。
 */
import { spawnSync } from 'node:child_process';
import { accessSync, constants as fsConstants, existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_PATH = fileURLToPath(import.meta.url);
const DEFAULT_REPO_ROOT = resolve(dirname(MODULE_PATH), '../..');
const TAILSCALE_BIN = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';

const SAFE_HOST_RE = /^[A-Za-z0-9][A-Za-z0-9._@:-]*$/;
const SHA40_RE = /^[0-9a-f]{40}$/i;

function realpathSafe(targetPath) {
  const fn = realpathSync.native ?? realpathSync;
  return fn(targetPath);
}

function defaultIsExecutable(filePath) {
  if (!existsSync(filePath)) return false;
  try {
    if (!statSync(filePath).isFile()) return false;
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultExecRunner(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: options.timeoutMs ?? 20_000,
    env: options.env ?? { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
  });
  let status;
  if (typeof res.status === 'number') {
    status = res.status;
  } else if (res.signal) {
    status = 128;
  } else {
    status = res.error ? 1 : 1;
  }
  const signalNote = res.signal ? `terminated by signal ${String(res.signal)}` : '';
  return {
    status,
    signal: res.signal ?? null,
    stdout: res.stdout ?? '',
    stderr: res.stderr || signalNote || (res.error ? res.error.message : ''),
  };
}

function defaultSleep(ms) {
  const buf = new SharedArrayBuffer(4);
  const view = new Int32Array(buf);
  Atomics.wait(view, 0, 0, ms);
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'\\''`)}'`;
}

function validateSafeHost(host, label = 'host') {
  if (typeof host !== 'string' || !SAFE_HOST_RE.test(host)) {
    throw new Error(`${label} 非法（禁止以 - 开头或含空白/控制字符/元字符）：${String(host)}`);
  }
  return host;
}

export function parseSyncTargets(raw) {
  const targets = [];
  for (const line of String(raw ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const sepIndex = trimmed.indexOf(':');
    if (sepIndex <= 0 || sepIndex === trimmed.length - 1) {
      throw new Error(`sync.targets 格式非法（应为 host:/abs/path）：${trimmed}`);
    }
    const host = trimmed.slice(0, sepIndex).trim();
    const path = trimmed.slice(sepIndex + 1).trim();
    validateSafeHost(host, 'sync.targets host');
    if (path.includes('\0') || path.includes('\n') || path.includes('\r')) {
      throw new Error(`sync.targets 路径包含非法控制字符：${host}`);
    }
    if (!isAbsolute(path)) {
      throw new Error(`sync.targets 路径必须是绝对路径：${trimmed}`);
    }
    targets.push({ host, path });
  }
  return targets;
}

/** 提取 `!` 开头 git credential helper 的首个可执行命令 token（兼容单/双引号包裹路径）。 */
export function extractHelperExecutable(helperValue) {
  const body = String(helperValue ?? '').slice(1).trim();
  if (!body) return null;
  if (body.startsWith('"')) {
    const endQuote = body.indexOf('"', 1);
    return endQuote > 1 ? body.slice(1, endQuote) : null;
  }
  if (body.startsWith("'")) {
    const endQuote = body.indexOf("'", 1);
    return endQuote > 1 ? body.slice(1, endQuote) : null;
  }
  return body.split(/\s+/)[0] || null;
}

export function checkLocalGitCredentialHelper({
  repoRoot = DEFAULT_REPO_ROOT,
  execRunner = defaultExecRunner,
  isExecutableFn = defaultIsExecutable,
} = {}) {
  const args = repoRoot
    ? ['-C', repoRoot, 'config', '--get-regexp', '^credential\\.(.*\\.)?helper$']
    : ['config', '--get-regexp', '^credential\\.(.*\\.)?helper$'];
  const res = execRunner('git', args);
  if (res.status !== 0 && res.status !== 1) {
    return {
      ok: false,
      helpers: [],
      missing: [],
      error: res.stderr.trim() || '读取 git credential helper 失败',
    };
  }
  const helpers = [];
  const missing = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(credential\.(?:[^=\s]+\.)?helper|credential\.https?:\/\/[^\s]+\.helper)[=\s]+(.*)$/.exec(
      trimmed,
    );
    if (!match) continue;
    const value = match[2].trim();
    if (!value) continue;
    helpers.push({ key: match[1], value });
    if (value.startsWith('!')) {
      const cmdToken = extractHelperExecutable(value);
      if (cmdToken && cmdToken.startsWith('/') && !isExecutableFn(cmdToken)) {
        missing.push(cmdToken);
      }
    }
  }
  return {
    ok: missing.length === 0,
    helpers,
    missing,
  };
}

function resolveSshHostName(host, execRunner) {
  const res = execRunner('ssh', ['-G', '--', host]);
  if (res.status !== 0) return host;
  for (const line of res.stdout.split(/\r?\n/)) {
    const match = /^hostname\s+(\S+)/i.exec(line.trim());
    if (match && SAFE_HOST_RE.test(match[1])) return match[1];
  }
  return host;
}

export function sshWithTailscaleWake({
  host,
  remoteCmd,
  retries = 2,
  connectTimeoutSec = 10,
  timeoutMs = 20_000,
  execRunner = defaultExecRunner,
  sleepFn = defaultSleep,
} = {}) {
  validateSafeHost(host, 'ssh host');
  if (!Number.isInteger(retries) || retries < 1) {
    throw new Error(`retries 必须是正整数（当前：${String(retries)}）`);
  }

  let lastError = '';
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    const sshRes = execRunner(
      'ssh',
      [
        '-o',
        'BatchMode=yes',
        '-o',
        `ConnectTimeout=${String(connectTimeoutSec)}`,
        '--',
        host,
        remoteCmd,
      ],
      { timeoutMs },
    );
    if (sshRes.status === 0) {
      return {
        ok: true,
        stdout: sshRes.stdout,
        stderr: sshRes.stderr,
        attempts: attempt,
        status: 0,
      };
    }
    lastError = (sshRes.stderr || sshRes.stdout || `ssh exit ${String(sshRes.status)}`).trim();
    if (attempt < retries) {
      const resolvedHost = resolveSshHostName(host, execRunner);
      if (SAFE_HOST_RE.test(resolvedHost)) {
        execRunner(TAILSCALE_BIN, ['ping', '-c', '2', resolvedHost], { timeoutMs: 10_000 });
      }
      sleepFn(attempt * 1000);
    }
  }
  return {
    ok: false,
    stdout: '',
    stderr: lastError,
    attempts: retries,
    status: 255,
    error: lastError,
  };
}

function readConfiguredTargets(repoRoot, execRunner) {
  const res = execRunner('git', ['-C', repoRoot, 'config', '--get-all', 'sync.targets']);
  if (res.status !== 0 || !res.stdout.trim()) return [];
  return parseSyncTargets(res.stdout);
}

function parseJsonStrict(raw) {
  const text = String(raw ?? '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function verifyFleet({
  repoRoot = DEFAULT_REPO_ROOT,
  targets,
  withRealCheck = false,
  retries = 2,
  execRunner = defaultExecRunner,
  isExecutableFn = defaultIsExecutable,
  sleepFn = defaultSleep,
} = {}) {
  const resolvedTargets = targets ?? readConfiguredTargets(repoRoot, execRunner);

  // 1. 本机 Git 凭据助手可执行性
  const credentialCheck = checkLocalGitCredentialHelper({
    repoRoot,
    execRunner,
    isExecutableFn,
  });

  // 2. origin/main SHA（纯只读 ls-remote，严格校验 40 位 hex）
  const originRes = execRunner('git', ['-C', repoRoot, 'ls-remote', 'origin', 'refs/heads/main']);
  const candidateOriginSha =
    originRes.status === 0 ? (originRes.stdout.trim().split(/\s+/)[0] ?? '') : '';
  const originSha = SHA40_RE.test(candidateOriginSha) ? candidateOriginSha : null;

  // 3. 本机 HEAD SHA / branch / dirty
  const localShaRes = execRunner('git', ['-C', repoRoot, 'rev-parse', 'HEAD']);
  const localBranchRes = execRunner('git', ['-C', repoRoot, 'rev-parse', '--abbrev-ref', 'HEAD']);
  const localStatusRes = execRunner('git', ['-C', repoRoot, 'status', '--porcelain']);
  const candidateLocalSha = localShaRes.status === 0 ? localShaRes.stdout.trim() : '';
  const localSha = SHA40_RE.test(candidateLocalSha) ? candidateLocalSha : null;
  const localBranch = localBranchRes.status === 0 ? localBranchRes.stdout.trim() : null;
  const localDirtyCount =
    localStatusRes.status === 0
      ? localStatusRes.stdout.split(/\r?\n/).filter((l) => l.trim().length > 0).length
      : -1;
  const localOk = Boolean(
    originSha &&
      localSha &&
      localSha === originSha &&
      localBranch === 'main' &&
      localDirtyCount === 0,
  );

  // 4. 逐个远端目标只读验机
  const targetResults = [];
  for (const target of resolvedTargets) {
    validateSafeHost(target.host, 'target host');
    const quotedRepo = shellQuote(target.path);
    const gitProbeCmd = `cd ${quotedRepo} && /usr/bin/python3 -c 'import json, subprocess; sha=subprocess.check_output(["git","rev-parse","HEAD"], text=True).strip(); br=subprocess.check_output(["git","rev-parse","--abbrev-ref","HEAD"], text=True).strip(); dirty=len([l for l in subprocess.check_output(["git","status","--porcelain"], text=True).splitlines() if l.strip()]); print(json.dumps({"sha": sha, "branch": br, "dirty_count": dirty}))'`;
    const gitProbe = sshWithTailscaleWake({
      host: target.host,
      remoteCmd: gitProbeCmd,
      retries,
      execRunner,
      sleepFn,
    });
    if (!gitProbe.ok) {
      targetResults.push({
        host: target.host,
        path: target.path,
        ok: false,
        error: `SSH 连接失败（exit=${String(gitProbe.status)}）`,
      });
      continue;
    }

    const remoteGit = parseJsonStrict(gitProbe.stdout);
    const remoteSha =
      typeof remoteGit?.sha === 'string' && SHA40_RE.test(remoteGit.sha) ? remoteGit.sha : null;
    const shaMatch = Boolean(originSha && remoteSha === originSha);
    const branchOk = remoteGit?.branch === 'main';
    const dirtyCount = typeof remoteGit?.dirty_count === 'number' ? remoteGit.dirty_count : -1;

    // 远端运行 C2 doctor --json（复用唤醒重试 + 更宽 timeoutMs）
    const doctorCmd = `cd ${quotedRepo} && node scripts/headless/host-sync-doctor.mjs doctor --json`;
    const doctorProbe = sshWithTailscaleWake({
      host: target.host,
      remoteCmd: doctorCmd,
      retries,
      connectTimeoutSec: 15,
      timeoutMs: 45_000,
      execRunner,
      sleepFn,
    });
    const doctorJson = parseJsonStrict(doctorProbe.stdout);
    const doctorOk = Boolean(doctorProbe.status === 0 && doctorJson?.ok === true);

    let realCheck = null;
    if (withRealCheck) {
      const realCmd = `cd ${quotedRepo} && /usr/bin/python3 -c 'import json, os, subprocess, sys
out = {"boundary_pass": False, "violations": -1, "duckdb_available": False, "duckdb_version": None, "doa_root_exists": False}
try:
    b_env = dict(os.environ, PYTHONPATH="src")
    b_proc = subprocess.run([sys.executable, "tests/consumer/verify_repository_boundary.py"], env=b_env, capture_output=True, text=True, timeout=30)
    b_json = json.loads(b_proc.stdout)
    out["boundary_pass"] = b_json.get("result") == "PASS"
    out["violations"] = int(b_json.get("violations", -1))
except Exception:
    out["boundary_error"] = "boundary_check_failed"
py_bin = sys.executable
try:
    mcp_path = os.path.expanduser("~/.workbuddy/mcp.json")
    if os.path.isfile(mcp_path):
        with open(mcp_path, encoding="utf-8") as fh:
            cfg = json.load(fh)
        rt_env = (cfg.get("mcpServers") or {}).get("ao-runtime", {}).get("env") or {}
        doa_root = rt_env.get("DOA_ROOT", "")
        out["doa_root_exists"] = bool(doa_root and os.path.isdir(doa_root))
        cand_py = rt_env.get("AO_DUCKDB_PYTHON")
        if cand_py:
            py_bin = cand_py
except Exception:
    out["mcp_config_error"] = "mcp_config_read_failed"
try:
    d_proc = subprocess.run([py_bin, "-c", "import duckdb; print(duckdb.__version__)"], capture_output=True, text=True, timeout=15)
    if d_proc.returncode == 0:
        out["duckdb_available"] = True
        out["duckdb_version"] = d_proc.stdout.strip()
except Exception:
    out["duckdb_available"] = False
print(json.dumps(out))'`;
      const rcRes = sshWithTailscaleWake({
        host: target.host,
        remoteCmd: realCmd,
        retries,
        connectTimeoutSec: 15,
        timeoutMs: 60_000,
        execRunner,
        sleepFn,
      });
      const rcJson = parseJsonStrict(rcRes.stdout);
      realCheck = rcJson ?? {
        boundary_pass: false,
        violations: -1,
        duckdb_available: false,
        duckdb_version: null,
        doa_root_exists: false,
        error: `real_check_failed(status=${String(rcRes.status)})`,
      };
    }

    const realCheckOk =
      !withRealCheck ||
      Boolean(
        realCheck?.boundary_pass === true &&
          realCheck?.duckdb_available === true &&
          realCheck?.doa_root_exists === true,
      );

    targetResults.push({
      host: target.host,
      path: target.path,
      ok: Boolean(shaMatch && branchOk && dirtyCount === 0 && doctorOk && realCheckOk),
      sha: remoteSha,
      branch: remoteGit?.branch ?? null,
      dirty_count: dirtyCount,
      sha_match: shaMatch,
      doctor: doctorJson ?? {
        ok: false,
        error: `doctor_output_invalid(status=${String(doctorProbe.status)})`,
      },
      ...(withRealCheck ? { real_check: realCheck } : {}),
    });
  }

  const allTargetsOk = targetResults.length > 0 && targetResults.every((t) => t.ok);
  return {
    ok: Boolean(credentialCheck.ok && originSha && localOk && allTargetsOk),
    origin_sha: originSha,
    credential_helper: credentialCheck,
    local: {
      ok: localOk,
      sha: localSha,
      branch: localBranch,
      dirty_count: localDirtyCount,
    },
    targets: targetResults,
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
    json: false,
    withRealCheck: false,
    retries: 2,
    targets: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      result.json = true;
    } else if (arg === '--with-real-check') {
      result.withRealCheck = true;
    } else if (arg === '--retries') {
      const raw = readFlagValue(argv, i, '--retries');
      if (!/^\d+$/.test(raw) || Number(raw) < 1) {
        throw new Error(`非法 --retries 取值：${raw}（应为正整数）`);
      }
      result.retries = Number(raw);
      i += 1;
    } else if (arg === '--target') {
      const raw = readFlagValue(argv, i, '--target');
      const parsedTargets = parseSyncTargets(raw);
      if (parsedTargets.length === 0) {
        throw new Error(`参数 --target 无有效目标：${raw}`);
      }
      result.targets.push(...parsedTargets);
      i += 1;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return result;
}

function formatSummary(report) {
  const lines = [`[verify-fleet] ${report.ok ? 'PASS' : 'FAIL'}`];
  lines.push(`  - origin/main: ${report.origin_sha ? report.origin_sha.slice(0, 7) : 'UNAVAILABLE'}`);
  lines.push(
    `  - local: ${report.local.ok ? 'OK' : 'FAIL'} branch=${String(report.local.branch)} sha=${report.local.sha ? report.local.sha.slice(0, 7) : 'none'} dirty=${String(report.local.dirty_count)}`,
  );
  lines.push(
    `  - git-credential: ${report.credential_helper.ok ? 'OK' : 'FAIL'}${report.credential_helper.missing.length ? ` missing=${report.credential_helper.missing.join(',')}` : ''}`,
  );
  if (report.targets.length === 0) {
    lines.push('  - targets: FAIL 未配置 sync.targets 且未传 --target');
  }
  for (const t of report.targets) {
    if (t.error) {
      lines.push(`  - target[${t.host}]: FAIL ${t.error}`);
      continue;
    }
    lines.push(
      `  - target[${t.host}]: ${t.ok ? 'OK' : 'FAIL'} branch=${String(t.branch)} sha=${t.sha ? t.sha.slice(0, 7) : 'none'} match=${String(t.sha_match)} dirty=${String(t.dirty_count)} doctor=${String(t.doctor?.ok)}`,
    );
    if (t.doctor?.checks) {
      for (const c of t.doctor.checks) {
        lines.push(`      * ${c.ok ? 'OK' : 'FAIL'} ${c.name}: ${c.detail}`);
      }
    }
    if (t.real_check) {
      lines.push(
        `      * real-check: boundary=${String(t.real_check.boundary_pass)} violations=${String(t.real_check.violations)} duckdb=${String(t.real_check.duckdb_available)}(${String(t.real_check.duckdb_version ?? 'none')}) doa_root=${String(t.real_check.doa_root_exists)}`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCliArgs(argv);
  const report = verifyFleet({
    repoRoot: DEFAULT_REPO_ROOT,
    targets: parsed.targets.length > 0 ? parsed.targets : undefined,
    withRealCheck: parsed.withRealCheck,
    retries: parsed.retries,
  });
  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(formatSummary(report));
  }
  process.exitCode = report.ok ? 0 : 1;
}

const isMainModule =
  process.argv[1] && realpathSafe(resolve(process.argv[1])) === realpathSafe(MODULE_PATH);
if (isMainModule) {
  try {
    runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[verify-fleet] ERROR: ${message}\n`);
    process.exitCode = 1;
  }
}
