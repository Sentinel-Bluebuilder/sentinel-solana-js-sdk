// Pays a bill once from a browser, also when two tabs are open, a tab is closed in the middle, or the browser is killed.
// A lock lets one tab at a time work on a bill. The record is in IndexedDB, on disk before the payment leaves. A record can
// be lost, for example when the user clears the storage, and another device has none: so `isPaid` is asked as well. It
// cannot see a payment that is still on its way.
import type { Instruction, TransactionSigner } from '@solana/kit';
import { RetryFailedError, Sender, UnsentError } from 'sentinel-solana-js-sdk';
import type { InFlight, SenderOptions } from 'sentinel-solana-js-sdk';

/** What is kept for each bill. A paid one stays, so that another tab sees that nothing is left to do. */
interface BillRecord {
  readonly bill: string;
  readonly sent: InFlight;
  readonly state: 'open' | 'paid';
}

/** What a payment needs. */
export interface Payment {
  /** Your own name for what is paid: one bill, one name. */
  readonly bill: string;
  /** Different for each bill. Two equal payments at the same moment can be one transaction, which pays only once. */
  readonly instructions: readonly Instruction[];
  /** Reads the account that the payment changes, from this slot on (`minContextSlot`): is the bill paid? */
  readonly isPaid: (slot: bigint) => Promise<boolean>;
  readonly signer: TransactionSigner;
  /** 0 for a wallet that does not know version 1; see browser-wallet.ts. */
  readonly version?: 0 | 1;
}

/** Another tab is paying, or the outcome of an earlier payment is not known yet. Ask again later; do not pay. */
export class PaymentPendingError extends Error {
  override readonly name = 'PaymentPendingError';

  constructor(bill: string, options?: ErrorOptions) {
    super(`a payment for ${bill} is still open`, options);
  }
}

/** The records of all tabs of this site. */
export class BrowserJournal {
  readonly #database: Promise<IDBDatabase>;
  readonly #name: string;
  readonly #sender: Sender;

  /**
   * Not with a paymaster: it has the signed payment before there is a record of it. When its answer is lost, or the tab is
   * closed just then, the next call would pay again.
   */
  constructor(options: Omit<SenderOptions, 'paymaster'>, name = 'payments') {
    // The type alone does not refuse the options of another sender.
    if ((options as SenderOptions).paymaster !== undefined)
      throw new Error('the payment journal works without a paymaster only');
    this.#name = name;
    this.#sender = new Sender(options);
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('bills', { keyPath: 'bill' });
    this.#database = resultOf(request);
  }

  /** Pays unless the bill is paid already. The answer says whether this call paid it. */
  async pay(payment: Payment): Promise<'paid before' | 'paid now'> {
    const { bill } = payment;
    // The lock covers the whole payment, not only the record: `settle` in another tab may send the same signed bytes
    // again, and the sender here would not know that when the server refuses its own copy.
    return navigator.locks.request(`${this.#name}:${bill}`, { ifAvailable: true }, async (lock) => {
      if (lock === null) throw new PaymentPendingError(bill);
      if (await this.#isSettled(payment)) return 'paid before';
      await this.#send(payment);
      return 'paid now';
    });
  }

  /** Ends when the change is on disk, not when the request is done. */
  async #change(act: (store: IDBObjectStore) => void): Promise<void> {
    const transaction = (await this.#database).transaction('bills', 'readwrite', { durability: 'strict' });
    act(transaction.objectStore('bills'));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => {
        resolve();
      };
      transaction.onabort = () => {
        reject(new Error('the payment journal cannot be written', { cause: transaction.error }));
      };
    });
  }

  /** False when it is certain that no earlier payment stands for the bill. */
  async #isSettled({ bill, isPaid }: Payment): Promise<boolean> {
    const store = (await this.#database).transaction('bills').objectStore('bills');
    const record = await resultOf(store.get(bill) as IDBRequest<BillRecord | undefined>);
    if (record === undefined) return isPaid(0n);
    if (record.state === 'paid') return true;

    const outcome = await this.#sender.settle(record.sent);
    if (outcome.state === 'unknown') throw new PaymentPendingError(bill);
    // A server with a short history says "expired" of a payment that landed long ago, so the account decides.
    if (outcome.state === 'failed' || (outcome.state === 'expired' && !(await isPaid(outcome.slot)))) return false;
    await this.#change((bills) => bills.put({ ...record, state: 'paid' } satisfies BillRecord));
    return true;
  }

  async #send({ bill, instructions, signer, version = 1 }: Payment): Promise<void> {
    let last: InFlight | undefined;
    try {
      await this.#sender.send(signer, instructions, {
        beforeSend: async (sent) => {
          await this.#change((bills) => bills.put({ bill, sent, state: 'open' } satisfies BillRecord));
          last = sent;
        },
        version,
      });
    } catch (error) {
      // Only here is it certain that the recorded bytes never left. After every other error the record stays. The causes
      // do not count: behind an unclear payment there can be the UnsentError of another one.
      if (error instanceof UnsentError || error instanceof RetryFailedError) {
        await this.#change((bills) => bills.delete(bill));
      }
      throw error;
    }
    if (last === undefined) throw new Error('the sender did not say what it sent');
    const sent = last;
    await this.#change((bills) => bills.put({ bill, sent, state: 'paid' } satisfies BillRecord));
  }
}

async function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(new Error('the payment journal cannot be read', { cause: request.error }));
    };
  });
}
