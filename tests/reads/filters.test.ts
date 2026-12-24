// Every filter of the program against devnet, reads only: it needs no wallet and pays nothing. It runs only when
// SENTINEL_READS is set, and takes about 8 minutes: one search in 3 seconds, as the public server allows few. Its own
// messages are counts and names of filters, and no address.
import { isDeepStrictEqual } from 'node:util';

import type { Address } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { AccountReader, Keyed, Memcmp } from '../../src/core/fetch.js';
import * as filters from '../../src/generated/dvpn/filters/index.js';
import { Client, defaultRpcConfig, newClient } from '../../src/index.js';

type Fields = Readonly<Record<string, unknown>>;
type Kind = keyof typeof READERS;

// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
const PAUSE_MS = 3_000;
/** An account can change or close while we look at it. */
const TRIES = 3;
/** The small ones first. */
const READERS = {
  config: 'configs',
  plan: 'plans',
  provider: 'providers',
  providerUnbonding: 'providerUnbondings',
  lease: 'leases',
  subscription: 'subscriptions',
  nodeUnbonding: 'nodeUnbondings',
  user: 'users',
  grant: 'grants',
  node: 'nodes',
  channel: 'channels',
} as const;

const functions = new Map(Object.entries(filters) as [string, (value: unknown) => Memcmp][]);
const proven = new Set<string>();
let client: Client;
let searches = 0;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

async function search(kind: Kind, by: readonly Memcmp[] = []): Promise<readonly Keyed<Fields>[]> {
  await pause();
  searches += 1;
  return (client[READERS[kind]] as unknown as AccountReader<Fields>).find(by);
}

/** `channelId` of a channel is found by `channelIdFilter`, and its `owner` by `channelOwnerFilter`. */
function filterNameOf(kind: Kind, field: string): string {
  const isNamed = field.startsWith(kind) && /^[A-Z]/.test(field.slice(kind.length));
  return `${isNamed ? field : kind + field.charAt(0).toUpperCase() + field.slice(1)}Filter`;
}

/** Whether the account is among those that have its value; every account that is found must have it. */
async function findsItself(kind: Kind, field: string, account: Keyed<Fields>): Promise<boolean> {
  const name = filterNameOf(kind, field);
  const filter = functions.get(name);
  if (filter === undefined) throw new Error(`there is no ${name}`);
  const value = account.value[field];
  const found = await search(kind, [filter(value)]);
  const others = found.filter((one) => !isDeepStrictEqual(one.value[field], value)).length;
  expect(others, `${name}: accounts with another value`).toBe(0);
  return found.some(({ address }) => address === account.address);
}

async function proves(kind: Kind, field: string, first: Keyed<Fields>): Promise<void> {
  let account: Keyed<Fields> | undefined = first;
  for (let tries = 1; account !== undefined; tries += 1) {
    if (await findsItself(kind, field, account)) return;
    if (tries === TRIES) throw new Error(`${filterNameOf(kind, field)} does not find the account of its value`);
    [account] = await search(kind);
  }
  throw new Error(`there is no ${kind} on devnet any more`);
}

const say = (text: string): boolean => process.stdout.write(`\n${text}\n`);

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T5/live-filters', { timeout: 300_000 }, () => {
  beforeAll(() => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    // The token is not looked at here.
    client = new Client({ network: { mint: PROGRAM, name: 'devnet', programId: PROGRAM }, rpc });
  });

  afterAll(() => {
    say(`${String(proven.size)} filters in ${String(searches)} searches`);
  });

  it.each(Object.keys(READERS) as Kind[])('%s: each filter finds an account by its own value', async (kind) => {
    const accounts = await search(kind);
    const [first] = accounts;
    if (first === undefined) throw new Error(`there is no ${kind} on devnet: its filters are not proven`);
    const fields = Object.keys(first.value).filter((field) => functions.has(filterNameOf(kind, field)));
    for (const field of fields) {
      await proves(kind, field, first);
      proven.add(filterNameOf(kind, field));
    }
    say(`${kind}: ${String(accounts.length)} accounts, ${String(fields.length)} filters`);
  });

  it('has left no filter out', () => {
    expect([...proven].sort()).toEqual([...functions.keys()].sort());
  });
});
