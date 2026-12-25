// What is signed before a send: the limits, the price, the signatures, and how long the payment can still land.
import {
  generateKeyPairSigner,
  getBase58Encoder,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  getPublicKeyFromAddress,
  getU64Encoder,
  partiallySignTransaction,
  signBytes,
  verifySignature,
} from '@solana/kit';
import type { Address, Blockhash, KeyPairSigner, Transaction, TransactionSigner } from '@solana/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { BlockhashExpiredError, IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import { PaymasterSignatureError } from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { blockhashOf, programsOf, type SentTransaction } from '../support/fake-rpc.js';
import { failure, instruction, setUp, SYSTEM, transfer } from '../support/sender.js';

/** The fake chain gives a blockhash that lives until this height. */
const LAST_VALID = 250n;
const SET_PRICE = 3;

const payOne = (signer: TransactionSigner): ReturnType<typeof transfer>[] => [transfer(signer.address, signer.address)];

function dataOf({ message }: SentTransaction): readonly (readonly number[])[] {
  if (message.version === 1) return message.instructionPayloads.map(({ instructionData }) => [...instructionData]);
  return message.instructions.map(({ data = [] }) => [...data]);
}

function paymasterWith(key: KeyPairSigner, change: Partial<Paymaster> = {}): Paymaster {
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: false,
    feeTransfer: () => Promise.resolve(undefined),
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

/** A wallet that gives back a transaction of its own making. */
function walletOf(key: KeyPairSigner, change: (transaction: Transaction) => object): TransactionSigner {
  const modifyAndSignTransactions = ([transaction]: readonly Transaction[]): Promise<readonly unknown[]> => {
    if (transaction === undefined) throw new Error('no transaction');
    const changed = { ...transaction, ...change(transaction) } as Transaction & { lifetimeConstraint?: object };
    // Without a height at all, as a wallet that knows only the bytes gives it back.
    if (changed.lifetimeConstraint === undefined) delete changed.lifetimeConstraint;
    return signBytes(key.keyPair.privateKey, changed.messageBytes).then((signature) => [
      { ...changed, signatures: { ...changed.signatures, [key.address]: signature } },
    ]);
  };
  return { address: key.address, modifyAndSignTransactions } as unknown as TransactionSigner;
}

/** The same message with the blockhash of this number. */
function withBlockhash({ messageBytes }: Transaction, number: number): Transaction['messageBytes'] {
  const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  const lifetimeToken = blockhashOf(number);
  expect(getBase58Encoder().encode(lifetimeToken)).toHaveLength(32);
  return getCompiledTransactionMessageEncoder().encode({ ...message, lifetimeToken }) as Transaction['messageBytes'];
}

afterEach(() => {
  vi.useRealTimers();
});

describe('T4/compute-limit-on-wire', () => {
  it('asks for what the simulation used, with the margin, but never for less than the least', async () => {
    const { fake, newSender, signer } = await setUp();
    for (const [unitsConsumed, limit] of [
      [100_000, 120_000],
      [100, 6_000],
      [1_390_000, 1_400_000],
    ] as const) {
      fake.simulate = () => ({ unitsConsumed });
      fake.blockhash = blockhashOf(fake.sent.length + 1);
      const receipt = await newSender({ priorityFeeMode: 'never' }).send(signer, payOne(signer));
      expect(receipt.computeUnitLimit).toBe(limit);
      expect(fake.sent.at(-1)?.message).toMatchObject({ configValues: [{ kind: 'u32', value: limit }, {}] });
    }
  });
});

describe('T4/fee-in-version-0', () => {
  it('names the price of one unit in version 0, so that all of them cost the fee', async () => {
    const { fake, newSender, signer } = await setUp();
    // 36 lamports are 36,000,000 micro-lamports, for 6,000 units.
    const config = { priorityFeeLamports: 36n, priorityFeeMode: 'fixed' } as const;
    await newSender(config).send(signer, payOne(signer), { version: 0 });
    const [sent] = fake.sent;
    if (sent === undefined) throw new Error('nothing was sent');
    expect(dataOf(sent).filter(([kind]) => kind === SET_PRICE)).toEqual([
      [SET_PRICE, ...getU64Encoder().encode(6_000n)],
    ]);
  });

  it('names no price in version 0 without a fee', async () => {
    const { fake, newSender, signer } = await setUp();
    await newSender({ priorityFeeMode: 'never' }).send(signer, payOne(signer), { version: 0 });
    const [sent] = fake.sent;
    if (sent === undefined) throw new Error('nothing was sent');
    expect(programsOf(sent.message)).toHaveLength(3);
  });
});

describe('T4/wallet-changes-the-message', () => {
  const lastValidOf = async (change: (transaction: Transaction) => object): Promise<bigint | undefined> => {
    const { newSender, signer } = await setUp();
    let record: InFlight | undefined;
    await newSender().send(walletOf(signer, change), payOne(signer), {
      beforeSend: (sent) => {
        record = sent;
      },
    });
    return record?.lastValidBlockHeight;
  };

  it('keeps the height of our own blockhash', async () => {
    expect(await lastValidOf(() => ({}))).toBe(LAST_VALID);
    expect(await lastValidOf(() => ({ lifetimeConstraint: undefined }))).toBe(LAST_VALID);
  });

  it('takes no height from the wallet for another blockhash, because that is no proof', async () => {
    const lifetimeConstraint = { blockhash: blockhashOf(7) as Blockhash, lastValidBlockHeight: 900n };
    const change = (sent: Transaction): object => ({ lifetimeConstraint, messageBytes: withBlockhash(sent, 7) });
    expect(await lastValidOf(change)).toBe(2n ** 63n - 1n);
  });

  it.each([
    ['still names the old height', {}],
    ['names no height', { lifetimeConstraint: undefined }],
    ['names a height that is over', { lifetimeConstraint: { blockhash: blockhashOf(7), lastValidBlockHeight: 10n } }],
  ])('pays once when the wallet takes another blockhash and %s', async (_, lifetime) => {
    const { fake, newSender, signer } = await setUp();
    // Our own blockhash is over, but nobody knows that of the one in the payment.
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    let blockhash = 6;
    const wallet = walletOf(signer, (transaction) => {
      blockhash += 1;
      return { ...lifetime, messageBytes: withBlockhash(transaction, blockhash) };
    });
    const error = await failure(newSender({ confirmTimeoutMs: 1_500, retries: 1 }).send(wallet, payOne(signer)));
    expect(fake.signatures).toHaveLength(1);
    expect(error).toBeInstanceOf(IndeterminateError);
  });
});

describe('T4/wallet-gives-equal-payments', () => {
  it('does not call one payment two when the wallet puts the same blockhash into both', async () => {
    const { fake, newSender, signer } = await setUp();
    const sender = newSender();
    const wallet = walletOf(signer, (transaction) => ({ messageBytes: withBlockhash(transaction, 7) }));
    await sender.send(wallet, payOne(signer));
    fake.blockhash = blockhashOf(8);
    const error = await failure(sender.send(wallet, payOne(signer)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('that another send has used');
    expect(fake.sent).toHaveLength(1);
  });
});

describe('T4/signatures-in-another-order', () => {
  const reversed = ({ signatures }: Transaction): Transaction['signatures'] =>
    Object.fromEntries(Object.entries(signatures).reverse());

  /** On the wire a signature belongs to the account at its place, and the first one names the transaction. */
  async function expectWellSigned(sent: SentTransaction | undefined, signature: string): Promise<void> {
    if (sent === undefined) throw new Error('nothing was sent');
    const { messageBytes, signatures } = sent.transaction;
    const entries = Object.entries(signatures) as [Address, Parameters<typeof verifySignature>[1]][];
    expect(entries).toHaveLength(2);
    for (const [address, one] of entries) {
      expect(await verifySignature(await getPublicKeyFromAddress(address), one, messageBytes)).toBe(true);
    }
    expect(signature).toBe(sent.signature);
  }

  describe.each([0, 1] as const)('in version %i', (version) => {
    it('from a wallet', async () => {
      const { fake, newSender, signer } = await setUp();
      const other = await generateKeyPairSigner();
      const wallet = walletOf(signer, (transaction) => ({ signatures: reversed(transaction) }));
      const payments = [transfer(other.address, signer.address)];
      const { signature } = await newSender().send(wallet, payments, { signers: [other], version });
      await expectWellSigned(fake.sent[0], signature);
    });

    it('from a wallet, with a signature that nobody asked for', async () => {
      const { fake, newSender, signer } = await setUp();
      const other = await generateKeyPairSigner();
      const wallet = walletOf(signer, ({ signatures }) => ({
        signatures: { [SYSTEM]: new Uint8Array(64).fill(1), ...signatures },
      }));
      const payments = [transfer(other.address, signer.address)];
      const { signature } = await newSender().send(wallet, payments, { signers: [other], version });
      await expectWellSigned(fake.sent[0], signature);
    });

    it('from a paymaster, with a signature that nobody asked for', async () => {
      const { fake, newSender, signer } = await setUp();
      const key = await generateKeyPairSigner();
      const paymaster = paymasterWith(key, {
        sign: async (transaction) => {
          const signed = await partiallySignTransaction([key.keyPair], transaction);
          const extra = { [SYSTEM]: new Uint8Array(64).fill(1) };
          return { ...signed, signatures: { ...extra, ...reversed(signed) } };
        },
      });
      const { signature } = await newSender({}, { paymaster }).send(signer, payOne(signer), { version });
      await expectWellSigned(fake.sent[0], signature);
    });
  });
});

describe('T4/nothing-without-a-signature', () => {
  it.each([
    ['no last height', null],
    ['the last height 0', 0],
  ])(
    'signs and sends nothing when the server names %s for its blockhash (T4/height-half-answered)',
    async (_, last) => {
      const { fake, newSender, signer } = await setUp();
      const value = { blockhash: fake.blockhash, lastValidBlockHeight: last };
      fake.fault = (method) =>
        method === 'getLatestBlockhash' ? { result: { context: { slot: 7 }, value } } : undefined;
      const signTransactions = vi.fn<typeof signer.signTransactions>();
      const wallet = { address: signer.address, signTransactions };
      const error = await failure(newSender().send(wallet, payOne(signer)));
      expect(error).toBeInstanceOf(UnsentError);
      expect(error.message).toContain('empty answer');
      expect(signTransactions).not.toHaveBeenCalled();
      expect(fake.sent).toHaveLength(0);
    },
  );

  it('sends nothing when the wallet does not sign', async () => {
    const { fake, newSender, signer } = await setUp();
    const wallet = { address: signer.address, signTransactions: () => Promise.resolve([{}]) } as never;
    const error = await failure(newSender().send(wallet, payOne(signer)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(`signing: signer key ${signer.address} not found`);
    expect(fake.sent).toHaveLength(0);
  });

  it('says that it was the signature when the wallet refuses', async () => {
    const { fake, newSender, signer } = await setUp();
    const refused = new Error('the user said no');
    const wallet = { address: signer.address, signTransactions: () => Promise.reject(refused) } as never;
    const error = await failure(newSender().send(wallet, payOne(signer)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('signing: the user said no');
    expect(fake.sent).toHaveLength(0);
  });

  it('names the signature that the paymaster has left out', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const paymaster = paymasterWith(key, {
      sign: (transaction) => Promise.resolve({ ...transaction, signatures: {} }),
    });
    const error = await failure(newSender({}, { paymaster }).send(signer, payOne(signer)));
    expect(findCause(error, PaymasterSignatureError)).toBeDefined();
    expect(fake.sent).toHaveLength(0);
  });

  it('lets the signer pay when the paymaster that should pay the rent is another one by now', async () => {
    const { fake, newSender, signer } = await setUp();
    const [first, second] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()]);
    let key = first;
    const paymaster = paymasterWith(second, { address: () => Promise.resolve(key.address), fallsBack: true });
    const sender = newSender({}, { paymaster });
    expect(await sender.rentPayer(signer.address)).toBe(first.address);
    key = second;
    const receipt = await sender.send(signer, [transfer(first.address, signer.address)]);
    expect(receipt.feePayer).toBe(signer.address);
    expect(fake.sent).toHaveLength(1);
  });
});

describe('T4/step-that-failed', () => {
  it.each([
    ['simulateTransaction', 'simulating: '],
    ['getLatestBlockhash', 'fetching latest blockhash: '],
  ])('%s', async (failing, step) => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => (method === failing ? { code: -32002, message: 'Blockhash not found' } : undefined);
    const error = await failure(newSender({ retries: 0 }).send(signer, payOne(signer)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(step);
    expect(findCause(error, BlockhashExpiredError)?.cause).toBeInstanceOf(Error);
    expect(fake.sent).toHaveLength(0);
  });

  it.each(['quoting fee transfer', 'signing'])('%s by the paymaster', async (step) => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const refuse = (): Promise<never> => Promise.reject(new Error('no more today'));
    const feeTransfer = { instructions: [instruction(SYSTEM)], quote: refuse };
    const change = step === 'signing' ? { sign: refuse } : { feeTransfer: () => Promise.resolve(feeTransfer) };
    const error = await failure(newSender({}, { paymaster: paymasterWith(key, change) }).send(signer, payOne(signer)));
    expect(error.message).toContain(`${step}: no more today`);
    expect(fake.sent).toHaveLength(0);
  });

  it('names the program in version 0 too, where the limits stand in front', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({ err: { InstructionError: [2, { Custom: 6000 }] } });
    const sent = newSender({ priorityFeeMode: 'never' }).send(signer, [instruction(DVPN_PROGRAM_ADDRESS)], {
      version: 0,
    });
    expect(findCause(await failure(sent), ProgramError)).toMatchObject({ code: 6000, program: 'dvpn' });
  });
});

describe('T4/equal-payment-without-a-new-blockhash', () => {
  it('gives up after 20 looks, and the second payment is unsent', async () => {
    const { fake, newSender, signer } = await setUp();
    const sender = newSender();
    await sender.send(signer, payOne(signer));
    const before = fake.calls('getLatestBlockhash');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const state = { isOver: false };
    const second = failure(sender.send(signer, payOne(signer))).finally(() => {
      state.isOver = true;
    });
    // The server is a real one, so it needs real time between the steps of the clock.
    while (!state.isOver) {
      await vi.advanceTimersByTimeAsync(100);
      await new Promise((resolve) => setImmediate(resolve));
    }
    const error = await second;
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('an equal transaction was sent before');
    expect(fake.calls('getLatestBlockhash') - before).toBe(20);
    expect(fake.sent).toHaveLength(1);
  });
});

describe('T4/instruction-without-accounts', () => {
  it.each([0, 1] as const)('is sent in version %i, and the recent fees are still asked for', async (version) => {
    const { fake, logs, newSender, signer } = await setUp();
    const bare = { data: Uint8Array.of(7), programAddress: SYSTEM };
    await newSender({ priorityFeeMode: 'auto' }).send(signer, [bare], { version });
    const [sent] = fake.sent;
    if (sent === undefined) throw new Error('nothing was sent');
    expect(dataOf(sent).at(-1)).toEqual([7]);
    expect(fake.calls('getRecentPrioritizationFees')).toBe(1);
    expect(logs.join('\n')).not.toContain('no priority fee');
  });
});

describe('T4/simulation-half-answered', () => {
  it('names the error of the program also without logs', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({ err: { InstructionError: [0, { Custom: 6000 }] }, logs: null });
    const error = await failure(newSender().send(signer, [instruction(DVPN_PROGRAM_ADDRESS)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, ProgramError)?.code).toBe(6000);
  });

  it('takes an answer that names no error for one without an error, as Go does', async () => {
    const { fake, newSender, signer } = await setUp();
    const result = { context: { slot: 100 }, value: { logs: [], unitsConsumed: 5_000 } };
    fake.fault = (method) => (method === 'simulateTransaction' ? { result } : undefined);
    await newSender().send(signer, payOne(signer));
    expect(fake.sent).toHaveLength(1);
  });
});

describe('T4/blockhash-at-the-commitment', () => {
  it.each([
    ['confirmed', [{ commitment: 'confirmed' }]],
    // Kit leaves "finalized" out, because it is what a server takes when nothing is named.
    ['finalized', []],
  ] as const)('asks for a blockhash that is %s when the sender wants that', async (commitment, params) => {
    const { fake, newSender, signer } = await setUp();
    fake.landedStatus = commitment;
    const asked: unknown[] = [];
    const transport: DoorTransport = (request) => {
      const call = request.payload as { method: string; params: unknown };
      if (call.method === 'getLatestBlockhash') asked.push(call.params);
      return fake.client.transport(request);
    };
    await newSender({ commitment }, { client: { transport } }).send(signer, payOne(signer));
    expect(asked).toEqual([params]);
  });
});
