// Writes src/generated/ from the program interfaces in idl/.
// Usage: node tools/generate.mjs [--check]   --check fails when src/generated/ differs from the generator's output.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { rootNodeFromAnchor } from '@codama/nodes-from-anchor';
import { renderVisitor } from '@codama/renderers-js';
import { createFromRoot } from 'codama';

const ROOT = join(import.meta.dirname, '..');
const TARGET = join(ROOT, 'src', 'generated');
const PROGRAMS = ['distributor', 'dvpn'];

// The generated program plugin passes `undefined` where exactOptionalPropertyTypes wants the key left out.
const UNCHECKED = '// @ts-nocheck: the generator does not support exactOptionalPropertyTypes in this file.\n';

// The generator reads a constant as a number, which rounds what is above 2^53. The interface has the exact text.
function exactConstants(source, constants) {
  let exact = source;
  for (const { name, value } of constants) {
    const line = new RegExp(`(export const ${name}: (?:bigint|number) = )\\d+(n?;)`);
    if (!line.test(exact) || !/^\d+$/.test(value)) throw new Error(`the constant ${name} has a new form`);
    exact = exact.replace(line, `$1${value}$2`);
  }
  return exact;
}

// The generated error table reads process.env, which a plain browser page does not have, and it drops every text in a
// production build. The texts of all errors are about 2 KB.
function keepMessages(source) {
  const kept = source
    .replace(
      /let (\w+): (Record<\w+, string>) \| undefined;\nif \(process\.env\["NODE_ENV"\] !== "production"\) \{\n {2}\1 = (\{[\s\S]*?\n {2}\});\n\}/,
      (_, name, type, table) => `const ${name}: ${type} = ${table.replaceAll('\n  ', '\n')};`,
    )
    .replace(
      /if \(process\.env\["NODE_ENV"\] !== "production"\) \{\n {4}return \((\w+) as Record<\w+, string>\)\[code\];\n {2}\}\n\n {2}return "[^"]+";/,
      'return $1[code];',
    );
  if (kept.includes('process.env')) throw new Error('the generated error table has a new form');
  return kept;
}
function files(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

async function render(name, folder) {
  const idl = JSON.parse(readFileSync(join(ROOT, 'idl', `${name}.json`), 'utf8'));
  const root = rootNodeFromAnchor(idl);
  for (const [kind, expected] of [['instructions', idl.instructions], ['accounts', idl.accounts], ['errors', idl.errors]]) {
    if (root.program[kind].length !== expected.length) {
      throw new Error(`${name}: ${root.program[kind].length} of ${expected.length} ${kind} understood`);
    }
  }
  const project = join(folder, `project-${name}`);
  const options = {
    erasableSyntax: true,
    formatCode: true,
    generatedFolder: 'out',
    importExtension: 'js',
    syncPackageJson: false,
  };
  await createFromRoot(root).accept(renderVisitor(project, options));
  await cp(join(project, 'out'), join(folder, 'generated', name), { recursive: true });
  if (idl.constants?.length > 0) {
    const constants = join(folder, 'generated', name, 'constants', `${name}.ts`);
    writeFileSync(constants, exactConstants(readFileSync(constants, 'utf8'), idl.constants));
  }
  const errors = join(folder, 'generated', name, 'errors', `${name}.ts`);
  writeFileSync(errors, keepMessages(readFileSync(errors, 'utf8')));
  const plugin = join(folder, 'generated', name, 'programs', `${name}.ts`);
  writeFileSync(plugin, UNCHECKED + readFileSync(plugin, 'utf8'));
}

const work = mkdtempSync(join(tmpdir(), 'sentinel-generate-'));
try {
  for (const name of PROGRAMS) await render(name, work);
  const fresh = join(work, 'generated');
  const names = files(fresh);
  if (process.argv.includes('--check')) {
    const all = [...new Set([...names, ...files(TARGET)])];
    const differs = all.filter((name) => {
      const [a, b] = [join(fresh, name), join(TARGET, name)];
      return !existsSync(a) || !existsSync(b) || readFileSync(a, 'utf8') !== readFileSync(b, 'utf8');
    });
    for (const name of differs) console.log(`differs: ${name}`);
    console.log(differs.length === 0 ? `${names.length} generated files are up to date` : `${differs.length} files differ`);
    process.exitCode = differs.length === 0 ? 0 : 1;
  } else {
    rmSync(TARGET, { recursive: true, force: true });
    await cp(fresh, TARGET, { recursive: true });
    console.log(`${names.length} files written to src/generated`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
