// The documentation is code too: every block in it and the example have to compile against the public entry points.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const EXAMPLE_LINES = 165;
const FOLDER = '.work/docs';
/** What the reader has before a block: nothing, so each block has to say where its names come from. */
const GIVEN = ``;

const examples = readdirSync('examples').map((name) => `examples/${name}`);
const blocks = [...readFileSync('README.md', 'utf8').matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map(
  ([, code = '']) => code,
);

/** What the compiler says about each of the texts. */
function problemsOf(sources: readonly string[]): string[][] {
  const { config } = ts.readConfigFile('tsconfig.json', (path) => ts.sys.readFile(path)) as { config: object };
  const { options } = ts.parseJsonConfigFileContent({ ...config, include: [] }, ts.sys, resolve('.'));
  mkdirSync(FOLDER, { recursive: true });
  const names = sources.map((text, index) => {
    const name = `${FOLDER}/${String(index)}.ts`;
    writeFileSync(name, text);
    return name;
  });
  const program = ts.createProgram(names, { ...options, noUnusedLocals: false });
  return names.map((name) => {
    const found = ts.getPreEmitDiagnostics(program, program.getSourceFile(name));
    return found.map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));
  });
}

describe('T12/doc-blocks', { timeout: 120_000 }, () => {
  it('every block of the README compiles, and the check sees a wrong name', () => {
    expect(blocks.length).toBeGreaterThan(0);
    const wrong = `import { nothing } from 'sentinel-solana-js-sdk';`;
    const [ofWrong, ...ofBlocks] = problemsOf([wrong, ...blocks.map((code) => GIVEN + code)]);
    expect(ofBlocks).toEqual(blocks.map(() => []));
    expect(ofWrong).toEqual([expect.stringContaining('nothing')]);
  });
});
describe('T10/api-report', { timeout: 60_000 }, () => {
  // A failure here is a change of the public API: look at it, then write the file again.
  it('docs/api.md says what the package offers, and every export has a comment', () => {
    const said = spawnSync(process.execPath, ['tools/api-report.mjs', '--check'], { encoding: 'utf8' });
    expect(said.stdout.trim()).toBe('docs/api.md: up to date');
  });
});

describe('T12/example', () => {
  it('the first result of the README is examples/first.ts, which the public runs start on devnet', () => {
    const [, code] = /^\/\/ .*\n([\s\S]*)$/.exec(readFileSync('examples/first.ts', 'utf8')) ?? [];
    expect(code).toContain('console.log(address)');
    expect(readFileSync('README.md', 'utf8')).toContain(`\`\`\`ts\n${code ?? ''}\`\`\``);
  });

  it.each(examples)('%s is short and uses only what the package offers', (path) => {
    const text = readFileSync(path, 'utf8');
    expect(text.split('\n').length).toBeLessThanOrEqual(EXAMPLE_LINES);
    // Node itself is there for whoever runs an example in Node, and not in a page.
    const isAllowed = path.includes('browser')
      ? /^(?:@solana\/kit|sentinel-solana-js-sdk)(?:\/|$)/
      : /^(?:node:|(?:@solana\/kit|sentinel-solana-js-sdk)(?:\/|$))/;
    const imports = [...text.matchAll(/from '([^']+)'/g)].map(([, name = '']) => name);
    expect(imports.filter((name) => !isAllowed.test(name))).toEqual([]);
  });
});
