import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const bridgePort = process.env.AO_BRIDGE_PORT ?? '8799';
const port = Number(process.env.AO_WORKBENCH_PORT ?? '5199');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port,
    strictPort: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${bridgePort}`,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  preview: {
    host: '127.0.0.1',
    port,
    strictPort: true,
  },
  root: fileURLToPath(new URL('.', import.meta.url)),
});