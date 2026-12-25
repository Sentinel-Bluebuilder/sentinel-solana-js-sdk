import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

import tsconfig from './tsconfig.json' with { type: 'json' };

/** The name of the package means `src`, as for the type checker: an example and its test then use the same classes. */
const alias = Object.entries(tsconfig.compilerOptions.paths).map(([name, [file = '']]) => ({
  find: new RegExp(`^${name}$`),
  replacement: fileURLToPath(new URL(file, import.meta.url)),
}));

export default defineConfig({
  resolve: { alias },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: { include: ['src/**/*.ts'], exclude: ['src/generated/**'], thresholds: { lines: 95, branches: 90 } },
    testTimeout: 10_000,
  },
});
