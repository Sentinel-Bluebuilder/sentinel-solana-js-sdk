import { getBase64Decoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as schemas from '../../src/api/schema.js';
import type { Schema } from '../../src/api/schema.js';

const { boundErrorText, decodeJson, decodeValue, encodeJson, InvalidResponseError } = schemas;

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const ESCAPES = '\\u001b'.repeat(100_000);
const MAX_U64 = 18_446_744_073_709_551_615n;

const integer = { as: 'bigint', maximum: MAX_U64, minimum: 0n, type: 'integer' } as const;
const small = { as: 'number', maximum: 255n, minimum: 1n, type: 'integer' } as const;
const part = (rule: Schema, isClosed = true): Schema<{ readonly part?: unknown }> => ({
  isClosed,
  properties: { part: rule },
  required: [],
  type: 'object',
});
const read = (rule: Schema, json: string): unknown => decodeJson(part(rule), bytes(`{"part":${json}}`)).part;

function errorOf(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new TypeError('no error');
}

describe('T1/go/api/validator/TestValidateJSON', () => {
  const schema: Schema = {
    isClosed: true,
    properties: { name: { maxLength: 8, type: 'string' } },
    required: [],
    type: 'object',
  };

  it('takes what fits, and leaves out a name that it does not know', () => {
    expect(decodeJson(schema, bytes('{"name":"abc"}'))).toEqual({ name: 'abc' });
    expect(decodeJson(schema, bytes(`{"${ESCAPES}":1,"name":"abc"}`))).toEqual({ name: 'abc' });
  });

  it.each([
    ['malformed', '{'],
    ['empty', ''],
    ['huge value', `{"name":"${ESCAPES}"}`],
    ['a byte order mark', '\ufeff{"name":"abc"}'],
    ['a number too large to write out', '{"name":1e5000}'],
  ])('%s', (_, json) => {
    const error = errorOf(() => decodeJson(schema, bytes(json)));
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(error.message.length).toBeLessThanOrEqual(300);
    expect(error.message).not.toContain('\u001b');
  });
});

describe('T1/go/api/repeated/TestValidateJSON_ANameGivenTwice', () => {
  it('refuses a name that is given twice, also one that it does not know', () => {
    expect(decodeJson(part(integer), bytes('{"part":1}'))).toEqual({ part: 1n });
    expect(() => decodeJson(part(integer), bytes('{"part":1,"part":2}'))).toThrow('property "part" is given twice');
    expect(() => decodeJson(part(integer), bytes('{"new":{"a":1,"a":2}}'))).toThrow('property "a" is given twice');
  });
});

describe('decodeJson', () => {
  it.each<[string, Schema, string, unknown]>([
    ['the largest u64', integer, '18446744073709551615', MAX_U64],
    ['an integer above 2^53', integer, '9007199254740993', 9_007_199_254_740_993n],
    ['a small integer as a number', small, '255', 255],
    ['a number', { type: 'number' }, '1.5', 1.5],
    ['a number without a fraction', { type: 'number' }, '52', 52],
    ['a boolean', { type: 'boolean' }, 'false', false],
    ['a list', { items: small, type: 'array' }, '[1,2]', [1, 2]],
    ['a text of the longest size', { maxLength: 3, type: 'string' }, '"abc"', 'abc'],
    ['bytes', { as: 'bytes', type: 'string' }, '"AQI="', Uint8Array.of(1, 2)],
    ['any object', { type: 'json' }, '{"a":9007199254740993}', { a: 9_007_199_254_740_993n }],
    ['the bytes of an object', { isRaw: true, type: 'json' }, '{ "a" : 1.0 }', bytes('{ "a" : 1.0 }')],
  ])('takes %s', (_, rule, json, want) => {
    expect(read(rule, json)).toEqual(want);
  });

  it.each<[string, Schema, string, string]>([
    ['over u64', integer, '18446744073709551616', 'at /part: number must be at most 18446744073709551615'],
    ['negative', integer, '-1', 'at /part: number must be at least 0'],
    ['a fraction', integer, '1.5', 'at /part: value must be an integer'],
    ['a number as text', integer, '"1"', 'at /part: value must be an integer'],
    ['null', integer, 'null', 'at /part: value must be an integer'],
    ['too large a number', { maximum: 90, type: 'number' }, '90.1', 'at /part: number is out of range'],
    ['too small a number', { minimum: -90, type: 'number' }, '-91', 'at /part: number is out of range'],
    ['a text for a number', { type: 'number' }, '"1"', 'at /part: value must be a number'],
    ['a text for a boolean', { type: 'boolean' }, '"true"', 'at /part: value must be a boolean'],
    ['an object for a list', { items: small, type: 'array' }, '{}', 'at /part: value must be an array'],
    ['a wrong item', { items: small, type: 'array' }, '[1,0]', 'at /part/1: number must be at least 1'],
    ['too few items', { items: small, minItems: 1, type: 'array' }, '[]', 'at /part: fewer than 1 items'],
    ['too many items', { items: small, maxItems: 1, type: 'array' }, '[1,2]', 'at /part: more than 1 items'],
    ['too short', { minLength: 1, type: 'string' }, '""', 'at /part: minimum string length is 1'],
    ['too long', { maxLength: 3, type: 'string' }, '"abcd"', 'at /part: maximum string length is 3'],
    ['off the pattern', { pattern: /^a+$/, type: 'string' }, '"ab"', "doesn't match the regular expression"],
    ['not in the list', { enum: ['a'], type: 'string' }, '"b"', 'value is not one of the allowed values'],
    ['a number for a text', { type: 'string' }, '1', 'at /part: value must be a string'],
    ['no address', { as: 'address', type: 'string' }, `"${'z'.repeat(44)}"`, 'at /part: value is no address'],
    ['no Base64', { as: 'bytes', type: 'string' }, '"A==="', 'at /part: value is no Base64'],
    ['Base64 without its end', { as: 'bytes', type: 'string' }, '"AQI"', 'at /part: value is no Base64'],
    ['Base64 with a space', { as: 'bytes', type: 'string' }, '"AQ I="', 'at /part: value is no Base64'],
    ['a list for any object', { type: 'json' }, '[]', 'at /part: value must be an object'],
    ['too many names', { maxProperties: 1, type: 'json' }, '{"a":1,"b":2}', 'at /part: more than 1 names'],
    ['a list for an object', part(small), '[]', 'at /part: value must be an object'],
    ['null for an object', part(small), 'null', 'at /part: value must be an object'],
  ])('refuses %s', (_, rule, json, message) => {
    const error = errorOf(() => read(rule, json));
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(error.message).toContain(message);
  });

  it('refuses an object without a name that it needs', () => {
    const schema: Schema = { properties: { a: small }, required: ['a'], type: 'object' };
    expect(() => decodeJson(schema, bytes('{"b":1}'))).toThrow('at /: property "a" is missing');
  });

  it('refuses a known name in other letters, where only known names belong', () => {
    expect(() => decodeJson(part(small), bytes('{"part":1,"PART":2}'))).toThrow('property "PART" is unsupported');
    expect(() => decodeJson(part(small), bytes('{"Part":2}'))).toThrow('property "Part" is unsupported');
    expect(decodeJson(part(small, false), bytes('{"part":1,"PART":2}'))).toEqual({ part: 1 });
  });

  it('takes no value from the prototype of an object', () => {
    const schema: Schema = { properties: { to_string: small }, required: ['toString'], type: 'object' };
    expect(() => decodeJson(schema, bytes('{}'))).toThrow('property "toString" is missing');
  });

  it('ends with its own error when the text is nested very deep', () => {
    expect(() => decodeJson(part(small), bytes('['.repeat(500_000)))).toThrow(InvalidResponseError);
  });
});

describe('decodeValue', () => {
  it('checks a value that is parsed already', () => {
    expect(decodeValue(part(small), { part: 5n })).toEqual({ part: 5 });
    expect(() => decodeValue(part(small), { part: 0n })).toThrow(InvalidResponseError);
  });

  it('cannot give the bytes of a value', () => {
    expect(() => decodeValue(part({ isRaw: true, type: 'json' }), { part: {} })).toThrow('are not known');
  });
});

describe('encodeJson', () => {
  const schema: Schema<object> = {
    properties: {
      big_number: integer,
      list_of: { items: { properties: { in_side: small }, required: [], type: 'object' }, type: 'array' },
      signature: { as: 'bytes', type: 'string' },
      without: small,
    },
    required: [],
    type: 'object',
  };
  const value = { bigNumber: MAX_U64, listOf: [{ inSide: 1 }], signature: Uint8Array.of(1, 2) };

  it('writes the names and the forms of the wire, and nothing for undefined', () => {
    const json = new TextDecoder().decode(encodeJson(schema, { ...value, without: undefined }));
    const signature = getBase64Decoder().decode(value.signature);
    expect(json).toBe(`{"big_number":18446744073709551615,"list_of":[{"in_side":1}],"signature":"${signature}"}`);
  });

  it('leaves out bytes that are not given', () => {
    expect(encodeJson(schema, { signature: undefined })).toEqual(bytes('{}'));
  });

  it('is read back as it was', () => {
    expect(decodeJson(schema, encodeJson(schema, value))).toEqual(value);
  });
});

describe('boundErrorText', () => {
  it('keeps 256 characters that can be shown', () => {
    expect(boundErrorText('a'.repeat(256))).toBe('a'.repeat(256));
    expect(boundErrorText('a'.repeat(257))).toBe(`${'a'.repeat(256)}...`);
    expect(boundErrorText('a\u001b[31m\nü😀')).toBe('a?[31m???');
  });
});
