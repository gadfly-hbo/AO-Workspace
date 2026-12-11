import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createServer } from 'vite';
import { startHostBridge } from '../server/host-bridge.mjs';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.AO_WORKBENCH_PORT ?? '5199');
const bridgePort = Number(process.env.AO_BRIDGE_PORT ?? '8799');
process.env.AO_BRIDGE_PORT = String(bridgePort);

let bridge = null;
let vite = null;
let closing = false;

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  try {
    if (vite !== null) await vite.close();
  } catch {
    // 关闭期异常不改变退出码
  }
  try {
    if (bridge !== null) await bridge.close();
  } catch {
    // 同上
  }
  process.exit(code);
}

process.once('SIGINT', () => {
  void shutdown(0);
});
process.once('SIGTERM', () => {
  void shutdown(0);
});

try {
  bridge = await startHostBridge({
    port: bridgePort,
    staticDir: null,
    allowedHosts: [
      `127.0.0.1:${String(port)}`,
      `localhost:${String(port)}`,
      `127.0.0.1:${String(bridgePort)}`,
      `localhost:${String(bridgePort)}`,
    ],
  });
  vite = await createServer({
    root: appRoot,
    configFile: join(appRoot, 'vite.config.ts'),
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await vite.listen();
  console.log(`AO_WORKBENCH_READY http://127.0.0.1:${String(port)} (bridge ${String(bridge.port)})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  await shutdown(1);
}