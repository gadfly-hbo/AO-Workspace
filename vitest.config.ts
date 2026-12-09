import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/ao-core/src/**/*.ts'],
      exclude: ['packages/ao-core/src/**/*.test.ts', 'packages/ao-core/src/fixtures/**'],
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