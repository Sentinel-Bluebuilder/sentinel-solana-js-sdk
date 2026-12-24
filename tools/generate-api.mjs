// Writes src/nodeapi/api.ts and src/providerapi/api.ts from the public API files in openapi/.
// Usage: node tools/generate-api.mjs [--check | --selftest]
//   --check     fails when a file differs from what this tool writes
//   --selftest  proves that a form of the input that is not understood stops the tool

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { format } from 'prettier';

const ROOT = join(import.meta.dirname, '..');
const APIS = [
  { name: 'nodeapi', client: 'NodeApi', title: 'node' },
  { name: 'providerapi', client: 'ProviderApi', title: 'provider' },
];

// ─── YAML: only the forms that the two files use, anything else is an error ───

function scalar(text, line) {
  const single = /^'((?:[^']|'')*)'$/.exec(text);
  if (single) return single[1].replaceAll("''", "'");
  const double = /^"([^"\\]*)"$/.exec(text);
  if (double) return double[1];
  if (/^-?\d+$/.test(text)) return BigInt(text);
  if (text === 'true' || text === 'false') return text === 'true';
  if (/^\[.*\]$/.test(text)) return flowList(text.slice(1, -1), line);
  if (/^[\w./$][^:#[\]{}'"]*(?::[^\s][^:#]*)*$/.test(text)) return text;
  throw new Error(`line ${line}: a value that is not understood: ${text}`);
}

function flowList(text, line) {
  if (text.trim() === '') return [];
  const items = text.match(/'(?:[^']|'')*'|[^,'"]+/g).map((item) => item.trim()).filter((item) => item !== '');
  return items.map((item) => scalar(item, line));
}

export function parseYaml(source) {
  const lines = source.split('\n').map((text, index) => ({ line: index + 1, indent: text.search(/\S/), text: text.trim() }));
  let at = 0;

  // A line that is only a comment counts as empty, but not inside a folded text.
  const skipEmpty = () => {
    while (at < lines.length && (lines[at].text === '' || lines[at].text.startsWith('#'))) at += 1;
  };
  const folded = (indent) => {
    const parts = [];
    while (at < lines.length && (lines[at].text === '' || lines[at].indent > indent)) parts.push(lines[at++].text);
    return parts.join(' ').trim();
  };
  const block = (indent) => (lines[at].text.startsWith('- ') ? list(indent) : map(indent));
  const list = (indent) => {
    const items = [];
    for (skipEmpty(); at < lines.length && lines[at].indent === indent; skipEmpty()) {
      const { line, text } = lines[at];
      if (!text.startsWith('- ')) throw new Error(`line ${line}: a list item was expected`);
      const rest = text.slice(2);
      if (/^[\w$-]+: /.test(rest)) {
        lines[at] = { indent: indent + 2, line, text: rest };
        items.push(map(indent + 2));
      } else {
        items.push(scalar(rest, line));
        at += 1;
      }
    }
    return items;
  };
  const map = (indent) => {
    const found = {};
    for (skipEmpty(); at < lines.length && lines[at].indent === indent; skipEmpty()) {
      const { line, text } = lines[at];
      const [, quoted, plain, value] = /^(?:"([^"]+)"|([\w$/{}.-]+)):(?: (.*))?$/.exec(text) ?? [];
      const key = quoted ?? plain;
      if (key === undefined) throw new Error(`line ${line}: a key was expected: ${text}`);
      if (Object.hasOwn(found, key)) throw new Error(`line ${line}: ${key} is given twice`);

      at += 1;
      if (value === '>' || value === '>-') found[key] = folded(indent);
      else if (value !== undefined) found[key] = scalar(value, line);
      else {
        skipEmpty();
        if (at >= lines.length || lines[at].indent <= indent) throw new Error(`line ${line}: ${key} has no value`);
        found[key] = block(lines[at].indent);
      }
    }
    return found;
  };

  const root = map(0);
  skipEmpty();
  if (at < lines.length) throw new Error(`line ${lines[at].line}: this is indented in a way that is not understood`);
  return root;
}

// ─── Schemas ───

const SCHEMA_REF = '#/components/schemas/';
const FORMATS = {
  uint8: { min: 0n, max: 2n ** 8n - 1n, type: 'number' },
  uint32: { min: 0n, max: 2n ** 32n - 1n, type: 'number' },
  int32: { min: -(2n ** 31n), max: 2n ** 31n - 1n, type: 'number' },
  int64: { min: -(2n ** 63n), max: 2n ** 63n - 1n, type: 'bigint' },
  uint64: { min: 0n, max: 2n ** 64n - 1n, type: 'bigint' },
};
// Schemas whose type is already in the SDK. The ones of errors are read by api/error.ts.
const KNOWN_TYPES = {
  PublicKey: { type: 'Address', from: '@solana/kit' },
  SignedMessage: { type: 'SignedMessage', from: '../auth/auth.js' },
  Terms: { type: 'Terms', from: '../session/session.js' },
  Usage: { type: 'Usage', from: '../session/session.js' },
};
const LEFT_OUT = new Set(['ErrorCode', 'ErrorResponse']);
const KEYS = {
  array: ['items', 'maxItems', 'minItems'],
  boolean: [],
  integer: ['format', 'maximum', 'minimum'],
  number: ['format', 'maximum', 'minimum'],
  object: ['additionalProperties', 'maxProperties', 'properties', 'required'],
  string: ['enum', 'format', 'maxLength', 'minLength', 'pattern'],
};

const camel = (name) => name.replace(/_(\w)/g, (_, letter) => letter.toUpperCase());
const lowerFirst = (name) => name.replace(/^[A-Z]+(?=[A-Z][a-z]|$)|^[A-Z]/, (start) => start.toLowerCase());
const schemaName = (name) => `${lowerFirst(name)}Schema`;
const quote = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

function refName(ref) {
  if (!ref.startsWith(SCHEMA_REF)) throw new Error(`a reference that is not understood: ${ref}`);
  return ref.slice(SCHEMA_REF.length);
}

function checkKeys(schema, where) {
  const known = KEYS[schema.type];
  if (!known) throw new Error(`${where}: type ${schema.type} is not understood`);
  for (const key of Object.keys(schema)) {
    if (key !== 'type' && key !== 'description' && !key.startsWith('x-') && !known.includes(key)) {
      throw new Error(`${where}: ${key} is not understood for ${schema.type}`);
    }
  }
}

/** The TypeScript type and the checking schema of one part of the file. */
function convert(schema, where) {
  if (schema.$ref) {
    const name = refName(schema.$ref);
    return { type: KNOWN_TYPES[name]?.type ?? name, code: schemaName(name) };
  }
  checkKeys(schema, where);
  return CONVERT[schema.type](schema, where);
}

const fields = (entries) => `{ ${entries.filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${value}`).join(', ')} }`;
const count = (value) => (value === undefined ? undefined : `${value}`);

const CONVERT = {
  array(schema, where) {
    const items = convert(schema.items, `${where}[]`);
    const type = /^[\w.]+$/.test(items.type) ? `readonly ${items.type}[]` : `readonly (${items.type})[]`;
    return { type, code: fields([['type', "'array'"], ['items', items.code], ['minItems', count(schema.minItems)], ['maxItems', count(schema.maxItems)]]) };
  },
  boolean: () => ({ type: 'boolean', code: "{ type: 'boolean' }" }),
  integer(schema, where) {
    const known = FORMATS[schema.format];
    if (!known) throw new Error(`${where}: integer format ${schema.format} is not understood`);
    const min = schema.minimum !== undefined && schema.minimum > known.min ? schema.minimum : known.min;
    const max = schema.maximum !== undefined && schema.maximum < known.max ? schema.maximum : known.max;
    return { type: known.type, code: fields([['type', "'integer'"], ['as', `'${known.type}'`], ['minimum', `${min}n`], ['maximum', `${max}n`]]) };
  },
  number(schema, where) {
    if (schema.format !== 'double') throw new Error(`${where}: number format ${schema.format} is not understood`);
    return { type: 'number', code: fields([['type', "'number'"], ['minimum', count(schema.minimum)], ['maximum', count(schema.maximum)]]) };
  },
  object(schema, where) {
    if (!schema.properties) {
      // Any JSON object. That of a signed message is needed exactly as it came.
      const isRaw = where === 'SignedMessage.payload';
      return { type: isRaw ? 'ReadonlyUint8Array' : 'JsonObject', code: fields([['type', "'json'"], ['isRaw', isRaw ? 'true' : undefined], ['maxProperties', count(schema.maxProperties)]]) };
    }
    const required = new Set(schema.required ?? []);
    for (const name of required) if (!schema.properties[name]) throw new Error(`${where}: ${name} is required and not described`);
    const parts = Object.entries(schema.properties).map(([name, part]) => ({ name, needed: required.has(name), ...convert(part, `${where}.${name}`) }));
    const type = `{ ${parts.map(({ name, needed, type }) => `readonly ${camel(name)}${needed ? '' : '?'}: ${type};`).join(' ')} }`;
    const code = fields([
      ['type', "'object'"],
      ['isClosed', schema.additionalProperties === false ? 'true' : undefined],
      ['required', `[${[...required].map(quote).join(', ')}]`],
      ['properties', `{ ${parts.map(({ name, code: part }) => `${name}: ${part}`).join(', ')} }`],
    ]);
    return { type, code };
  },
  string(schema, where) {
    if (schema.format !== undefined && schema.format !== 'byte') throw new Error(`${where}: string format ${schema.format} is not understood`);
    const isAddress = schema['x-go-type'] === 'solana.PublicKey';
    const as = isAddress ? "'address'" : schema.format === 'byte' ? "'bytes'" : undefined;
    const pattern = schema.pattern === undefined ? undefined : new RegExp(schema.pattern).toString();
    const type = isAddress ? 'Address' : schema.format === 'byte' ? 'ReadonlyUint8Array' : (schema.enum?.map(quote).join(' | ') ?? 'string');
    return {
      type,
      code: fields([
        ['type', "'string'"], ['as', as], ['enum', schema.enum && `[${schema.enum.map(quote).join(', ')}]`],
        ['minLength', count(schema.minLength)], ['maxLength', count(schema.maxLength)], ['pattern', pattern],
      ]),
    };
  },
};

/** The names of the schemas, each after those that it uses. */
function inOrder(schemas) {
  const done = new Set();
  const visit = (name, above) => {
    if (done.has(name)) return;
    if (above.includes(name)) throw new Error(`${name} contains itself`);
    for (const [, used] of JSON.stringify(schemas[name], (_, v) => (typeof v === 'bigint' ? `${v}` : v)).matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)) {
      visit(used, [...above, name]);
    }
    done.add(name);
  };
  for (const name of Object.keys(schemas)) if (!LEFT_OUT.has(name)) visit(name, []);
  return [...done];
}

// ─── Calls ───

const isJson = (content) => content?.['application/json']?.schema;

function pathOf(path, parameters) {
  const code = path.replace(/\{(\w+)\}/g, (_, name) => {
    if (!parameters.some((parameter) => parameter.name === name)) throw new Error(`${path}: ${name} is not described`);
    return `\${encodeURIComponent(${name})}`;
  });
  return code.includes('${') ? `\`${code}\`` : `'${code}'`;
}

function callOf(spec, path, method, operation) {
  const where = `${method} ${path}`;
  const parameters = (operation.parameters ?? []).map((one) => (one.$ref ? spec.components.parameters[one.$ref.split('/').at(-1)] : one));
  const inPath = parameters.filter((one) => one.in === 'path' && one.required === true);
  // One of the query can be left out. It goes with the options, so that a call without it looks as before.
  const inQuery = parameters.filter((one) => one.in === 'query' && one.required !== true && one.schema?.type === 'string');
  if (inPath.length + inQuery.length !== parameters.length) throw new Error(`${where}: a parameter that is not understood`);

  const { default: other, 429: busy, ...good } = operation.responses;
  if (busy?.$ref !== '#/components/responses/TooManyRequests' || other?.$ref !== '#/components/responses/Error') {
    throw new Error(`${where}: the answers of an error are not the usual ones`);
  }
  const [[status, answer], ...more] = Object.entries(good);
  if (more.length > 0 || (status !== '200' && status !== '204')) throw new Error(`${where}: the good answer is not understood`);

  const isStream = answer.content?.['text/event-stream'] !== undefined;
  const response = status === '200' && !isStream ? convert(isJson(answer.content), `${where} answer`) : undefined;
  if (status === '200' && !isStream && !response) throw new Error(`${where}: the answer has no schema`);
  const body = operation.requestBody ? convert(isJson(operation.requestBody.content), `${where} body`) : undefined;

  const takes = inPath.map((one) => `${one.name}: ${convert(one.schema, `${where} ${one.name}`).type}`);
  if (body) takes.push(`body: ${body.type}`);
  const gives = isStream ? 'ReadableStream<Uint8Array>' : (response?.type ?? 'void');
  const parts = fields([
    ['name', quote(operation.operationId)], ['method', quote(method.toUpperCase())], ['path', pathOf(path, parameters)],
    ['query', inQuery.length > 0 ? fields(inQuery.map(({ name }) => [name, `options?.${name}`])) : undefined],
    ['body', body && `encodeJson(${body.code}, body)`], ['response', response?.code],
  ]);
  const params = `${operation.operationId[0].toUpperCase()}${operation.operationId.slice(1)}Params`;
  const options = inQuery.length > 0 ? `CallOptions & ${params}` : 'CallOptions';
  const rules = inQuery.map(({ name, schema }) => `  /** ${schema.pattern ? `In the form ${schema.pattern}` : 'Any text'}. */\n  readonly ${name}?: string | undefined;`);
  return {
    name: operation.operationId,
    params: inQuery.length > 0 ? [[params, `/** What \`${operation.operationId}\` can be asked for. */\nexport interface ${params} {\n${rules.join('\n')}\n}`]] : [],
    code: `/** ${method.toUpperCase()} ${path} */
  ${operation.operationId}(${[...takes, `options?: ${options}`].join(', ')}): Promise<${gives}> {
    return this.#caller.${isStream ? 'stream' : response ? 'call' : 'callEmpty'}(${parts}, options);
  }`,
  };
}

// ─── The file ───

export function render(spec, { client, name: api, title }) {
  const schemas = spec.components.schemas;
  const text = JSON.stringify(spec, (_, value) => (typeof value === 'bigint' ? `${value}` : value));
  for (const [, used] of text.matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)) {
    if (!schemas[used]) throw new Error(`${used} is used and not described`);
  }

  const names = inOrder(schemas);
  const types = [];
  const consts = [];
  for (const name of names) {
    const { type, code } = convert(schemas[name], name);
    const doc = `/** \`${name}\` of the ${title} API. What is taken for one is in \`${schemaName(name)}\`. */\n`;
    if (!KNOWN_TYPES[name]) types.push([name, doc + (type.startsWith('{') ? `export interface ${name} ${type}` : `export type ${name} = ${type};`)]);
    consts.push(`/** The rules for \`${name}\` on the wire. */\nexport const ${schemaName(name)}: Schema<${KNOWN_TYPES[name]?.type ?? name}> = ${code};`);
  }
  const calls = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => callOf(spec, path, method, operation)));
  types.push(...calls.flatMap(({ params }) => params));

  const body = [
    ...consts,
    ...types.sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text),
    `/** The calls of the ${title} API. Each one gives the answer, or throws an \`ApiError\` with what the server said. */
export class ${client} {
  readonly #caller: ApiCaller;

  constructor(caller: ApiCaller) {
    this.#caller = caller;
  }

  ${calls.sort((a, b) => a.name.localeCompare(b.name)).map(({ code }) => code).join('\n\n  ')}
}`,
  ].join('\n\n');

  const uses = (word) => new RegExp(String.raw`\b${word}\b`).test(body);
  const kit = ['Address', 'ReadonlyUint8Array'].filter(uses);
  const session = ['Terms', 'Usage'].filter(uses);
  const schema = ['JsonObject', 'Schema'].filter(uses);
  return [
    `// Written by tools/generate-api.mjs from openapi/${api}.yaml. Do not edit.`,
    '/* eslint-disable -- the generator does not follow the order and the limits of hand-written files */',
    '',
    `import type { ${kit.join(', ')} } from '@solana/kit';`,
    '',
    uses('encodeJson') && "import { encodeJson } from '../api/schema.js';",
    `import type { ${schema.join(', ')} } from '../api/schema.js';`,
    "import type { ApiCaller, CallOptions } from '../api/validated-transport.js';",
    uses('SignedMessage') && "import type { SignedMessage } from '../auth/auth.js';",
    session.length > 0 && `import type { ${session.join(', ')} } from '../session/session.js';`,
    '',
    body,
    '',
  ].filter((line) => line !== false).join('\n');
}

async function write(api) {
  const spec = parseYaml(readFileSync(join(ROOT, 'openapi', `${api.name}.yaml`), 'utf8').replaceAll('\r', ''));
  const options = JSON.parse(readFileSync(join(ROOT, '.prettierrc.json'), 'utf8'));
  return format(render(spec, api), { ...options, parser: 'typescript' });
}

// ─── Self-test ───

function selftest() {
  const failures = [];
  const check = (label, ok) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
    if (!ok) failures.push(label);
  };
  const same = (a, b) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? `${v}n` : v)) === JSON.stringify(b);
  const stops = (label, run) => {
    try {
      run();
      check(label, false);
    } catch (error) {
      check(`${label}: ${error.message}`, true);
    }
  };

  const sample = "a:" + "\n  b: 'it''s'\n  \"200\":\n    - x\n    - k: 1\n      l: true\n  c: >-\n    one\n    two\n  d: ['', '360', e]\n  f: 9223372036854775807\n";
  const want = { a: { b: "it's", 200: ['x', { k: '1n', l: true }], c: 'one two', d: ['', '360', 'e'], f: '9223372036854775807n' } };
  check('yaml: each form that is used', same(parseYaml(sample), want));
  check('yaml: a comment is left out, but not inside a text', same(parseYaml('# x\na:\n    # y\n  b: >-\n    one\n    # two\n# z\n  c: 1\n'), { a: { b: 'one # two', c: '1n' } }));
  stops('yaml: a name given twice', () => parseYaml('a: 1\na: 2\n'));
  stops('yaml: an anchor', () => parseYaml('a: &x 1\n'));
  stops('yaml: an inline map', () => parseYaml('a: {b: 1}\n'));
  stops('yaml: a block of text', () => parseYaml('a: |\n  b\n'));
  stops('yaml: a wrong indent', () => parseYaml('a:' + '\n    b: 1\n  c: 2\n'));

  const [node] = APIS;
  const text = readFileSync(join(ROOT, 'openapi', 'nodeapi.yaml'), 'utf8').replaceAll('\r', '');
  const changed = (from, to) => () => {
    if (!text.includes(from)) throw new TypeError(`the self-test looks for a text that is gone: ${from}`);
    render(parseYaml(text.replace(from, to)), node);
  };
  stops('schema: a new keyword', changed('maxProperties: 32', 'maxKeys: 32'));
  stops('schema: a new number format', changed('format: uint8', 'format: uint128'));
  stops('schema: a missing schema', changed('schemas/Health"', 'schemas/Wealth"'));
  stops('call: a parameter of the query that must be there', changed('          in: query\n', '          in: query\n          required: true\n'));
  stops('call: a parameter of a header', changed('          in: query\n', '          in: header\n'));
  stops('call: another error answer', changed('$ref: "#/components/responses/Error"', 'description: x'));
  check('schema: the unchanged file is taken', render(parseYaml(text), node).includes('class NodeApi'));

  console.log(failures.length === 0 ? 'selftest passed' : `selftest FAILED: ${failures.length}`);
  return failures.length === 0;
}

// ─── Main ───

if (process.argv.includes('--selftest')) {
  process.exitCode = selftest() ? 0 : 1;
} else {
  for (const api of APIS) {
    const target = join(ROOT, 'src', api.name, 'api.ts');
    const text = await write(api);
    const isSame = existsSync(target) && readFileSync(target, 'utf8') === text;
    if (!process.argv.includes('--check')) writeFileSync(target, text);
    else if (!isSame) process.exitCode = 1;
    const word = process.argv.includes('--check') ? (isSame ? 'up to date' : 'differs') : 'written';
    console.log(`src/${api.name}/api.ts: ${word}`);
  }
}
