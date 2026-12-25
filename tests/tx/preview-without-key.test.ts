// An app can show what a payment takes before its user has unlocked the wallet, or when the key is on another device.
import { createNoopSigner, generateKeyPairSigner, getBase64Encoder, getTransactionDecoder } from '@solana/kit';
import type { Address, Instruction, TransactionPartialSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { UnsentError } from '../../src/tx/errors.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { failure, setUp, transfer } from '../support/sender.js';

const COSTS = { fee: 5_000, postBalances: [94_999, 1, 1], preBalances: [100_000, 0, 1], unitsConsumed: 5_000 };

interface Asked {
  readonly options: Readonly<Record<string, unknown>>;
  /** One for each account that has to sign; null when it has not. */
  readonly signatures: readonly unknown[];
}

/** The server as it is, and every simulation that it was asked for. */
function watchSimulations(fake: FakeRpc): { readonly asked: Asked[]; readonly client: FakeRpc['client'] } {
  const asked: Asked[] = [];
  const { transport } = fake.client;
  const watched = (async (config: Parameters<typeof transport>[0]) => {
    const { method, params } = config.payload as { method: string; params: [string, Asked['options']] };
    if (method === 'simulateTransaction') {
      const { signatures } = getTransactionDecoder().decode(getBase64Encoder().encode(params[0]));
      asked.push({ options: params[1], signatures: Object.values(signatures) });
    }
    return transport(config);
  }) as typeof transport;
  return { asked, client: { transport: watched } };
}

/** An owner of whom only the address is known, and how often somebody wanted a signature of it. */
function withoutKey(address: Address): { readonly calls: () => number; readonly owner: TransactionPartialSigner } {
  const noop = createNoopSigner(address);
  let calls = 0;
  const owner: TransactionPartialSigner = {
    address,
    signTransactions: (...call) => {
      calls += 1;
      return noop.signTransactions(...call);
    },
  };
  return { calls: () => calls, owner };
}

/** A transfer that carries its signer, as the instructions of the SDK do. */
function payment(owner: TransactionPartialSigner, to: Address): Instruction {
  const { accounts = [], ...rest } = transfer(owner.address, to);
  return {
    ...rest,
    accounts: accounts.map((account) => (account.address === owner.address ? { ...account, signer: owner } : account)),
  };
}

describe('a preview for an owner without a key (T4/preview-without-key)', () => {
  it.each([0, 1] as const)('tells the cost, asks for no signature and sends nothing: version %i', async (version) => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    // Version 0 names one program more, for its limits.
    const more = version === 0 ? [1] : [];
    fake.simulate = () => ({
      ...COSTS,
      postBalances: [...COSTS.postBalances, ...more],
      preBalances: [...COSTS.preBalances, ...more],
    });
    const { asked, client } = watchSimulations(fake);
    const { calls, owner } = withoutKey(signer.address);

    const cost = await newSender({}, { client }).preview(owner, [payment(owner, to)], { version });

    expect(cost).toEqual({
      changes: [
        { address: signer.address, lamports: -5_001n },
        { address: to, lamports: 1n },
      ],
      feeLamports: 5_000n,
      feePayer: signer.address,
    });
    expect({ calls: calls(), sent: fake.sent.length }).toEqual({ calls: 0, sent: 0 });
    // The server is not told to look at signatures: there are none.
    expect(asked).not.toHaveLength(0);
    for (const { options, signatures } of asked) {
      expect(signatures).toEqual([null]);
      expect(options).toMatchObject({ replaceRecentBlockhash: true });
      expect(options).not.toHaveProperty('sigVerify');
    }
  });

  it('is the same as with the key', async () => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    fake.simulate = () => COSTS;
    const { owner } = withoutKey(signer.address);
    const sender = newSender();
    const [without, withKey] = [
      await sender.preview(owner, [payment(owner, to)]),
      await sender.preview(signer, [payment(signer, to)]),
    ];
    expect(without).toEqual(withKey);
  });

  it('works where a send cannot, and the send says so before anything leaves', async () => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    fake.simulate = () => COSTS;
    const owner = createNoopSigner(signer.address);
    const sender = newSender();
    await expect(sender.preview(owner, [payment(owner, to)])).resolves.toMatchObject({ feePayer: owner.address });

    const error = await failure(sender.send(owner, [payment(owner, to)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(owner.address);
    expect(fake.sent).toEqual([]);
  });
});
