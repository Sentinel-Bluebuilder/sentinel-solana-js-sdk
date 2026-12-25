// The example that keeps the record of a payment in the browser: when may it drop the record, and when may it pay?
import { generateKeyPairSigner } from '@solana/kit';
import type { Base64EncodedWireTransaction, Signature } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserJournal, PaymentPendingError } from '../../examples/browser-journal.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  RetryFailedError,
  Sender,
  UnsentError,
} from '../../src/index.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import type { InFlight, Outcome, Paymaster, Receipt, SenderOptions } from '../../src/index.js';
import { failure, setUp, SYSTEM, transfer } from '../support/sender.js';

// The example names the package, which is built only for the release.
vi.mock('sentinel-solana-js-sdk', () => import('../../src/index.js'));

const SIGNATURE = 'signature' as Signature;
const SENT: InFlight = { lastValidBlockHeight: 250n, raw: 'raw' as Base64EncodedWireTransaction, signature: SIGNATURE };

const OPEN = { bill: 'bill 7', sent: SENT, state: 'open' };

const bills = new Map<string, unknown>();
let sends: number;

/** Answers a moment later, as a database does. */
function answer<T>(result: T): { onsuccess?: () => void; readonly result: T } {
  const request: { onsuccess?: () => void; readonly result: T } = { result };
  queueMicrotask(() => request.onsuccess?.());
  return request;
}

/** As much of IndexedDB as the example uses. */
const database = {
  transaction: () => {
    const transaction: { objectStore: () => unknown; oncomplete?: () => void } = {
      objectStore: () => ({
        delete: (bill: string) => bills.delete(bill),
        get: (bill: string) => answer(bills.get(bill)),
        put: (record: { readonly bill: string }) => bills.set(record.bill, record),
      }),
    };
    queueMicrotask(() => transaction.oncomplete?.());
    return transaction;
  },
};

beforeEach(() => {
  bills.clear();
  sends = 0;
  vi.stubGlobal('indexedDB', { open: () => answer(database) });
  vi.stubGlobal('navigator', {
    locks: { request: (_name: string, _options: unknown, act: (lock: object) => unknown) => act({}) },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type IsPaid = (slot: bigint) => Promise<boolean>;

async function newOptions(): Promise<SenderOptions> {
  const { fake } = await setUp();
  return { client: fake.client, network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } };
}

/** Pays with a sender that records the payment and then ends as given. */
async function pay(end: () => Promise<Receipt>, isPaid: IsPaid = () => Promise.resolve(false)): Promise<string> {
  const signer = await generateKeyPairSigner();
  vi.spyOn(Sender.prototype, 'send').mockImplementation(async (_signer, _instructions, options) => {
    sends += 1;
    await options?.beforeSend?.(SENT);
    return end();
  });
  const instructions = [transfer(signer.address, signer.address)];
  return new BrowserJournal(await newOptions()).pay({ bill: 'bill 7', instructions, isPaid, signer });
}

const payWith = async (end: () => Promise<never>): Promise<Error> => failure(pay(end));

/** Pays where an earlier payment has left a record, of which the chain says this. */
async function payAfter(outcome: Outcome, isPaid: IsPaid): Promise<string> {
  bills.set('bill 7', OPEN);
  vi.spyOn(Sender.prototype, 'settle').mockResolvedValue(outcome);
  return pay(() => Promise.resolve({} as Receipt), isPaid);
}
describe('T12/browser-journal', () => {
  const other = new UnsentError(new Error('another payment'));

  it.each([
    ['nothing was sent', new UnsentError(new Error('refused'))],
    ['the last try was not sent', new RetryFailedError(new Error('refused'))],
  ])('drops the record when %s', async (_, error) => {
    expect(await payWith(() => Promise.reject(error))).toBe(error);
    expect(bills.size).toBe(0);
  });

  it.each([
    ['is unclear', new IndeterminateError(SENT)],
    ['is unclear, with the UnsentError of another payment behind it', new IndeterminateError(SENT, 'pay', other)],
    ['failed on the chain', new FailedOnChainError(other, { priorIndeterminate: false, signature: SIGNATURE })],
    ['has expired', new BlockhashExpiredError({ cause: other })],
    ['ended with an error that nobody knows', new Error('unknown', { cause: other })],
  ])('keeps the record when the payment %s', async (_, error) => {
    expect(await payWith(() => Promise.reject(error))).toBe(error);
    expect(bills.get('bill 7')).toEqual(OPEN);
  });

  it('pays nothing when a payment that landed long ago is called expired: the account decides', async () => {
    const isPaid = vi.fn<IsPaid>().mockResolvedValue(true);
    expect(await payAfter({ slot: 350n, state: 'expired' }, isPaid)).toBe('paid before');
    expect(isPaid.mock.calls).toEqual([[350n]]);
    expect(sends).toBe(0);
    expect(bills.get('bill 7')).toEqual({ ...OPEN, state: 'paid' });
  });

  it.each(['expired', 'failed'] as const)('pays once more when the payment before has %s', async (state) => {
    expect(await payAfter({ slot: 350n, state }, () => Promise.resolve(false))).toBe('paid now');
    expect(bills.get('bill 7')).toEqual({ ...OPEN, state: 'paid' });
  });

  it('pays nothing while the payment before can still land', async () => {
    const error = await failure(payAfter({ state: 'unknown' }, () => Promise.resolve(false)));
    expect(error).toBeInstanceOf(PaymentPendingError);
    expect(sends).toBe(0);
    expect(bills.get('bill 7')).toEqual(OPEN);
  });

  it('pays nothing without a record when the account says that the bill is paid', async () => {
    expect(
      await pay(
        () => Promise.resolve({} as Receipt),
        () => Promise.resolve(true),
      ),
    ).toBe('paid before');
    expect(sends).toBe(0);
  });

  it('pays nothing while another tab has the lock', async () => {
    vi.stubGlobal('navigator', {
      locks: { request: (_name: string, _options: unknown, act: (lock: null) => unknown) => act(null) },
    });
    expect(await payWith(() => Promise.reject(new Error('sent')))).toBeInstanceOf(PaymentPendingError);
    expect(sends).toBe(0);
  });

  it('refuses a paymaster, which would have the payment before the record', async () => {
    const { address } = await generateKeyPairSigner();
    const paymaster: Paymaster = {
      address: () => Promise.resolve(address),
      fallsBack: false,
      feeTransfer: () => Promise.resolve(undefined),
      sign: (transaction) => Promise.resolve(transaction),
    };
    const options: SenderOptions = { ...(await newOptions()), paymaster };
    expect(() => new BrowserJournal(options)).toThrow('without a paymaster');
  });
});
