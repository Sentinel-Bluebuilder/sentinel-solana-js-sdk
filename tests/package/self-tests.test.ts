// The self-tests of the tools that stay in the private repository. One that needs what is not here is skipped.
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const GO_TREE = '.work/public-daemon';
const hasPerl = spawnSync('perl', ['-v']).status === 0;
const hasGoTree = existsSync(GO_TREE);
const COUNTED = /^selftest: (\d+) of \1$/m;
const PASSED = /^selftest passed$/m;

/** What a tool says at the end when all is well, whether it can run here, and what it needs besides `--selftest`. */
const TOOLS: Readonly<Record<string, readonly [good: RegExp, canRun: boolean, ...args: string[]]>> = {
  'chat-scan.mjs': [/^all controls hold$/m, true],
  'done.mjs': [/^selftest passed: \d+$/m, true],
  'go-tests.mjs': [/^ok /m, hasGoTree],
  'improvements.mjs': [PASSED, hasGoTree],
  'mirror.mjs': [PASSED, true],
  'parity.mjs': [PASSED, hasGoTree],
  'red-proofs.mjs': [COUNTED, hasPerl],
  'secret-scan.mjs': [/^ok /m, true],
  'standards.mjs': [/^all \d+ controls hold$/m, hasGoTree],
  'status.mjs': [COUNTED, true],
  'test-plan.mjs': [/^ok /m, hasGoTree, '--tree', GO_TREE],
};
/** Not started here, and why. */
const BY_HAND: Readonly<Record<string, string>> = {
  'missing-rows.mjs': 'it puts files into src and tests for a moment, which another test could see',
};
/** Where a self-test is started from, apart from here. */
const CALLERS = [
  'package.json',
  ...readdirSync('.github/workflows').map((name) => `.github/workflows/${name}`),
  ...readdirSync('tests/package').map((name) => `tests/package/${name}`),
].filter((path) => /\.(?:json|ts|yml)$/.test(path) && !path.endsWith('/self-tests.test.ts'));

const run = (args: readonly string[]): Promise<{ readonly error: Error | null; readonly text: string }> =>
  new Promise((resolve) => {
    execFile(process.execPath, args, (error, stdout, stderr) => {
      resolve({ error, text: (stdout + stderr).replaceAll('\r', '') });
    });
  });

describe('T10/self-tests', { timeout: 120_000 }, () => {
  for (const [tool, [good, canRun, ...args]] of Object.entries(TOOLS)) {
    // Some are not in git, so another copy of the repository may lack them.
    it.skipIf(!canRun || !existsSync(`tools/${tool}`)).concurrent(tool, async () => {
      const { error, text } = await run([`tools/${tool}`, ...args, '--selftest']);
      expect(text).toMatch(good);
      expect(text).not.toMatch(/^(?:FAILED|WRONG)/m);
      expect(error).toBeNull();
    });
  }

  it('no tool has a self-test that nothing starts', () => {
    const started = CALLERS.map((path) => readFileSync(path, 'utf8')).join('\n');
    const code = (name: string): string => readFileSync(`tools/${name}`, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    // publish.mjs starts the one of the mirror and has none itself.
    const idle = readdirSync('tools')
      .filter((name) => name.endsWith('.mjs') && /\bselftest\b/.test(code(name)) && name !== 'publish.mjs')
      .filter((name) => !(name in TOOLS) && !(name in BY_HAND) && !started.includes(`tools/${name}`));
    expect(idle).toEqual([]);
  });
});
