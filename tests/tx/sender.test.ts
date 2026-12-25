// What a sender decides by itself: whether it tries again, how long it waits before that, who pays, and what it keeps.
import { address, generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { Instruction, TransactionSigner } from '@solana/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DoorTransport } from '../../src/door/door.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { BlockhashExpiredError, TransientRpcError, UnsentError } from '../../src/tx/errors.js';
import { PaymasterFailedError } from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import { DEFAULT_TX_CONFIG, validateTxConfig } from '../../src/tx/tx.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { UnknownNetworkError } from '../../src/version/version.js';
import { blockhashOf } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';

const KEPT_FEES = 100;
const MINUTE_MS = 60_000;

const elsewhere = new Error('of another payment');
/** The classes that decide about another try or another payer, as an app can throw them too. */
const DECIDING: [string, Error][] = [
  ['a TransientRpcError', new TransientRpcError(elsewhere)],
  ['a BlockhashExpiredError', new BlockhashExpiredError()],
  ['a PaymasterFailedError', new PaymasterFailedError(elsewhere)],
];

async function newPaymaster(change: Partial<Paymaster> = {}): Promise<Paymaster> {
  const key = await generateKeyPairSigner();
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: true,
    feeTransfer: () => Promise.resolve(undefined),
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('T4/label-is-no-text', () => {
  const nameless = {
    toString: () => {
      throw new Error('no text');
    },
  };

  it.each<[string, unknown]>([
    ['a text', 'abc'],
    ['a number', 5],
    ['null', null],
    ['a list', [1, 2]],
  ])('data that is %s is refused before anything is asked (T4/data-is-bytes)', async (_, data) => {
    const { fake, newSender, signer } = await setUp();
    const pay = [{ ...transfer(signer.address, signer.address), data: data as never }];
    for (const error of [
      await failure(newSender().send(signer, pay)),
      await failure(newSender().preview(signer, pay)),
    ]) {
      expect(error).toBeInstanceOf(UnsentError);
      expect(error.message).toContain('instruction data is not bytes');
    }
    expect(fake.methods).toEqual([]);
  });

  it.each([
    ['a number', 5],
    ['null', null],
    ['a symbol', Symbol('bill')],
    ['an object without a text', nameless],
  ])('%s is refused before anything is asked', async (_, label) => {
    const { fake, newSender, signer } = await setUp();
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender().send(signer, pay, { label: label as never }));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.cause).toBeInstanceOf(InvalidConfigError);
    expect(error).toMatchObject({ label: undefined, message: 'invalid configuration: label is not a text' });
    expect(fake.methods).toEqual([]);
  });
});

describe('T4/only-our-own-errors-decide', () => {
  it.each(DECIDING)('%s from the wallet: it is asked once, and nobody pays instead', async (_, thrown) => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const signTransactions = vi.fn(() => Promise.reject(thrown));
    const wallet = { address: signer.address, signTransactions } as unknown as TransactionSigner;
    const sender = newSender({ retries: 2 }, { paymaster: await newPaymaster() });
    const error = await failure(sender.send(wallet, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(signTransactions).toHaveBeenCalledTimes(1);
    expect(fake.sent).toEqual([]);
  });

  it.each(DECIDING)('%s from beforeSend: it is called once', async (_, thrown) => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const beforeSend = vi.fn(() => Promise.reject(thrown));
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender({ retries: 2 }).send(signer, pay, { beforeSend }));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('recording the transaction before the send: ');
    expect(beforeSend).toHaveBeenCalledTimes(1);
    expect(fake.sent).toEqual([]);
  });

  it.each(DECIDING)('%s from the paymaster: it is asked once', async (_, thrown) => {
    const { newSender, signer } = await setUp();
    const askAddress = vi.fn(() => Promise.reject(thrown));
    const paymaster = await newPaymaster({ address: askAddress, fallsBack: false });
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender({ retries: 2 }, { paymaster }).send(signer, pay));
    expect(error).toBeInstanceOf(UnsentError);
    expect(askAddress).toHaveBeenCalledTimes(1);
  });

  it.each(DECIDING)('%s from the transport: the read is made once, and nobody pays instead', async (_, thrown) => {
    const { fake, newSender, signer } = await setUp();
    const simulated = vi.fn(() => Promise.reject(thrown));
    const transport = ((request: Parameters<DoorTransport>[0]) =>
      (request.payload as { method: string }).method === 'simulateTransaction'
        ? simulated()
        : fake.client.transport(request)) as DoorTransport;
    const sender = newSender({ retries: 2 }, { client: { transport }, paymaster: await newPaymaster() });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(simulated).toHaveBeenCalledTimes(1);
  });

  it('a busy server is asked again, also when the signer pays instead', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method, call) => (method === 'simulateTransaction' && call === 1 ? { status: 429 } : undefined);
    const paymaster = await newPaymaster({ address: () => Promise.reject(elsewhere) });
    const receipt = await newSender({ retries: 1 }, { paymaster }).send(signer, [
      transfer(signer.address, signer.address),
    ]);
    expect(receipt.feePayer).toBe(signer.address);
    expect(fake.calls('simulateTransaction')).toBe(2);
  });

  it('names both errors when the signer cannot pay either', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => (method === 'simulateTransaction' ? { status: 429 } : undefined);
    const paymaster = await newPaymaster({ address: () => Promise.reject(elsewhere) });
    const sender = newSender({ retries: 0 }, { paymaster });
    const { message } = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    expect(message).toMatch(/^paymaster failed: fetching address: of another payment; then: simulating: /);
  });
});

describe('T4/pause-between-tries', () => {
  it('is twice as long each time, with a random part on top', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => (method === 'simulateTransaction' ? { status: 429 } : undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const sender = newSender({ retries: 3, retryDelayMs: 8 });
    await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    // 8, 16 and 32 with a tenth more, in whole milliseconds. Others set timers too, so only these are looked for.
    const delays = timers.mock.calls.map(([, ms]) => ms);
    expect(delays).toEqual(expect.arrayContaining([9, 18, 36]));
    expect(fake.calls('simulateTransaction')).toBe(4);
  });
});

describe('T4/fee-kept-60s', () => {
  it('for the same accounts in any order, and for one minute', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const [first, second] = [blockhashOf(8), blockhashOf(9)].map((to) => transfer(signer.address, address(to)));
    if (first === undefined || second === undefined) throw new Error('two payments');
    const sender = newSender();
    const readsAfter = async (instructions: readonly Instruction[]): Promise<number> => {
      await sender.send(signer, instructions);
      return fake.calls('getRecentPrioritizationFees');
    };
    expect(await readsAfter([first, second])).toBe(1);
    expect(await readsAfter([second, first])).toBe(1);
    vi.advanceTimersByTime(MINUTE_MS - 1);
    expect(await readsAfter([first, second])).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await readsAfter([first, second])).toBe(2);
  });

  it('for 100 sets of accounts; one more begins anew', { timeout: 60_000 }, async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = ({ staticAccounts }) => {
      const balances = staticAccounts.map(() => 0);
      return { fee: 5_000, postBalances: balances, preBalances: balances, unitsConsumed: 5_000 };
    };
    const sender = newSender();
    const readsAfter = async (number: number): Promise<number> => {
      await sender.preview(signer, [transfer(signer.address, address(blockhashOf(number)))]);
      return fake.calls('getRecentPrioritizationFees');
    };
    for (let number = 1; number <= KEPT_FEES; number += 1) expect(await readsAfter(number)).toBe(number);
    expect(await readsAfter(1)).toBe(KEPT_FEES);
    expect(await readsAfter(KEPT_FEES + 1)).toBe(KEPT_FEES + 1);
    expect(await readsAfter(KEPT_FEES + 1)).toBe(KEPT_FEES + 1);
    expect(await readsAfter(1)).toBe(KEPT_FEES + 2);
  });
});

describe('T4/sender-options-at-the-start', () => {
  it('a wrong network or distributor makes no sender', async () => {
    const { newSender } = await setUp();
    const network = { mint: SYSTEM, name: 'main', programId: DVPN_PROGRAM_ADDRESS } as never;
    expect(() => newSender({}, { network })).toThrow(UnknownNetworkError);
    expect(() => newSender({}, { distributorId: 'none' as never })).toThrow('distributorId is not an address');
  });

  it('takes the ends of what is allowed', () => {
    const ends = { computeUnitMarginPercent: 100, maxPriorityFeeLamports: 0n };
    expect(() => {
      validateTxConfig({ ...DEFAULT_TX_CONFIG, ...ends });
    }).not.toThrow();
  });
});
