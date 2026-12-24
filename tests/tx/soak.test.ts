// The long run on devnet, proven without a network: it pays once whatever happens on the way, and it would notice.
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { address, compileTransaction, getBase64EncodedWireTransaction } from '@solana/kit';
import type { Instruction } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { SentTransaction } from '../support/fake-rpc.js';
import { newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';
import {
  amountOf,
  amountsIn,
  audit,
  checkEscrow,
  checkSpending,
  disturbanceOf,
  PaidTwiceError,
  refusePaidTwice,
  Soak,
  SoakJournal,
  SpendingLimitError,
  UnexplainedEscrowError,
} from '../support/soak.js';
import type { ChainPayment, Line } from '../support/soak.js';
import { newMessage } from '../support/transaction.js';

const GOOD = { lost: [], open: [], paidTwice: [], unnoticed: [], unrecorded: [] };
const BILLS = 6;

let folder: string;
let path: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'soak-'));
  path = join(folder, 'journal.jsonl');
});
afterEach(() => {
  rmSync(folder, { force: true, recursive: true });
});

/** The lamports of a transfer are the amount; equal bytes land only once. */
function payments(sent: readonly SentTransaction[]): readonly ChainPayment[] {
  const found = new Map<string, bigint>();
  for (const { message, signature } of sent) {
    if (message.version !== 1) continue;
    const data = Uint8Array.from(message.instructionPayloads[0]?.instructionData ?? []);
    found.set(signature, new DataView(data.buffer).getBigUint64(4, true));
  }
  return [...found].map(([signature, amount]) => ({ amount, signature }));
}

function newSoak({ fake, logs, newSender, signer }: Setup, isPaid = false): Soak {
  return new Soak({
    client: fake.client,
    isPaid: () => Promise.resolve(isPaid),
    journal: new SoakJournal(path),
    log: (message) => logs.push(message),
    newSender: (client) => newSender({}, { client }),
    payment: (amount) => Promise.resolve([transfer(signer.address, signer.address, amount)]),
    signer,
    waitMs: 1,
  });
}

const sent = (bill: number, signature: string): Line => ({
  amount: amountOf(bill).toString(),
  bill,
  lastValidBlockHeight: '1',
  raw: undefined,
  signature,
  type: 'sent',
});
const landed = (bill: number): Line => ({ bill, state: 'landed', type: 'ended' });
const unpaid = (bill: number): Line => ({ bill, state: 'unpaid', type: 'ended' });
const onChain = (bill: number, signature: string): ChainPayment => ({ amount: amountOf(bill), signature });

describe('T11/soak-proves-itself', () => {
  it('pays each bill once, whatever happens on the way', { timeout: 60_000 }, async () => {
    const setup = await setUp();
    newBlockhashEachTry(setup.fake);
    const soak = newSoak(setup);
    for (let bill = 1; bill <= BILLS; bill += 1) await soak.pay(bill);

    expect(Object.fromEntries(soak.disturbed)).toEqual({
      'answer lost': 1,
      'killed after the send': 1,
      'killed before the send': 1,
      'send lost': 1,
    });
    const { lines } = new SoakJournal(path);
    const paid = payments(setup.fake.sent);
    expect(paid).toHaveLength(BILLS);
    expect(audit(lines, paid)).toEqual(GOOD);
  });

  it('goes on after a kill with the payment that is on disk, and signs no other one', async () => {
    const setup = await setUp();
    newBlockhashEachTry(setup.fake);
    const before = newSoak(setup);
    await before.pay(1, undefined);
    // The process ends after the bytes have left: the journal on disk is all that is left.
    const text = readFileSync(path, 'utf8');
    rmSync(path);
    appendFileSync(path, `${text.split('\n')[0] ?? ''}\n{"bill":1,"state":"lan`);

    const journal = new SoakJournal(path);
    expect(journal.stateOf(1)).toBe('open');
    expect(journal.nextBill()).toBe(1);
    await newSoak(setup).pay(1);
    expect(payments(setup.fake.sent)).toHaveLength(1);
    const after = new SoakJournal(path);
    expect(after.nextBill()).toBe(2);
    expect(after.paid()).toBe(amountOf(1));
  });

  it.each([
    ['is not paid again when the account shows it', true, 0],
    ['is paid when the account does not show it', false, 1],
  ])('a payment that the server says has expired %s', async (_, isPaid, more) => {
    const setup = await setUp();
    setup.fake.blockHeight = 1_000;
    new SoakJournal(path).add(sent(1, blockhashOf(9) + blockhashOf(9)));
    await newSoak(setup, isPaid).pay(1, undefined);
    expect(setup.fake.sent).toHaveLength(more);
    expect(new SoakJournal(path).stateOf(1)).toBe('landed');
  });

  it('counts from the chain, and not from its own journal', () => {
    const lines = [sent(1, 'a'), landed(1), sent(2, 'b'), unpaid(2), sent(2, 'c'), landed(2)];
    const good = [onChain(1, 'a'), onChain(2, 'c')];
    expect(audit(lines, good)).toEqual(GOOD);
    expect(audit(lines, [...good, ...good])).toEqual(GOOD);
    expect(audit(lines, [...good, onChain(2, 'b')])).toEqual({ ...GOOD, paidTwice: [2] });
    expect(audit(lines, [onChain(1, 'a')])).toEqual({ ...GOOD, lost: [2] });
    expect(audit([...lines, sent(3, 'd')], good)).toEqual({ ...GOOD, open: [3] });
    expect(audit([...lines, sent(3, 'd'), unpaid(3)], [...good, onChain(3, 'd')])).toEqual({
      ...GOOD,
      unnoticed: [3],
    });
    expect(audit(lines, [...good, onChain(1, 'z')])).toEqual({ ...GOOD, paidTwice: [1], unrecorded: ['z'] });
  });

  it('stops at the first bill that is paid twice, and at its limit', () => {
    const lines = [sent(1, 'a'), landed(1)];
    expect(() => {
      refusePaidTwice(lines, [onChain(1, 'a')]);
    }).not.toThrow();
    expect(() => {
      refusePaidTwice(lines, [onChain(1, 'a'), onChain(1, 'b')]);
    }).toThrow(PaidTwiceError);
    expect(() => {
      checkSpending('lamports', 10n, 10n);
    }).not.toThrow();
    expect(() => {
      checkSpending('lamports', 11n, 10n);
    }).toThrow(SpendingLimitError);
  });

  it('ends at once when the channel holds more than was paid', async () => {
    const journal = new SoakJournal(path);
    journal.add({ channel: SYSTEM, escrow: '1000', lamports: '0', type: 'start' });
    for (const line of [sent(1, 'a'), landed(1), sent(2, 'b'), unpaid(2)]) journal.add(line);
    const good = 1_000n + amountOf(1);
    let asked = 0;
    const check = (got: bigint, ...answers: (readonly ChainPayment[] | undefined)[]): Promise<boolean> => {
      asked = 0;
      const history = (): Promise<readonly ChainPayment[] | undefined> => {
        asked += 1;
        return Promise.resolve(answers[Math.min(asked, answers.length) - 1]);
      };
      return checkEscrow(got, { history, journal, waitMs: 1 });
    };
    const once = [onChain(1, 'a')];

    expect(await check(good, once)).toBe(true);
    expect(asked).toBe(0);
    await expect(check(good + amountOf(1), [...once, onChain(1, 'b')])).rejects.toThrow(PaidTwiceError);
    expect(asked).toBe(1);
    // The history shows it a little later than the account.
    await expect(check(good + amountOf(1), once, [...once, onChain(1, 'b')])).rejects.toThrow(PaidTwiceError);
    await expect(check(good + 1n, once)).rejects.toThrow(UnexplainedEscrowError);
    await expect(check(good + 1n, undefined)).rejects.toThrow(UnexplainedEscrowError);
    // Less than expected, and a payment that the journal missed: faults for the report, but no money was paid twice.
    expect(await check(1_000n, once)).toBe(false);
    expect(await check(good + amountOf(2), [...once, onChain(2, 'b')])).toBe(false);
  });

  it('reads the amounts out of the bytes that the chain gives back', () => {
    const payer = address(blockhashOf(3));
    const accounts: Instruction['accounts'] = [];
    const data = dvpn.getFundChannelsInstructionDataEncoder().encode({ amounts: [amountOf(7)] });
    const fund = { accounts, data, programAddress: dvpn.DVPN_PROGRAM_ADDRESS };
    const wire = (instructions: readonly Instruction[]): string =>
      getBase64EncodedWireTransaction(compileTransaction(newMessage(payer, instructions)));
    expect(amountsIn(wire([{ programAddress: SYSTEM }, transfer(payer, payer), fund]))).toEqual([amountOf(7)]);
    expect(amountsIn(wire([transfer(payer, payer)]))).toEqual([]);
    expect(new Set(Array.from({ length: BILLS }, (_, i) => disturbanceOf(i))).size).toBe(5);
  });
});
