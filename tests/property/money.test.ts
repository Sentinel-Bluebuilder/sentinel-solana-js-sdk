// The rules of money for any numbers: nothing is negative, nothing is above its limit, and rounding never adds up.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { SECONDS_PER_HOUR, streamAccrued } from '../../src/program/program.js';
import { paidSeconds } from '../../src/session/paidseconds.js';
import * as session from '../../src/session/session.js';
import { enough, tryAll } from './limits.js';

const MAX_U64 = 2n ** 64n - 1n;
// Small numbers are where rounding shows, large ones are where a limit does.
const amount = fc.oneof(fc.bigInt({ max: 10_000n, min: 0n }), fc.bigInt({ max: MAX_U64, min: 0n }));
const basis = fc.constantFrom(...session.BASES);
const time = fc.bigInt({ max: 4_000_000_000n, min: 0n });
const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
const max = (a: bigint, b: bigint): bigint => (a > b ? a : b);

describe('T9/property-money', () => {
  it('owes for two parts what it owes for both, or one unit more', async () => {
    await tryAll(
      fc.property(basis, amount, amount, amount, (of, price, a, b) => {
        const whole = session.owed(of, price, a + b);
        const parts = session.owed(of, price, a) + session.owed(of, price, b);
        expect(whole).toBeGreaterThanOrEqual(0n);
        expect(min(parts, MAX_U64)).toBeGreaterThanOrEqual(whole);
        if (whole < MAX_U64) expect(parts - whole).toBeLessThanOrEqual(1n);
      }),
    );
  });

  it('counts traffic in both directions, and time only by the hour', async () => {
    await tryAll(
      fc.property(amount, amount, amount, (rxBytes, txBytes, seconds) => {
        const usage = { rxBytes, seconds, txBytes };
        expect(session.amountOf(usage, 'per_hour')).toBe(seconds);
        expect(session.amountOf(usage, 'per_gb')).toBe(min(rxBytes + txBytes, MAX_U64));
      }),
    );
  });

  it('splits what is paid into what is owed and what is ahead', async () => {
    await tryAll(
      fc.property(amount, amount, (paid, owed) => {
        const ahead = session.headroom(paid, owed);
        expect(ahead).toBeGreaterThanOrEqual(0n);
        expect(min(paid, owed) + ahead).toBe(paid);
      }),
    );
  });

  it('allows the part of the count and of the block, rounded up', async () => {
    await tryAll(
      fc.property(amount, amount, fc.integer({ max: 100, min: 0 }), (local, block, percent) => {
        const exact = (local + block) * BigInt(percent);
        const allowed = session.tolerance(local, block, percent);
        if (allowed === MAX_U64) expect(exact).toBeGreaterThan((MAX_U64 - 1n) * 100n);
        else {
          expect(allowed * 100n).toBeGreaterThanOrEqual(exact);
          expect(allowed * 100n - exact).toBeLessThan(100n);
        }
      }),
    );
  });

  it('prepays a block within the limits of both sides, or says why not', async () => {
    let blocks = 0;
    await tryAll(
      fc.property(basis, amount, amount, amount, amount, (of, price, configured, maximum, minimum) => {
        const terms = { basis: of, price };
        let block: bigint;
        try {
          block = session.prepayBlock(terms, { configured, maximum, minimum });
        } catch (error) {
          const why = (error as Error).constructor;
          if (why === session.PrepayExceedsMaximumError) expect(minimum).toBeGreaterThan(maximum);
          else if (why === session.PrepayZeroError) expect(min(maximum, max(configured, minimum))).toBe(0n);
          else {
            expect(why).toBe(session.PrepayTooSmallError);
            // Not even the largest block would be worth two units.
            expect(session.owed(of, price, maximum)).toBeLessThan(2n);
          }
          return;
        }
        blocks += 1;
        expect(block).toBeGreaterThanOrEqual(max(minimum, 1n));
        expect(block).toBeLessThanOrEqual(maximum);
        expect(block).toBeGreaterThanOrEqual(min(configured, maximum));
        if (price > 0n) expect(session.owed(of, price, block)).toBeGreaterThanOrEqual(2n);
      }),
      1_000,
    );
    expect(blocks).toBeGreaterThan(enough(100));
  });

  it('runs a stream up from its base to its escrow, and never back', async () => {
    await tryAll(
      fc.property(amount, amount, amount, time, time, time, (escrow, ratePerHour, streamBase, startedAt, a, b) => {
        const stream = { escrow, ratePerHour, startedAt, streamBase };
        const [early, late] = [streamAccrued(stream, min(a, b)), streamAccrued(stream, max(a, b))];
        expect(early).toBeGreaterThanOrEqual(min(streamBase, escrow));
        expect(late).toBeGreaterThanOrEqual(early);
        expect(late).toBeLessThanOrEqual(escrow);
        // Rounded down for the one who is paid.
        const elapsed = max(max(a, b) - startedAt, 0n);
        if (late < escrow) {
          const exact = streamBase * SECONDS_PER_HOUR + ratePerHour * elapsed;
          expect(late * SECONDS_PER_HOUR).toBeLessThanOrEqual(exact);
          expect(exact - late * SECONDS_PER_HOUR).toBeLessThan(SECONDS_PER_HOUR);
        }
      }),
    );
  });

  it('pays nothing extra when a stream is written down in between', async () => {
    await tryAll(
      fc.property(amount, amount, time, time, time, (escrow, ratePerHour, startedAt, first, second) => {
        const stream = { escrow, ratePerHour, startedAt, streamBase: 0n };
        const between = startedAt + first;
        const end = between + second;
        const written = { ...stream, startedAt: between, streamBase: streamAccrued(stream, between) };
        const lost = streamAccrued(stream, end) - streamAccrued(written, end);
        expect(lost === 0n || lost === 1n).toBe(true);
      }),
    );
  });

  it('counts seconds from the own clock up to the later of the two own clocks', async () => {
    await tryAll(
      fc.property(time, time, time, time, (elapsed, wall, node, more) => {
        const paid = paidSeconds(elapsed, wall, node);
        expect(paid).toBeGreaterThanOrEqual(elapsed);
        expect(paid).toBeLessThanOrEqual(max(elapsed, wall));
        // A node that says nothing more than the clock changes nothing, and one that says more never lowers it.
        if (node <= elapsed) expect(paid).toBe(elapsed);
        expect(paidSeconds(elapsed, wall, node + more)).toBeGreaterThanOrEqual(paid);
      }),
    );
  });
});
