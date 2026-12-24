import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXPECTED_RUNTIME_TOOLS,
  EXPECTED_UPSTREAM_TOOLS,
  checkBuildFreshness,
  detectStaleRunningMcpProcesses,
  parseCliArgs,
  probeMcpTools,
  runHostDoctor,
  syncRecallSkill,
  validateMcpConfig,
} from './host-sync-doctor.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const tempDirs = [];

function makeTempDir(prefix = 'ao-host-doctor-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeFakeRepoLayout(root) {
  const repoRoot = join(root, 'repo');
  const pkgFiles = [
    ['packages/ao-core/src/index.ts', 'packages/ao-core/dist/index.js'],
    ['packages/ao-mcp/src/index.ts', 'packages/ao-mcp/dist/index.js'],
    ['packages/ao-mcp/src/bin/upstream-readonly-mcp.ts', 'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js'],
    ['packages/ao-mcp/src/bin/ao-runtime-mcp.ts', 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js'],
    ['packages/ao-recall-decision/src/server.ts', 'packages/ao-recall-decision/dist/bin/decision-server.js'],
  ];
  const srcTime = new Date('2026-12-18T10:00:00Z');
  const distTime = new Date('2026-12-18T10:05:00Z');
  for (const [srcRel, distRel] of pkgFiles) {
    const srcFull = join(repoRoot, srcRel);
    const distFull = join(repoRoot, distRel);
    mkdirSync(join(srcFull, '..'), { recursive: true });
    mkdirSync(join(distFull, '..'), { recursive: true });
    writeFileSync(srcFull, '// src\n', 'utf8');
    writeFileSync(distFull, '// dist\n', 'utf8');
    utimesSync(srcFull, srcTime, srcTime);
    utimesSync(distFull, distTime, distTime);
  }
  mkdirSync(join(repoRoot, 'skills/ao-member-recall'), { recursive: true });
  writeFileSync(join(repoRoot, 'skills/ao-member-recall/SKILL.md'), '# Recall Skill v1\n', 'utf8');
  return repoRoot;
}

function makeValidMcpFixture(root, repoRoot, { routeB = false } = {}) {
  const stateDir = join(root, 'ao-state');
  const exportDir = join(stateDir, 'exports');
  const deliveryDir = join(stateDir, 'delivery');
  const secretsDir = join(root, 'secrets');
  const hmacPath = join(secretsDir, 'recall_request_hmac.bin');
  const dbPath = join(stateDir, 'ao-runtime.sqlite');
  mkdirSync(exportDir, { recursive: true });
  mkdirSync(deliveryDir, { recursive: true });
  mkdirSync(secretsDir, { recursive: true });
  writeFileSync(hmacPath, Buffer.alloc(32, 0xab));
  chmodSync(hmacPath, 0o400);

  const upstreamEnv = {};
  const runtimeEnv = {
    AO_RUNTIME_DB_PATH: dbPath,
    AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18799',
    AO_RECALL_EXPORT_DIR: exportDir,
    AO_RECALL_DELIVERY_DIR: deliveryDir,
    AO_RECALL_HMAC_KEY_PATH: hmacPath,
  };

  if (routeB) {
    const ddaDir = join(root, 'dda');
    const snapshotsDir = join(ddaDir, 'snapshots');
    const contractPath = join(ddaDir, 'contract.json');
    const dkaDir = join(root, 'dka');
    const doaDir = join(root, 'doa');
    mkdirSync(snapshotsDir, { recursive: true });
    mkdirSync(dkaDir, { recursive: true });
    mkdirSync(doaDir, { recursive: true });
    writeFileSync(contractPath, '{}', 'utf8');

    Object.assign(upstreamEnv, {
      DDA_CONTRACT_PATH: contractPath,
      DKA_ROOT: dkaDir,
      DOA_ROOT: doaDir,
      AO_RECALL_SNAPSHOTS_DIR: snapshotsDir,
      AO_DUCKDB_PYTHON: '/usr/bin/python3',
    });
    Object.assign(runtimeEnv, {
      DDA_CONTRACT_PATH: contractPath,
      DKA_ROOT: dkaDir,
      DOA_ROOT: doaDir,
      AO_RECALL_SNAPSHOTS_DIR: snapshotsDir,
      AO_DUCKDB_PYTHON: '/usr/bin/python3',
    });
  }

  const mcpPath = join(root, 'mcp.json');
  writeFileSync(
    mcpPath,
    JSON.stringify({
      mcpServers: {
        'ao-upstream-readonly': {
          type: 'stdio',
          command: process.execPath,
          args: [join(repoRoot, 'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js')],
          ...(Object.keys(upstreamEnv).length === 0 ? {} : { env: upstreamEnv }),
        },
        'ao-runtime': {
          type: 'stdio',
          command: process.execPath,
          args: [join(repoRoot, 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js')],
          env: runtimeEnv,
        },
      },
    }),
    'utf8',
  );
  return { mcpPath, stateDir, exportDir, deliveryDir, hmacPath, dbPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('host-sync-doctor syncRecallSkill', () => {
  it('atomically copies SKILL.md idempotently and replaces an existing symlink in copy mode', () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const targetPath = join(root, 'workbuddy', 'skills', 'ao-member-recall', 'SKILL.md');

    const first = syncRecallSkill({ repoRoot, targetPath, mode: 'copy' });
    expect(first.ok).toBe(true);
    expect(first.changed).toBe(true);
    expect(first.mode).toBe('copy');
    expect(first.source_sha256).toBe(first.target_sha256);
    expect(lstatSync(targetPath).isFile()).toBe(true);

    const second = syncRecallSkill({ repoRoot, targetPath, mode: 'copy' });
    expect(second.ok).toBe(true);
    expect(second.changed).toBe(false);
    expect(second.source_sha256).toBe(second.target_sha256);

    // 预置软链，copy 模式应安全替换为常规文件
    rmSync(targetPath);
    symlinkSync(join(repoRoot, 'skills/ao-member-recall/SKILL.md'), targetPath);
    const third = syncRecallSkill({ repoRoot, targetPath, mode: 'copy' });
    expect(third.changed).toBe(true);
    expect(lstatSync(targetPath).isSymbolicLink()).toBe(false);
    expect(readFileSync(targetPath, 'utf8')).toBe('# Recall Skill v1\n');
  });

  it('supports symlink mode and rejects targets inside repoRoot or missing source', () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const targetPath = join(root, 'wb-link', 'SKILL.md');

    const linked = syncRecallSkill({ repoRoot, targetPath, mode: 'symlink' });
    expect(linked.ok).toBe(true);
    expect(linked.changed).toBe(true);
    expect(lstatSync(targetPath).isSymbolicLink()).toBe(true);
    expect(readlinkSync(targetPath)).toContain('SKILL.md');

    const linkedAgain = syncRecallSkill({ repoRoot, targetPath, mode: 'symlink' });
    expect(linkedAgain.changed).toBe(false);

    // targetPath 等于 repoRoot 本身必须拦截且不残留临时文件（M4）
    expect(() =>
      syncRecallSkill({
        repoRoot,
        targetPath: repoRoot,
        mode: 'copy',
      }),
    ).toThrow(/仓库/);

    expect(() =>
      syncRecallSkill({
        repoRoot,
        targetPath: join(repoRoot, 'skills', 'dup.md'),
        mode: 'copy',
      }),
    ).toThrow(/仓库/);

    expect(() =>
      syncRecallSkill({
        repoRoot: join(root, 'no-repo'),
        targetPath: join(root, 'out.md'),
        mode: 'copy',
      }),
    ).toThrow(/SKILL\.md/);
  });
});

describe('host-sync-doctor checkBuildFreshness', () => {
  it('reports fresh when dist is newer than src, ignores ao-core fixtures, stale when src is newer, and missing when absent', () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const fresh = checkBuildFreshness({ repoRoot });
    expect(fresh.ok).toBe(true);
    expect(fresh.status).toBe('fresh');

    // ao-core/src/fixtures 排除在构建外，更新其 mtime 不应误报 stale（L3）
    const fixtureFile = join(repoRoot, 'packages/ao-core/src/fixtures/sample.ts');
    mkdirSync(join(fixtureFile, '..'), { recursive: true });
    writeFileSync(fixtureFile, 'export const sample = 1;\n', 'utf8');
    const newer = new Date('2026-12-18T12:00:00Z');
    utimesSync(fixtureFile, newer, newer);
    expect(checkBuildFreshness({ repoRoot }).ok).toBe(true);

    const srcFile = join(repoRoot, 'packages/ao-mcp/src/index.ts');
    utimesSync(srcFile, newer, newer);
    const stale = checkBuildFreshness({ repoRoot });
    expect(stale.ok).toBe(false);
    expect(stale.status).toBe('stale');

    rmSync(join(repoRoot, 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js'));
    const missing = checkBuildFreshness({ repoRoot });
    expect(missing.ok).toBe(false);
    expect(missing.status).toBe('missing');
  });
});

describe('host-sync-doctor validateMcpConfig', () => {
  it('passes valid Route A and Route B configs', () => {
    const rootA = makeTempDir();
    const repoA = makeFakeRepoLayout(rootA);
    const fixA = makeValidMcpFixture(rootA, repoA, { routeB: false });
    const resA = validateMcpConfig({ mcpConfigPath: fixA.mcpPath, repoRoot: repoA });
    expect(resA.ok).toBe(true);
    expect(resA.route).toBe('A');

    const rootB = makeTempDir();
    const repoB = makeFakeRepoLayout(rootB);
    const fixB = makeValidMcpFixture(rootB, repoB, { routeB: true });
    const resB = validateMcpConfig({ mcpConfigPath: fixB.mcpPath, repoRoot: repoB });
    expect(resB.ok).toBe(true);
    expect(resB.route).toBe('B');
  });

  it('rejects bare node command, nested export/delivery dirs, bad HMAC perms/size, and incomplete Route B', () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const fix = makeValidMcpFixture(root, repoRoot, { routeB: true });
    const cfg = JSON.parse(readFileSync(fix.mcpPath, 'utf8'));

    // 裸 node 命令
    cfg.mcpServers['ao-runtime'].command = 'node';
    // 嵌套目录
    cfg.mcpServers['ao-runtime'].env.AO_RECALL_DELIVERY_DIR = join(fix.exportDir, 'nested');
    // 坏 HMAC 权限与长度
    chmodSync(fix.hmacPath, 0o644);
    writeFileSync(fix.hmacPath, Buffer.alloc(16, 0x01));
    // 路线 B 缺 ao-runtime 的 DDA_CONTRACT_PATH / DOA_ROOT 与 upstream 的 DKA_ROOT
    delete cfg.mcpServers['ao-runtime'].env.DDA_CONTRACT_PATH;
    delete cfg.mcpServers['ao-runtime'].env.DKA_ROOT;
    delete cfg.mcpServers['ao-runtime'].env.DOA_ROOT;
    delete cfg.mcpServers['ao-upstream-readonly'].env.DKA_ROOT;
    writeFileSync(fix.mcpPath, JSON.stringify(cfg), 'utf8');

    const res = validateMcpConfig({ mcpConfigPath: fix.mcpPath, repoRoot });
    expect(res.ok).toBe(false);
    const msg = res.errors.join('\n');
    expect(msg).toMatch(/绝对路径/);
    expect(msg).toMatch(/物理隔离|嵌套/);
    expect(msg).toMatch(/32/);
    expect(msg).toMatch(/0400/);
    expect(msg).toMatch(/DDA_CONTRACT_PATH/);
    expect(msg).toMatch(/DOA_ROOT/);
    expect(msg).toMatch(/DKA_ROOT/);
  });

  it('rejects repo-internal export/db/snapshots paths, bad base URL, Route B drift/in-repo paths, and mismatched script args', () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const fix = makeValidMcpFixture(root, repoRoot, { routeB: true });
    const cfg = JSON.parse(readFileSync(fix.mcpPath, 'utf8'));
    cfg.mcpServers['ao-runtime'].args = ['/other/repo/ao-runtime-mcp.js'];
    cfg.mcpServers['ao-runtime'].env.AO_RECALL_EXPORT_DIR = join(repoRoot, 'exports');
    cfg.mcpServers['ao-runtime'].env.AO_RUNTIME_DB_PATH = join(repoRoot, 'ao.sqlite');
    cfg.mcpServers['ao-runtime'].env.AO_RECALL_DECISION_BASE_URL = 'http://user:pass@127.0.0.1:18799/evil';

    // 路线 B 指向仓库内路径与双服务 DOA_ROOT 不一致（M1）
    const inRepoDoa = join(repoRoot, 'doa-in-repo');
    const inRepoContract = join(repoRoot, 'contract.json');
    const otherDoa = join(root, 'other-doa');
    mkdirSync(inRepoDoa, { recursive: true });
    mkdirSync(otherDoa, { recursive: true });
    writeFileSync(inRepoContract, '{}', 'utf8');
    cfg.mcpServers['ao-upstream-readonly'].env.DDA_CONTRACT_PATH = inRepoContract;
    cfg.mcpServers['ao-upstream-readonly'].env.DOA_ROOT = inRepoDoa;
    cfg.mcpServers['ao-runtime'].env.DOA_ROOT = otherDoa;
    writeFileSync(fix.mcpPath, JSON.stringify(cfg), 'utf8');

    const res = validateMcpConfig({ mcpConfigPath: fix.mcpPath, repoRoot });
    expect(res.ok).toBe(false);
    const msg = res.errors.join('\n');
    expect(msg).toMatch(/ao-runtime-mcp\.js/);
    expect(msg).toMatch(/AO_RECALL_EXPORT_DIR.*仓库/);
    expect(msg).toMatch(/AO_RUNTIME_DB_PATH.*仓库/);
    expect(msg).toMatch(/凭据/);
    expect(msg).toMatch(/仓库.*DDA_CONTRACT_PATH/);
    expect(msg).toMatch(/仓库.*DOA_ROOT/);
    expect(msg).toMatch(/DOA_ROOT 配置不一致/);
    expect(msg).toMatch(/DDA_CONTRACT_PATH 配置不一致/);
  });
});

describe('host-sync-doctor detectStaleRunningMcpProcesses', () => {
  it('flags stale MCP processes, ignores grep lines, and flags unparseable locale timestamps (M2)', () => {
    const distTime = new Date(2026, 11, 18, 12, 0, 0).getTime();
    const psOutput = [
      `  PID STARTED                      COMMAND`,
      ` 1001 Fri Dec 18 10:00:00 2026 /usr/local/bin/node /repo/packages/ao-mcp/dist/bin/ao-runtime-mcp.js`,
      ` 1002 Fri Dec 18 13:00:00 2026 /usr/local/bin/node /repo/packages/ao-mcp/dist/bin/upstream-readonly-mcp.js`,
      ` 1003 Fri Dec 18 10:00:00 2026 grep ao-runtime-mcp.js`,
      ` 1004 Fri Dec 18 10:00:00 2026 /usr/local/bin/node /other/unrelated.js`,
    ].join('\n');

    const result = detectStaleRunningMcpProcesses({
      distMtimeMs: distTime,
      psRunner: () => psOutput,
    });
    expect(result.ok).toBe(false);
    expect(result.stale).toHaveLength(1);
    expect(result.stale[0].pid).toBe(1001);
    expect(result.fresh).toHaveLength(1);
    expect(result.fresh[0].pid).toBe(1002);

    const localized = detectStaleRunningMcpProcesses({
      distMtimeMs: distTime,
      psRunner: () =>
        `  PID STARTED                      COMMAND\n 2001 一 11月/30 13:08:50 2026 /usr/local/bin/node /repo/packages/ao-mcp/dist/bin/ao-runtime-mcp.js\n`,
    });
    expect(localized.ok).toBe(false);
    expect(localized.unknown).toHaveLength(1);
    expect(localized.unknown[0].pid).toBe(2001);

    const empty = detectStaleRunningMcpProcesses({
      distMtimeMs: distTime,
      psRunner: () => '  PID STARTED COMMAND\n',
    });
    expect(empty.ok).toBe(true);
    expect(empty.stale).toHaveLength(0);
  });
});

describe('host-sync-doctor probeMcpTools (real built stdio MCP)', () => {
  it('handshakes with built upstream-readonly-mcp (10 tools) and ao-runtime-mcp (14 tools)', async () => {
    const upstreamScript = join(REPO_ROOT, 'packages/ao-mcp/dist/bin/upstream-readonly-mcp.js');
    const runtimeScript = join(REPO_ROOT, 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js');

    const up = await probeMcpTools({
      nodeBin: process.execPath,
      scriptPath: upstreamScript,
      env: {},
      expectedCount: EXPECTED_UPSTREAM_TOOLS.count,
      requiredTools: EXPECTED_UPSTREAM_TOOLS.required,
    });
    expect(up.ok).toBe(true);
    expect(up.tool_count).toBe(10);

    const rt = await probeMcpTools({
      nodeBin: process.execPath,
      scriptPath: runtimeScript,
      env: {},
      expectedCount: EXPECTED_RUNTIME_TOOLS.count,
      requiredTools: EXPECTED_RUNTIME_TOOLS.required,
    });
    expect(rt.ok).toBe(true);
    expect(rt.tool_count).toBe(14);
  });

  it('handles initialize error immediately and decodes split UTF-8 tool names (M3)', async () => {
    const root = makeTempDir();
    const errServer = join(root, 'err-mcp.mjs');
    writeFileSync(
      errServer,
      `process.stdin.on('data', () => { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'boom' } }) + '\\n'); });\n`,
      'utf8',
    );
    const errRes = await probeMcpTools({
      nodeBin: process.execPath,
      scriptPath: errServer,
      expectedCount: 1,
      timeoutMs: 2000,
    });
    expect(errRes.ok).toBe(false);
    expect(errRes.error).toContain('initialize 失败');

    const utf8Server = join(root, 'utf8-mcp.mjs');
    writeFileSync(
      utf8Server,
      [
        `let buf = '';`,
        `process.stdin.on('data', (d) => {`,
        `  buf += d.toString('utf8');`,
        `  for (const line of buf.split('\\n')) {`,
        `    if (!line.trim()) continue;`,
        `    const msg = JSON.parse(line);`,
        `    if (msg.id === 1) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} }) + '\\n');`,
        `    if (msg.id === 2) {`,
        `      const payload = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 2, result: { tools: [{ name: '中文工具' }] } }) + '\\n', 'utf8');`,
        `      const idx = payload.indexOf(0xe4) + 1;`,
        `      process.stdout.write(payload.subarray(0, idx));`,
        `      setTimeout(() => process.stdout.write(payload.subarray(idx)), 15);`,
        `    }`,
        `  }`,
        `  buf = '';`,
        `});`,
      ].join('\n'),
      'utf8',
    );
    const utf8Res = await probeMcpTools({
      nodeBin: process.execPath,
      scriptPath: utf8Server,
      expectedCount: 1,
      requiredTools: ['中文工具'],
      timeoutMs: 3000,
    });
    expect(utf8Res.ok).toBe(true);
    expect(utf8Res.tools).toEqual(['中文工具']);
  });
});

describe('host-sync-doctor runHostDoctor and parseCliArgs', () => {
  it('aggregates all 5 checks and parses CLI args strictly', async () => {
    const root = makeTempDir();
    const repoRoot = makeFakeRepoLayout(root);
    const fix = makeValidMcpFixture(root, repoRoot, { routeB: false });
    const skillTarget = join(root, 'skills', 'ao-member-recall', 'SKILL.md');
    syncRecallSkill({ repoRoot, targetPath: skillTarget, mode: 'copy' });

    const okReport = await runHostDoctor({
      repoRoot,
      mcpConfigPath: fix.mcpPath,
      skillTargetPath: skillTarget,
      probeToolsFn: async () => ({
        ok: true,
        checks: [
          { server: 'ao-upstream-readonly', ok: true, tool_count: 10 },
          { server: 'ao-runtime', ok: true, tool_count: 14 },
        ],
      }),
      psRunner: () => 'PID STARTED COMMAND\n',
      checkDecisionHealthFn: async () => ({ ok: true, reports_enabled: true, checks: [] }),
    });
    expect(okReport.ok).toBe(true);
    expect(okReport.checks).toHaveLength(5);

    // 破坏 Skill 副本后应整体 FAIL
    writeFileSync(skillTarget, '# drifted\n', 'utf8');
    const driftReport = await runHostDoctor({
      repoRoot,
      mcpConfigPath: fix.mcpPath,
      skillTargetPath: skillTarget,
      probeToolsFn: async () => ({ ok: true, checks: [] }),
      psRunner: () => 'PID STARTED COMMAND\n',
      checkDecisionHealthFn: async () => ({ ok: true, reports_enabled: true, checks: [] }),
    });
    expect(driftReport.ok).toBe(false);
    expect(driftReport.checks.find((c) => c.name === 'skill_sync')?.ok).toBe(false);

    const parsed = parseCliArgs(['sync-skill', '--mode', 'symlink', '--json']);
    expect(parsed.action).toBe('sync-skill');
    expect(parsed.mode).toBe('symlink');
    expect(parsed.json).toBe(true);
    expect(() => parseCliArgs(['sync-skill', '--mode', 'invalid'])).toThrow(/mode/);
    expect(() => parseCliArgs(['doctor', '--mcp-config'])).toThrow(/缺少有效取值/);
    expect(() => parseCliArgs(['unknown-cmd'])).toThrow(/未知操作/);
  });
});
