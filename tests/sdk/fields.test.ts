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

const NETWORK = { mint: addressOf(3), name: 'devnet', programId: addressOf(77) } as const;
const signer = createNoopSigner(addressOf(1));
const [node, plan, provider] = [addressOf(7), addressOf(8), addressOf(6)];
const { admin, operator, user } = newSentinel({ network: NETWORK, rpc: new FakeAccounts().rpc });
const idl = JSON.parse(readFileSync('idl/dvpn.json', 'utf8')) as {
  readonly instructions: readonly { readonly accounts: readonly Field[]; readonly args: readonly Field[] }[];
};
const camel = (name: string): string => name.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
const planInput = { planId: new Uint8Array(32), price: 5n, provider, signer };
const wrong = (input: object): never => input as never;

describe('T4/field-table', () => {
  const source = readFileSync('src/sdk/build.ts', 'utf8');
  const listed = (/fieldsOf\(`([^`]*)`/.exec(source)?.[1] ?? '').trim().split(/\s+/);

  it('has each field of the program, and only those', () => {
    const names = idl.instructions.flatMap(({ accounts, args }) =>
      [...accounts, ...args].map(({ name }) => camel(name)),
    );
    expect(listed.map((name) => name.replace('*', '')).sort()).toEqual([...new Set([...names, 'subjects'])].sort());
  });

  it('marks each small number that has to be given', () => {
    const small = idl.instructions
      .flatMap(({ args }) => args)
      .filter(({ type }) => ['u8', 'u16', 'u32'].includes(type as string))
      .map(({ name }) => `${camel(name)}*`);
    expect(small.length).toBeGreaterThan(10);
    expect(listed.filter((name) => name.endsWith('*')).sort()).toEqual([...new Set(small)].sort());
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

  it.each([Number.NaN, 1.9, Infinity, '', false, true])('%s is no number', async (value) => {
    const updating = operator.updatePlan(wrong({ plan, price: value, provider, signer }));
    await expect(updating).rejects.toThrow('price is no usable value');
    const pausing = admin.setPausedMask(wrong({ authority: signer, pausedMask: value }));
    await expect(pausing).rejects.toThrow('pausedMask is no usable value');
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
