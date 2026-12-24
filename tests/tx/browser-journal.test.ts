// The example that keeps the record of a payment in the browser: when may it drop the record?
import type { Base64EncodedWireTransaction, Signature } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserJournal } from '../../examples/browser-journal.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  RetryFailedError,
  UnsentError,
} from '../../src/index.js';
import type { InFlight, Sender } from '../../src/index.js';
import { failure, setUp, transfer } from '../support/sender.js';

// The example names the package, which is built only for the release.
vi.mock('sentinel-solana-js-sdk', () => import('../../src/index.js'));

const SIGNATURE = 'signature' as Signature;
const SENT: InFlight = { lastValidBlockHeight: 250n, raw: 'raw' as Base64EncodedWireTransaction, signature: SIGNATURE };

const bills = new Map<string, unknown>();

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
  vi.stubGlobal('indexedDB', { open: () => answer(database) });
  vi.stubGlobal('navigator', {
    locks: { request: (_name: string, _options: unknown, act: (lock: object) => unknown) => act({}) },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Pays with a sender that records the payment and then ends as given. */
async function payWith(end: () => Promise<never>): Promise<Error> {
  const { newSender, signer } = await setUp();
  const sender: Sender = newSender();
  vi.spyOn(sender, 'send').mockImplementation(async (_signer, _instructions, options) => {
    await options?.beforeSend?.(SENT);
    return end();
  });
  const instructions = [transfer(signer.address, signer.address)];
  const isPaid = (): Promise<boolean> => Promise.resolve(false);
  return failure(new BrowserJournal().pay({ bill: 'bill 7', instructions, isPaid, sender, signer }));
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
    expect(bills.get('bill 7')).toEqual({ bill: 'bill 7', sent: SENT, state: 'open' });
  });
});
