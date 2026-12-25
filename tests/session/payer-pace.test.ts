// The exact limits of the payer that the Go tests do not touch: one step on each side of each of them. One base unit is
// one byte here, and nothing is used, so what is left is what was signed less what is settled.
import { describe, expect, it } from 'vitest';

import * as payerModule from '../../src/session/index.js';
import { Payer } from '../../src/session/index.js';
import { cappedPayer, LEAD_BLOCK, LEAD_ESCROW, MB, received } from '../support/simulated-session.js';

const FLOOR = payerModule.LEAD_FLOOR_BYTES;
const PAID = 1_000_000_000n;
const NOTHING = received(0n);
const NOW = 1_700_000_000_000;

/** A payer whose vouchers cover so much more than what is owed. */
function withLeft(left: bigint, perSecond = 0n): Payer {
  const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
  payer.setVoucherRate(perSecond);
  payer.resume(PAID, PAID - left);
  return payer;
}

const isDue = (payer: Payer, atMs: number): boolean => payer.nextAt(NOTHING, NOTHING, atMs).issue;

/** A payer that has seen its own count at these times. */
function sampled(payer: Payer, ...samples: readonly (readonly [atMs: number, bytes: bigint])[]): Payer {
  for (const [atMs, bytes] of samples) payer.nextAt(received(bytes), NOTHING, NOW + atMs);
  return payer;
}

const capped = (): Payer => cappedPayer(LEAD_BLOCK, 16n * MB);

/** The lead at a speed in bytes per second, for one interval of 2 seconds and 150 ms. */
const leadOf = (rate: number): bigint => BigInt(Math.trunc(1.5 * rate * 2.15));

describe('T1/payer-limits', () => {
  it('each published limit has the value of Go', () => {
    expect({
      CREDIT_GRACE_BYTES: payerModule.CREDIT_GRACE_BYTES,
      CREDIT_GRACE_MS: payerModule.CREDIT_GRACE_MS,
      IN_FLIGHT_FLOOR_BYTES: payerModule.IN_FLIGHT_FLOOR_BYTES,
      LEAD_CEILING_BYTES: payerModule.LEAD_CEILING_BYTES,
      LEAD_FLOOR_BYTES: payerModule.LEAD_FLOOR_BYTES,
      LEAD_REACTION_MS: payerModule.LEAD_REACTION_MS,
      VOUCHER_INTERVAL_MS: payerModule.VOUCHER_INTERVAL_MS,
    }).toEqual({
      CREDIT_GRACE_BYTES: 88_000_000n,
      CREDIT_GRACE_MS: 2_000,
      IN_FLIGHT_FLOOR_BYTES: 8_388_608n,
      LEAD_CEILING_BYTES: 134_217_728n,
      LEAD_FLOOR_BYTES: 58_388_608n,
      LEAD_REACTION_MS: 2_150,
      VOUCHER_INTERVAL_MS: 2_000,
    });
  });
});

describe('T1/payer-pace', () => {
  const BELOW_HALF = FLOOR / 2n - 1n;
  const BELOW_QUARTER = FLOOR / 4n - 1n;

  it('a voucher is due below half of the lead', () => {
    expect(isDue(withLeft(FLOOR / 2n), NOW)).toBe(false);
    expect(isDue(withLeft(BELOW_HALF), NOW)).toBe(true);
  });

  it.each([
    [0n, 2_000],
    [1n, 2_000],
    [5n, 400],
    [10n, 200],
    [1_000n, 200],
    [2n ** 64n - 1n, 200],
  ])('at %d vouchers per second the next one waits %d ms', (perSecond, intervalMs) => {
    const payer = withLeft(BELOW_HALF, perSecond);
    expect(isDue(payer, NOW)).toBe(true);
    expect(isDue(payer, NOW + intervalMs - 1)).toBe(false);
    expect(isDue(payer, NOW + intervalMs)).toBe(true);
  });

  it('a node that names a rate no more is paid at the old pace', () => {
    const payer = withLeft(BELOW_HALF, 10n);
    payer.setVoucherRate(0n);
    expect(isDue(payer, NOW)).toBe(true);
    expect(isDue(payer, NOW + 1_999)).toBe(false);
  });

  it('at a fast node a voucher is due when an eighth of the lead is used', () => {
    const most = FLOOR - FLOOR / 8n;
    expect(isDue(withLeft(most + 1n, 10n), NOW)).toBe(false);
    expect(isDue(withLeft(most, 10n), NOW)).toBe(true);
  });

  it('below a quarter the next one waits only 500 ms', () => {
    const payer = withLeft(BELOW_QUARTER);
    expect(isDue(payer, NOW)).toBe(true);
    expect(isDue(payer, NOW + 499)).toBe(false);
    expect(isDue(payer, NOW + 500)).toBe(true);
  });

  it('a quarter itself is no emergency', () => {
    const payer = withLeft(FLOOR / 4n);
    expect(isDue(payer, NOW)).toBe(true);
    expect(isDue(payer, NOW + 500)).toBe(false);
  });

  it('waits until the time that the node named, and a shorter one does not end a longer one', () => {
    const payer = withLeft(0n);
    payer.backoff(NOW + 1_000);
    payer.backoff(NOW + 500);
    expect(isDue(payer, NOW + 999)).toBe(false);
    expect(isDue(payer, NOW + 1_000)).toBe(true);
  });

  it('a call without a time does not start the pace', () => {
    const payer = withLeft(BELOW_HALF);
    expect(payer.next(NOTHING, NOTHING).issue).toBe(true);
    // Early on a clock that began at 0.
    expect(isDue(payer, 100)).toBe(true);
  });

  it('more signed than the deposit, and all of it used: the answer stays what is signed', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB, 50n * MB);
    payer.resume(60n * MB, 60n * MB);
    expect(payer.next(NOTHING, NOTHING)).toEqual({ cumulative: 60n * MB, issue: false });
    expect(payer.nextAt(NOTHING, NOTHING, NOW)).toEqual({ cumulative: 60n * MB, issue: false });
  });

  it('a free session with a deposit signs nothing', () => {
    const terms = { basis: 'per_gb', price: 0n } as const;
    const payer = new Payer({ block: LEAD_BLOCK, escrow: LEAD_ESCROW, terms, tolerancePercent: 5 });
    expect(payer.next(NOTHING, NOTHING)).toEqual({ cumulative: 0n, issue: false });
    expect(payer.nextAt(NOTHING, NOTHING, NOW)).toEqual({ cumulative: 0n, issue: false });
  });
});

describe('T1/payer-lead-limits', () => {
  /** So fast that only a limit holds the lead. */
  const fast = (minBlock: bigint, ceiling: bigint): Payer => {
    const payer = capped();
    payer.capLead(minBlock, ceiling);
    return sampled(payer, [0, 0n], [1_000, 500n * MB]);
  };

  it('the user sets a limit, and 0 is none', () => {
    expect(fast(0n, 64n * MB).lead).toBe(64n * MB);
    expect(fast(0n, 0n).lead).toBe(payerModule.LEAD_CEILING_BYTES);
    expect(fast(0n, 1_000n * MB).lead).toBe(payerModule.LEAD_CEILING_BYTES);
  });

  it('that limit does not go below what the node wants ahead', () => {
    expect(fast(16n * MB, 1n).lead).toBe(FLOOR);
    expect(fast(110n * MB, 1n).lead).toBe(55n * MB + payerModule.IN_FLIGHT_FLOOR_BYTES);
  });

  it('the opening takes the smallest block of the node over', () => {
    const payer = fast(0n, 1n);
    payer.opening(0n, 110n * MB);
    expect(payer.lead).toBe(55n * MB + payerModule.IN_FLIGHT_FLOOR_BYTES);
  });
});

describe('T1/payer-speed', () => {
  it('is what came in the last second, one and a half times for the lead', () => {
    expect(sampled(capped(), [0, 0n], [1_000, 40n * MB]).lead).toBe(leadOf(40_000_000));
  });

  it('is measured from the newest sample that is a second old', () => {
    expect(sampled(capped(), [0, 0n], [200, 0n], [1_200, 35n * MB]).lead).toBe(leadOf(35_000_000));
  });

  it('keeps a sample until a newer one is a second old', () => {
    const payer = sampled(capped(), [0, 0n], [600, 0n], [1_200, 40n * MB]);
    expect(payer.lead).toBe(leadOf(40_000_000 / 1.2));
  });

  it('counts a burst of 200 ms over a whole second, and a shorter one not at all', () => {
    expect(sampled(capped(), [0, 0n], [200, 30n * MB]).lead).toBe(leadOf(30_000_000));
    expect(sampled(capped(), [0, 0n], [199, 30n * MB]).lead).toBe(FLOOR);
  });

  it('halves in 2 seconds, and a slower sample does not lower it', () => {
    const payer = sampled(capped(), [0, 0n], [1_000, 40n * MB], [1_200, 40n * MB]);
    expect(payer.lead).toBe(leadOf(40_000_000 * 0.5 ** 0.1));
  });

  it('does not go down twice for the same time when the clock goes back', () => {
    const payer = sampled(capped(), [0, 0n], [1_000, 40n * MB], [900, 40n * MB], [1_200, 40n * MB]);
    expect(payer.lead).toBe(leadOf(40_000_000 * 0.5 ** 0.1));
  });

  it('goes on when the counter starts again', () => {
    const payer = sampled(capped(), [0, 90n * MB], [1_000, 0n]);
    expect(payer.lead).toBe(FLOOR);
    expect(sampled(payer, [2_000, 40n * MB]).lead).toBe(leadOf(40_000_000));
  });

  // Such a low speed shows only in whether the lead was cut, at a node that takes 20 seconds for a voucher.
  it.each([
    ['a MiB in 200 ms counts', 200, 1_048_576n, true],
    ['one byte less does not', 200, 1_048_575n, false],
    ['in a whole second it does', 1_000, 1_048_575n, true],
  ])('%s', (_, atMs, bytes, limited) => {
    const payer = capped();
    payer.observeVoucherRtt(20_000);
    sampled(payer, [0, 0n], [atMs, bytes]);
    expect(payer.lead).toBe(FLOOR);
    expect(payer.slowNode().limited).toBe(limited);
  });
});

describe('T1/payer-round-trips', () => {
  const p95Of = (...roundTrips: readonly number[]): number => {
    const payer = capped();
    for (const ms of roundTrips) payer.observeVoucherRtt(ms);
    return payer.slowNode().p95Ms;
  };
  const times = (count: number, ms: number): readonly number[] => Array.from({ length: count }, () => ms);

  it('names the time that 95 % stay under, of the last 16', () => {
    expect(p95Of()).toBe(0);
    expect(p95Of(99, 100)).toBe(100);
    expect(p95Of(...times(15, 100), 400)).toBe(400);
    expect(p95Of(5_000, ...times(16, 100))).toBe(100);
    expect(p95Of(5_000, ...times(15, 100))).toBe(5_000);
  });

  it('one of no time or less is no round trip', () => {
    expect(p95Of(10, ...times(20, 0))).toBe(10);
    expect(p95Of(10, ...times(20, -1))).toBe(10);
  });

  /** Whether a node that takes so long is called slow at this speed. */
  function isSlow(roundTripMs: number, bytesPerSecond: bigint): boolean {
    const payer = capped();
    if (roundTripMs > 0) payer.observeVoucherRtt(roundTripMs);
    sampled(payer, [0, 0n], [1_000, bytesPerSecond]);
    return payer.slowNode().limited;
  }

  it('a node is slow above 350 ms, and not at 350 ms', () => {
    expect(isSlow(350, 40n * MB)).toBe(false);
    expect(isSlow(351, 40n * MB)).toBe(true);
  });

  it('the lead is cut for two round trips and their margin, not for less', () => {
    // 1.5 times the speed, for 2 seconds and twice 600 ms: 62.4 MB and 52.8 MB, next to a floor of 58.4 MB.
    expect(isSlow(400, 13n * MB)).toBe(true);
    expect(isSlow(400, 11n * MB)).toBe(false);
  });

  it('a lead that is cut for another reason calls no node slow', () => {
    const payer = capped();
    payer.capLead(300n * MB, 0n);
    expect(payer.lead).toBe(FLOOR);
    expect(payer.slowNode()).toEqual({ limited: false, p95Ms: 0 });
  });

  it('a fast answer changes nothing', () => {
    const payer = capped();
    payer.observeVoucherRtt(5);
    expect(sampled(payer, [0, 0n], [1_000, 40n * MB]).lead).toBe(leadOf(40_000_000));
  });
});
