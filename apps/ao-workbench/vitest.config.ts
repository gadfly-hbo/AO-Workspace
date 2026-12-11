import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const worktree = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@ao/core': `${worktree}/packages/ao-core/src/index.ts`,
      '@ao/mcp': `${worktree}/packages/ao-mcp/src/index.ts`,
      '@ao/host': `${worktree}/packages/ao-host/src/index.ts`,
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.mjs'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/types.ts'],
      reportsDirectory: '../../.local/issue-12/coverage-workbench',
      reporter: ['text', 'json-summary'],
    },
  },
});