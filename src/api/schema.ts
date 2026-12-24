import { getBase64Decoder, getBase64Encoder, isAddress } from '@solana/kit';
import type { ReadonlyUint8Array } from '@solana/kit';
import { parseJsonWithBigInts, stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { messageOf } from '../core/wrap-error.js';
import { rawMember, repeatedName } from './repeated.js';

const MAX_SCHEMA_ERROR_BYTES = 256;

/** The answer does not have the form that the API promises. */
export class InvalidResponseError extends Error {
  /** What is wrong, without the place. */
  readonly detail: string;
  override readonly name = 'InvalidResponseError';

  /** `place` says which answer it was, for example `GET /v1/health`. */
  constructor(detail: string, { place, ...options }: ErrorOptions & { readonly place?: string } = {}) {
    super(`invalid response: ${place === undefined ? '' : `${place}: `}${boundErrorText(detail)}`, options);
    this.detail = detail;
  }
}

/** Any JSON object; its integers are bigint. */
export type JsonObject = Readonly<Record<string, unknown>>;

/** A rule for one JSON value that also gives it the type `T`. Names are those on the wire; in `T` they are camelCase. */
export type Schema<T = unknown> = SchemaRule & {
  /** Only for the type checker, never set. */
  readonly typeOf?: T;
};

interface ArrayRule {
  readonly items: SchemaRule;
  readonly maxItems?: number;
  readonly minItems?: number;
  readonly type: 'array';
}

interface BooleanRule {
  readonly type: 'boolean';
}

interface IntegerRule {
  readonly as: 'bigint' | 'number';
  readonly maximum: bigint;
  readonly minimum: bigint;
  readonly type: 'integer';
}

/** An object whose names are not known. */
interface JsonRule {
  /** The value is given as the bytes that came. */
  readonly isRaw?: boolean;
  readonly maxProperties?: number;
  readonly type: 'json';
}

interface NumberRule {
  readonly maximum?: number;
  readonly minimum?: number;
  readonly type: 'number';
}

interface ObjectRule {
  /** Other names are left out, but one that differs from a known name only in upper and lower case is refused. */
  readonly isClosed?: boolean;
  readonly properties: Readonly<Record<string, SchemaRule>>;
  readonly required: readonly string[];
  readonly type: 'object';
}

/** What is being checked, for errors and for raw values. */
interface Place {
  readonly path: readonly string[];
  readonly source?: Uint8Array;
}

type SchemaRule = ArrayRule | BooleanRule | IntegerRule | JsonRule | NumberRule | ObjectRule | StringRule;

interface StringRule {
  readonly as?: 'address' | 'bytes';
  readonly enum?: readonly string[];
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly pattern?: RegExp;
  readonly type: 'string';
}

/** The same error with the place in its text; any other error as it is. */
export function atPlace(place: string, error: unknown): unknown {
  return error instanceof InvalidResponseError
    ? new InvalidResponseError(error.detail, { cause: error, place })
    : error;
}

/** Makes text from a peer safe to show: printable, and not longer than 256 characters. */
export function boundErrorText(text: string): string {
  const printable = text.replace(/[^\x20-\x7e]/gu, '?');
  return printable.length > MAX_SCHEMA_ERROR_BYTES ? `${printable.slice(0, MAX_SCHEMA_ERROR_BYTES)}...` : printable;
}

/**
 * Reads a message from a peer: parses it, checks it against the schema and gives it its type. Names that the schema does
 * not have are ignored, so a newer peer can add one; a name that is given twice is refused.
 */
export function decodeJson<T>(schema: Schema<T>, json: Uint8Array): T {
  let value: unknown;
  try {
    value = parseJsonWithBigInts(new TextDecoder('utf-8', { ignoreBOM: true }).decode(json));
  } catch (error) {
    throw new InvalidResponseError(`decoding json: ${messageOf(error)}`, { cause: error });
  }

  const repeated = repeatedName(json);
  if (repeated !== undefined) throw new InvalidResponseError(`property ${JSON.stringify(repeated)} is given twice`);

  // The one place where a checked value gets its type.
  return decode(schema, value, { path: [], source: json }) as T;
}

/** Checks a value that is parsed already, for example the payload of a peer, and gives it its type. */
export function decodeValue<T>(schema: Schema<T>, value: unknown): T {
  return decode(schema, value, { path: [] }) as T;
}

/** Writes a value as the JSON that a peer reads. */
export function encodeJson<T>(schema: Schema<T>, value: T): Uint8Array {
  return new TextEncoder().encode(stringifyJsonWithBigInts(encodeValue(schema, value)));
}

/** The same value with the names and forms that it has on the wire. */
export function encodeValue<T>(schema: Schema<T>, value: T): unknown {
  return encode(schema, value);
}

function camelCase(name: string): string {
  return name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
}

function countProperties(value: JsonObject, maximum: number | undefined, place: Place): void {
  if (maximum !== undefined && Object.keys(value).length > maximum)
    fail(place, `more than ${maximum.toString()} names`);
}

function decode(rule: SchemaRule, value: unknown, place: Place): unknown {
  switch (rule.type) {
    case 'array':
      return decodeArray(rule, value, place);
    case 'boolean':
      return typeof value === 'boolean' ? value : fail(place, 'value must be a boolean');
    case 'integer':
      return decodeInteger(rule, value, place);
    case 'json':
      return decodeRaw(rule, value, place);
    case 'number':
      return decodeNumber(rule, value, place);
    case 'object':
      return decodeObject(rule, value, place);
    case 'string':
      return decodeString(rule, value, place);
  }
}

function decodeArray({ items, maxItems = Infinity, minItems = 0 }: ArrayRule, value: unknown, place: Place): unknown {
  if (!Array.isArray(value)) return fail(place, 'value must be an array');
  if (value.length < minItems) fail(place, `fewer than ${minItems.toString()} items`);
  if (value.length > maxItems) fail(place, `more than ${maxItems.toString()} items`);
  return value.map((item, index) => decode(items, item, { ...place, path: [...place.path, index.toString()] }));
}

function decodeBase64(text: string, place: Place): unknown {
  // Only the usual form is taken: with its padding, and without anything in between.
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) {
    return fail(place, 'value is no Base64');
  }
  return new Uint8Array(getBase64Encoder().encode(text));
}

function decodeInteger({ as, maximum, minimum }: IntegerRule, value: unknown, place: Place): unknown {
  if (typeof value !== 'bigint') return fail(place, 'value must be an integer');
  if (value < minimum) fail(place, `number must be at least ${minimum.toString()}`);
  if (value > maximum) fail(place, `number must be at most ${maximum.toString()}`);
  return as === 'number' ? Number(value) : value;
}

function decodeNumber({ maximum = Infinity, minimum = -Infinity }: NumberRule, value: unknown, place: Place): unknown {
  // The parser gives a bigint for a number without a fraction.
  if (typeof value !== 'bigint' && typeof value !== 'number') return fail(place, 'value must be a number');
  const number = Number(value);
  if (!(number >= minimum && number <= maximum)) fail(place, 'number is out of range');
  return number;
}

function decodeObject({ isClosed, properties, required }: ObjectRule, value: unknown, place: Place): unknown {
  if (!isObject(value)) return fail(place, 'value must be an object');
  for (const name of required) if (!Object.hasOwn(value, name)) fail(place, `property "${name}" is missing`);
  if (isClosed === true) refuseOtherCase(value, Object.keys(properties), place);

  return Object.fromEntries(
    Object.entries(properties)
      .filter(([name]) => Object.hasOwn(value, name))
      .map(([name, rule]) => {
        return [camelCase(name), decode(rule, value[name], { ...place, path: [...place.path, name] })];
      }),
  );
}

function decodeRaw({ isRaw, maxProperties }: JsonRule, value: unknown, place: Place): unknown {
  if (!isObject(value)) return fail(place, 'value must be an object');
  countProperties(value, maxProperties, place);
  if (isRaw !== true) return value;

  const raw = place.source && rawMember(place.source, place.path);
  return raw ?? fail(place, 'the bytes of the value are not known');
}

function decodeString(rule: StringRule, value: unknown, place: Place): unknown {
  if (typeof value !== 'string') return fail(place, 'value must be a string');

  const { as, enum: allowed, maxLength = Infinity, minLength = 0, pattern } = rule;
  if (value.length < minLength) fail(place, `minimum string length is ${minLength.toString()}`);
  if (value.length > maxLength) fail(place, `maximum string length is ${maxLength.toString()}`);
  if (pattern && !pattern.test(value)) fail(place, `string doesn't match the regular expression "${pattern.source}"`);
  if (allowed && !allowed.includes(value)) fail(place, 'value is not one of the allowed values');

  if (as === 'address') return isAddress(value) ? value : fail(place, 'value is no address');
  return as === 'bytes' ? decodeBase64(value, place) : value;
}

function encode(rule: SchemaRule, value: unknown): unknown {
  if (rule.type === 'object' && isObject(value)) {
    return Object.fromEntries(
      Object.entries(rule.properties)
        .map(([name, part]) => ({ name, part, value: value[camelCase(name)] }))
        .filter((entry) => entry.value !== undefined)
        .map(({ name, part, value: item }) => [name, encode(part, item)]),
    );
  }
  if (rule.type === 'array' && Array.isArray(value)) return value.map((item) => encode(rule.items, item));
  if (rule.type === 'string' && rule.as === 'bytes') return getBase64Decoder().decode(value as ReadonlyUint8Array);
  return value;
}

function fail({ path }: Place, reason: string): never {
  throw new InvalidResponseError(`at /${path.join('/')}: ${reason}`);
}

function fold(name: string): string {
  return name.toUpperCase().toLowerCase();
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function refuseOtherCase(value: JsonObject, known: readonly string[], place: Place): void {
  const folded = new Set(known.map(fold));
  for (const name of Object.keys(value)) {
    if (!known.includes(name) && folded.has(fold(name))) {
      fail(place, `property ${JSON.stringify(name)} is unsupported`);
    }
  }
}
