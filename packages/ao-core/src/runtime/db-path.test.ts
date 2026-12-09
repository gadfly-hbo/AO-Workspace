import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RUNTIME_DB_PATH_ENV,
  assertRuntimeDbPathOutsideRepositories,
  discoverRepoRoots,
  resolveRuntimeDbPath,
} from './db-path.js';
import type { RuntimeDbPathFs } from './db-path.js';
import { RuntimeStoreError } from './errors.js';

const ENV = RUNTIME_DB_PATH_ENV;

function probeCaseInsensitiveFilesystem(): boolean {
  const probeRoot = mkdtempSync(join(tmpdir(), 'ao-case-probe-'));
  try {
    mkdirSync(join(probeRoot, 'CaseProbe'));
    return existsSync(join(probeRoot, 'caseprobe'));
  } finally {
    rmSync(probeRoot, { recursive: true, force: true });
  }
}

const itOnCaseInsensitiveFilesystem = probeCaseInsensitiveFilesystem() ? it : it.skip;

function runtimeErrorOf(fn: () => unknown): RuntimeStoreError {
  try {
    fn();
  } catch (error) {
    if (error instanceof RuntimeStoreError) return error;
    throw error;
  }
  throw new Error('期望抛出 RuntimeStoreError');
}

let root: string;
let outside: string;

function makeFakeRepo(name: string): string {
  const repo = join(root, name);
  mkdirSync(join(repo, '.git'), { recursive: true });
  return repo;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ao-db-path-'));
  outside = join(root, 'outside');
  mkdirSync(outside, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('AO_RUNTIME_DB_PATH 解析（AO-BASE-05 / R12）', () => {
  it('环境变量缺失 → AO_RUNTIME_DB_PATH_MISSING，信息点名变量名', () => {
    const error = runtimeErrorOf(() => resolveRuntimeDbPath({}, { extraRepoRoots: [] }));
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_MISSING');
    expect(error.message).toContain(ENV);
  });

  it('环境变量空白 → AO_RUNTIME_DB_PATH_BLANK', () => {
    for (const blank of ['', ' ', ' \t\n']) {
      const error = runtimeErrorOf(() => resolveRuntimeDbPath({ [ENV]: blank }, { extraRepoRoots: [] }));
      expect(error.code, JSON.stringify(blank)).toBe('AO_RUNTIME_DB_PATH_BLANK');
      expect(error.message).toContain(ENV);
    }
  });

  it('相对路径 → AO_RUNTIME_DB_PATH_RELATIVE，不按当前目录解析', () => {
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath(
        { [ENV]: 'data/runtime.db' },
        { extraRepoRoots: [], cwd: outside },
      ),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_RELATIVE');
    expect(error.message).toContain('data/runtime.db');
    expect(existsSync(join(outside, 'data'))).toBe(false);
  });

  it('`~` 与 `~/…` 展开到用户主目录；`~name` 仍非法', () => {
    const home = join(root, 'home');
    mkdirSync(home, { recursive: true });
    expect(resolveRuntimeDbPath({ [ENV]: '~' }, { homedir: home, extraRepoRoots: [] })).toBe(
      resolve(home),
    );
    const expanded = resolveRuntimeDbPath(
      { [ENV]: '~/.ao-workbench/runtime.db' },
      { homedir: home, extraRepoRoots: [] },
    );
    expect(expanded).toBe(join(home, '.ao-workbench', 'runtime.db'));
    expect(existsSync(join(home, '.ao-workbench'))).toBe(true);
    expect(existsSync(expanded)).toBe(false);

    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: '~someone/runtime.db' }, { homedir: home, extraRepoRoots: [] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_RELATIVE');
  });

  it('绝对路径通过并自动创建父目录，不创建数据库文件', () => {
    const target = join(outside, 'nested', 'deep', 'runtime.db');
    const resolved = resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [] });
    expect(resolved).toBe(resolve(target));
    expect(existsSync(dirname(resolved))).toBe(true);
    expect(existsSync(resolved)).toBe(false);
  });

  it('绝对路径首尾空白先 trim 再分类与解析，纯空白仍是 PATH_BLANK', () => {
    const target = join(outside, 'trimmed', 'runtime.db');
    const resolved = resolveRuntimeDbPath({ [ENV]: ` \t${target}\n ` }, { extraRepoRoots: [] });
    expect(resolved).toBe(resolve(target));
    expect(existsSync(dirname(target))).toBe(true);
    expect(existsSync(target)).toBe(false);
    expect(
      runtimeErrorOf(() => resolveRuntimeDbPath({ [ENV]: ' \t\n ' }, { extraRepoRoots: [] })).code,
    ).toBe('AO_RUNTIME_DB_PATH_BLANK');
  });

  it('落在显式 extraRepoRoots 之内 → AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY，且不创建文件与目录', () => {
    const repo = makeFakeRepo('fake-repo');
    const target = join(repo, '.local', 'should-not-exist', 'runtime.db');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [repo] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(error.message).toContain(ENV);
    expect(existsSync(target)).toBe(false);
    expect(existsSync(join(repo, '.local'))).toBe(false);
  });

  itOnCaseInsensitiveFilesystem(
    '大小写变体不能绕过伪仓库守卫（大小写敏感文件系统上跳过）',
    () => {
      const repo = makeFakeRepo('CaseVariantRepo');
      const lowerRepo = join(root, 'casevariantrepo');
      const guardDir = join(lowerRepo, 'case-only-guard');
      const target = join(guardDir, 'runtime.db');
      const error = runtimeErrorOf(() =>
        resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [repo] }),
      );
      expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
      expect(existsSync(guardDir)).toBe(false);
      expect(existsSync(target)).toBe(false);
    },
  );

  itOnCaseInsensitiveFilesystem(
    '真实仓库根的小写变体走默认发现也必须拒绝（大小写敏感文件系统上跳过）',
    () => {
      const moduleDir = dirname(fileURLToPath(import.meta.url));
      const realRoots = discoverRepoRoots([moduleDir]);
      expect(realRoots.length).toBeGreaterThan(0);
      const lowerRepoRoot = realRoots[0]!.toLowerCase();
      expect(lowerRepoRoot).not.toBe(realRoots[0]);
      const guardDir = join(
        lowerRepoRoot,
        '.local',
        'issue-5',
        `db-path-guard-case-${String(process.pid)}`,
      );
      const target = join(guardDir, 'x.db');
      try {
        const error = runtimeErrorOf(() => resolveRuntimeDbPath({ [ENV]: target }));
        expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
        expect(existsSync(guardDir)).toBe(false);
        expect(existsSync(target)).toBe(false);
      } finally {
        rmSync(guardDir, { recursive: true, force: true });
      }
    },
  );

  itOnCaseInsensitiveFilesystem(
    '真实仓库根的小写 extraRepoRoots 变体必须经规范 realpath 拒绝（大小写敏感文件系统上跳过）',
    () => {
      const repoRoot = discoverRepoRoots([process.cwd()])[0]!;
      expect(repoRoot).toBeDefined();
      const lowerRepoRoot = repoRoot.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
      expect(lowerRepoRoot).not.toBe(repoRoot);
      const guardDir = join(
        repoRoot,
        '.local',
        'issue-5',
        `db-path-guard-rootcase-${String(process.pid)}`,
      );
      const target = join(guardDir, 'runtime.db');
      try {
        const error = runtimeErrorOf(() =>
          assertRuntimeDbPathOutsideRepositories(target, [lowerRepoRoot]),
        );
        expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
        expect(existsSync(guardDir)).toBe(false);
        expect(existsSync(target)).toBe(false);
      } finally {
        rmSync(guardDir, { recursive: true, force: true });
      }
    },
  );

  it('NFC / NFD 等价路径按同一仓库边界比较，且不创建目录', () => {
    const repo = makeFakeRepo('unicode-\u00e9');
    const decomposedRepo = join(root, 'unicode-e\u0301');
    const guardDir = join(decomposedRepo, 'normalization-guard');
    const target = join(guardDir, 'runtime.db');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [repo] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(guardDir)).toBe(false);
    expect(existsSync(target)).toBe(false);
  });

  it('realpathSync 失败必须失败关闭为 AO_RUNTIME_DB_PATH_UNRESOLVABLE', () => {
    let mkdirCalled = false;
    const injected: RuntimeDbPathFs = {
      existsSync: () => true,
      realpathSync: () => {
        throw new Error('realpath failed');
      },
      mkdirSync: () => {
        mkdirCalled = true;
        return undefined;
      },
    };
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath(
        { [ENV]: join(outside, 'unresolvable', 'runtime.db') },
        { extraRepoRoots: [], fs: injected },
      ),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_UNRESOLVABLE');
    expect(mkdirCalled).toBe(false);
  });

  it('符号链接绕过被拦截：仓库外路径经软链落到仓库内 → 拒绝且不建目录', () => {
    const repo = makeFakeRepo('fake-repo');
    const link = join(outside, 'to-repo');
    symlinkSync(repo, link);
    const target = join(link, 'nested', 'runtime.db');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [repo] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(join(repo, 'nested'))).toBe(false);
  });

  it('提示的仓库根可以是符号链接形式，仍能拦下真实路径', () => {
    const repo = makeFakeRepo('fake-repo');
    const repoLink = join(outside, 'repo-link');
    symlinkSync(repo, repoLink);
    const target = makeFakeRepo('other-repo-sub');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: join(repo, 'x.db') }, { extraRepoRoots: [repoLink] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(join(repo, 'x.db'))).toBe(false);
    // 未落在任何仓库根内的路径不受影响
    expect(
      resolveRuntimeDbPath({ [ENV]: join(target, 'y.db') }, { extraRepoRoots: [repoLink] }),
    ).toBe(join(resolve(target), 'y.db'));
  });

  it('discoverRepoRoots 从起始目录向上找含 .git 的最近祖先，去重且冻结', () => {
    const repo = makeFakeRepo('fake-repo');
    const nested = join(repo, 'a', 'b');
    mkdirSync(nested, { recursive: true });
    const roots = discoverRepoRoots([nested, join(repo, 'a')]);
    expect(roots).toEqual([resolve(repo)]);
    expect(Object.isFrozen(roots)).toBe(true);
    expect(discoverRepoRoots([outside])).toEqual([]);
  });

  it('未显式给 extraRepoRoots 时按「模块目录 + cwd」默认发现仓库根', () => {
    const repo = makeFakeRepo('fake-repo');
    const target = join(repo, 'data', 'runtime.db');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: target }, { cwd: join(repo, 'a') }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(join(repo, 'data'))).toBe(false);
  });

  it('对真实仓库：<仓库根>/.local/issue-5 下的路径必须拒绝且不落任何文件/目录', () => {
    const moduleDir = dirname(fileURLToPath(import.meta.url));
    const realRoots = discoverRepoRoots([moduleDir]);
    expect(realRoots.length).toBeGreaterThan(0);
    const repoRoot = realRoots[0]!;
    const guardDir = join(repoRoot, '.local', 'issue-5', `db-path-guard-${String(process.pid)}`);
    const target = join(guardDir, 'should-not-exist.db');
    try {
      const error = runtimeErrorOf(() => resolveRuntimeDbPath({ [ENV]: target }));
      expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
      expect(existsSync(target)).toBe(false);
      expect(existsSync(guardDir)).toBe(false);
    } finally {
      rmSync(guardDir, { recursive: true, force: true });
    }
  });

  it('extraRepoRoots: [] 不能关闭真实仓库的自动发现守卫', () => {
    const moduleDir = dirname(fileURLToPath(import.meta.url));
    const repoRoot = discoverRepoRoots([moduleDir])[0]!;
    const guardDir = join(
      repoRoot,
      '.local',
      'issue-5',
      `db-path-guard-empty-extra-${String(process.pid)}`,
    );
    const target = join(guardDir, 'runtime.db');
    try {
      const error = runtimeErrorOf(() =>
        resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [] }),
      );
      expect(error.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
      expect(existsSync(guardDir)).toBe(false);
      expect(existsSync(target)).toBe(false);
    } finally {
      rmSync(guardDir, { recursive: true, force: true });
    }
  });

  it('extraRepoRoots 与自动发现同时生效：伪仓库和真实仓库都拒绝', () => {
    const fakeRepo = makeFakeRepo('extra-repo');
    const fakeGuardDir = join(fakeRepo, 'extra-guard');
    const fakeTarget = join(fakeGuardDir, 'runtime.db');
    const fakeError = runtimeErrorOf(() =>
      resolveRuntimeDbPath(
        { [ENV]: fakeTarget },
        { extraRepoRoots: [fakeRepo], cwd: outside },
      ),
    );
    expect(fakeError.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
    expect(existsSync(fakeGuardDir)).toBe(false);

    const moduleDir = dirname(fileURLToPath(import.meta.url));
    const realRepo = discoverRepoRoots([moduleDir])[0]!;
    const realGuardDir = join(
      realRepo,
      '.local',
      'issue-5',
      `db-path-guard-combined-${String(process.pid)}`,
    );
    const realTarget = join(realGuardDir, 'runtime.db');
    try {
      const realError = runtimeErrorOf(() =>
        resolveRuntimeDbPath(
          { [ENV]: realTarget },
          { extraRepoRoots: [fakeRepo], cwd: outside },
        ),
      );
      expect(realError.code).toBe('AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY');
      expect(existsSync(realGuardDir)).toBe(false);
      expect(existsSync(realTarget)).toBe(false);
    } finally {
      rmSync(realGuardDir, { recursive: true, force: true });
    }
  });

  it('父目录不可创建 → AO_RUNTIME_DB_DIR_UNWRITABLE，信息含违规值', () => {
    const blocker = join(outside, 'blocker');
    writeFileSync(blocker, 'not a directory');
    const target = join(blocker, 'runtime.db');
    const error = runtimeErrorOf(() =>
      resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [] }),
    );
    expect(error.code).toBe('AO_RUNTIME_DB_DIR_UNWRITABLE');
    expect(error.message).toContain(blocker);
  });

  it('注入 fs 能力即被使用（不依赖真实环境）', () => {
    let mkdirCalls = 0;
    const injected: RuntimeDbPathFs = {
      existsSync: (path) => existsSync(path),
      realpathSync: (path) => realpathSync(path),
      mkdirSync: (path, options) => {
        mkdirCalls += 1;
        return mkdirSync(path, options);
      },
    };
    const target = join(outside, 'injected', 'runtime.db');
    expect(resolveRuntimeDbPath({ [ENV]: target }, { extraRepoRoots: [], fs: injected })).toBe(
      resolve(target),
    );
    expect(mkdirCalls).toBeGreaterThanOrEqual(1);
  });

  it('不存在的仓库根不影响其它路径判定', () => {
    const target = join(outside, 'fine', 'runtime.db');
    const resolved = resolveRuntimeDbPath(
      { [ENV]: target },
      { extraRepoRoots: [join(root, 'missing-root')] },
    );
    expect(resolved).toBe(resolve(target));
    expect(existsSync(dirname(resolved))).toBe(true);
  });
});