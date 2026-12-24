import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';

interface Named {
  readonly name: string;
  readonly discriminator: readonly number[];
}

interface Interface {
  readonly accounts: readonly Named[];
  readonly events: readonly Named[];
  readonly instructions: readonly Named[];
}

const programs = [
  ['distributor', distributor],
  ['dvpn', dvpn],
] as const;

describe.each(programs)('T10/generated-discriminators: %s', (name, client) => {
  const idl = JSON.parse(readFileSync(`idl/${name}.json`, 'utf8')) as Interface;
  const constants = new Map(Object.entries(client).map(([key, value]) => [key, value as unknown]));

  it.each([
    ...idl.instructions.map((item) => [item.name, item.discriminator] as const),
    ...idl.accounts.map((item) => [item.name, item.discriminator] as const),
    ...idl.events.map((item) => [item.name, item.discriminator] as const),
  ])('carries the discriminator of %s', (item, discriminator) => {
    const constant = item.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
    const found = [`${constant}_DISCRIMINATOR`, `${constant}_EVENT_DISCRIMINATOR`]
      .map((key) => constants.get(key))
      .filter((value) => value instanceof Uint8Array);
    expect(found.map((value) => [...value])).toContainEqual([...discriminator]);
  });
});
