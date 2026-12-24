// A long run of payments that are disturbed on purpose. Each one is on disk before it leaves, so the run can be killed
// and continued. What was paid is counted from the chain: each bill has an amount of its own, which names it there.
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, truncateSync, writeSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit';
import type {
  Base64EncodedWireTransaction,
  Instruction,
  ReadonlyUint8Array,
  Signature,
  TransactionSigner,
} from '@solana/kit';

import { findCause, messageOf } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { UnsentError } from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import type { Sender } from '../../src/tx/tx.js';

const FIRST_AMOUNT = 1_000n;
const HISTORY_TRIES = 3;
// With a wait after each: the network may be away for some minutes.
const MOST_TRIES = 300;

/** What happens to the first copy of a payment on its way. After a kill nobody but the journal knows of it. */
export type Disturbance = 'answer lost' | 'killed after the send' | 'killed before the send' | 'send lost';

const DISTURBANCES: readonly (Disturbance | undefined)[] = [
  undefined,
  'answer lost',
  undefined,
  'killed after the send',
  'send lost',
  'killed before the send',
];

/** What was there before the first payment. */
export interface Start {
  readonly channel: string;
  readonly escrow: string;
  readonly lamports: string;
  readonly type: 'start';
}

/** Written before the bytes leave. */
interface Sent {
  readonly amount: string;
  readonly bill: number;
  readonly lastValidBlockHeight: string;
  readonly raw: string | undefined;
  readonly signature: string;
  readonly type: 'sent';
}

interface Ended {
  readonly bill: number;
  readonly state: 'landed' | 'unpaid';
  readonly type: 'ended';
}

export type Line = Ended | Sent | Start;

export interface ChainPayment {
  readonly amount: bigint;
  readonly signature: string;
}

/** Bills and signatures that are not as they should be. All lists are empty after a good run. */
export interface Audit {
  /** The journal says that it was paid, and the chain does not have it. */
  readonly lost: readonly number[];
  /** Nobody knows yet. */
  readonly open: readonly number[];
  readonly paidTwice: readonly number[];
  /** The chain has it, and the journal does not say that it was paid. */
  readonly unnoticed: readonly number[];
  /** Payments on the chain that were not written down before. */
  readonly unrecorded: readonly string[];
}

/** One bill was paid more than once: the run ends at once. */
export class PaidTwiceError extends Error {
  override readonly name = 'PaidTwiceError';

  constructor(bills: readonly number[]) {
    super(`paid twice: bill ${bills.join(', ')}`);
  }
}

/** The channel holds more than all payments that the chain shows: the run ends, as nobody knows what was paid. */
export class UnexplainedEscrowError extends Error {
  override readonly name = 'UnexplainedEscrowError';

  constructor(got: bigint, expected: bigint) {
    super(`the channel holds ${got.toString()} and should hold ${expected.toString()}`);
  }
}

export class SpendingLimitError extends Error {
  override readonly name = 'SpendingLimitError';

  constructor(what: string, spent: bigint, limit: bigint) {
    super(`the limit is reached: ${spent.toString()} of ${limit.toString()} ${what}`);
  }
}

export const amountOf = (bill: number): bigint => FIRST_AMOUNT + BigInt(bill);
export const disturbanceOf = (bill: number): Disturbance | undefined => DISTURBANCES[bill % DISTURBANCES.length];

/** The records on disk, one JSON object per line. They hold signed bytes, and never a key. */
export class SoakJournal {
  readonly #lines: Line[];
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
    const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
    // A line without its end was cut off by a kill. Nothing was sent for it, because the send waits for the disk.
    const whole = text.slice(0, text.lastIndexOf('\n') + 1);
    if (whole !== text) truncateSync(path, Buffer.byteLength(whole));
    this.#lines = whole
      .split('\n')
      .filter((line) => line !== '')
      .map((line) => JSON.parse(line) as Line);
  }

  get lines(): readonly Line[] {
    return this.#lines;
  }

  get start(): Start | undefined {
    return this.#lines.find((line) => line.type === 'start');
  }

  /** Returns when the line is on disk. */
  add(line: Line): void {
    const file = openSync(this.#path, 'a', 0o600);
    try {
      writeSync(file, `${JSON.stringify(line)}\n`);
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    this.#lines.push(line);
  }

  /** The number of the first bill that is not paid. */
  nextBill(): number {
    let bill = 1;
    while (this.stateOf(bill) === 'landed') bill += 1;
    return bill;
  }

  /** The sum of all bills that are paid by the journal. */
  paid(): bigint {
    return this.#lines.reduce(
      (sum, line) => (line.type === 'ended' && line.state === 'landed' ? sum + amountOf(line.bill) : sum),
      0n,
    );
  }

  /** The last payment of a bill, when its end is not known. */
  open(bill: number): InFlight | undefined {
    const last = this.#lastOf(bill);
    if (last?.type !== 'sent') return undefined;
    return {
      lastValidBlockHeight: BigInt(last.lastValidBlockHeight),
      raw: last.raw as Base64EncodedWireTransaction,
      signature: last.signature as Signature,
    };
  }

  stateOf(bill: number): 'landed' | 'open' | 'unpaid' {
    const last = this.#lastOf(bill);
    if (last === undefined) return 'unpaid';
    return last.type === 'sent' ? 'open' : last.state;
  }

  #lastOf(bill: number): Ended | Sent | undefined {
    return this.#lines.filter((line) => line.type !== 'start' && line.bill === bill).at(-1) as Ended | Sent | undefined;
  }
}

/** Where `checkEscrow` looks. */
export interface EscrowCheck {
  /** All payments on the chain, or undefined when they cannot be read now. */
  readonly history: () => Promise<readonly ChainPayment[] | undefined>;
  readonly journal: SoakJournal;
  readonly waitMs: number;
}

/** What a run needs to know about the payment that it makes. */
export interface SoakOptions {
  readonly client: { readonly transport: DoorTransport };
  /** Is the bill paid, in the state at this slot or later? For a server that has forgotten the transaction. */
  readonly isPaid: (bill: number, slot: bigint) => Promise<boolean>;
  readonly journal: SoakJournal;
  readonly log: (message: string) => void;
  /** Called again after each kill, as a new process would do it. */
  readonly newSender: (client: { readonly transport: DoorTransport }) => Sender;
  readonly payment: (amount: bigint) => Promise<readonly Instruction[]>;
  readonly signer: TransactionSigner;
  readonly waitMs: number;
}

/** Pays one bill after the other. */
export class Soak {
  readonly disturbed = new Map<Disturbance, number>();
  /** State that is read here or later shows every payment that is done. */
  slot = 0n;
  #next: { readonly disturbance: Disturbance; readonly kill: AbortController } | undefined;
  readonly #options: SoakOptions;
  #sender: Sender;

  constructor(options: SoakOptions) {
    this.#options = options;
    this.#sender = this.#newSender();
  }

  /** Ends when the chain has the payment. A new one is signed only when it is certain that the last one cannot land. */
  async pay(bill: number, disturbance = disturbanceOf(bill)): Promise<void> {
    const { journal, log, waitMs } = this.#options;
    let next = disturbance;
    for (let tries = 1; journal.stateOf(bill) !== 'landed'; tries += 1) {
      if (tries > MOST_TRIES) throw new Error(`bill ${bill.toString()} does not come to an end`);
      const open = journal.open(bill);
      if (open === undefined) {
        await this.#send(bill, next);
        next = undefined;
      } else {
        try {
          await this.#settle(bill, open);
        } catch (error) {
          log(`bill ${bill.toString()}: ${messageOf(error)}`);
        }
      }
      if (journal.stateOf(bill) !== 'landed') await wait(waitMs);
    }
  }

  #end(bill: number, state: Ended['state']): void {
    this.#options.journal.add({ bill, state, type: 'ended' });
  }

  #newSender(): Sender {
    return this.#options.newSender({ transport: this.#transport });
  }

  async #send(bill: number, disturbance: Disturbance | undefined): Promise<void> {
    const { journal, log, payment, signer } = this.#options;
    const amount = amountOf(bill);
    const kill = new AbortController();
    this.#next = disturbance && { disturbance, kill };
    try {
      const { slot } = await this.#sender.send(signer, await payment(amount), {
        beforeSend: ({ lastValidBlockHeight, raw, signature }) => {
          const height = lastValidBlockHeight.toString();
          journal.add({
            amount: amount.toString(),
            bill,
            lastValidBlockHeight: height,
            raw,
            signature,
            type: 'sent',
          });
        },
        label: `bill ${bill.toString()}`,
        signal: kill.signal,
      });
      this.slot = slot;
      this.#end(bill, 'landed');
    } catch (error) {
      log(messageOf(error));
      if (findCause(error, UnsentError) !== undefined) this.#end(bill, 'unpaid');
      if (kill.signal.aborted) this.#sender = this.#newSender();
    } finally {
      this.#next = undefined;
    }
  }

  async #settle(bill: number, open: InFlight): Promise<void> {
    const outcome = await this.#sender.settle(open);
    if (outcome.state === 'unknown') return;
    this.slot = outcome.slot;
    const isPaid =
      outcome.state === 'landed' || (outcome.state === 'expired' && (await this.#options.isPaid(bill, outcome.slot)));
    this.#end(bill, isPaid ? 'landed' : 'unpaid');
  }

  readonly #transport: DoorTransport = async (request) => {
    const { transport } = this.#options.client;
    const next = this.#next;
    if (next === undefined || (request.payload as { readonly method: string }).method !== 'sendTransaction') {
      return transport(request);
    }
    this.#next = undefined;
    const { disturbance, kill } = next;
    this.disturbed.set(disturbance, (this.disturbed.get(disturbance) ?? 0) + 1);
    if (disturbance === 'answer lost' || disturbance === 'killed after the send') await transport(request);
    if (disturbance.startsWith('killed')) kill.abort();
    throw new TypeError('fetch failed');
  };
}

/** Compares the journal with the payments that the chain has. */
export function audit(lines: readonly Line[], payments: readonly ChainPayment[]): Audit {
  const sent = lines.filter((line) => line.type === 'sent');
  const recorded = new Set(sent.map(({ signature }) => signature));
  const landed = new Set<number>();
  const open = new Set<number>();
  for (const line of lines) {
    if (line.type === 'start') continue;
    open.delete(line.bill);
    if (line.type === 'sent') open.add(line.bill);
    else if (line.state === 'landed') landed.add(line.bill);
  }

  const onChain = new Map<number, Set<string>>();
  for (const { amount, signature } of payments) {
    const bill = Number(amount - FIRST_AMOUNT);
    onChain.set(bill, (onChain.get(bill) ?? new Set()).add(signature));
  }
  const paid = [...onChain.keys()];
  return {
    lost: [...landed].filter((bill) => !onChain.has(bill)),
    open: [...open],
    paidTwice: paid.filter((bill) => (onChain.get(bill)?.size ?? 0) > 1),
    unnoticed: paid.filter((bill) => !landed.has(bill)),
    unrecorded: payments.map(({ signature }) => signature).filter((signature) => !recorded.has(signature)),
  };
}

/** Throws at the first bill that the chain has twice. */
export function refusePaidTwice(lines: readonly Line[], payments: readonly ChainPayment[]): void {
  const { paidTwice } = audit(lines, payments);
  if (paidTwice.length > 0) throw new PaidTwiceError(paidTwice);
}

/**
 * Compares what the channel holds with the journal. When it is something else, the history of the chain is read at once:
 * a bill that was paid twice ends the run, and so does more money than the history explains. False for a smaller fault.
 */
export async function checkEscrow(got: bigint, { history, journal, waitMs }: EscrowCheck): Promise<boolean> {
  const before = BigInt(journal.start?.escrow ?? 0);
  const expected = before + journal.paid();
  if (got === expected) return true;

  // More than once, because a server may show a transaction in the history later than in the account.
  for (let tries = 1; tries <= HISTORY_TRIES; tries += 1) {
    if (tries > 1) await wait(waitMs);
    const payments = await history();
    if (payments === undefined) continue;
    refusePaidTwice(journal.lines, payments);
    if (got <= payments.reduce((sum, { amount }) => sum + amount, before)) return false;
  }
  throw new UnexplainedEscrowError(got, expected);
}

/** Throws before a payment that would go over the limit. */
export function checkSpending(what: string, spent: bigint, limit: bigint): void {
  if (spent > limit) throw new SpendingLimitError(what, spent, limit);
}

/** The amounts that a transaction pays into channels. */
export function amountsIn(raw: string): readonly bigint[] {
  const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(raw));
  const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  const data: readonly (ReadonlyUint8Array | undefined)[] =
    message.version === 1
      ? message.instructionPayloads.map(({ instructionData }) => instructionData)
      : message.instructions.map((instruction) => instruction.data);
  return data.flatMap((bytes) =>
    bytes !== undefined && isFunding(bytes) ? dvpn.getFundChannelsInstructionDataDecoder().decode(bytes).amounts : [],
  );
}

function isFunding(data: ReadonlyUint8Array): boolean {
  return dvpn.FUND_CHANNELS_DISCRIMINATOR.every((byte, i) => data[i] === byte);
}
