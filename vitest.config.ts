import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = {
  '@ao/core': fileURLToPath(new URL('./packages/ao-core/src/index.ts', import.meta.url)),
  '@ao/mcp': fileURLToPath(new URL('./packages/ao-mcp/src/index.ts', import.meta.url)),
  '@ao/host': fileURLToPath(new URL('./packages/ao-host/src/index.ts', import.meta.url)),
  '@ao/recall-decision': fileURLToPath(
    new URL('./packages/ao-recall-decision/src/index.ts', import.meta.url),
  ),
  // 前端应用（apps/ao-workbench）以 `@/` 指向自身 src；仅影响该目录测试。
  '@': fileURLToPath(new URL('./apps/ao-workbench/src', import.meta.url)),
};

export default defineConfig({
  resolve: { alias },
  test: {
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    include: [
      'packages/*/src/**/*.test.ts',
      'skills/**/*.test.ts',
      'scripts/macos/**/*.test.mjs',
      'scripts/headless/**/*.test.mjs',
      // Issue #12 前端：逐文件 `@vitest-environment jsdom` 覆盖 DOM 用例，其余保持 node。
      'apps/ao-workbench/src/**/*.test.ts',
      'apps/ao-workbench/src/**/*.test.tsx',
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        'packages/*/src/**/*.test.ts',
        // 纯合成数据 / 夹具字面量模块：只排数据，不排逻辑（spec §9 / D4）。
        'packages/ao-core/src/fixtures/**',
        'packages/ao-mcp/src/upstream/data/**',
        'packages/ao-mcp/src/**/synthetic-data.ts',
        // bin 入口为薄壳（仅装配 + connect），行为由 stdio 冒烟与往返测试覆盖。
        'packages/*/src/bin/**',
        // Host 测试夹具（本地合成模型端点）只被测试引用。
        'packages/ao-host/src/test-support.ts',
      ],
      reportsDirectory: '.local/coverage',
      reporter: ['text', 'json-summary'],
      thresholds: {
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 90,
      },
    },
  },
});
