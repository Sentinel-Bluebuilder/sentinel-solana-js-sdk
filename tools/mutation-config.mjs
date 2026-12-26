// Writes what StrykerJS needs for one source file and its tests. Both files are only for the run and are not kept.
// Usage: node tools/mutation-config.mjs <processes> <source file> <test files...>
import { writeFileSync } from 'node:fs';
import process from 'node:process';

const LIMIT_MS = 20_000;
/** For all tests of a file without a change, where 5 is the default: those of the sender alone take 3. */
const FIRST_RUN_MINUTES = 30;
const [processes, source, ...tests] = process.argv.slice(2);
if (!/^[1-9]\d*$/.test(processes ?? '') || !source || tests.length === 0)
  throw new Error('usage: node tools/mutation-config.mjs <processes> <source file> <test files...>');

// Only these tests: a change is counted for the tests that are named here.
const vitest = { test: { include: tests, testTimeout: 10_000 } };
writeFileSync(
  'vitest.mutation.config.ts',
  [
    "import { defineConfig } from 'vitest/config';",
    // The name of the package has to mean src here too.
    "import base from './vitest.config.ts';",
    `export default defineConfig({ resolve: base.resolve, ...${JSON.stringify(vitest)} });`,
    '',
  ].join('\n'),
);
const stryker = {
  allowEmpty: true,
  checkers: [],
  concurrency: Number(processes),
  coverageAnalysis: 'perTest',
  dryRunTimeoutMinutes: FIRST_RUN_MINUTES,
  ignoreStatic: false,
  jsonReporter: { fileName: 'reports/mutation.json' },
  mutate: [source],
  packageManager: 'npm',
  plugins: ['@stryker-mutator/vitest-runner'],
  reporters: ['json'],
  testRunner: 'vitest',
  timeoutMS: LIMIT_MS,
  vitest: { configFile: 'vitest.mutation.config.ts', related: false },
};
writeFileSync('stryker.config.json', `${JSON.stringify(stryker, null, 2)}\n`);
