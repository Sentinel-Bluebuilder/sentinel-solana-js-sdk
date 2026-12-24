// The package as a user gets it: what it offers, how big it is, and where it runs.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

import * as sdk from '../../src/index.js';

const NODE_ONLY = ['./daemon', './keys'];

const { dependencies, exports } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies: Record<string, string>;
  exports: Record<string, string>;
};

const sourceOf = (target: string): string => target.replace('./dist/', './src/').replace(/\.js$/, '.ts');

async function bundle(contents: string): Promise<{ readonly kilobytes: number; readonly text: string }> {
  const { outputFiles } = await build({
    bundle: true,
    format: 'esm',
    minify: true,
    platform: 'browser',
    stdin: { contents, loader: 'ts', resolveDir: '.' },
    write: false,
  });
  const text = outputFiles[0]?.text ?? '';
  return { kilobytes: gzipSync(text).length / 1000, text };
}

describe('T10/entry-points', () => {
  it.each(Object.entries(exports))('%s has a source file', (_name, target) => {
    expect(existsSync(sourceOf(target))).toBe(true);
  });

  it('the main one offers exactly these names', () => {
    expect(Object.keys(sdk).sort()).toMatchSnapshot();
  });
});

describe('T10/no-node-builtins', () => {
  it.each(Object.entries(exports).filter(([name]) => !NODE_ONLY.includes(name)))(
    '%s loads in a browser',
    async (_name, target) => {
      const { text } = await bundle(`export * from '${sourceOf(target)}';`);
      expect(text).not.toMatch(/from\s*["']node:/);
    },
  );

  it('the check sees a Node module', async () => {
    await expect(bundle(`export * from '${sourceOf(exports['./keys'] ?? '')}';`)).rejects.toThrow('node:');
  });
});

describe('T10/bundle-size', () => {
  // Minified and zipped, with Kit inside. Measured on 2026-12-24: 64, 28 and 52.
  it.each([
    ['all of it', 70, `export * from './src/index.ts';`],
    ['reading', 31, `export { Client, newClient } from './src/index.ts';`],
    ['paying', 57, `export { Client, newClient, newUser, Sender } from './src/index.ts';`],
  ])('%s takes at most %i KB', async (_name, budget, contents) => {
    const { kilobytes } = await bundle(contents);
    expect(kilobytes).toBeGreaterThan(5);
    expect(kilobytes).toBeLessThanOrEqual(budget);
  });
});

describe('T13/dependencies', () => {
  it('needs Kit and nothing else', () => {
    expect(Object.keys(dependencies).every((name) => name.startsWith('@solana/'))).toBe(true);
  });
});
