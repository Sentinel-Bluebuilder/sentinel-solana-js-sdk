import { readFileSync } from 'node:fs';

import { createNoopSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { newSentinel } from '../../src/sdk/sdk.js';
import { addressOf, FakeAccounts } from '../support/fake-accounts.js';

interface Field {
  readonly name: string;
  readonly type?: unknown;
}

interface Shape {
  readonly fields?: readonly Field[];
  readonly variants?: readonly { readonly fields?: readonly Field[] }[];
}

const MARKS: Readonly<Record<string, string>> = { bytes: '=', i64: '+', u16: '*', u32: '*', u64: '+', u8: '*' };
const NETWORK = { mint: addressOf(3), name: 'devnet', programId: addressOf(77) } as const;
const signer = createNoopSigner(addressOf(1));
const [node, plan, provider] = [addressOf(7), addressOf(8), addressOf(6)];
const { admin, operator, user } = newSentinel({ network: NETWORK, rpc: new FakeAccounts().rpc });
const idl = JSON.parse(readFileSync('idl/dvpn.json', 'utf8')) as {
  readonly instructions: readonly { readonly accounts: readonly Field[]; readonly args: readonly Field[] }[];
  readonly types: readonly { readonly name: string; readonly type: Shape }[];
};
const camel = (name: string): string => name.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
const planInput = { planId: new Uint8Array(32), price: 5n, provider, signer };
const wrong = (input: object): never => input as never;

describe('T4/field-table', () => {
  const listed = (/`(__kind [^`]*)`/.exec(readFileSync('src/sdk/build.ts', 'utf8'))?.[1] ?? '').trim().split(/\s+/);

  /** The mark that a type of the program has to have. */
  function markOf(type: unknown): string {
    if (type === undefined || typeof type === 'string') return MARKS[type ?? 'account'] ?? '';
    const { array, option, vec } = type as {
      readonly array?: readonly unknown[];
      readonly option?: unknown;
      readonly vec?: unknown;
    };
    return array === undefined ? markOf(option ?? vec ?? 'none') : `=${String(array[1])}`;
  }

  it('has each field of the program with its kind, and only those', () => {
    const outer = idl.instructions.flatMap(({ accounts, args }) => [...accounts, ...args]);
    const used = idl.types.filter(({ name }) => ['NodePrices', 'PositionTerms', 'Voucher'].includes(name));
    const inner = used.flatMap(({ type }) => [
      ...(type.fields ?? []),
      ...(type.variants ?? []).flatMap(({ fields }) => fields ?? []),
    ]);
    expect(inner).toHaveLength(7);
    const fields = [...outer, ...inner].map(({ name, type }) => camel(name) + markOf(type));
    expect([...listed].sort()).toEqual([...new Set([...fields, '__kind', 'subjects'])].sort());
  });
});

describe('T4/no-field-is-guessed', () => {
  it.each([
    ['pausedMask', () => admin.setPausedMask(wrong({ authority: signer }))],
    ['pausedMask', () => admin.setPausedMask(wrong({ authority: signer, pausedMask: null }))],
    ['dataCapGb', () => operator.openPlan(wrong({ ...planInput, durationSeconds: 1, maxConnections: 1 }))],
    ['maxConnections', () => operator.openPlan(wrong({ ...planInput, dataCapGb: 1, durationSeconds: 1 }))],
  ])('%s: a number that is missing is not 0', async (name, build) => {
    await expect(build()).rejects.toThrow(`${name} is missing`);
  });

  it.each([Number.NaN, 1.9, Infinity, '', ' ', '5', 'all', false, true, [], [7n], {}, () => 5])(
    '%o is no number',
    async (value) => {
      const updating = operator.updatePlan(wrong({ plan, price: value, provider, signer }));
      await expect(updating).rejects.toThrow('price is no usable value');
      const pausing = admin.setPausedMask(wrong({ authority: signer, pausedMask: value }));
      await expect(pausing).rejects.toThrow('pausedMask is no usable value');
    },
  );

  it.each([
    ['nodeId', '07'.repeat(32)],
    ['nodeId', Object.fromEntries(new Uint8Array(32).entries())],
    ['nodeId', new ArrayBuffer(32)],
    ['nodeId', new Uint16Array(16)],
    ['nodeId', new Uint8Array(3)],
    ['nodeId', new Uint8Array(40)],
    ['country', 'US'],
    ['uri', 'https://node.example'],
  ])('%s: %j is refused, not made into other bytes', async (name, value) => {
    const [bond, country, nodeId, uri] = [1n, new Uint8Array(2), new Uint8Array(32), new Uint8Array(3)];
    const prices = { channelPricePerGb: 1n, channelPricePerHour: 1n, leasePricePerHour: 1n };
    const good = { bond, country, nodeId, owner: signer.address, prices, protocols: 1, provider, signer, uri };
    await expect(operator.openNode(wrong(good))).resolves.toBeDefined();
    await expect(operator.openNode(wrong({ ...good, [name]: value }))).rejects.toThrow(`${name} is no usable value`);
    const misspelt = { ...prices, channelPricePerGB: 1n };
    await expect(operator.openNode(wrong({ ...good, prices: misspelt }))).rejects.toThrow(
      'channelPricePerGB is not known',
    );
  });

  it.each([
    ['signature', { cumulativeAmount: 1n, signature: 'q'.repeat(88) }],
    ['signature', { cumulativeAmount: 1n, signature: new Uint8Array(63) }],
    ['cumulativeAmount', { cumulativeAmount: ' ', signature: new Uint8Array(64) }],
  ])('a voucher with a wrong %s is refused', async (name, voucher) => {
    const redeeming = operator.redeemChannelVouchers(wrong({ node, signer, subjects: [plan], vouchers: [voucher] }));
    await expect(redeeming).rejects.toThrow(`${name} is no usable value`);
  });

  it('a misspelt name is refused by every kind of builder', async () => {
    const base = { owner: signer.address, signer };
    const builds = [
      operator.listNode(wrong({ node, rentPayr: signer, signer })),
      user.fundChannels(wrong({ ...base, amounts: [1n], rentPayr: signer, subjects: [node] })),
      operator.updatePlan(wrong({ plan, provider, rentPayr: signer, signer })),
    ];
    for (const build of builds) await expect(build).rejects.toThrow('rentPayr is not known');
  });

  it('a change leaves what is undefined or null as it is, and 0 is a value', async () => {
    const none = { __option: 'None' };
    const read = async (input: object): Promise<unknown> =>
      dvpn.getUpdatePlanInstructionDataDecoder().decode((await operator.updatePlan(wrong(input))).data as Uint8Array);
    const base = { plan, provider, signer };
    const same = { dataCapGb: none, durationSeconds: none, maxConnections: none, price: none };
    expect(await read({ ...base, dataCapGb: undefined, maxConnections: null, price: undefined })).toMatchObject(same);
    const zero = { __option: 'Some', value: 0 };
    expect(await read({ ...base, maxConnections: 0 })).toMatchObject({ ...same, maxConnections: zero });
  });

  it.each([
    ['ownr', { escrow: 1n, node, ownr: node, signer, terms: { kind: 'stream', maxRatePerHour: 1n } }],
    ['terms.kind', { escrow: 1n, node, signer, terms: { kind: 'Stream', maxRatePerHour: 1n } }],
  ])('the check of a channel refuses a wrong %s', async (name, query) => {
    await expect(user.checkChannel(wrong(query))).rejects.toThrow(name);
  });

  it('the check of a plan refuses a wrong name', async () => {
    await expect(user.checkSubscription(wrong({ maxPrice: 1n, ownr: node, plan, signer }))).rejects.toThrow('ownr');
  });
});
