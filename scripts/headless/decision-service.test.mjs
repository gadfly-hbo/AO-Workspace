import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_DECISION_HOST,
  DEFAULT_DECISION_PORT,
  LAUNCHD_LABEL,
  checkDecisionHealth,
  loadDecisionConfig,
  parseCliArgs,
  renderLaunchAgentPlist,
} from './decision-service.mjs';

const tempDirs = [];

function makeTempDir(prefix = 'ao-decision-svc-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('decision-service loadDecisionConfig', () => {
  it('reads runtime config from mcp.json and applies safe defaults', () => {
    const root = makeTempDir();
    const repoRoot = join(root, 'repo');
    const stateDir = join(root, 'state');
    const deliveryDir = join(stateDir, 'delivery');
    const dbPath = join(stateDir, 'ao-runtime.sqlite');
    const mcpPath = join(root, 'mcp.json');
    const nodeBin = join(root, 'bin', 'node');
    mkdirSync(repoRoot, { recursive: true });
    mkdirSync(deliveryDir, { recursive: true });
    mkdirSync(join(root, 'bin'), { recursive: true });
    writeFileSync(nodeBin, '', 'utf8');
    writeFileSync(
      mcpPath,
      JSON.stringify({
        mcpServers: {
          'ao-runtime': {
            type: 'stdio',
            command: nodeBin,
            args: [join(repoRoot, 'packages/ao-mcp/dist/bin/ao-runtime-mcp.js')],
            env: {
              AO_RUNTIME_DB_PATH: dbPath,
              AO_RECALL_DELIVERY_DIR: deliveryDir,
              AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18888',
              AO_RECALL_TICKET_TTL_SECONDS: '900',
            },
          },
        },
      }),
      'utf8',
    );

    const cfg = loadDecisionConfig({ mcpConfigPath: mcpPath, repoRoot, env: {} });
    expect(cfg.host).toBe(DEFAULT_DECISION_HOST);
    expect(cfg.port).toBe(18888);
    expect(cfg.baseUrl).toBe('http://127.0.0.1:18888');
    expect(cfg.nodeBin).toBe(nodeBin);
    expect(cfg.dbPath).toBe(dbPath);
    expect(cfg.deliveryDir).toBe(deliveryDir);
    expect(cfg.ticketTtlSeconds).toBe(900);
    expect(cfg.logPath).toBe(join(stateDir, 'decision-server.log'));
    expect(cfg.serverScript).toBe(
      join(realpathSync(repoRoot), 'packages/ao-recall-decision/dist/bin/decision-server.js'),
    );
  });

  it('prefers env overrides and defaults port to 18799 when base url is absent', () => {
    const root = makeTempDir();
    const repoRoot = join(root, 'repo');
    const stateDir = join(root, 'state');
    const mcpPath = join(root, 'mcp.json');
    mkdirSync(repoRoot, { recursive: true });
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(
      mcpPath,
      JSON.stringify({
        mcpServers: {
          'ao-runtime': {
            command: process.execPath,
            env: {
              AO_RUNTIME_DB_PATH: join(stateDir, 'old.sqlite'),
              AO_RECALL_DELIVERY_DIR: join(stateDir, 'old-delivery'),
            },
          },
        },
      }),
      'utf8',
    );

    const cfg = loadDecisionConfig({
      mcpConfigPath: mcpPath,
      repoRoot,
      env: {
        AO_RUNTIME_DB_PATH: join(stateDir, 'new.sqlite'),
        AO_RECALL_DELIVERY_DIR: join(stateDir, 'new-delivery'),
        AO_RECALL_DECISION_PORT: '18900',
      },
    });
    expect(cfg.port).toBe(18900);
    expect(cfg.dbPath).toBe(join(stateDir, 'new.sqlite'));
    expect(cfg.deliveryDir).toBe(join(stateDir, 'new-delivery'));

    const cfgDefaultPort = loadDecisionConfig({ mcpConfigPath: mcpPath, repoRoot, env: {} });
    expect(cfgDefaultPort.port).toBe(DEFAULT_DECISION_PORT);
  });

  it('fails closed on non-loopback host, invalid port, missing paths, and repo-internal paths', () => {
    const root = makeTempDir();
    const repoRoot = join(root, 'repo');
    const stateDir = join(root, 'state');
    const mcpPath = join(root, 'mcp.json');
    mkdirSync(repoRoot, { recursive: true });
    mkdirSync(stateDir, { recursive: true });
    const baseEnv = {
      AO_RUNTIME_DB_PATH: join(stateDir, 'ao-runtime.sqlite'),
      AO_RECALL_DELIVERY_DIR: join(stateDir, 'delivery'),
    };
    writeFileSync(
      mcpPath,
      JSON.stringify({ mcpServers: { 'ao-runtime': { command: process.execPath, env: baseEnv } } }),
      'utf8',
    );

    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_BASE_URL: 'http://0.0.0.0:18799' },
      }),
    ).toThrow(/127\.0\.0\.1/);

    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_PORT: '70000' },
      }),
    ).toThrow(/端口/);

    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RUNTIME_DB_PATH: join(repoRoot, 'data', 'ao.sqlite') },
      }),
    ).toThrow(/仓库/);

    const escapedLink = join(stateDir, 'link-into-repo');
    const insideDir = join(repoRoot, 'inside');
    mkdirSync(insideDir, { recursive: true });
    symlinkSync(insideDir, escapedLink);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DELIVERY_DIR: escapedLink },
      }),
    ).toThrow(/仓库/);

    // 悬空符号链接（指向仓库内尚不存在的路径）及其子路径也必须拦截（F-01）
    const brokenRepoLink = join(stateDir, 'broken-link-into-repo');
    symlinkSync(join(repoRoot, 'future-dir'), brokenRepoLink);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DELIVERY_DIR: brokenRepoLink },
      }),
    ).toThrow(/仓库/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RUNTIME_DB_PATH: join(brokenRepoLink, 'sub', 'ao.sqlite') },
      }),
    ).toThrow(/仓库/);

    // 相对路径、非 http、userinfo、额外路径、科学计数法数值必须拒绝（F-05）
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RUNTIME_DB_PATH: './relative.sqlite' },
      }),
    ).toThrow(/绝对路径/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_BASE_URL: 'https://127.0.0.1:18799' },
      }),
    ).toThrow(/http:\/\/127\.0\.0\.1/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_BASE_URL: 'http://user:pass@127.0.0.1:18799' },
      }),
    ).toThrow(/凭据/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_BASE_URL: 'http://127.0.0.1:18799/extra' },
      }),
    ).toThrow(/根地址/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_DECISION_PORT: '1e4' },
      }),
    ).toThrow(/端口/);
    expect(() =>
      loadDecisionConfig({
        mcpConfigPath: mcpPath,
        repoRoot,
        env: { AO_RECALL_TICKET_TTL_SECONDS: '1e3' },
      }),
    ).toThrow(/TTL/);

    const missingMcp = join(root, 'missing-mcp.json');
    expect(() => loadDecisionConfig({ mcpConfigPath: missingMcp, repoRoot, env: {} })).toThrow(
      /AO_RUNTIME_DB_PATH/,
    );
  });

  it('rejects missing AO_RECALL_DELIVERY_DIR when not set anywhere', () => {
    const root = makeTempDir();
    const repoRoot = join(root, 'repo');
    const stateDir = join(root, 'state');
    const mcpPath = join(root, 'mcp.json');
    mkdirSync(repoRoot, { recursive: true });
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(
      mcpPath,
      JSON.stringify({
        mcpServers: {
          'ao-runtime': {
            command: process.execPath,
            env: { AO_RUNTIME_DB_PATH: join(stateDir, 'ao-runtime.sqlite') },
          },
        },
      }),
      'utf8',
    );
    expect(() => loadDecisionConfig({ mcpConfigPath: mcpPath, repoRoot, env: {} })).toThrow(
      /AO_RECALL_DELIVERY_DIR/,
    );
  });
});

describe('decision-service renderLaunchAgentPlist', () => {
  it('generates valid XML plist with KeepAlive, RunAtLoad, and escaped values', () => {
    const plist = renderLaunchAgentPlist({
      label: LAUNCHD_LABEL,
      nodeBin: '/opt/homebrew/bin/node',
      serverScript: '/Users/example/AO & "Co"/decision-server.js',
      dbPath: "/Users/example/.ao/ao-'runtime'.sqlite",
      deliveryDir: '/Users/example/.ao/delivery<1>',
      port: 18799,
      ticketTtlSeconds: 1800,
      logPath: '/Users/example/.ao/decision-server.log',
    });

    expect(plist).toContain(`<string>${LAUNCHD_LABEL}</string>`);
    expect(plist).toContain('<key>RunAtLoad</key>');
    expect(plist).toContain('<key>KeepAlive</key>');
    expect(plist).toContain('<string>/Users/example/AO &amp; &quot;Co&quot;/decision-server.js</string>');
    expect(plist).toContain('<string>/Users/example/.ao/ao-&apos;runtime&apos;.sqlite</string>');
    expect(plist).toContain('<string>/Users/example/.ao/delivery&lt;1&gt;</string>');
    expect(plist).toContain('<key>AO_RECALL_DELIVERY_DIR</key>');
    expect(plist).toContain('<key>AO_RUNTIME_DB_PATH</key>');
    expect(plist).toContain('<key>AO_RECALL_DECISION_PORT</key>');
    expect(plist).toContain('<string>18799</string>');
    expect(plist).toContain('<key>AO_RECALL_TICKET_TTL_SECONDS</key>');
    expect(plist).toContain('<string>1800</string>');
  });
});

describe('decision-service checkDecisionHealth', () => {
  it('passes when /health reports ok+reports_enabled and /reports routes enforce security', async () => {
    const fetchMock = async (url) => {
      if (url.endsWith('/health')) {
        return new Response(
          JSON.stringify({
            ok: true,
            service: 'ao-recall-decision',
            host: '127.0.0.1',
            delivery_dir_configured: true,
            reports_enabled: true,
          }),
          { status: 200 },
        );
      }
      if (url.includes('__ao_health_probe__.html')) {
        return new Response(
          JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: '未找到请求的 HTML 报告' } }),
          { status: 404 },
        );
      }
      if (url.includes('bad..name.txt')) {
        return new Response(
          JSON.stringify({ ok: false, error: { code: 'RECALL_INPUT_INVALID', message: '非法' } }),
          { status: 400 },
        );
      }
      return new Response('unexpected', { status: 500 });
    };

    const result = await checkDecisionHealth({
      baseUrl: 'http://127.0.0.1:18799',
      fetchImpl: fetchMock,
    });
    expect(result.ok).toBe(true);
    expect(result.reports_enabled).toBe(true);
    expect(result.checks.every((item) => item.ok)).toBe(true);
  });

  it('fails when service is offline, reports_enabled is false, or unconfigured dir message is returned', async () => {
    const offline = await checkDecisionHealth({
      baseUrl: 'http://127.0.0.1:18799',
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    expect(offline.ok).toBe(false);
    expect(offline.error).toContain('ECONNREFUSED');

    const reportsOff = await checkDecisionHealth({
      baseUrl: 'http://127.0.0.1:18799',
      fetchImpl: async (url) => {
        if (url.endsWith('/health')) {
          return new Response(
            JSON.stringify({
              ok: true,
              service: 'ao-recall-decision',
              host: '127.0.0.1',
              delivery_dir_configured: false,
              reports_enabled: false,
            }),
            { status: 200 },
          );
        }
        if (url.includes('__ao_health_probe__.html')) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: { code: 'NOT_FOUND', message: '未配置或未找到交付报告目录' },
            }),
            { status: 404 },
          );
        }
        return new Response(
          JSON.stringify({ ok: false, error: { code: 'RECALL_INPUT_INVALID', message: '非法' } }),
          { status: 400 },
        );
      },
    });
    expect(reportsOff.ok).toBe(false);
    expect(reportsOff.reports_enabled).toBe(false);
    expect(reportsOff.checks.some((item) => item.name === 'health' && !item.ok)).toBe(true);
    expect(reportsOff.checks.some((item) => item.name === 'reports_probe' && !item.ok)).toBe(true);

    // 任意通用 404（非报告路由错误）不得误判为 reports_probe 通过（F-04）
    const fake404 = await checkDecisionHealth({
      baseUrl: 'http://127.0.0.1:18799',
      fetchImpl: async (url) => {
        if (url.endsWith('/health')) {
          return new Response(
            JSON.stringify({
              ok: true,
              service: 'ao-recall-decision',
              host: '127.0.0.1',
              delivery_dir_configured: true,
              reports_enabled: true,
            }),
            { status: 200 },
          );
        }
        if (url.includes('__ao_health_probe__.html')) {
          return new Response('generic not found', { status: 404 });
        }
        return new Response('bad', { status: 400 });
      },
    });
    expect(fake404.ok).toBe(false);
    expect(fake404.checks.find((item) => item.name === 'reports_probe')?.ok).toBe(false);
    expect(fake404.checks.find((item) => item.name === 'reports_reject_invalid')?.ok).toBe(false);
  });
});

describe('decision-service parseCliArgs', () => {
  it('parses action and optional flags and fails closed on missing values or unknown flags', () => {
    const parsed = parseCliArgs([
      'install-launchd',
      '--json',
      '--mcp-config',
      '/tmp/mcp.json',
      '--plist-path',
      '/tmp/test.plist',
    ]);
    expect(parsed.action).toBe('install-launchd');
    expect(parsed.json).toBe(true);
    expect(parsed.mcpConfigPath).toBe('/tmp/mcp.json');
    expect(parsed.plistPath).toBe('/tmp/test.plist');

    expect(() => parseCliArgs(['status', '--mcp-config'])).toThrow(/缺少有效取值/);
    expect(() => parseCliArgs(['status', '--plist-path'])).toThrow(/缺少有效取值/);
    expect(() => parseCliArgs(['status', '--mcp-config', '--json'])).toThrow(/缺少有效取值/);
    expect(() => parseCliArgs(['bogus'])).toThrow(/未知操作/);
    expect(() => parseCliArgs(['status', '--unknown'])).toThrow(/未知参数/);
  });
});
