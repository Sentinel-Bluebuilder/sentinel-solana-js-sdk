// A clock that gives parts of a millisecond, as performance.now() does.
import { describe, expect, it } from 'vitest';

import { cappedPayer, LEAD_BLOCK, MB, received } from '../support/simulated-session.js';

describe('T1/payer-fine-clock', () => {
  /** What is decided in 400 samples, 200 ms apart, on a clock that begins at this time. */
  function decisions(startMs: number, perSecond: bigint): readonly string[] {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.setVoucherRate(perSecond);
    payer.recordIssued(payer.opening(0n, 16n * MB));
    let used = 0n;
    return Array.from({ length: 400 }, (_, index) => {
      used += BigInt((index * 7_919_333) % 30_000_000);
      const { cumulative, issue } = payer.nextAt(received(used), received(used), startMs + (index + 1) * 200);
      if (issue) payer.recordIssued(cumulative);
      return `${String(issue)} ${cumulative.toString()} ${payer.lead.toString()}`;
    });
  }

  // performance.now() gives such times, and the difference of two of them can be just below 200.
  it.each([1_000.1, 1_234.567, 98_765.4321])('decides the same when the clock begins at %d ms', (startMs) => {
    for (const perSecond of [0n, 3n, 10n]) expect(decisions(startMs, perSecond)).toEqual(decisions(1_000, perSecond));
  });
});
