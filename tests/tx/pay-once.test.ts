// The example that keeps the record of a payment in a file: when may it drop the record, and when may it pay? What happens
// when its process is killed is in killed-process.test.ts.
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { generateKeyPairSigner } from '@solana/kit';
import type { Base64EncodedWireTransaction, Signature } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileJournal, PaymentPendingError } from '../../examples/pay-once.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { BlockhashExpiredError, IndeterminateError, RetryFailedError, Sender, UnsentError } from '../../src/index.js';
import type { InFlight, Outcome, Paymaster, Receipt, SenderOptions } from '../../src/index.js';
import { freePort } from '../support/free-port.js';
import { failure, setUp, SYSTEM, transfer } from '../support/sender.js';

// The example names the package, which is built only for the release.
vi.mock('sentinel-solana-js-sdk', () => import('../../src/index.js'));
// The example waits between two questions; here nobody has to.
vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const SENT: InFlight = {
  lastValidBlockHeight: 250n,
  raw: 'raw' as Base64EncodedWireTransaction,
  signature: 'signature' as Signature,
};
const RECEIPT = {} as Receipt;
const UNCLEAR = new IndeterminateError(SENT);

let folder: string;
let lockPort: number;
let sends: number;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'pay-once-'));
  lockPort = await freePort();
  sends = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(folder, { force: true, recursive: true });
});

type IsPaid = (slot: bigint) => Promise<boolean>;
const no: IsPaid = () => Promise.resolve(false);

const states = (): unknown[] =>
  readdirSync(folder).map((name) => (JSON.parse(readFileSync(join(folder, name), 'utf8')) as { state: unknown }).state);

async function newOptions(): Promise<SenderOptions> {
  const { fake } = await setUp();
  return { client: fake.client, network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } };
}

/** Pays with a sender that records the payment and then ends as given. */
async function pay(end: () => Promise<Receipt>, isPaid = no, bill = 'bill 7'): Promise<string> {
  const signer = await generateKeyPairSigner();
  vi.spyOn(Sender.prototype, 'send').mockImplementation(async (_signer, _instructions, options) => {
    sends += 1;
    await options?.beforeSend?.(SENT);
    return end();
  });
  const instructions = [transfer(signer.address, signer.address)];
  return new FileJournal({ ...(await newOptions()), folder, lockPort }).pay({ bill, instructions, isPaid, signer });
}

/** Whether another one could not have the lock now. */
async function isLocked(): Promise<boolean> {
  const other = createServer().listen(lockPort, '127.0.0.1');
  try {
    await once(other, 'listening');
  } catch (error) {
    expect(error).toMatchObject({ code: 'EADDRINUSE' });
    return true;
  }
  await new Promise((resolve) => other.close(resolve));
  return false;
}

const payWith = async (error: Error): Promise<Error> => failure(pay(() => Promise.reject(error)));

/** Pays where an earlier payment has left a record, of which the chain says this, one after the other. */
async function payAfter(outcomes: readonly Outcome[], isPaid = no): Promise<string> {
  await payWith(UNCLEAR);
  sends = 0;
  const settle = vi.spyOn(Sender.prototype, 'settle').mockResolvedValue({ state: 'unknown' });
  for (const outcome of outcomes) settle.mockResolvedValueOnce(outcome);
  const said = await pay(() => Promise.resolve(RECEIPT), isPaid);
  expect(settle.mock.calls).toEqual(outcomes.map(() => [SENT]));
  return said;
}

describe('T12/pay-once', () => {
  const other = new UnsentError(new Error('another payment'));

  it.each([
    ['nothing was sent', new UnsentError(new Error('refused'))],
    ['the last try was not sent', new RetryFailedError(new Error('refused'))],
  ])('drops the record when %s', async (_, error) => {
    expect(await payWith(error)).toBe(error);
    expect(states()).toEqual([]);
  });

  it.each([
    ['is unclear', UNCLEAR],
    ['is unclear, with the UnsentError of another payment behind it', new IndeterminateError(SENT, 'pay', other)],
    ['has expired', new BlockhashExpiredError({ cause: other })],
  ])('keeps the record when the payment %s', async (_, error) => {
    expect(await payWith(error)).toBe(error);
    expect(states()).toEqual(['open']);
  });

  it.each(['expired', 'failed'] as const)('pays once more when the payment before has %s', async (state) => {
    expect(await payAfter([{ slot: 350n, state }])).toBe('paid now');
    expect(states()).toEqual(['paid']);
  });

  it('pays nothing when a payment that landed long ago is called expired: the account decides', async () => {
    const isPaid = vi.fn<IsPaid>().mockResolvedValue(true);
    expect(await payAfter([{ slot: 350n, state: 'expired' }], isPaid)).toBe('paid before');
    expect(isPaid.mock.calls).toEqual([[350n]]);
    expect(sends).toBe(0);
    expect(states()).toEqual(['paid']);
  });

  it('asks again while the payment before can still land', async () => {
    const outcomes: Outcome[] = [{ state: 'unknown' }, { state: 'unknown' }, { slot: 350n, state: 'landed' }];
    expect(await payAfter(outcomes)).toBe('paid before');
    expect(sends).toBe(0);
  });

  it('pays nothing when that stays unclear', async () => {
    expect(await failure(payAfter([]))).toBeInstanceOf(PaymentPendingError);
    expect(sends).toBe(0);
    expect(states()).toEqual(['open']);
  });

  it('pays nothing without a record when the account says that the bill is paid', async () => {
    const said = pay(
      () => Promise.resolve(RECEIPT),
      () => Promise.resolve(true),
    );
    expect(await said).toBe('paid before');
    expect(sends).toBe(0);
  });

  it('keeps bills apart, whatever their names are', async () => {
    for (const bill of ['a/b', 'A/B', '../a:b', '']) {
      expect(await pay(() => Promise.resolve(RECEIPT), no, bill)).toBe('paid now');
      expect(await pay(() => Promise.resolve(RECEIPT), no, bill)).toBe('paid before');
    }
    expect(sends).toBe(4);
    expect(states()).toHaveLength(4);
  });

  it('has the lock from the look at the record until the send has ended, and never longer', async () => {
    const locked: [string, boolean][] = [];
    const look = async (when: string): Promise<void> => {
      locked.push([when, await isLocked()]);
    };
    const isPaid = async (): Promise<boolean> => {
      await look('account');
      return false;
    };
    const send = async (): Promise<Receipt> => {
      await look('send');
      throw UNCLEAR;
    };
    expect(await failure(pay(send, isPaid))).toBe(UNCLEAR);
    await look('after a failure');

    vi.spyOn(Sender.prototype, 'settle').mockImplementation(async () => {
      await look('settle');
      return { slot: 350n, state: 'landed' };
    });
    expect(await pay(send, isPaid)).toBe('paid before');
    await look('after the end');
    expect(locked).toEqual([
      ['account', true],
      ['send', true],
      ['after a failure', false],
      ['settle', true],
      ['after the end', false],
    ]);
  });

  it('pays nothing while another one has the lock', async () => {
    const holder = createServer().listen(lockPort, '127.0.0.1');
    await once(holder, 'listening');
    expect(await payWith(new Error('sent'))).toBeInstanceOf(PaymentPendingError);
    expect(sends).toBe(0);
    await new Promise((resolve) => holder.close(resolve));
  });

  // Number(undefined) and Number('') are what a missing setting gives.
  it.each([0, Number(undefined), undefined, 80, 65_536, 4_000.5] as number[])(
    'refuses %s as the port of the lock',
    async (port) => {
      const options = { ...(await newOptions()), folder, lockPort: port };
      expect(() => new FileJournal(options)).toThrow('lockPort has to be');
    },
  );

  it('says that a port cannot be the lock, and does not say that a payment is open', async () => {
    const refused = Object.assign(new Error('listen EACCES'), { code: 'EACCES' });
    const listen = Reflect.get(Server.prototype, 'listen') as (...options: unknown[]) => Server;
    vi.spyOn(Server.prototype, 'listen').mockImplementation(function (this: Server, ...options: unknown[]) {
      // The fake chain is a server too.
      if ((options[0] as { readonly port?: number }).port !== lockPort) return listen.apply(this, options);
      queueMicrotask(() => this.emit('error', refused));
      return this;
    });
    const error = await payWith(new Error('sent'));
    expect(error).not.toBeInstanceOf(PaymentPendingError);
    expect(error).toMatchObject({ cause: refused, message: expect.stringContaining('cannot be the lock') as string });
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
    expect(() => new FileJournal({ ...options, folder, lockPort })).toThrow('without a paymaster');
  });
});
