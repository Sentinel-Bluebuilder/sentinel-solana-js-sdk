// Pays a bill once from Node, also when the process is killed in the middle, or started twice at the same time.
// A lock lets one process at a time pay. The record is a file, on disk before the payment leaves. A record can be lost,
// for example with its disk: so `isPaid` is asked as well.
// Not covered: processes with another folder or `lockPort`, on another computer, or with a network of their own (container, WSL).
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as wait } from 'node:timers/promises';
import type { Instruction, TransactionSigner } from '@solana/kit';
import { RetryFailedError, Sender, UnsentError } from 'sentinel-solana-js-sdk';
import type { InFlight, SenderOptions } from 'sentinel-solana-js-sdk';

const ASK_AGAIN_MS = 2_000;
const MOST_QUESTIONS = 45;

/** What is kept for each bill. A paid one stays, so that the next start sees that nothing is left to do. */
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
}

/** Without a paymaster: it has the signed payment before there is a record of it, so a crash just then could pay twice. */
export interface FileJournalOptions extends Omit<SenderOptions, 'paymaster'> {
  /** Keeps the records. It has to exist, and to outlive a restart. */
  readonly folder: string;
  /**
   * A free port, best from 1024 to 32767, the same for all processes that use the folder. Nothing is sent over it. When
   * another program or the system has it, nothing is paid: stop all of them, then give all of them the same other port.
   */
  readonly lockPort: number;
}

/** Another process is paying, or the outcome of an earlier payment is not known yet. Ask again later; do not pay. */
export class PaymentPendingError extends Error {
  override readonly name = 'PaymentPendingError';
}

/** The records of all processes that use this folder. */
export class FileJournal {
  readonly #folder: string;
  readonly #lockPort: number;
  readonly #sender: Sender;

  constructor({ folder, lockPort, ...options }: FileJournalOptions) {
    // The type alone does not refuse the options of another sender, nor a port from a setting that is missing. With port 0
    // each process would get another one, and there would be no lock.
    if ('paymaster' in options) throw new Error('the payment journal works without a paymaster only');
    if (!Number.isInteger(lockPort) || lockPort < 1024 || lockPort > 65_535)
      throw new Error('lockPort has to be a whole number from 1024 to 65535');
    this.#folder = folder;
    this.#lockPort = lockPort;
    this.#sender = new Sender(options);
  }

  /** Pays unless the bill is paid already. The answer says whether this call paid it. */
  async pay(payment: Payment): Promise<'paid before' | 'paid now'> {
    // From the look at the record until the send has ended, for one bill at a time.
    const lock = await this.#lock();
    try {
      if (await this.#isSettled(payment)) return 'paid before';
      await this.#send(payment);
      return 'paid now';
    } finally {
      await new Promise((resolve) => lock.close(resolve));
    }
  }

  /** A port belongs to one process, and the system frees it when that process dies: no lock is ever left behind. */
  async #lock(): Promise<Server> {
    const server = createServer((socket) => socket.destroy());
    try {
      // `exclusive`, as the workers of a cluster would share the port.
      server.listen({ exclusive: true, host: '127.0.0.1', port: this.#lockPort });
      await once(server, 'listening');
      return server;
    } catch (error) {
      const port = String(this.#lockPort);
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE')
        throw new Error(`port ${port} cannot be the lock, see lockPort`, { cause: error });
      const text = `another process is paying; if this stays so, another program has port ${port}, see lockPort`;
      throw new PaymentPendingError(text, { cause: error });
    }
  }

  /** False when it is certain that no earlier payment stands for the bill. */
  async #isSettled({ bill, isPaid }: Payment): Promise<boolean> {
    const record = await this.#read(bill);
    if (record === undefined) return isPaid(0n);
    if (record.state === 'paid') return true;

    let outcome = await this.#sender.settle(record.sent);
    for (let questions = 1; outcome.state === 'unknown'; questions += 1) {
      if (questions === MOST_QUESTIONS) throw new PaymentPendingError(`${bill}: a payment is still open`);
      await wait(ASK_AGAIN_MS);
      outcome = await this.#sender.settle(record.sent);
    }
    // A server with a short history says "expired" of a payment that landed long ago, so the account decides.
    if (outcome.state === 'failed' || (outcome.state === 'expired' && !(await isPaid(outcome.slot)))) return false;
    await this.#write({ ...record, state: 'paid' });
    return true;
  }

  async #send({ bill, instructions, signer }: Payment): Promise<void> {
    try {
      await this.#sender.send(signer, instructions, {
        beforeSend: (sent) => this.#write({ bill, sent, state: 'open' }),
      });
    } catch (error) {
      // Only here is it certain that the recorded bytes never left. After every other error the record stays. The causes
      // do not count: behind an unclear payment there can be the UnsentError of another one.
      if (error instanceof UnsentError || error instanceof RetryFailedError)
        await rm(this.#file(bill), { force: true });
      throw error;
    }
    // The record is the one of the last try.
    const record = await this.#read(bill);
    if (record !== undefined) await this.#write({ ...record, state: 'paid' });
  }

  /** Any name of a bill makes a name that every system takes. */
  #file(bill: string): string {
    return join(this.#folder, `${createHash('sha256').update(bill).digest('hex')}.json`);
  }

  async #read(bill: string): Promise<BillRecord | undefined> {
    try {
      const restore = (key: string, value: string) => (key === 'lastValidBlockHeight' ? BigInt(value) : value);
      return JSON.parse(await readFile(this.#file(bill), 'utf8'), restore) as BillRecord;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  /** Beside, flushed, then renamed: a crash leaves the old record or the new one, never a half. */
  async #write(record: BillRecord): Promise<void> {
    const file = this.#file(record.bill);
    const text = JSON.stringify(record, (_, value: unknown) => (typeof value === 'bigint' ? String(value) : value));
    await writeFile(`${file}.new`, text, { flush: true });
    await rename(`${file}.new`, file);
    if (process.platform === 'win32') return; // Windows cannot flush a folder.
    const folder = await open(this.#folder);
    await folder.sync().finally(() => folder.close());
  }
}
