import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir as osHomedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeStoreError } from './errors.js';

/** 唯一允许注入 AO Runtime 数据库文件路径的环境变量（规格书 §1.4）。 */
export const RUNTIME_DB_PATH_ENV = 'AO_RUNTIME_DB_PATH';

/** 路径解析需要的文件系统能力；测试可注入以避免依赖真实环境。 */
export interface RuntimeDbPathFs {
  readonly existsSync: (path: string) => boolean;
  readonly mkdirSync: (path: string, options: { readonly recursive: true }) => string | undefined;
  readonly realpathSync: (path: string) => string;
}

export interface RuntimeRepoDiscoveryDeps {
  readonly fs?: Pick<RuntimeDbPathFs, 'existsSync'>;
}

export interface ResolveRuntimeDbPathDeps extends RuntimeRepoDiscoveryDeps {
  readonly cwd?: string;
  readonly homedir?: string;
  readonly extraRepoRoots?: readonly string[];
  readonly fs?: RuntimeDbPathFs;
}

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));

const DEFAULT_FS: RuntimeDbPathFs = {
  existsSync: (path) => existsSync(path),
  mkdirSync: (path, options) => mkdirSync(path, options),
  realpathSync: (path) => realpathSync.native(path),
};

/**
 * 从每个起始目录向上找含 `.git`（目录或文件均算）的最近祖先，去重并冻结。
 * 找不到时该起始目录不贡献根。
 */
export function discoverRepoRoots(
  startDirs: readonly string[],
  deps: RuntimeRepoDiscoveryDeps = {},
): readonly string[] {
  const exists = deps.fs?.existsSync ?? DEFAULT_FS.existsSync;
  const roots: string[] = [];
  for (const startDir of startDirs) {
    let current = resolve(startDir);
    for (;;) {
      if (exists(join(current, '.git'))) {
        if (!roots.includes(current)) roots.push(current);
        break;
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  return Object.freeze(roots);
}

function isContained(candidate: string, root: string): boolean {
  const normalizedCandidate = candidate.normalize('NFC');
  const normalizedRoot = root.normalize('NFC');
  if (normalizedCandidate === normalizedRoot) return true;
  const prefix = normalizedRoot.endsWith(sep) ? normalizedRoot : `${normalizedRoot}${sep}`;
  return normalizedCandidate.startsWith(prefix);
}

/** 目标路径最深的存在祖先；对不存在的新路径也能定位到仓库边界。 */
function deepestExistingAncestor(target: string, fs: RuntimeDbPathFs): string {
  let current = target;
  for (;;) {
    if (fs.existsSync(current)) return current;
    const parent = dirname(current);
    if (parent === current) return current;
    current = parent;
  }
}

function canonicalRealPath(value: string, fs: RuntimeDbPathFs): string {
  try {
    return fs.realpathSync(value).normalize('NFC');
  } catch (error) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_PATH_UNRESOLVABLE',
      `无法解析 AO Runtime 数据库路径或仓库根的规范路径：${value}`,
      { cause: error },
    );
  }
}

function realPathIfExists(value: string, fs: RuntimeDbPathFs): string {
  return fs.existsSync(value) ? canonicalRealPath(value, fs) : resolve(value).normalize('NFC');
}

/**
 * 仓库工作树判定（R12 / §6.2）：
 * 词法路径落在任一仓库根下，或「最深存在祖先的 realpath」落在任一仓库根下，都拒绝。
 * 后者防符号链接绕过。抛错时尚未创建任何文件或目录。
 */
export function assertRuntimeDbPathOutsideRepositories(
  target: string,
  repoRoots: readonly string[],
  fs: RuntimeDbPathFs = DEFAULT_FS,
): void {
  const existingReal = canonicalRealPath(deepestExistingAncestor(target, fs), fs);
  const lexicalTarget = resolve(target).normalize('NFC');
  for (const root of repoRoots) {
    const lexicalRoot = resolve(root).normalize('NFC');
    const realRoot = realPathIfExists(root, fs);
    if (isContained(lexicalTarget, lexicalRoot) || isContained(existingReal, realRoot)) {
      throw new RuntimeStoreError(
        'AO_RUNTIME_DB_PATH_INSIDE_REPOSITORY',
        `AO Runtime 数据库路径不得落在仓库工作树内：${target}（仓库根 ${lexicalRoot}）；路径必须由环境变量 ${RUNTIME_DB_PATH_ENV} 注入到仓库之外`,
      );
    }
  }
}

/**
 * 解析一条已注入的路径值：`~` 展开、拒绝相对路径、拒绝仓库内路径、创建父目录。
 * 所有失败都以带 `code` 的 `RuntimeStoreError` 报出，且失败前不写任何文件。
 */
export function resolveRuntimeDbPathValue(
  rawPath: string | undefined,
  deps: ResolveRuntimeDbPathDeps = {},
): string {
  const fs = deps.fs ?? DEFAULT_FS;
  if (rawPath === undefined) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_PATH_MISSING',
      `环境变量 ${RUNTIME_DB_PATH_ENV} 未设置；AO Runtime 数据库路径必须由该变量注入（示例 ~/.ao-workbench/runtime.db）`,
    );
  }
  if (rawPath.trim() === '') {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_PATH_BLANK',
      `环境变量 ${RUNTIME_DB_PATH_ENV} 为空白；必须给出仓库外的绝对路径（实际收到 ${JSON.stringify(rawPath)}）`,
    );
  }

  const home = deps.homedir ?? osHomedir();
  const trimmedPath = rawPath.trim();
  const expanded =
    trimmedPath === '~'
      ? home
      : trimmedPath.startsWith('~/')
        ? join(home, trimmedPath.slice(2))
        : trimmedPath;
  if (!isAbsolute(expanded)) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_PATH_RELATIVE',
      `环境变量 ${RUNTIME_DB_PATH_ENV} 必须是绝对路径或以 ~ 开头的路径，不按当前目录解析；实际收到 ${JSON.stringify(rawPath)}`,
    );
  }

  const target = resolve(expanded);
  const repoRoots = [
    ...discoverRepoRoots([MODULE_DIR, deps.cwd ?? process.cwd()], { fs }),
    ...(deps.extraRepoRoots ?? []),
  ];
  assertRuntimeDbPathOutsideRepositories(target, repoRoots, fs);

  const parent = dirname(target);
  try {
    fs.mkdirSync(parent, { recursive: true });
  } catch (error) {
    throw new RuntimeStoreError(
      'AO_RUNTIME_DB_DIR_UNWRITABLE',
      `无法创建 AO Runtime 数据库父目录：${parent}（目标路径 ${target}）`,
      { cause: error },
    );
  }
  return target;
}

/** 从环境变量读取并解析 `AO_RUNTIME_DB_PATH`。 */
export function resolveRuntimeDbPath(
  env: Readonly<Record<string, string | undefined>>,
  deps: ResolveRuntimeDbPathDeps = {},
): string {
  return resolveRuntimeDbPathValue(env[RUNTIME_DB_PATH_ENV], deps);
}