import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { WORKBENCH_SERVICE_ID } from './guards.mjs';

const systemExecute = promisify(execFile);

export function productUrl(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid product port.');
  }
  return `http://127.0.0.1:${String(port)}/`;
}

export async function verifyWorkbenchHealth(port, { expectedCommit = null, fetcher = fetch } = {}) {
  const origin = `http://127.0.0.1:${String(port)}`;
  const response = await fetcher(`${origin}/api/health`, {
    signal: AbortSignal.timeout(2000),
    redirect: 'error',
  });
  const body = await response.json();
  if (
    !response.ok ||
    body?.ok !== true ||
    body?.ready !== true ||
    body?.service !== WORKBENCH_SERVICE_ID ||
    typeof body?.sessionId !== 'string' ||
    body.sessionId.length === 0 ||
    !Number.isInteger(body?.skills) ||
    body.skills < 1 ||
    !Number.isInteger(body?.tools) ||
    body.tools < 1
  ) {
    throw new Error('AO Workbench health identity did not verify.');
  }
  if (expectedCommit !== null && typeof body.commit === 'string' && body.commit !== expectedCommit) {
    throw new Error(`AO Workbench commit mismatch (expected ${expectedCommit}, got ${body.commit}).`);
  }
  return body;
}

/** Browser handoff never changes Host lifetime or business data. */
export async function openProductPage(
  { port, commit = null },
  {
    platform = process.platform,
    fetcher = fetch,
    execute = systemExecute,
    disableBrowser = process.env.AO_LAUNCHER_NO_BROWSER === '1',
  } = {},
) {
  const url = productUrl(port);
  try {
    await verifyWorkbenchHealth(port, { expectedCommit: commit, fetcher });
    const page = await fetcher(url, { signal: AbortSignal.timeout(2000), redirect: 'error' });
    if (!page.ok || !page.headers.get('content-type')?.toLowerCase().includes('text/html')) {
      throw new Error('Workbench HTML entry unavailable.');
    }
  } catch {
    return {
      state: 'manual',
      url,
      reason: 'product_unavailable',
      message: '前端入口暂未核实，未请求浏览器；请核对服务后手动访问此地址。',
    };
  }
  if (disableBrowser) {
    return {
      state: 'manual',
      url,
      reason: 'browser_disabled',
      message: '已禁用自动打开浏览器；请手动访问此地址。',
    };
  }
  if (platform !== 'darwin') {
    return { state: 'manual', url, reason: 'not_macos', message: '请在浏览器中打开此地址。' };
  }
  try {
    await execute('/usr/bin/open', [url], { timeout: 5000, encoding: 'utf8' });
    return {
      state: 'requested',
      url,
      message: '已请求默认浏览器打开 AO 工作台；如未显示，可手动访问此地址。',
    };
  } catch {
    return {
      state: 'manual',
      url,
      reason: 'automatic_open_failed',
      message: '自动打开浏览器未完成，服务未因此停止；请手动访问此地址。',
    };
  }
}
