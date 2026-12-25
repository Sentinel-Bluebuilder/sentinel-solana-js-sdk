import { createSolanaRpcFromTransport, getU8Decoder, type Address } from '@solana/kit';
import { beforeEach, describe, expect, it } from 'vitest';

import * as core from '../../src/core/fetch.js';
import { addressOf, FakeAccounts } from '../support/fake-accounts.js';

const OWNER = addressOf(1);
const A = addressOf(2);
const B = addressOf(3);
const NONE = addressOf(4);
const KIND = 9;

let fake: FakeAccounts;
let reader: core.AccountReader<number>;

/** An account of the kind of these tests: its discriminator, then the value. */
const data = (value: number, ...rest: readonly number[]): Uint8Array => Uint8Array.of(KIND, value, ...rest);

beforeEach(() => {
  fake = new FakeAccounts();
  reader = readerOf(2);
});

function readerOf(size: number, commitment?: 'finalized', rpc = fake.rpc): core.AccountReader<number> {
  const decoder = getU8Decoder();
  return new core.AccountReader(
    { commitment, programId: OWNER, rpc },
    {
      decoder: { ...decoder, decode: (bytes, offset = 0) => decoder.decode(bytes, offset + 1) },
      discriminator: Uint8Array.of(KIND),
      name: 'test',
      size,
    },
  );
}

const valuesOf = (accounts: readonly core.Keyed<number>[]): readonly (readonly [Address, number])[] =>
  accounts.map(({ address, value }) => [address, value]);

describe('T1/core-fetch (T1/go/core/fetch/TestFetch, T1/go/core/fetch/TestFindAccounts, T4/failed-read-throws)', () => {
  it('gives the value, the address and the slot', async () => {
    fake.set(A, OWNER, data(7));
    fake.slot = 42;
    expect(await reader.fetch(A)).toEqual({ address: A, slot: 42n, value: 7 });
  });

  it('asks for the commitment it was made with', async () => {
    fake.set(A, OWNER, data(7));
    for (const each of [reader, readerOf(2, 'finalized')]) {
      await each.fetch(A);
      await each.fetchBatch([A]);
      await each.find();
    }
    // Kit asks for "confirmed" by itself, and leaves out "finalized", which is what a server takes without a word.
    const commitments = fake.requests.map(({ config }) => config.commitment);
    expect(commitments).toEqual(['confirmed', 'confirmed', 'confirmed', undefined, undefined, undefined]);
  });

  it('tells a missing account, a foreign one and one of another kind apart', async () => {
    fake.set(A, NONE, data(7));
    fake.set(B, OWNER, Uint8Array.of(KIND + 1, 7));
    await expect(reader.fetch(NONE)).rejects.toThrow(core.AccountNotFoundError);
    await expect(reader.fetch(A)).rejects.toThrow(core.OwnerMismatchError);
    await expect(reader.fetch(B)).rejects.toThrow(core.InvalidAccountError);
    fake.set(B, OWNER, Uint8Array.of(KIND));
    await expect(reader.fetch(B)).rejects.toThrow(core.InvalidAccountError);
  });

  it.each(['getAccountInfo', 'getMultipleAccounts', 'getProgramAccounts'])(
    'never takes a failed %s for a missing account',
    async (method) => {
      const cause = new Error('no answer');
      fake.fault = () => cause;
      const reads: Record<string, () => Promise<unknown>> = {
        getAccountInfo: () => reader.fetch(A),
        getMultipleAccounts: () => reader.fetchMaybeBatch([A]),
        getProgramAccounts: () => reader.find(),
      };
      const error: unknown = await reads[method]?.().catch((reason: unknown) => reason);
      expect(error).toMatchObject({ cause });
      expect((error as Error).message).toMatch(/^(fetching|finding) .*: no answer$/);
      expect(fake.requests.map((request) => request.method)).toEqual([method]);
    },
  );

  it('gives up with the signal', async () => {
    fake.set(A, OWNER, data(7));
    const signal = AbortSignal.abort(new Error('enough'));
    await expect(reader.fetch(A, { signal })).rejects.toThrow('enough');
    await expect(reader.fetchBatch([A], { signal })).rejects.toThrow('enough');
    await expect(reader.find([], { signal })).rejects.toThrow('enough');
  });
});

describe('T1/batch-101-addresses', () => {
  it('needs two calls and keeps the order', async () => {
    const addresses = Array.from({ length: 101 }, (_, i) => addressOf(200 - i, 1));
    addresses.forEach((address, i) => {
      fake.set(address, OWNER, data(i));
    });
    expect(valuesOf(await reader.fetchBatch(addresses))).toEqual(addresses.map((address, i) => [address, i]));
    expect(fake.requests.map(({ target }) => target.length)).toEqual([100, 1]);

    await reader.fetchBatch(addresses.slice(0, 100));
    expect(fake.requests).toHaveLength(3);
    expect(await reader.fetchBatch([])).toEqual([]);
    expect(fake.requests).toHaveLength(3);
  });

  it('gives nothing when only the second call fails', async () => {
    const addresses = Array.from({ length: 150 }, (_, i) => addressOf(i + 1, 1));
    for (const address of addresses) fake.set(address, OWNER, data(1));
    fake.fault = () => (fake.requests.length === 2 ? new Error('second call lost') : undefined);
    await expect(reader.fetchBatch(addresses)).rejects.toThrow('fetching 50 accounts: second call lost');
    fake.requests.length = 0;
    await expect(reader.fetchMaybeBatch(addresses)).rejects.toThrow('second call lost');
    fake.fault = () =>
      fake.requests.length === 2 ? { result: { context: { slot: 99 }, value: Array(50).fill(null) } } : undefined;
    fake.requests.length = 0;
    await expect(reader.fetchMaybeBatch(addresses, { minContextSlot: 100n })).rejects.toThrow(core.ServerBehindError);
  });

  it.each([
    ['no slot', {}],
    ['null as its slot', { slot: null }],
    ['a text as its slot', { slot: '900' }],
  ])('refuses an answer with %s when a slot was asked for (T4/answer-without-a-slot)', async (_, context) => {
    const account = { data: ['', 'base64'], owner: OWNER };
    const answers = { getAccountInfo: account, getMultipleAccounts: [account], getProgramAccounts: [] };
    const options = { minContextSlot: 5n };
    for (const [value, read] of [
      [answers.getAccountInfo, () => reader.fetch(A, options)],
      [answers.getMultipleAccounts, () => reader.fetchBatch([A], options)],
      [answers.getProgramAccounts, () => reader.find([], options)],
    ] as const) {
      fake.fault = () => ({ result: { context, value } });
      await expect(read()).rejects.toThrow(core.ServerBehindError);
    }
  });

  it('refuses an answer with another number of accounts', async () => {
    fake.fault = () => ({ result: { context: { slot: 1 }, value: [null] } });
    await expect(reader.fetchMaybeBatch([A, B])).rejects.toThrow('expected 2 accounts, got 1');
  });
});

describe('T1/batch-one-missing (T1/go/core/fetch/TestFetchBatch)', () => {
  it('fails as a whole, or has a null in its place', async () => {
    fake.set(A, OWNER, data(1));
    fake.set(B, OWNER, data(2));
    await expect(reader.fetchBatch([A, NONE, B])).rejects.toThrow(core.AccountNotFoundError);
    const found = await reader.fetchMaybeBatch([A, NONE, B]);
    expect(found.map((account) => account?.value ?? null)).toEqual([1, null, 2]);
  });

  it('does not hide a foreign account', async () => {
    fake.set(A, NONE, data(1));
    await expect(reader.fetchMaybeBatch([A])).rejects.toThrow(core.OwnerMismatchError);
  });
});

describe('the options of a read', () => {
  it('a name that is not known is refused, or an old answer would pass as a fresh one', async () => {
    fake.set(A, OWNER, data(1));
    const options = { minContextSlt: 5n } as object;
    const reads = [
      reader.fetch(A, options),
      reader.fetchBatch([A], options),
      reader.fetchMaybeBatch([A], options),
      reader.find([], options),
    ];
    // All at once: one that waits for its turn would be an error that nobody handles.
    await Promise.all(
      reads.map((read) => expect(read).rejects.toThrow('invalid configuration: minContextSlt is not known')),
    );
    expect(fake.requests).toEqual([]);
    await expect(reader.fetch(A, { minContextSlot: undefined, signal: undefined })).resolves.toHaveProperty(
      'address',
      A,
    );
  });
});

describe('T4/reads-ask-base64', () => {
  it('in every read of accounts', async () => {
    fake.set(A, OWNER, data(1));
    await reader.fetch(A);
    await reader.fetchBatch([A]);
    await reader.fetchMaybeBatch([A, B]);
    await reader.find();
    expect(fake.requests.map(({ config, method }) => [method, config.encoding])).toEqual([
      ['getAccountInfo', 'base64'],
      ['getMultipleAccounts', 'base64'],
      ['getMultipleAccounts', 'base64'],
      ['getProgramAccounts', 'base64'],
    ]);
  });
});

describe('T4/call-budget', () => {
  it('a read takes one call, and a batch one for each 100 addresses', async () => {
    const callsOf = async (read: () => Promise<unknown>): Promise<number> => {
      const before = fake.requests.length;
      await read();
      return fake.requests.length - before;
    };
    fake.set(A, OWNER, data(1));
    const many = (count: number): Address[] => Array.from({ length: count }, () => A);
    expect(await callsOf(() => reader.fetch(A))).toBe(1);
    expect(await callsOf(() => reader.find())).toBe(1);
    expect(await callsOf(() => reader.fetchBatch([]))).toBe(0);
    expect(await callsOf(() => reader.fetchBatch(many(100)))).toBe(1);
    expect(await callsOf(() => reader.fetchMaybeBatch(many(101)))).toBe(2);
    expect(await callsOf(() => reader.fetchMaybeBatch(many(250)))).toBe(3);
  });
});

describe('T4/size-filter-on-wire', () => {
  const filter = (offset: number, value: number): core.Memcmp => ({ bytes: Uint8Array.of(value), offset });

  it('takes bytes of the right length only', () => {
    expect(core.exactBytes(Uint8Array.of(1, 2), 2)).toEqual(Uint8Array.of(1, 2));
    for (const wrong of [[], [1], [1, 2, 3]]) {
      expect(() => core.exactBytes(Uint8Array.from(wrong), 2)).toThrow(RangeError);
    }
  });

  it('sends the kind and the size', async () => {
    fake.set(A, OWNER, data(5));
    fake.set(B, OWNER, data(6));
    fake.set(NONE, OWNER, data(5, 0));
    fake.slot = 42;
    expect(await reader.find([filter(1, 5)])).toEqual([{ address: A, slot: 42n, value: 5 }]);
    expect(fake.requests[0]?.config.filters).toEqual([
      { memcmp: { bytes: 'A', encoding: 'base58', offset: 0 } },
      { memcmp: { bytes: '6', encoding: 'base58', offset: 1 } },
      { dataSize: 2 },
    ]);
  });

  it('sends at most four filters and checks the rest itself', async () => {
    fake.set(A, OWNER, data(1, 2, 3, 4, 5));
    fake.set(B, OWNER, data(1, 2, 3, 9, 5));
    fake.set(NONE, OWNER, data(1, 2, 3, 4, 5, 6));
    const filters = [filter(1, 1), filter(2, 2), filter(3, 3), filter(4, 4)];
    expect(valuesOf(await readerOf(6).find(filters))).toEqual([[A, 1]]);
    expect(fake.requests[0]?.config.filters).toHaveLength(4);
    expect(fake.requests[0]?.config.filters?.every(({ memcmp }) => memcmp !== undefined)).toBe(true);

    await readerOf(6).find(filters.slice(0, 2));
    expect(fake.requests[1]?.config.filters?.at(-1)).toEqual({ dataSize: 6 });
  });

  it('does not rely on the server', async () => {
    fake.ignoresFilters = true;
    fake.set(A, OWNER, data(5));
    fake.set(B, OWNER, data(6));
    fake.set(NONE, OWNER, Uint8Array.of(KIND + 1, 5));
    expect(valuesOf(await reader.find([filter(1, 5)]))).toEqual([[A, 5]]);
    expect(valuesOf(await reader.find())).toHaveLength(2);
  });
});

describe('T4/answer-from-older-slot (T4/old-slot-answer)', () => {
  const reads: readonly (readonly [string, (options: core.FetchOptions) => Promise<unknown>])[] = [
    ['fetch', (options) => reader.fetch(A, options)],
    ['fetchBatch', (options) => reader.fetchBatch([A], options)],
    ['fetchMaybeBatch', (options) => reader.fetchMaybeBatch([A], options)],
    ['find', (options) => reader.find([], options)],
  ];

  it.each(reads)('%s: is an error, never a state', async (_, read) => {
    fake.set(A, OWNER, data(5));
    fake.slot = 99;
    await expect(read({ minContextSlot: 100n })).rejects.toThrow(core.ServerBehindError);
    expect(fake.requests[0]?.config.minContextSlot).toBe(100);

    fake.slot = 100;
    await expect(read({ minContextSlot: 100n })).resolves.toBeDefined();
    await read({});
    expect(fake.requests[2]?.config).not.toHaveProperty('minContextSlot');
  });

  it('is told before "there is none"', async () => {
    await expect(reader.fetch(A, { minContextSlot: 101n })).rejects.toThrow(core.ServerBehindError);
  });
});

describe('T4/slot-is-a-bigint', () => {
  it.each([null, 5, '5', Number.NaN])('%j is refused before anything is asked', async (slot) => {
    fake.set(A, OWNER, data(1));
    const options = { minContextSlot: slot as never };
    const reads = [
      reader.fetch(A, options),
      reader.fetchBatch([A], options),
      reader.fetchMaybeBatch([A], options),
      reader.find([], options),
    ];
    await Promise.all(reads.map((read) => expect(read).rejects.toThrow('minContextSlot is not a bigint')));
    expect(fake.requests).toEqual([]);
  });
});

describe('T4/answer-without-the-account', () => {
  it('is an error, and does not mean that there is none', async () => {
    const answer = { id: '1', jsonrpc: '2.0', result: { context: { slot: 9n } } };
    const rpc = createSolanaRpcFromTransport(() => Promise.resolve(answer as never));
    const error: unknown = await readerOf(2, undefined, rpc)
      .fetch(A)
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(core.AccountNotFoundError);
    expect((error as Error).message).toContain(`says nothing about account ${A}`);
  });
});
