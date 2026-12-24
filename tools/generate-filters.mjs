// Writes src/generated/<program>/filters/ from the program interfaces in idl/: one function for each field of an account
// that always starts at the same byte. The server takes these filters when it looks for accounts.
// Usage: node tools/generate-filters.mjs [--check]   --check fails when a file differs from the generator's output.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const PROGRAMS = ['distributor', 'dvpn'];
const DISCRIMINATOR_BYTES = 8;
const HEADER = '// Made by tools/generate-filters.mjs from the program interface. Do not edit.\n';

// For each plain type: its size, the type of the value, and what turns the value into bytes.
const PLAIN = {
  bool: [1, 'boolean', 'getBooleanEncoder'],
  i64: [8, 'bigint', 'getI64Encoder'],
  pubkey: [32, 'Address', 'getAddressEncoder'],
  u16: [2, 'number', 'getU16Encoder'],
  u32: [4, 'number', 'getU32Encoder'],
  u64: [8, 'bigint', 'getU64Encoder'],
  u8: [1, 'number', 'getU8Encoder'],
};

/** The files of the folder `filters`, by name, and the fields that have no filter. */
export function renderFilters(idl) {
  const files = new Map();
  const left = [];
  for (const { name } of idl.accounts) {
    const type = idl.types.find((item) => item.name === name)?.type;
    if (type?.kind !== 'struct') throw new Error(`the interface has no struct ${name}`);
    const { fields, without } = placed(type.fields);
    files.set(`${lowerFirst(name)}.ts`, renderAccount(name, fields));
    left.push(...without.map((field) => `${name}.${field}`));
  }
  const exports = [...files.keys()].map((file) => `export * from './${file.replace('.ts', '.js')}';\n`);
  files.set('index.ts', `${HEADER}\n${exports.join('')}`);
  return { files, left };
}

function camel(name) {
  return name.replace(/_(\w)/g, (_, letter) => letter.toUpperCase());
}

function lowerFirst(name) {
  return name[0].toLowerCase() + name.slice(1);
}

function placed(all) {
  const fields = [];
  const without = [];
  let offset = DISCRIMINATOR_BYTES;
  for (const { name, type } of all) {
    const size = sizeOf(type);
    if (offset !== undefined && (typeof type === 'string' ? type in PLAIN : type.array?.[0] === 'u8')) {
      fields.push({ name, offset, size, type });
    } else {
      without.push(name);
    }
    offset = offset === undefined || size === undefined ? undefined : offset + size;
  }
  return { fields, without };
}

function renderAccount(account, fields) {
  const encoders = new Set();
  const types = new Set();
  let isExact = false;
  const functions = fields.map(({ name, offset, size, type }) => {
    const value = camel(name);
    const [, valueType, encoder] = PLAIN[type] ?? [size, 'ReadonlyUint8Array'];
    if (encoder) encoders.add(encoder);
    else isExact = true;
    if (/^[A-Z]/.test(valueType)) types.add(valueType);
    const bytes = encoder ? `${encoder}().encode(${value})` : `exactBytes(${value}, ${size})`;
    // The field `channel_id` of a channel gives `channelIdFilter`, as in Go.
    const [first, ...rest] = name.split('_');
    const isOwn = rest.length > 0 && first === lowerFirst(account);
    const own = isOwn ? value : lowerFirst(account) + value[0].toUpperCase() + value.slice(1);
    return [
      `/** Finds accounts by \`${value}\`. */`,
      `export function ${own}Filter(${value}: ${valueType}): Memcmp {`,
      `  return { bytes: ${bytes}, offset: ${offset} };`,
      '}',
    ].join('\n');
  });
  if (functions.length === 0) return `${HEADER}\nexport {};\n`;

  const imports = [
    encoders.size > 0 && `import { ${[...encoders].sort().join(', ')} } from '@solana/kit';`,
    types.size > 0 && `import type { ${[...types].sort().join(', ')} } from '@solana/kit';`,
    '',
    isExact && "import { exactBytes } from '../../../core/fetch.js';",
    "import type { Memcmp } from '../../../core/fetch.js';",
  ].filter((line) => line !== false);
  return `${HEADER}\n${imports.join('\n')}\n\n${functions.join('\n\n')}\n`;
}

/** Undefined when the size depends on the value. */
function sizeOf(type) {
  if (typeof type === 'string') return PLAIN[type]?.[0];
  if (!type.array) return undefined;
  const item = sizeOf(type.array[0]);
  return item === undefined ? undefined : item * type.array[1];
}

function main(isCheck) {
  let count = 0;
  let differs = 0;
  for (const program of PROGRAMS) {
    const { files, left } = renderFilters(JSON.parse(readFileSync(join(ROOT, 'idl', `${program}.json`), 'utf8')));
    const folder = join(ROOT, 'src', 'generated', program, 'filters');
    const present = existsSync(folder) ? readdirSync(folder) : [];
    if (isCheck) {
      const all = new Set([...present, ...files.keys()]);
      for (const name of all) {
        const isSame = present.includes(name) && readFileSync(join(folder, name), 'utf8') === files.get(name);
        if (!isSame) console.log(`differs: ${program}/filters/${name}`);
        differs += isSame ? 0 : 1;
      }
    } else {
      rmSync(folder, { force: true, recursive: true });
      mkdirSync(folder, { recursive: true });
      for (const [name, text] of files) writeFileSync(join(folder, name), text);
    }
    count += files.size;
    if (!isCheck) console.log(`${program}, no filter for: ${left.join(', ') || 'none'}`);
  }
  if (isCheck) console.log(differs === 0 ? `${count} filter files are up to date` : `${differs} filter files differ`);
  else console.log(`${count} filter files written`);
  process.exitCode = differs === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.includes('--check'));
