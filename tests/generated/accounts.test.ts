// The accounts of both programs as Go writes them: read here, compared field by field, and written again.
import { readFileSync } from 'node:fs';

import type { Codec } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { GoValues, type Idl } from '../support/go-values.js';
import { fromHex, readVectors, toHex } from '../vectors.js';

interface AccountVector {
  readonly account: string;
  readonly case: string;
  readonly data: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

const PROGRAMS = [
  ['distributor', distributor],
  ['dvpn', dvpn],
] as const;
const CASES = [
  'smallest',
  'each long number is 1',
  'each long number is 2^53 + 1',
  'largest',
  'each field has its own value',
];
const DISCRIMINATOR_BYTES = 8;

describe.each(PROGRAMS)('T2/%s/account', (program, client) => {
  const idl = JSON.parse(readFileSync(`idl/${program}.json`, 'utf8')) as Idl;
  const reader = new GoValues(idl);
  const exported = new Map<string, unknown>(Object.entries(client));
  const vectors = readVectors<AccountVector>(`accounts-${program}`);

  it('knows every account of the program', () => {
    expect([...new Set(vectors.map(({ account }) => account))]).toEqual(idl.accounts.map(({ name }) => name));
  });

  it.each(idl.accounts)('$name', ({ name }) => {
    const type = idl.types.find((item) => item.name === name)?.type;
    const codec = (exported.get(`get${name}Codec`) as () => Codec<Record<string, unknown>>)();
    const own = vectors.filter(({ account }) => account === name);
    expect(own.map((vector) => vector.case)).toEqual(CASES);

    for (const vector of own) {
      const data = fromHex(vector.data);
      const { discriminator, ...found } = codec.decode(data);
      expect(discriminator, vector.case).toEqual(data.slice(0, DISCRIMINATOR_BYTES));
      expect(found, vector.case).toEqual(reader.fields(type?.fields ?? [], vector.fields));
      expect(toHex(codec.encode(found)), vector.case).toBe(vector.data);
    }
  });
});

it('T2/account-kinds: the vectors have each kind of a vesting schedule', () => {
  const kinds = readVectors<AccountVector>('accounts-distributor')
    .filter(({ account }) => account === 'VestingState')
    .map(({ fields }) => (fields['Schedule'] as { readonly Kind: number }).Kind);
  expect([...new Set(kinds)].sort()).toEqual([
    distributor.ScheduleKind.Continuous,
    distributor.ScheduleKind.Delayed,
    distributor.ScheduleKind.Periodic,
  ]);
});
