// Devnet, for hours: reads and payments into one channel, disturbed on purpose. At the end the chain says what was paid.
//   SENTINEL_LIVE_KEY           key file of the test wallet
//   SENTINEL_SOAK_PAYMENTS      how many bills; without it nothing runs
//   SENTINEL_SOAK_PAUSE_S       from one payment to the next, at least 7
//   SENTINEL_SOAK_JOURNAL       file outside of the copy; the same file again continues a run that was stopped
//   SENTINEL_SOAK_MINUTES       after this time it stops between two bills, to be continued; without it, only at the end
//   SENTINEL_SOAK_MAX_LAMPORTS  the most that the wallet may lose, with the rent that comes back later
//   SENTINEL_SOAK_MAX_TOKENS    the most that the channel may hold, in base units; it comes back after the close
import { setTimeout as wait } from 'node:timers/promises';

import type { Address, Signature } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { messageOf } from '../../src/core/wrap-error.js';
import { CheckError, Sender } from '../../src/index.js';
import { AT, KEY_FILE, Live } from '../support/live.js';
import {
  amountOf,
  amountsIn,
  audit,
  checkEscrow,
  checkSpending,
  refusePaidTwice,
  Soak,
  SoakJournal,
} from '../support/soak.js';
import type { ChainPayment, Start } from '../support/soak.js';

const ESCROW = 1_000n;
const FINAL_MS = 45_000;
const FINAL_RETRY_MS = 15_000;
// The public server allows 10 of these in 10 s.
const GET_TRANSACTION_MS = 1_200;
const HISTORY_EVERY = 5;
const LEAST_PAUSE_S = 7;
const MAX_LAMPORTS = 50_000_000n;
const MAX_TOKENS = 2_000_000n;
const MOST_FAILED_READS = 20;
const PAGE = 1_000;
const READ_PAUSE_MS = 30_000;
const STATUS_BATCH = 256;

const count = Number(process.env['SENTINEL_SOAK_PAYMENTS'] ?? 0);
const maxLamports = BigInt(process.env['SENTINEL_SOAK_MAX_LAMPORTS'] ?? MAX_LAMPORTS);
const maxTokens = BigInt(process.env['SENTINEL_SOAK_MAX_TOKENS'] ?? MAX_TOKENS);
const minutes = Number(process.env['SENTINEL_SOAK_MINUTES'] ?? Infinity);
const path = process.env['SENTINEL_SOAK_JOURNAL'] ?? '';
const pauseMs = Math.max(Number(process.env['SENTINEL_SOAK_PAUSE_S'] ?? 0), LEAST_PAUSE_S) * 1_000;

const say = (message: string): void => {
  process.stdout.write(`${new Date().toISOString()} ${message}\n`);
};

/** All payments into the channel that the chain has, read a little at a time. */
class History {
  payments: ChainPayment[] = [];
  /** What a landed transaction paid never changes, so it is asked for once. */
  readonly #amounts = new Map<Signature, readonly bigint[]>();
  readonly #channel: Address;
  #last: Signature | undefined;
  readonly #live: Live;

  constructor(live: Live, channel: Address) {
    this.#channel = channel;
    this.#live = live;
  }

  /** The next read lists everything again, from the first payment on. */
  forget(): void {
    this.payments = [];
    this.#last = undefined;
  }

  async read(): Promise<void> {
    const { rpc } = this.#live.client;
    const found: { readonly err: unknown; readonly signature: Signature }[] = [];
    for (;;) {
      const before = found.at(-1)?.signature;
      const page = await rpc
        .getSignaturesForAddress(this.#channel, {
          commitment: 'confirmed',
          limit: PAGE,
          ...(before && { before }),
          ...(this.#last && { until: this.#last }),
        })
        .send();
      found.push(...page);
      if (page.length < PAGE) break;
    }
    // The oldest first: a read that fails in the middle goes on from there the next time.
    for (const { err, signature } of found.reverse()) {
      if (err === null) {
        for (const amount of await this.#amountsOf(signature)) this.payments.push({ amount, signature });
      }
      this.#last = signature;
    }
  }

  async #amountsOf(signature: Signature): Promise<readonly bigint[]> {
    const known = this.#amounts.get(signature);
    if (known !== undefined) return known;
    await wait(GET_TRANSACTION_MS);
    const options = { commitment: 'confirmed', encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
    const transaction = await this.#live.client.rpc.getTransaction(signature, options).send();
    if (transaction === null) throw new Error(`the server does not have ${signature} yet`);
    const amounts = amountsIn(transaction.transaction[0]);
    this.#amounts.set(signature, amounts);
    return amounts;
  }
}

/** For the last questions: the run has done its work, so it does not end because a server is busy. */
async function surely<T>(doing: string, ask: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await ask();
    } catch (error) {
      say(`${doing}: ${messageOf(error)}`);
      if (tries > MOST_FAILED_READS) throw error;
      await wait(FINAL_RETRY_MS);
    }
  }
}

/** Opens a channel on any node that takes one. The node never gets a voucher, so the money comes back. */
async function open(live: Live, journal: SoakJournal): Promise<Start> {
  const { owner, sdk, signer } = live;
  const { value: lamports } = await live.client.rpc.getBalance(owner).send();
  for (const { address: node } of await sdk.read.nodes.find()) {
    try {
      const terms = { kind: 'voucher', voucherSigner: owner } as const;
      const checked = await sdk.user.checkChannel({ allowAnother: true, escrow: ESCROW, node, signer, terms });
      const [channel] = await dvpn.findChannelPda({ channelId: checked.plan.channelId, owner }, AT);
      // Before the send: a run that is killed here finds no such account, and says so.
      const start = {
        channel,
        escrow: ESCROW.toString(),
        lamports: lamports.toString(),
        type: 'start',
      } as const;
      journal.add(start);
      await live.send('open_channel', sdk.user.openChannel(checked));
      return start;
    } catch (error) {
      if (!(error instanceof CheckError)) throw error;
    }
  }
  throw new Error('no node on the network takes a channel');
}

/** What became of each recorded signature, by another question than the history of the channel. */
async function landedOf(live: Live, signatures: readonly string[]): Promise<ReadonlySet<string>> {
  const landed = new Set<string>();
  for (let i = 0; i < signatures.length; i += STATUS_BATCH) {
    const batch = signatures.slice(i, i + STATUS_BATCH) as Signature[];
    const { value } = await live.client.rpc.getSignatureStatuses(batch, { searchTransactionHistory: true }).send();
    value.forEach((status, k) => {
      const signature = batch[k];
      if (status?.err === null && signature !== undefined) landed.add(signature);
    });
  }
  return landed;
}

describe.skipIf(KEY_FILE === undefined || count === 0)('T11/soak-24h', () => {
  it('pays every bill once', { timeout: count * (pauseMs + 60_000) + 600_000 }, async () => {
    expect(path).not.toBe('');
    const stopAt = performance.now() + minutes * 60_000;
    const live = await Live.start();
    const { client, owner, sdk, signer } = live;
    const journal = new SoakJournal(path);
    if (journal.start === undefined) say('a new run');
    else say(`goes on at bill ${journal.nextBill().toString()}`);
    const start = journal.start ?? (await open(live, journal));
    const channel = start.channel as Address;
    const history = new History(live, channel);

    const escrow = async (minContextSlot: bigint): Promise<bigint> =>
      (await sdk.read.channels.fetch(channel, { minContextSlot })).value.escrow;
    const expected = (): bigint => BigInt(start.escrow) + journal.paid();
    const soakOptions = {
      client,
      isPaid: async (bill: number, slot: bigint) => (await escrow(slot)) >= expected() + amountOf(bill),
      journal,
      log: say,
      newSender: (through: ConstructorParameters<typeof Sender>[0]['client']) =>
        new Sender({ client: through, network: sdk.read.network }),
      payment: async (amount: bigint) => [
        await sdk.user.fundChannels({ amounts: [amount], owner, signer, subjects: [channel] }),
      ],
      signer,
      waitMs: 2_000,
    };
    const soak = new Soak(soakOptions);

    let spent = 0n;
    let reads = 0;
    let failedReads = 0;
    let failedInARow = 0;
    const wrong: string[] = [];
    const lost = async (): Promise<bigint> =>
      BigInt(start.lamports) - (await client.rpc.getBalance(owner, { commitment: 'confirmed' }).send()).value;
    /** The outside may fail for a while; a wrong answer may not come at all. */
    const look = async (doing: string, read: () => Promise<void>): Promise<void> => {
      reads += 1;
      try {
        await read();
        failedInARow = 0;
      } catch (error) {
        failedReads += 1;
        failedInARow += 1;
        say(`${doing}: ${messageOf(error)}`);
        if (failedInARow > MOST_FAILED_READS) throw error;
      }
    };

    const payments = async (): Promise<readonly ChainPayment[] | undefined> => {
      let read: readonly ChainPayment[] | undefined;
      await look('reading the history', async () => {
        await history.read();
        read = history.payments;
      });
      return read;
    };

    for (let bill = journal.nextBill(); bill <= count; bill = journal.nextBill()) {
      if (performance.now() >= stopAt) {
        say(`stops before bill ${bill.toString()}, to be continued`);
        expect(wrong).toEqual([]);
        return;
      }
      const next = performance.now() + pauseMs;
      await look('reading the balance', async () => {
        spent = await lost();
      });
      checkSpending('lamports', spent, maxLamports);
      checkSpending('tokens', expected() + amountOf(bill), maxTokens);
      await soak.pay(bill);
      if (bill % HISTORY_EVERY === 0) {
        await look('reading the history', () => history.read());
        refusePaidTwice(journal.lines, history.payments);
        say(`bill ${bill.toString()} of ${count.toString()}, ${history.payments.length.toString()} on the chain`);
      }
      do {
        await wait(Math.max(0, Math.min(READ_PAUSE_MS, next - performance.now())));
        let got: bigint | undefined;
        await look('reading the channel', async () => {
          got = await escrow(soak.slot);
        });
        // Outside of `look`, which forgives: these errors end the run.
        if (got !== undefined && !(await checkEscrow(got, { history: payments, journal, waitMs: 5_000 }))) {
          wrong.push(`after bill ${bill.toString()}: ${got.toString()}`);
          say(`the channel holds ${got.toString()} and should hold ${expected().toString()}`);
        }
      } while (performance.now() < next);
    }

    // Once more from the first payment on, so that nothing that the server showed late is missing.
    await wait(FINAL_MS);
    history.forget();
    await surely('reading the history', () => history.read());
    refusePaidTwice(journal.lines, history.payments);
    const result = audit(journal.lines, history.payments);
    const signatures = journal.lines.filter((line) => line.type === 'sent').map(({ signature }) => signature);
    const landed = await surely('asking for the signatures', () => landedOf(live, signatures));
    const report = {
      ...result,
      disturbed: Object.fromEntries(soak.disturbed),
      failedReads,
      lamports: (await surely('reading the balance', lost)).toString(),
      memoryMb: Math.round(process.memoryUsage().rss / 2 ** 20),
      onChain: history.payments.length,
      paid: journal.paid().toString(),
      reads,
      signed: signatures.length,
      wrong,
    };
    say(JSON.stringify(report));
    expect(result).toEqual({ lost: [], open: [], paidTwice: [], unnoticed: [], unrecorded: [] });
    expect([...landed].sort()).toEqual(history.payments.map(({ signature }) => signature).sort());
    expect(history.payments).toHaveLength(count);
    expect(await surely('reading the channel', () => escrow(soak.slot))).toBe(expected());
    expect(wrong).toEqual([]);
    await live.send('start_close_channel', sdk.user.startCloseChannel({ channel, signer }));
  });
});
