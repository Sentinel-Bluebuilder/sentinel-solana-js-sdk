// Compares an Anchor IDL with the program that is deployed on a cluster. Read only.
// Usage: node tools/idl-truth.mjs --idl <file> --program <address> [--rpc <url>] [--save <program.so>]

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const CALL_TIMEOUT_MS = 40_000;
const DISCRIMINATOR_BYTES = 8;
const PROGRAM_DATA_HEADER_BYTES = 45;
const PROGRAM_DATA_KEY_OFFSET = 4;
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const SCALAR_BYTES = {
  bool: 1, u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, u64: 8, i64: 8, u128: 16, i128: 16, pubkey: 32,
};

const { values: args } = parseArgs({
  options: {
    idl: { type: 'string' },
    program: { type: 'string' },
    rpc: { type: 'string', default: 'https://api.devnet.solana.com' },
    save: { type: 'string' },
  },
});

if (!args.idl || !args.program) {
  console.error('missing --idl or --program');
  process.exit(2);
}

function base58(bytes) {
  let number = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`);
  let text = '';
  while (number > 0n) {
    text = ALPHABET[Number(number % 58n)] + text;
    number /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
}

async function call(method, params) {
  const response = await fetch(args.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`calling ${method}: HTTP ${response.status}`);
  const answer = await response.json();
  if (answer.error) throw new Error(`calling ${method}: ${answer.error.code} ${answer.error.message}`);
  return answer.result;
}

// Returns the byte size range of an IDL type; max is Infinity when the type has no upper bound.
function sizeOf(type, types) {
  if (typeof type === 'string') {
    if (type in SCALAR_BYTES) return [SCALAR_BYTES[type], SCALAR_BYTES[type]];
    if (type === 'string' || type === 'bytes') return [4, Infinity];
    throw new Error(`unknown IDL type ${type}`);
  }
  if (type.array) {
    const [min, max] = sizeOf(type.array[0], types);
    return [min * type.array[1], max * type.array[1]];
  }
  if (type.option) return [1, 1 + sizeOf(type.option, types)[1]];
  if (type.vec) return [4, Infinity];
  if (type.defined) return sizeOfDefined(type.defined.name, types);
  throw new Error(`unknown IDL type ${JSON.stringify(type)}`);
}

function sizeOfFields(fields, types) {
  return (fields ?? []).reduce(([min, max], field) => {
    const [low, high] = sizeOf(field.type ?? field, types);
    return [min + low, max + high];
  }, [0, 0]);
}

function sizeOfDefined(name, types) {
  const definition = types.get(name);
  if (!definition) throw new Error(`IDL has no type ${name}`);
  if (definition.type.kind === 'struct') return sizeOfFields(definition.type.fields, types);
  const variants = definition.type.variants.map((variant) => sizeOfFields(variant.fields, types));
  return [1 + Math.min(...variants.map(([min]) => min)), 1 + Math.max(...variants.map(([, max]) => max))];
}

// The compiler stores an 8-byte constant either as data or as one lddw instruction, split in two halves.
function holdsConstant(program, bytes) {
  if (program.includes(bytes)) return true;
  const low = bytes.subarray(0, 4);
  const high = bytes.subarray(4);
  for (let at = program.indexOf(low); at !== -1; at = program.indexOf(low, at + 1)) {
    if (program.subarray(at + 8, at + 12).equals(high)) return true;
  }
  return false;
}

const idl = JSON.parse(readFileSync(args.idl, 'utf8'));
const types = new Map(idl.types.map((type) => [type.name, type]));

const programAccount = await call('getAccountInfo', [args.program, { encoding: 'base64' }]);
if (!programAccount.value) throw new Error(`program ${args.program} does not exist on this cluster`);
const programDataAddress = base58(Buffer.from(programAccount.value.data[0], 'base64').subarray(PROGRAM_DATA_KEY_OFFSET));

const [programData, accounts] = await Promise.all([
  call('getAccountInfo', [programDataAddress, { encoding: 'base64' }]),
  call('getProgramAccounts', [
    args.program,
    { encoding: 'base64', dataSlice: { offset: 0, length: DISCRIMINATOR_BYTES } },
  ]),
]);

const raw = Buffer.from(programData.value.data[0], 'base64');
const program = raw.subarray(PROGRAM_DATA_HEADER_BYTES);
if (args.save) writeFileSync(args.save, program);

console.log(`program data  ${programDataAddress}`);
console.log(`deployed slot ${raw.readBigUInt64LE(4)}`);
console.log(`binary        ${program.length} bytes, sha256 ${createHash('sha256').update(program).digest('hex')}`);

let faults = 0;

for (const [label, items] of [['instructions', idl.instructions], ['accounts', idl.accounts], ['events', idl.events]]) {
  const missing = items.filter((item) => !holdsConstant(program, Buffer.from(item.discriminator)));
  faults += missing.length;
  console.log(`${label}: ${items.length - missing.length} of ${items.length} in the binary`);
  for (const item of missing) console.log(`  missing ${item.name}`);
}

const lostErrors = idl.errors.filter((error) => error.msg && !program.includes(Buffer.from(error.msg)));
faults += lostErrors.length;
console.log(`error texts: ${idl.errors.length - lostErrors.length} of ${idl.errors.length} in the binary`);
for (const error of lostErrors) console.log(`  missing ${error.code} ${error.name}`);

const control = holdsConstant(program, randomBytes(DISCRIMINATOR_BYTES));
if (control) faults += 1;
console.log(`control (random constant must be absent): ${control ? 'FAILED' : 'absent'}`);

const live = new Map();
for (const { account } of accounts) {
  const key = Buffer.from(account.data[0], 'base64').toString('hex');
  const sizes = live.get(key) ?? new Map();
  sizes.set(account.space, (sizes.get(account.space) ?? 0) + 1);
  live.set(key, sizes);
}

console.log(`live accounts: ${accounts.length}`);
for (const item of idl.accounts) {
  const key = Buffer.from(item.discriminator).toString('hex');
  const [min, max] = sizeOfDefined(item.name, types).map((size) => size + DISCRIMINATOR_BYTES);
  const sizes = [...(live.get(key) ?? new Map())];
  live.delete(key);
  const bad = sizes.filter(([size]) => size < min || size > max);
  if (bad.length > 0) faults += 1;
  const seen = sizes.map(([size, count]) => `${size} B x${count}`).join(', ') || 'none live';
  console.log(`  ${bad.length > 0 ? 'DIFFERS' : 'ok     '} ${item.name}: IDL ${min}..${max} B, live ${seen}`);
}
for (const [key, sizes] of live) {
  console.log(`  not in the IDL: ${key} ${[...sizes].map(([size, count]) => `${size} B x${count}`).join(', ')}`);
}

console.log(faults === 0 ? 'RESULT: the IDL matches the deployed program' : `RESULT: ${faults} differences`);
process.exitCode = faults === 0 ? 0 : 1;
