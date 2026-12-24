// Which calls one payment makes, how many, and in what order. A server counts them, and some take money for them.
import { describe, expect, it } from 'vitest';

import type { DoorTransport } from '../../src/door/door.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';

// eslint-disable-next-line sentinel/no-address -- names the network
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const NETWORK = { mint: SYSTEM, name: 'devnet', programId: DVPN_PROGRAM_ADDRESS } as const;
const SEND = {
  getLatestBlockhash: 1,
  getRecentPrioritizationFees: 1,
  getSignatureStatuses: 1,
  getTransaction: 1,
  sendTransaction: 1,
  simulateTransaction: 1,
};

/** How often each method was called since then. */
function countsOf({ methods }: FakeRpc, since = 0): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const method of methods.slice(since)) counts[method] = (counts[method] ?? 0) + 1;
  return counts;
}

/** The most calls of each method that were open at the same time. */
function watchOpenCalls(transport: DoorTransport): { most: Map<string, number>; transport: DoorTransport } {
  const most = new Map<string, number>();
  const open = new Map<string, number>();
  const watched = (async (request: Parameters<DoorTransport>[0]) => {
    const { method } = request.payload as { method: string };
    const now = (open.get(method) ?? 0) + 1;
    open.set(method, now);
    most.set(method, Math.max(now, most.get(method) ?? 0));
    try {
      return await transport(request);
    } finally {
      open.set(method, (open.get(method) ?? 0) - 1);
    }
  }) as DoorTransport;
  return { most, transport: watched };
}

describe.concurrent('the calls of a payment', () => {
  it('a slow simulation costs no life of the blockhash: it is read last (T4/slow-simulation)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUp();
    fake.delays.set('simulateTransaction', 500);
    setTimeout(() => {
      fake.blockhash = blockhashOf(9);
    }, 250);
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    check(fake.sent[0]?.message).toMatchObject({ lifetimeToken: blockhashOf(9) });
    const before = fake.methods.slice(0, fake.methods.indexOf('sendTransaction'));
    check(before.at(-1)).toBe('getLatestBlockhash');
    check(before).toEqual(expect.arrayContaining(['simulateTransaction', 'getRecentPrioritizationFees']));
  });

  it(
    'a server that needs 3 seconds has one open read of each kind (T4/status-reads-never-overlap)',
    { timeout: 20_000 },
    async ({ expect: check }) => {
      const { fake, newSender, signer } = await setUp();
      fake.unconfirmed = true;
      for (const method of ['getSignatureStatuses', 'getEpochInfo']) fake.delays.set(method, 3_000);
      const { most, transport } = watchOpenCalls(fake.client.transport);
      const sender = newSender({ confirmTimeoutMs: 8_000 }, { client: { transport } });
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
      check(error).toBeInstanceOf(IndeterminateError);
      check(fake.calls('getSignatureStatuses')).toBeGreaterThanOrEqual(2);
      check(most.get('getSignatureStatuses')).toBe(1);
      check(most.get('getEpochInfo')).toBe(1);
    },
  );

  it('a network check that failed is made again (T4/failed-check-asked-again)', async ({ expect: check }) => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.fault = (method, call) => {
      if (method !== 'getGenesisHash') return undefined;
      return call === 1 ? { status: 500 } : { result: DEVNET };
    };
    const sender = newSender({ retries: 0 }, { network: NETWORK });
    const pay = (): Promise<unknown> => sender.send(signer, [transfer(signer.address, signer.address)]);
    check(await failure(pay())).toBeInstanceOf(UnsentError);
    check(fake.sent).toHaveLength(0);
    await pay();
    await pay();
    check(fake.calls('getGenesisHash')).toBe(2);
    check(fake.sent).toHaveLength(2);
  });

  it('a read of the fees that failed is made again (T4/failed-check-asked-again)', async ({ expect: check }) => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.prioritizationFees = [5_000];
    fake.fault = (method, call) =>
      method === 'getRecentPrioritizationFees' && call === 1 ? { status: 500 } : undefined;
    const sender = newSender();
    for (let i = 0; i < 3; i += 1) await sender.send(signer, [transfer(signer.address, signer.address)]);
    check(fake.calls('getRecentPrioritizationFees')).toBe(2);
    // Without a fee there are two limits; with one the fee stands in front of them.
    const values = fake.sent.map(({ message }) => (message.version === 1 ? message.configValues.length : undefined));
    check(values).toEqual([2, 3, 3]);
  });

  it('a payment that lands takes 6 calls, and 1 more for the network the first time (T4/call-budget)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: DEVNET } : undefined);
    const sender = newSender({}, { network: NETWORK });
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    check(countsOf(fake)).toEqual({ ...SEND, getGenesisHash: 1 });

    const since = fake.methods.length;
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    // The fees of a minute ago still serve.
    check(countsOf(fake, since)).toEqual({ ...SEND, getRecentPrioritizationFees: undefined });
  });

  it('while it waits, a payment asks twice a second at most (T4/call-budget)', async ({ expect: check }) => {
    const { fake, newSender, signer } = await setUp();
    fake.unconfirmed = true;
    const sent = newSender({ confirmTimeoutMs: 5_500 }).send(signer, [transfer(signer.address, signer.address)]);
    check(await failure(sent)).toBeInstanceOf(IndeterminateError);
    const { getEpochInfo = 0, getSignatureStatuses = 0, sendTransaction = 0 } = countsOf(fake);
    check(getSignatureStatuses).toBeGreaterThanOrEqual(4);
    check(getSignatureStatuses).toBeLessThanOrEqual(6);
    check(getEpochInfo).toBeLessThanOrEqual(5);
    check(sendTransaction).toBeLessThanOrEqual(3);
  });
});
