#!/usr/bin/env node
/**
 * 静态边界校验（Issue #11 / H01）。
 *
 * 校验项：
 * 1. `packages/ao-host` 的两个 Pi 依赖精确为 1.9.1，且无其它 `@earendil-works/*` 依赖；
 * 2. 根 `package.json` 与 `pnpm-workspace.yaml` 无 `patchedDependencies`；
 * 3. `packages/ao-host/src` 中只有 `sdk.ts` 可以 import `@earendil-works/*`；
 * 4. `sdk.ts` 只允许三个官方公开入口（两个根入口 + `pi-mcp/testing`）；
 * 5. Host 源码不得直接 import `@modelcontextprotocol/sdk`，不得出现 `node_modules` 路径导入。
 *
 * 退出码：0 = 通过；1 = 有违规；2 = 参数/读取错误。
 * 用法：node scripts/check-sdk-boundary.mjs [--repo-root <dir>] [--host-dir <dir>] [--quiet]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_HOST_DIR = resolve(SCRIPT_DIR, '..');
const DEFAULT_REPO_ROOT = resolve(DEFAULT_HOST_DIR, '..', '..');

const SUPPORTED_VERSION = '1.9.1';
const PI_DEPENDENCIES = [
  '@earendil-works/pi-coding-agent',
  '@earendil-works/pi-mcp',
];
const ALLOWED_SDK_SPECIFIERS = new Set([
  '@earendil-works/pi-coding-agent',
  '@earendil-works/pi-mcp',
  '@earendil-works/pi-mcp/testing',
]);
const SOURCE_EXTENSIONS = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']);

function parseArgs(argv) {
  const options = { repoRoot: DEFAULT_REPO_ROOT, hostDir: DEFAULT_HOST_DIR, quiet: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--repo-root') options.repoRoot = resolve(argv[++index] ?? '');
    else if (arg === '--host-dir') options.hostDir = resolve(argv[++index] ?? '');
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write('usage: check-sdk-boundary.mjs [--repo-root <dir>] [--host-dir <dir>] [--quiet]\n');
      process.exit(0);
    } else {
      process.stderr.write(`未知参数：${arg}\n`);
      process.exit(2);
    }
  }
  return options;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) files.push(...walkFiles(path));
    else if (SOURCE_EXTENSIONS.has(name.slice(name.lastIndexOf('.')))) files.push(path);
  }
  return files;
}

/** 抽取 import / export from / dynamic import / require 的模块说明符。 */
function extractSpecifiers(source) {
  const specifiers = [];
  const patterns = [
    /(?:^|[^\w$])(?:import|export)\s[^;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /(?:^|[^\w$])import\s*['"]([^'"]+)['"]/g,
    /(?:^|[^\w$])import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /(?:^|[^\w$])require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (typeof match[1] === 'string') specifiers.push(match[1]);
    }
  }
  return [...new Set(specifiers)];
}

function check(options) {
  const violations = [];
  const checkedFiles = [];
  const add = (code, file, detail) => violations.push({ code, file, detail });

  const hostManifestPath = join(options.hostDir, 'package.json');
  if (!existsSync(hostManifestPath)) {
    add('manifest-missing', hostManifestPath, '缺少 packages/ao-host/package.json');
  } else {
    const manifest = readJson(hostManifestPath);
    const dependencies = manifest.dependencies ?? {};
    for (const name of Object.keys(dependencies)) {
      if (!name.startsWith('@earendil-works/')) continue;
      if (!PI_DEPENDENCIES.includes(name)) {
        add('sdk-dependency-unexpected', hostManifestPath, `未授权的 Pi 依赖：${name}`);
        continue;
      }
      if (dependencies[name] !== SUPPORTED_VERSION) {
        add(
          'sdk-version',
          hostManifestPath,
          `${name} 必须精确为 ${SUPPORTED_VERSION}；实际 ${String(dependencies[name])}`,
        );
      }
    }
    for (const name of PI_DEPENDENCIES) {
      if (dependencies[name] !== SUPPORTED_VERSION) {
        add('sdk-version', hostManifestPath, `缺少精确依赖 ${name}@${SUPPORTED_VERSION}`);
      }
    }
    if (manifest.patchedDependencies !== undefined) {
      add('patched-dependencies', hostManifestPath, '不允许 patchedDependencies（零私改三方 SDK）');
    }
  }

  const rootManifestPath = join(options.repoRoot, 'package.json');
  if (existsSync(rootManifestPath)) {
    const rootManifest = readJson(rootManifestPath);
    if (rootManifest.patchedDependencies !== undefined) {
      add('patched-dependencies', rootManifestPath, '不允许 patchedDependencies（零私改三方 SDK）');
    }
  }

  const workspacePath = join(options.repoRoot, 'pnpm-workspace.yaml');
  if (existsSync(workspacePath) && readFileSync(workspacePath, 'utf8').includes('patchedDependencies')) {
    add('patched-dependencies', workspacePath, '不允许 patchedDependencies（零私改三方 SDK）');
  }

  const sdkFile = join(options.hostDir, 'src', 'sdk.ts');
  const sourceFiles = walkFiles(join(options.hostDir, 'src'));
  for (const file of sourceFiles) {
    checkedFiles.push(relative(options.repoRoot, file));
    const source = readFileSync(file, 'utf8');
    const specifiers = extractSpecifiers(source);
    for (const specifier of specifiers) {
      if (specifier.includes('node_modules')) {
        add('node-modules-import', file, `不允许深层导入 node_modules：${specifier}`);
      }
      if (specifier === '@modelcontextprotocol/sdk' || specifier.startsWith('@modelcontextprotocol/sdk/')) {
        add('mcp-sdk-import', file, `Host 不得直接导入 @modelcontextprotocol/sdk：${specifier}`);
      }
      if (specifier.startsWith('@earendil-works/')) {
        if (resolve(file) !== resolve(sdkFile)) {
          add('sdk-import-surface', file, `只有 sdk.ts 可以导入 Pi SDK；发现 ${specifier}`);
        } else if (!ALLOWED_SDK_SPECIFIERS.has(specifier)) {
          add('sdk-import-specifier', file, `只允许官方公开入口，发现 ${specifier}`);
        }
      }
    }
  }

  return { ok: violations.length === 0, violations, checkedFiles };
}

const options = parseArgs(process.argv.slice(2));
let report;
try {
  report = check(options);
} catch (error) {
  process.stderr.write(`静态边界校验无法完成：${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
}
if (!options.quiet) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
process.exit(report.ok ? 0 : 1);