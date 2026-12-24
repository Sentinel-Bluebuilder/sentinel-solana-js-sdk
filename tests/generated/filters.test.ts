import { readFileSync } from 'node:fs';

import { getAddressDecoder, type Encoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import type { Memcmp } from '../../src/core/fetch.js';
import * as distributorFilters from '../../src/generated/distributor/filters/index.js';
import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpnFilters from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';

type IdlType = string | { readonly array?: readonly [IdlType, number]; readonly defined?: { readonly name: string } };

interface Idl {
  readonly accounts: readonly { readonly name: string }[];
  readonly types: readonly {
    readonly name: string;
    readonly type: { readonly fields: readonly { readonly name: string; readonly type: IdlType }[] };
  }[];
}

type Filter = (value: unknown) => Memcmp;

const DISCRIMINATOR_BYTES = 8;
const BYTE = 0xff;

const addressOf = (byte: number): unknown => getAddressDecoder().decode(new Uint8Array(32).fill(byte));

/** For each type, a value of zeros, and one in which every byte is another. */
const VALUES: Readonly<Record<string, readonly [unknown, unknown]>> = {
  bool: [false, true],
  bytes: [new Uint8Array(), undefined],
  i64: [0n, -1n],
  pubkey: [addressOf(0), addressOf(BYTE)],
  string: ['', undefined],
  u16: [0, 2 ** 16 - 1],
  u32: [0, 2 ** 32 - 1],
  u64: [0n, 2n ** 64n - 1n],
  u8: [0, BYTE],
};

const PROGRAMS = [
  ['distributor', distributor, distributorFilters, 14],
  ['dvpn', dvpn, dvpnFilters, 138],
] as const;

const camel = (name: string): string => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

function valuesOf(type: IdlType): readonly [unknown, unknown] {
  if (typeof type === 'string') return VALUES[type] ?? [undefined, undefined];
  if (type.defined) return [{ endAt: 0n, kind: 0, periods: [], startAt: 0n, total: 0n }, undefined];
  const [item, length] = type.array ?? ['u8', 0];
  if (item === 'u8') return [new Uint8Array(length), new Uint8Array(length).fill(BYTE)];
  return [Array.from({ length }, () => valuesOf(item)[0]), undefined];
}

describe.each(PROGRAMS)('T2/%s/filters', (program, client, filters, count) => {
  const idl = JSON.parse(readFileSync(`idl/${program}.json`, 'utf8')) as Idl;
  const exported = new Map<string, unknown>(Object.entries(client));
  const functions = new Map<string, Filter>(Object.entries(filters) as [string, Filter][]);
  const tested: string[] = [];

  it.each(idl.accounts.map(({ name }) => name))('%s: each filter is where the encoder writes the field', (account) => {
    const fields = idl.types.find(({ name }) => name === account)?.type.fields ?? [];
    const encoder = (exported.get(`get${account}Encoder`) as () => Encoder<unknown>)();
    const zeros = Object.fromEntries(fields.map(({ name, type }) => [camel(name), valuesOf(type)[0]]));
    const base = encoder.encode(zeros);
    const own = account.charAt(0).toLowerCase() + account.slice(1);

    for (const { name, type } of fields) {
      const field = camel(name);
      const key = `${name.startsWith(`${own}_`) ? field : own + field.charAt(0).toUpperCase() + field.slice(1)}Filter`;
      const filter = functions.get(key);
      if (filter === undefined) continue;
      tested.push(key);

      const value = valuesOf(type)[1];
      const data = encoder.encode({ ...zeros, [field]: value });
      const changed = [...data.keys()].filter((i) => data[i] !== base[i]);
      const { bytes, offset } = filter(value);
      expect(changed, key).toEqual(Array.from(bytes, (_, i) => offset + i));
      expect([...data.slice(offset, offset + bytes.length)], key).toEqual([...bytes]);
      expect(offset).toBeGreaterThanOrEqual(DISCRIMINATOR_BYTES);
    }
  });

  it('has no filter that was not compared', () => {
    expect(tested.sort()).toEqual([...functions.keys()].sort());
    expect(tested).toHaveLength(count);
  });
});

describe('T1/filter-of-wrong-length', () => {
  it.each([0, 31, 33])('refuses an id of %i bytes', (length) => {
    expect(() => dvpnFilters.channelIdFilter(new Uint8Array(length))).toThrow(RangeError);
  });

  it('refuses a number that does not fit', () => {
    expect(() => dvpnFilters.nodeStatusFilter(256)).toThrow();
    expect(() => dvpnFilters.channelEscrowFilter(2n ** 64n)).toThrow();
  });
});
