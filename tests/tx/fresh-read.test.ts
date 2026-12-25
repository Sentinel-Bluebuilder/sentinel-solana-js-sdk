// What a fresh read of the payment path found: a payment that is made twice, or told although it was never made.
import { AccountRole, address, createNoopSigner, generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { Address, Instruction, TransactionPartialSigner } from '@solana/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DVPN_PROGRAM_ADDRESS,
  getOpenPlanInstructionAsync,
  getOpenPlanInstructionDataDecoder,
} from '../../src/generated/dvpn/index.js';
import { IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import type { Receipt, SendOptions } from '../../src/tx/tx.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';

// eslint-disable-next-line sentinel/no-address -- names the network
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const [ALICE, BOB] = [address(blockhashOf(201)), address(blockhashOf(202))];
/** Far more blocks than any server keeps in its memory. */
const LATER = 1_000_000;

type Changeable<T> = { -readonly [TKey in keyof T]: T[TKey] };

/** The second account of each payment that reached the chain, and what its instruction says. */
function payments(fake: FakeRpc): readonly { readonly data: number[]; readonly payee: Address | undefined }[] {
  return fake.sent.map(({ message }) => {
    if (message.version !== 1) throw new Error('version 1 expected');
    const [payload] = message.instructionPayloads;
    return { data: [...(payload?.instructionData ?? [])], payee: message.staticAccounts[1] };
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('T4/server-forgets-the-payment', () => {
  it('a payment that landed before the computer slept is not signed again', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    let hasSlept = false;
    fake.fault = (method) => {
      if (method !== 'getSignatureStatuses' || hasSlept) return undefined;
      expect(fake.statuses.size).toBe(1);
      hasSlept = true;
      // The answer is lost, and after the sleep the server does not know the payment any more.
      fake.statuses.clear();
      fake.slot = LATER;
      fake.blockHeight = LATER;
      return { status: 503 };
    };
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(fake.signatures).toHaveLength(1);
    expect(error).toMatchObject({ signature: fake.signatures[0] });
  });

  it('nor when it slept between the height and the status', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    let hasSlept = false;
    fake.fault = (method) => {
      if (hasSlept) return undefined;
      if (method === 'getSignatureStatuses') return { status: 503 };
      if (method !== 'getEpochInfo') return undefined;
      // The height is just past the last valid one, and everything after it is from much later.
      const result = { absoluteSlot: fake.slot, blockHeight: 251 };
      hasSlept = true;
      fake.statuses.clear();
      fake.slot = LATER;
      fake.blockHeight = LATER;
      return { result };
    };
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(fake.signatures).toHaveLength(1);
  });
  it('a wallet that takes minutes is asked once, and the end is unclear', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.unconfirmed = true;
    const signTransactions = vi.fn<TransactionPartialSigner['signTransactions']>((transactions, config) => {
      fake.slot += 1_000;
      fake.blockHeight = fake.slot;
      return signer.signTransactions(transactions, config);
    });
    const slow = { address: signer.address, signTransactions };
    const error = await failure(newSender().send(slow, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(signTransactions).toHaveBeenCalledTimes(1);
    expect(fake.signatures).toHaveLength(1);
  });
});

describe('T4/list-changed-meanwhile', () => {
  it('two sends pay what the list said when each was called', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const sender = newSender();
    const list = [transfer(signer.address, ALICE)];
    const first = sender.send(signer, list);
    list[0] = transfer(signer.address, BOB);
    await Promise.all([first, sender.send(signer, list)]);
    expect(
      payments(fake)
        .map(({ payee }) => payee)
        .sort(),
    ).toEqual([ALICE, BOB].sort());
  });

  it('an account and the amount inside an instruction are those of the call, also in a later try', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const data = new Uint8Array(transfer(signer.address, ALICE, 7n).data ?? []);
    const payee = { address: ALICE, role: AccountRole.WRITABLE };
    const accounts = [{ address: signer.address, role: AccountRole.WRITABLE_SIGNER }, payee];
    const wanted = [...data];
    fake.fault = (method, call) => (method === 'sendTransaction' && call === 1 ? { status: 429 } : undefined);
    const sent = newSender().send(signer, [{ accounts, data, programAddress: SYSTEM }]);
    data.fill(9);
    payee.address = BOB;
    await sent;
    expect(fake.calls('sendTransaction')).toBe(2);
    expect(payments(fake)).toEqual([{ data: wanted, payee: ALICE }]);
  });

  it('the options are those of the call', async () => {
    const { fake, newSender, signer } = await setUp();
    const friend = await generateKeyPairSigner();
    const [beforeSend, later] = [vi.fn(), vi.fn()];
    const signers = [friend];
    const options: Changeable<SendOptions> = { beforeSend, computeUnitLimit: 9_000, signers, version: 0 };
    const sent = newSender().send(signer, [transfer(friend.address, ALICE)], options);
    signers.pop();
    Object.assign(options, { beforeSend: later, computeUnitLimit: 7_000, signers: [], version: 1 });
    expect((await sent).computeUnitLimit).toBe(9_000);
    expect(fake.sent[0]?.message.version).toBe(0);
    expect(Object.keys(fake.sent[0]?.transaction.signatures ?? {})).toEqual([signer.address, friend.address]);
    expect(beforeSend).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
  });

  it('a preview is about the list of the call', async () => {
    const { fake, newSender, signer } = await setUp();
    const seen: unknown[] = [];
    fake.simulate = ({ staticAccounts }) => {
      seen.push(staticAccounts[1]);
      return { fee: 5_000, postBalances: [1, 1, 1], preBalances: [1, 1, 1], unitsConsumed: 5_000 };
    };
    const list = [transfer(signer.address, ALICE)];
    const cost = newSender({ priorityFeeMode: 'never' }).preview(signer, list);
    list[0] = transfer(signer.address, BOB);
    await cost;
    expect(seen).toEqual([ALICE]);
  });
});

describe('T4/server-stands-still', () => {
  it('its old blockhash does not make one signature for two payments', async () => {
    const { fake, newSender, signer } = await setUp();
    const network = { mint: SYSTEM, name: 'devnet', programId: DVPN_PROGRAM_ADDRESS } as const;
    const sender = newSender({}, { network });
    const pay = (lamports: bigint): Promise<Receipt> =>
      sender.send(signer, [transfer(signer.address, signer.address, lamports)]);
    const serve = (slot: number, blockhash: number): void => {
      fake.slot = slot;
      fake.blockhash = blockhashOf(blockhash);
    };
    fake.fault = (method, call) => {
      if (method === 'getGenesisHash') return { result: DEVNET };
      // The third payment gets the old blockhash once more, and a new one when it asks again.
      if (method === 'getLatestBlockhash' && call === 4) serve(260, 93);
      return undefined;
    };
    serve(100, 91);
    const first = await pay(1n);
    serve(252, 92);
    await pay(2n);
    serve(100, 91);
    const third = await pay(1n);
    expect(third.signature).not.toBe(first.signature);
    expect(fake.signatures).toHaveLength(3);
    expect(fake.calls('getLatestBlockhash')).toBe(4);
  });
});

describe('T4/fallback-pays-the-rent', () => {
  /** Opens a plan. The paymaster gives its address, and is gone when the payment is sent. */
  const open = async (change: (made: Instruction, rentPayer: Address) => Instruction) => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const paymaster: Paymaster = {
      address: () => Promise.resolve(key.address),
      fallsBack: true,
      feeTransfer: () => Promise.resolve(undefined),
      sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    };
    const sender = newSender({}, { paymaster });
    const rentPayer = await sender.rentPayer(signer.address);
    paymaster.address = () => Promise.reject(new Error('gone'));
    const made = await getOpenPlanInstructionAsync({
      dataCapGb: 1,
      durationSeconds: 2,
      maxConnections: 3,
      planId: new Uint8Array(32),
      planRentRecipient: rentPayer,
      price: 4n,
      provider: BOB,
      rentPayer: createNoopSigner(rentPayer),
      signer,
    });
    const sent = sender.send(signer, [change(made, rentPayer)]);
    return { fake, key, sent, signer };
  };

  it.each<[string, (made: Instruction, rentPayer: Address) => Instruction]>([
    ['with a signer', (made) => made],
    [
      'without one',
      (made, rentPayer) => ({
        ...made,
        accounts: (made.accounts ?? []).map((account) =>
          account.address === rentPayer ? { address: rentPayer, role: account.role } : account,
        ),
      }),
    ],
  ])('the user pays for the account and gets the rent back: a rent payer %s', async (_, change) => {
    const { fake, key, sent, signer } = await open(change);
    expect((await sent).feePayer).toBe(signer.address);
    const message = fake.sent[0]?.message;
    if (message?.version !== 1) throw new Error('version 1 expected');
    expect(message.staticAccounts).not.toContain(key.address);
    const data = message.instructionPayloads[0]?.instructionData ?? new Uint8Array();
    expect(getOpenPlanInstructionDataDecoder().decode(data)).toMatchObject({
      planRentRecipient: signer.address,
      price: 4n,
    });
  });

  it('nothing is sent for a signer that is not the rent payer', async () => {
    const { fake, sent } = await open((made, rentPayer) => ({
      ...made,
      accounts: (made.accounts ?? []).map((account) =>
        account.address === rentPayer ? { ...account, address: ALICE, signer: createNoopSigner(ALICE) } : account,
      ),
    }));
    expect(await failure(sent)).toBeInstanceOf(UnsentError);
    expect(fake.sent).toHaveLength(0);
  });
});
