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

const usageOf = (seconds: bigint): Session['consumption']['usage'] => ({ rxBytes: 0n, seconds, txBytes: 0n });

/** A node, and what it was given. It counts `factor` times the real seconds. */
function start(factor = 1n): {
  readonly closed: string[];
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
  let [refusals, refusal] = [0, 'rate_limited'];
  const consumption = (): Session['consumption'] => {
    const used = seconds() * factor;
    return { owedBaseUnits: owed(TERMS.basis, TERMS.price, used), settledBaseUnits: 0n, usage: usageOf(used) };
  };
  const api = {
    closeSession: (id: string) => {
      closed.push(id);
      return Promise.resolve();
    },
    getSession: () => Promise.resolve({ consumption: consumption(), status: 'active' }),
    sendChannelVoucher: (channel: string, { voucher }: SendVoucherRequest) => {
      expect(channel).toBe(CHANNEL);
      expect(signed.at(-1)).toEqual(channelMessage(CHANNEL, OPENED_AT, voucher.cumulative));
      if (refusals > 0) {
        refusals -= 1;
        return Promise.reject(new ApiError({ code: refusal, httpStatus: 429, message: 'no' }));
      }
      vouchers.push(voucher.cumulative);
      return Promise.resolve({ consumption: consumption() });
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
    [refusals, refusal] = [count, code];
  };
  return { closed, open, refuse, seconds, stop: new AbortController(), vouchers };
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
});
