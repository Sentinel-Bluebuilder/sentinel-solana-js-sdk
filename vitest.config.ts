import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: { include: ['src/**/*.ts'], exclude: ['src/generated/**'], thresholds: { lines: 95, branches: 90 } },
    testTimeout: 10_000,
  },
});
