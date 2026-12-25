// Builds the package and looks at what a user would download.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

interface Packed {
  readonly files: readonly { readonly path: string }[];
}

const IN_PACKAGE = /^(?:LICENSE|README\.md|package\.json|dist\/.+\.(?:js|d\.ts))$/;
const RUN_BY_NPM = /^(?:pre|post)?(?:install|prepare|publish|pack)/;

const { exports, scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as Record<
  'exports' | 'scripts',
  Record<string, string>
>;
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, { readonly dev?: boolean; readonly hasInstallScript?: boolean }>;
};

let files: string[];

const load = async (target = ''): Promise<{ readonly NotHandedOverError?: unknown }> =>
  (await import(/* @vite-ignore */ pathToFileURL(target).href)) as object;

describe('T13/package-contents', { timeout: 60_000 }, () => {
  beforeAll(() => {
    execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json']);
    // On Windows npm is a script, which only a shell can start.
    const listed = execFileSync('npm pack --dry-run --json --ignore-scripts', { encoding: 'utf8', shell: true });
    const [packed] = JSON.parse(listed) as Packed[];
    files = (packed?.files ?? []).map(({ path }) => path);
  }, 180_000);

  it('has the built files, the licence and the README, and nothing else', () => {
    expect(files).toEqual(expect.arrayContaining(['LICENSE', 'README.md', 'dist/index.d.ts', 'dist/index.js']));
    expect(files.filter((path) => !IN_PACKAGE.test(path))).toEqual([]);
  });

  it('T13/parts: each part of it is in the list, with a licence, a checksum and a decision', () => {
    const said = spawnSync(process.execPath, ['tools/parts.mjs', '--check'], { encoding: 'utf8' });
    expect(said.stderr).toBe('');
    expect(said.status).toBe(0);
  });

  it.each(Object.entries(exports))('%s loads in Node as it was built', async (_name, target) => {
    expect(files).toContain(target.replace('./', ''));
    expect(Object.keys(await load(target)).length).toBeGreaterThan(0);
  });

  it('two entry points offer the same class, so that the sender knows the promise of any paymaster', async () => {
    const [main, part] = [await load(exports['.']), await load(exports['./paymaster'])];
    expect(main.NotHandedOverError).toBeTypeOf('function');
    expect(part.NotHandedOverError).toBe(main.NotHandedOverError);
  });
});

describe('T13/no-install-scripts', () => {
  it('nothing runs when the package is installed', () => {
    expect(Object.keys(scripts).filter((name) => RUN_BY_NPM.test(name))).toEqual([]);
    const running = Object.entries(packages).filter(([, { dev, hasInstallScript }]) => hasInstallScript && !dev);
    expect(running.map(([name]) => name)).toEqual([]);
  });
});
