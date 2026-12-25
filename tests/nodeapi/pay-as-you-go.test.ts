// The example that pays for a running session, with a node that keeps count of what it gets.
import {
  generateKeyPairSigner,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
  type SignatureBytes,
} from '@solana/kit';
import { ApiError } from 'sentinel-solana-js-sdk/nodeapi';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { payAsYouGo, type OpenSession } from '../../examples/pay-as-you-go.js';
import type { NodeApi, SendVoucherRequest, Session } from '../../src/nodeapi/index.js';
import { Payer, UsageMismatchError } from '../../src/session/index.js';
import { owed } from '../../src/session/session.js';
import { channelMessage } from '../../src/voucher/voucher.js';

const BLOCK = 60n;
const { address: CHANNEL } = await generateKeyPairSigner();
const ESCROW = 1_000_000n;
const MINUTE_MS = 60_000;
const OPENED_AT = 1_800_000_000n;
/** One base unit for each second. */
const TERMS = { basis: 'per_hour', price: 3_600n } as const;

type Fault = () => Promise<void>;

/** The connection is lost before the node hears anything. */
const cut: Fault = () => Promise.reject(new TypeError('fetch failed'));
const refusal = (code: string, httpStatus: number): Fault => {
  return () => Promise.reject(new ApiError({ code, httpStatus, message: 'no' }));
};

const usageOf = (seconds: bigint): Session['consumption']['usage'] => ({ rxBytes: 0n, seconds, txBytes: 0n });

/** A node, and what it was given. It counts `factor` times the real seconds. */
function start(factor = 1n): {
  readonly closed: string[];
  /** What each call of these does first, from now on. */
  readonly faults: { ask?: Fault | undefined; close?: Fault | undefined; send?: Fault | undefined };
  readonly open: OpenSession;
  readonly refuse: (count: number, code?: string) => void;
  readonly seconds: () => bigint;
  readonly stop: AbortController;
  readonly vouchers: bigint[];
} {
  const signed: ReadonlyUint8Array[] = [];
  // It answers at once: real signing takes time that the clock of the test does not know.
  const signer: MessagePartialSigner = {
    address: CHANNEL,
    signMessages: (messages) => {
      signed.push(...messages.map(({ content }) => content));
      return Promise.resolve(messages.map(() => ({ [CHANNEL]: new Uint8Array(64).fill(1) as SignatureBytes })));
    },
  };
  const begin = performance.now();
  const seconds = (): bigint => BigInt(Math.floor((performance.now() - begin) / 1_000));
  const [closed, vouchers]: [string[], bigint[]] = [[], []];
  const faults: ReturnType<typeof start>['faults'] = {};
  let [refusals, refused] = [0, 'rate_limited'];
  const consumption = (): Session['consumption'] => {
    const used = seconds() * factor;
    return { owedBaseUnits: owed(TERMS.basis, TERMS.price, used), settledBaseUnits: 0n, usage: usageOf(used) };
  };
  const api = {
    closeSession: async (id: string) => {
      await faults.close?.();
      closed.push(id);
    },
    getSession: async () => {
      await faults.ask?.();
      return { consumption: consumption(), status: 'active' };
    },
    sendChannelVoucher: async (channel: string, { voucher }: SendVoucherRequest) => {
      expect(channel).toBe(CHANNEL);
      expect(signed.at(-1)).toEqual(channelMessage(CHANNEL, OPENED_AT, voucher.cumulative));
      if (refusals > 0) {
        refusals -= 1;
        throw new ApiError({ code: refused, httpStatus: 429, message: 'no' });
      }
      await faults.send?.();
      vouchers.push(voucher.cumulative);
      return { consumption: consumption() };
    },
  } as unknown as NodeApi;
  const payer = new Payer({ block: BLOCK, escrow: ESCROW, terms: TERMS, tolerancePercent: 5 });
  payer.recordIssued(payer.opening(0n, BLOCK));
  const open = {
    api,
    channel: CHANNEL,
    openedAt: OPENED_AT,
    payer,
    sessionId: 'one',
    signer,
    usage: () => usageOf(seconds()),
  };
  const refuse = (count: number, code = 'rate_limited'): void => {
    [refusals, refused] = [count, code];
  };
  return { closed, faults, open, refuse, seconds, stop: new AbortController(), vouchers };
}

describe('T12/pay-as-you-go', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps the node paid all the time, a block ahead at most, and takes back at the end what was not used', async () => {
    const { closed, open, seconds, stop, vouchers } = start();
    const paying = payAsYouGo(open, stop.signal);
    for (let minute = 0; minute < 10 * MINUTE_MS; minute += 1_000) {
      await vi.advanceTimersByTimeAsync(1_000);
      expect(open.payer.paid).toBeGreaterThan(seconds());
      expect(open.payer.paid).toBeLessThanOrEqual(seconds() + BLOCK);
    }
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
    expect(vouchers.length).toBeGreaterThan(10);
    expect(vouchers.at(-1)).toBe(600n);
    expect(closed).toEqual(['one']);
  });

  it('signs again for more when the node was too busy, and pays nothing twice', async () => {
    const { open, refuse, seconds, stop, vouchers } = start();
    refuse(3);
    const paying = payAsYouGo(open, stop.signal);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    // Due after 30 s, refused three times with a second between, and then for the seconds that have passed too.
    expect(vouchers).toEqual([93n]);
    expect(open.payer.paid).toBeGreaterThan(seconds());
    expect(open.payer.paid).toBeLessThanOrEqual(seconds() + BLOCK);
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
  });

  it('signs nothing more for a node that counts too much', async () => {
    const { open, stop, vouchers } = start(3n);
    const paying = payAsYouGo(open, stop.signal);
    const refused = expect(paying).rejects.toBeInstanceOf(UsageMismatchError);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    await refused;
    // The first look at the node ends it, long before a second block is due.
    expect(vouchers.every((amount) => amount <= 2n * BLOCK)).toBe(true);
  });

  it('sends the last voucher again when the node was too busy, or its answer was an error', async () => {
    for (const code of ['rate_limited', 'internal_error']) {
      const { closed, open, refuse, stop, vouchers } = start();
      const paying = payAsYouGo(open, stop.signal);
      await vi.advanceTimersByTimeAsync(10_000);
      refuse(2, code);
      stop.abort();
      await vi.advanceTimersByTimeAsync(5_000);
      await paying;
      expect(vouchers).toEqual([10n]);
      expect(closed).toEqual(['one']);
    }
  });

  it('closes the session when the node does not take the last voucher', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const { closed, open, refuse, stop } = start();
    const paying = payAsYouGo(open, stop.signal);
    await vi.advanceTimersByTimeAsync(10_000);
    refuse(3, 'invalid_voucher');
    stop.abort();
    await vi.advanceTimersByTimeAsync(5_000);
    await paying;
    expect(warn).toHaveBeenCalledOnce();
    expect(closed).toEqual(['one']);
  });

  it.each(['ask', 'send'] as const)('goes on when the connection is lost for a while, in "%s"', async (name) => {
    const { closed, faults, open, seconds, stop, vouchers } = start();
    const paying = payAsYouGo(open, stop.signal);
    faults[name] = cut;
    await vi.advanceTimersByTimeAsync(45_000);
    if (name === 'ask') expect(vouchers).toEqual([91n]); // the vouchers do not wait for the other answer
    if (name === 'send') expect(vouchers).toEqual([]);
    faults[name] = undefined;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(open.payer.paid).toBeGreaterThan(seconds() + BLOCK / 2n);
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
    expect(vouchers.at(-1)).toBe(48n);
    expect(closed).toEqual(['one']);
  });

  it('gives a call that hangs a few seconds only', async () => {
    const { faults, open, stop } = start();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
    const getSession = vi.spyOn(open.api, 'getSession');
    const sendVoucher = vi.spyOn(open.api, 'sendChannelVoucher');
    const closeSession = vi.spyOn(open.api, 'closeSession');
    const paying = payAsYouGo(open, stop.signal);
    await vi.advanceTimersByTimeAsync(31_000);
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
    expect(faults).toEqual({});
    expect(new Set(timeout.mock.calls.flat())).toEqual(new Set([5_000]));
    const options = [getSession, sendVoucher, closeSession].flatMap(({ mock }) =>
      mock.calls.map((args) => args.at(-1)),
    );
    expect(options.length).toBe(timeout.mock.calls.length);
    for (const one of options) expect(one).toHaveProperty('signal', expect.any(AbortSignal));
  });

  it('says so when the node is silent and all that was paid is used', async () => {
    vi.spyOn(console, 'warn').mockReturnValue();
    const { faults, open, stop } = start();
    const paying = payAsYouGo(open, stop.signal);
    let failure: unknown;
    paying.catch((error: unknown) => (failure = error));
    await vi.advanceTimersByTimeAsync(5_000);
    [faults.ask, faults.close, faults.send] = [cut, cut, cut];
    // Silent for far more than 30 s here, but the first minute is paid for.
    await vi.advanceTimersByTimeAsync(54_000);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(failure).toMatchObject({
      message: expect.stringMatching(/^the node has not answered for 6\d s$/) as string,
    });
    expect(failure).toHaveProperty('cause.cause', expect.any(TypeError));
  });

  it('does not ask for ever, even when nothing is used', async () => {
    vi.spyOn(console, 'warn').mockReturnValue();
    const { faults, open, stop } = start();
    [faults.ask, faults.close] = [cut, cut];
    const failed = expect(payAsYouGo({ ...open, usage: () => usageOf(0n) }, stop.signal)).rejects.toThrow(
      'not answered',
    );
    await vi.advanceTimersByTimeAsync(330_000);
    await failed;
  });

  it('ends at a refusal that stays, and still pays what was used and closes the session', async () => {
    const { closed, faults, open, stop, vouchers } = start();
    const failed = expect(payAsYouGo(open, stop.signal)).rejects.toMatchObject({ code: 'channel_not_open' });
    await vi.advanceTimersByTimeAsync(15_000);
    faults.ask = refusal('channel_not_open', 404);
    await vi.advanceTimersByTimeAsync(10_000);
    await failed;
    expect(vouchers).toEqual([20n]);
    expect(closed).toEqual(['one']);
  });

  it('goes on after an error inside the node', async () => {
    const { faults, open, stop, vouchers } = start();
    const paying = payAsYouGo(open, stop.signal);
    faults.ask = refusal('internal', 500);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(vouchers).toEqual([91n]);
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
  });

  it('pays what was used when no voucher got through before the end', async () => {
    const { closed, faults, open, stop, vouchers } = start();
    const paying = payAsYouGo(open, stop.signal);
    faults.send = cut;
    await vi.advanceTimersByTimeAsync(70_000);
    expect(open.payer.paid).toBe(BLOCK);
    faults.send = undefined;
    stop.abort();
    await vi.advanceTimersByTimeAsync(1_000);
    await paying;
    expect(vouchers).toEqual([71n]); // the stop is seen after the wait of one second
    expect(closed).toEqual(['one']);
  });

  it('gives a node that counts too much neither a last voucher nor a call', async () => {
    const { closed, open, stop, vouchers } = start(20n);
    const failed = expect(payAsYouGo(open, stop.signal)).rejects.toBeInstanceOf(UsageMismatchError);
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(vouchers).toEqual([]);
    expect(closed).toEqual([]);
  });

  it('tries again to close the session, and says when that failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const { closed, faults, open, stop } = start();
    const close = vi.fn(cut);
    faults.close = close;
    const paying = payAsYouGo(open, stop.signal);
    await vi.advanceTimersByTimeAsync(5_000);
    stop.abort();
    await vi.advanceTimersByTimeAsync(5_000);
    await paying;
    expect(close).toHaveBeenCalledTimes(3);
    expect(closed).toEqual([]);
    expect(warn).toHaveBeenCalledExactlyOnceWith('the session was not closed', expect.any(Error));
  });
});
