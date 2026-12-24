// Every payload of the two APIs: a good one is read and written back as it was, and each of its limits is kept. The
// samples come from the rules; that the rules are those of the API files is what tools/generate-api.mjs --check says.
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';
import { describe, expect, it } from 'vitest';

import { decodeJson, encodeValue, InvalidResponseError, type Schema } from '../../src/api/schema.js';
import * as nodePayloads from '../../src/nodeapi/api.js';
import * as providerPayloads from '../../src/providerapi/api.js';

/** All members that a rule can have. */
interface Rule {
  readonly as?: string;
  readonly enum?: readonly string[];
  readonly isRaw?: boolean;
  readonly items?: Rule;
  readonly maximum?: bigint | number;
  readonly maxItems?: number;
  readonly maxLength?: number;
  readonly maxProperties?: number;
  readonly minimum?: bigint | number;
  readonly minItems?: number;
  readonly minLength?: number;
  readonly pattern?: RegExp;
  readonly properties?: Readonly<Record<string, Rule>>;
  readonly required?: readonly string[];
  readonly type: string;
}

/** One of these fits each text of the APIs. */
const TEXTS = [
  '1'.repeat(32),
  `${'A'.repeat(43)}=`,
  `${'A'.repeat(86)}==`,
  'AAAA',
  'a'.repeat(64),
  'ab',
  'DE',
  'a-b',
  `${'0A:'.repeat(31)}0A`,
  '01234567-89ab-cdef-0123-456789abcdef',
  'https://example.com',
  `-----BEGIN OpenVPN Static key V1-----\n${`${'0a'.repeat(16)}\n`.repeat(16)}-----END OpenVPN Static key V1-----\n`,
  '',
];

const schemasOf = (module: object): [string, Schema][] =>
  Object.entries(module as Record<string, unknown>)
    .filter(([name]) => name.endsWith('Schema'))
    .map(([name, schema]) => [name, schema as Schema]);
const schemas = [
  ...schemasOf(nodePayloads).map(([name, schema]) => [`node ${name}`, schema] as const),
  ...schemasOf(providerPayloads).map(([name, schema]) => [`provider ${name}`, schema] as const),
];

const read = (schema: Schema, value: unknown): unknown =>
  decodeJson(schema, new TextEncoder().encode(stringifyJsonWithBigInts(value)));

const hasRaw = (rule: Rule): boolean =>
  rule.isRaw === true || Object.values(rule.properties ?? {}).some(hasRaw) || (rule.items ? hasRaw(rule.items) : false);

function fits({ as, maxLength = Infinity, minLength = 0, pattern }: Rule, text: string): boolean {
  const isBase64 = text.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(text);
  return (
    text.length >= minLength &&
    text.length <= maxLength &&
    pattern?.test(text) !== false &&
    (as !== 'bytes' || isBase64)
  );
}

/** A good value with every member that the rule has. */
function sample(rule: Rule): unknown {
  const { enum: allowed, items, minimum = 1, minItems = 0, properties = {}, type } = rule;
  switch (type) {
    case 'array':
      return Array.from({ length: Math.max(1, minItems) }, () => items && sample(items));
    case 'boolean':
      return true;
    case 'integer':
    case 'number':
      return minimum;
    case 'json':
      return { a: 1n };
    case 'object':
      return Object.fromEntries(Object.entries(properties).map(([name, part]) => [name, sample(part)]));
    default:
      return (
        allowed?.[0] ?? TEXTS.find((text) => fits(rule, text)) ?? expect.fail(`no text fits ${String(rule.pattern)}`)
      );
  }
}

type Wrong = readonly [string, unknown];

/** Values that each break one limit, with its name. */
function* wrongs(rule: Rule, place = ''): Generator<Wrong> {
  yield [`${place} type`, rule.type === 'boolean' ? 1n : false];
  yield [`${place} null`, null];
  yield* wrongNumbers(rule, place);
  yield* wrongTexts(rule, place);
  yield* wrongLists(rule, place);
  yield* wrongObjects(rule, place);
}

function* wrongNumbers({ maximum, minimum, type }: Rule, place: string): Generator<Wrong> {
  if (typeof maximum === 'bigint') yield [`${place} maximum`, maximum + 1n];
  if (typeof maximum === 'number') yield [`${place} maximum`, maximum + 1];
  if (typeof minimum === 'bigint') yield [`${place} minimum`, minimum - 1n];
  if (typeof minimum === 'number') yield [`${place} minimum`, minimum - 1];
  if (type === 'integer') yield [`${place} fraction`, 1.5];
}

function* wrongTexts({ enum: allowed, maxLength, minLength = 0, pattern }: Rule, place: string): Generator<Wrong> {
  if (maxLength !== undefined) yield [`${place} maxLength`, 'A'.repeat(maxLength + 1)];
  if (minLength > 0) yield [`${place} minLength`, 'A'.repeat(minLength - 1)];
  if (pattern) yield [`${place} pattern`, '\u0001'];
  if (allowed) yield [`${place} enum`, 'something else'];
}

function* wrongLists({ items, maxItems, minItems = 0 }: Rule, place: string): Generator<Wrong> {
  if (!items) return;
  const item = sample(items);
  if (maxItems !== undefined) yield [`${place} maxItems`, Array<unknown>(maxItems + 1).fill(item)];
  if (minItems > 0) yield [`${place} minItems`, Array<unknown>(minItems - 1).fill(item)];
  for (const [name, wrong] of wrongs(items, `${place}[]`)) yield [name, [wrong]];
}

function* wrongObjects(rule: Rule, place: string): Generator<Wrong> {
  const { maxProperties } = rule;
  if (maxProperties !== undefined) {
    yield [
      `${place} maxProperties`,
      Object.fromEntries(Array.from({ length: maxProperties + 1 }, (_, i) => [`a${String(i)}`, 1n])),
    ];
  }
  if (rule.properties) {
    const good = sample(rule) as Record<string, unknown>;
    for (const name of rule.required ?? []) {
      yield [`${place} without ${name}`, Object.fromEntries(Object.entries(good).filter(([other]) => other !== name))];
    }
    for (const [name, part] of Object.entries(rule.properties)) {
      for (const [what, wrong] of wrongs(part, `${place}/${name}`)) yield [what, { ...good, [name]: wrong }];
    }
  }
}

describe('T1/schemas/payloads', () => {
  it.each(schemas)('%s is read, and written back as it was', (_, schema) => {
    const good = sample(schema);
    const value = read(schema, good);
    // The payload of a signed message stays the bytes that came; nobody writes one with this.
    if (hasRaw(schema)) expect(value).toHaveProperty('payload', new TextEncoder().encode('{"a":1}'));
    else expect(stringifyJsonWithBigInts(encodeValue(schema, value))).toBe(stringifyJsonWithBigInts(good));
  });

  it.each(schemas)('%s keeps each limit', (_, schema) => {
    const accepted: string[] = [];
    for (const [what, wrong] of wrongs(schema)) {
      try {
        read(schema, wrong);
        accepted.push(what);
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidResponseError);
      }
    }
    expect(accepted).toEqual([]);
  });
});
