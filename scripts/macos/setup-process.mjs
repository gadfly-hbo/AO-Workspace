import { spawn } from 'node:child_process';

/**
 * Run a build/install command in an isolated process group.
 * On any rejected outcome, callers keep the operation lock until the recorded
 * process group is verified stopped rather than guessing cleanup.
 */
export function runProcessGroup(command, args, { cwd, env = process.env, onSpawn, timeout = 600_000, label = command }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, detached: true, stdio: 'inherit' });
    let timer;
    let settled = false;

    const fail = (message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref();
      reject(new Error(message));
    };

    child.once('error', (error) => {
      fail(`${label} 启动失败（${error.message}）。已保留操作锁，请先确认进程已停止。`);
    });

    child.once('exit', (code, signal) => {
      if (settled) return;
      if (code !== 0) {
        fail(`${label} 失败（${String(signal ?? code)}）；可能仍有子进程未退出，已保留操作锁。`);
        return;
      }
      // Zero exit alone does not guarantee all grandchildren in the process group exited.
      try {
        process.kill(-child.pid, 0);
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'ESRCH') {
          settled = true;
          clearTimeout(timer);
          resolve();
          return;
        }
      }
      fail(`${label} 已退出，但其进程组可能仍在运行；已保留操作锁。`);
    });

    timer = setTimeout(() => {
      child.kill('SIGTERM');
      fail(`${label} 执行超时；可能仍有子进程在运行，已保留操作锁。`);
    }, timeout);

    try {
      if (child.pid && typeof onSpawn === 'function') {
        onSpawn(child.pid, label);
      }
    } catch {
      child.kill('SIGTERM');
      fail(`无法记录 ${label} 进程身份，已中止并保留操作锁。`);
    }
  });
}

export async function runBuild(repo, onSpawn, { pnpmBin = 'pnpm', timeout = 600_000 } = {}) {
  await runProcessGroup(pnpmBin, ['build'], {
    cwd: repo,
    onSpawn,
    timeout,
    label: 'pnpm build',
  });
}

export async function runInstallAndBuild(repo, onSpawn, { pnpmBin = 'pnpm', timeout = 600_000 } = {}) {
  await runProcessGroup(pnpmBin, ['install', '--frozen-lockfile'], {
    cwd: repo,
    onSpawn,
    timeout,
    label: 'pnpm install --frozen-lockfile',
  });
  await runProcessGroup(pnpmBin, ['build'], {
    cwd: repo,
    onSpawn,
    timeout,
    label: 'pnpm build',
  });
}
