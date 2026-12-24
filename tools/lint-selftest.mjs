// Proves that the lint setup works: each bad sample must be refused by the named rule, the good one must pass.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';

const ROOT = join(import.meta.dirname, '..');
const FOLDER = join(ROOT, 'src', 'lint-selftest');

const GOOD = `const LIMIT = 36;

export class DoorError extends Error {}

export interface Door {
  readonly limit: number;
}

export function closeDoor(door: Door): number {
  return door.limit;
}

export function openDoor(): Door {
  return { limit: limit() };
}

function limit(): number {
  return LIMIT;
}
`;

const SAMPLES = [
  ['good', undefined, GOOD],
  ['type after function', 'sentinel/go-order', `${GOOD}\nexport interface Late {\n  readonly a: string;\n}\n`],
  ['private before exported', 'sentinel/go-order',
    'function b(): string {\n  return "b";\n}\n\nexport function a(): string {\n  return b();\n}\n'],
  ['not A to Z', 'sentinel/go-order',
    'export function b(): string {\n  return "b";\n}\n\nexport function a(): string {\n  return "a";\n}\n'],
  ['address in source', 'sentinel/no-address',
    "export const NODE = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';\n"],
  ['number without a name', '@typescript-eslint/no-magic-numbers',
    'export function wait(): number {\n  return 36 * 2;\n}\n'],
  ['any', '@typescript-eslint/no-explicit-any', 'export function a(b: any): string {\n  return String(b);\n}\n'],
  ['promise left alone', '@typescript-eslint/no-floating-promises',
    'export function a(b: () => Promise<void>): void {\n  b();\n}\n'],
  ['empty catch', 'no-empty', 'export function a(b: () => void): void {\n  try {\n    b();\n  } catch {}\n}\n'],
  ['plain JSON.parse', 'no-restricted-properties',
    'export function a(b: string): unknown {\n  return JSON.parse(b);\n}\n'],
];

mkdirSync(FOLDER, { recursive: true });
try {
  const files = SAMPLES.map(([, , source], index) => {
    const file = join(FOLDER, `sample-${index}.ts`);
    writeFileSync(file, source);
    return file;
  });
  const results = await new ESLint({ cwd: ROOT }).lintFiles(files);
  let failed = 0;
  SAMPLES.forEach(([name, rule], index) => {
    const found = results.find(({ filePath }) => filePath === files[index]).messages.map(({ ruleId }) => ruleId);
    const passed = rule === undefined ? found.length === 0 : found.includes(rule);
    if (!passed) failed += 1;
    console.log(`${passed ? 'ok    ' : 'FAILED'} ${name}${passed ? '' : ` (found: ${found.join(', ') || 'nothing'})`}`);
  });
  process.exitCode = failed === 0 ? 0 : 1;
} finally {
  rmSync(FOLDER, { recursive: true });
}
