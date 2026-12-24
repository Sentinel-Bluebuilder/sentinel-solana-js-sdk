// Writes src/generated/ from the program interfaces in idl/.
// Usage: node tools/generate.mjs [--check]   --check fails when src/generated/ differs from the generator's output.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { rootNodeFromAnchor } from '@codama/nodes-from-anchor';
import { renderVisitor } from '@codama/renderers-js';
import { createFromRoot } from 'codama';

import { renderFilters } from './generate-filters.mjs';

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

// The generator names an event but does not decode "any event". This makes one function that does, for the logs.
function eventParser(name, events) {
  const program = name[0].toUpperCase() + name.slice(1);
  const constant = (event) => `${event.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_EVENT_DISCRIMINATOR`;
  const names = events.map((event) => event.name);
  const imports = names.flatMap((event) => [constant(event), `get${event}EventDecoder`, `type ${event}Event`]);
  return [
    '// Written by tools/generate.mjs. Do not edit.',
    "import { containsBytes, type ReadonlyUint8Array } from '@solana/kit';",
    '',
    `import {\n${imports.map((item) => `  ${item},`).join('\n')}\n} from './events/index.js';`,
    '',
    '/** An event of the program, with its name. */',
    `export type Parsed${program}Event =`,
    `${names.map((event) => `  | { readonly data: ${event}Event; readonly name: '${event}' }`).join('\n')};`,
    '',
    '/** Decodes the bytes of any event; undefined for one that this version does not know. */',
    `export function parse${program}Event(data: ReadonlyUint8Array): Parsed${program}Event | undefined {`,
    ...names.flatMap((event) => [
      `  if (containsBytes(data, ${constant(event)}, 0)) {`,
      `    return { data: get${event}EventDecoder().decode(data), name: '${event}' };`,
      '  }',
    ]),
    '  return undefined;',
    '}',
    '',
  ].join('\n');
}

// Some instructions do not say which token program they take, and the generator then guesses the old one. A program has
// one token, and another of its instructions names the token program.
function nameTokenProgram(idl) {
  const accounts = idl.instructions.flatMap((instruction) => instruction.accounts);
  const tokenPrograms = accounts.filter(({ name }) => name === 'token_program');
  const named = new Set(tokenPrograms.flatMap(({ address }) => address ?? []));
  if (named.size !== 1) throw new Error(`the interface names ${named.size} token programs`);
  for (const account of tokenPrograms) account.address ??= [...named][0];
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
  nameTokenProgram(idl);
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
  const filters = join(folder, 'generated', name, 'filters');
  mkdirSync(filters);
  for (const [file, text] of renderFilters(idl).files) writeFileSync(join(filters, file), text);
  writeFileSync(join(folder, 'generated', name, 'logs.ts'), eventParser(name, idl.events));
  const index = join(folder, 'generated', name, 'index.ts');
  writeFileSync(index, `${readFileSync(index, 'utf8').trimEnd()}\nexport * from './logs.js';\n`);
  const plugin = join(folder, 'generated', name, 'programs', `${name}.ts`);
  writeFileSync(plugin, UNCHECKED + readFileSync(plugin, 'utf8'));
}

const work = mkdtempSync(join(tmpdir(), 'sentinel-generate-'));
try {
  for (const name of PROGRAMS) await render(name, work);
  const fresh = join(work, 'generated');
  const names = files(fresh);
  if (process.argv.includes('--check')) {
    const all = [...new Set([...names, ...files(TARGET).filter((name) => !/^daemon[\\/]/.test(name))])];
    const differs = all.filter((name) => {
      const [a, b] = [join(fresh, name), join(TARGET, name)];
      return !existsSync(a) || !existsSync(b) || readFileSync(a, 'utf8') !== readFileSync(b, 'utf8');
    });
    for (const name of differs) console.log(`differs: ${name}`);
    console.log(differs.length === 0 ? `${names.length} generated files are up to date` : `${differs.length} files differ`);
    process.exitCode = differs.length === 0 ? 0 : 1;
  } else {
    // src/generated/daemon comes from tools/generate-daemon.sh.
    for (const name of PROGRAMS) rmSync(join(TARGET, name), { recursive: true, force: true });
    await cp(fresh, TARGET, { recursive: true });
    console.log(`${names.length} files written to src/generated`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
