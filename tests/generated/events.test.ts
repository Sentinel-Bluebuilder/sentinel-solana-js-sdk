import { readFileSync } from 'node:fs';

import { getAddressDecoder } from '@solana/kit';
import type { ReadonlyUint8Array } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';

type FieldType = string | { readonly array: readonly ['u8', number] };

interface Idl {
  readonly events: readonly { readonly discriminator: readonly number[]; readonly name: string }[];
  readonly types: readonly {
    readonly name: string;
    readonly type: { readonly fields: readonly { readonly name: string; readonly type: FieldType }[] };
  }[];
}

type Parse = (data: ReadonlyUint8Array) => unknown;

const NUMBER_BYTES: Readonly<Record<string, number>> = { i64: 8, u16: 2, u32: 4, u64: 8, u8: 1 };
const PUBKEY_BYTES = 32;
const URI = new TextEncoder().encode('https://node.example');

const PROGRAMS = [
  ['distributor', distributor, distributor.parseDistributorEvent, 2],
  ['dvpn', dvpn, dvpn.parseDvpnEvent, 49],
] as const;

const camel = (name: string): string => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

/** The bytes of a field as the program writes them, and the value they stand for. No two fields start alike. */
function fieldOf(type: FieldType, seed: number): readonly [Uint8Array, unknown] {
  const bytesOf = (length: number): Uint8Array => Uint8Array.from({ length }, (_, i) => (seed + i) % 256);
  if (typeof type !== 'string') {
    const bytes = bytesOf(type.array[1]);
    return [bytes, bytes];
  }
  if (type === 'pubkey') {
    const bytes = bytesOf(PUBKEY_BYTES);
    return [bytes, getAddressDecoder().decode(bytes)];
  }
  if (type === 'bool') return [Uint8Array.of(1), true];
  if (type === 'bytes') return [Uint8Array.of(URI.length, 0, 0, 0, ...URI), URI];

  const length = NUMBER_BYTES[type];
  if (length === undefined) throw new Error(`a field of an unknown type: ${type}`);
  const bytes = bytesOf(length);
  const value = bytes.reduceRight((sum, byte) => sum * 256n + BigInt(byte), 0n);
  return [bytes, length === 8 ? value : Number(value)];
}

describe.each(PROGRAMS)('T2/%s/events', (program, client, parseAny, count) => {
  const idl = JSON.parse(readFileSync(`idl/${program}.json`, 'utf8')) as Idl;
  const functions = new Map(Object.entries(client) as [string, unknown][]);
  const parserOf = (name: string): Parse => functions.get(`parse${name}Event`) as Parse;

  it.each(idl.events)('$name: every field is read from the bytes of the program', ({ discriminator, name }) => {
    const fields = idl.types.find((type) => type.name === name)?.type.fields ?? [];
    const parts = fields.map(({ type }, i) => fieldOf(type, 7 * i + 1));
    const data = Uint8Array.from([...discriminator, ...parts.flatMap(([bytes]) => [...bytes])]);
    const want = Object.fromEntries(fields.map((field, i) => [camel(field.name), parts[i]?.[1]]));

    expect(fields.length).toBeGreaterThan(0);
    expect(parserOf(name)(data)).toEqual(want);
    expect(parseAny(data)).toEqual({ data: want, name });
    expect(() => parserOf(name)(data.slice(0, -1))).toThrow();
  });

  it.each(idl.events)('$name: the bytes of another event are refused', ({ discriminator, name }) => {
    const other = Uint8Array.from([
      ...discriminator.slice(0, -1),
      (discriminator.at(-1) ?? 0) ^ 1,
      ...new Uint8Array(512),
    ]);
    expect(() => parserOf(name)(other)).toThrow('discriminators');
    expect(parseAny(other)).toBeUndefined();
  });

  it('has no parser that was not compared', () => {
    const parsers = [...functions.keys()].filter(
      (key) => /^parse\w+Event$/.test(key) && functions.get(key) !== parseAny,
    );
    expect(parsers.sort()).toEqual(idl.events.map(({ name }) => `parse${name}Event`).sort());
    expect(parsers).toHaveLength(count);
  });
});
