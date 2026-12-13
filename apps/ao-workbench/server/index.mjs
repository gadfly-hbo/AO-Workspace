import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { startHostBridge } from '../server/host-bridge.mjs';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.AO_WORKBENCH_PORT ?? '8787');
const staticDir = process.env.AO_STATIC_DIR ?? join(appRoot, 'dist');
let bridge = null;
let closing = false;

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  try {
    if (bridge !== null) await bridge.close();
  } catch {
    // 关闭期异常不改变退出码
  }
  process.exit(code);
}

process.once('SIGINT', () => {
  void shutdown(0);
});
process.once('SIGTERM', () => {
  void shutdown(0);
});

const commit = process.env.AO_WORKBENCH_COMMIT?.trim() || undefined;
try {
  bridge = await startHostBridge({
    port,
    staticDir: existsSync(join(staticDir, 'index.html')) ? staticDir : null,
    allowedHosts: [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`],
    ...(commit !== undefined ? { commit } : {}),
  });
  console.log(`AO_WORKBENCH_READY ${bridge.url} static=${existsSync(join(staticDir, 'index.html')) ? staticDir : 'none'}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  await shutdown(1);
}