// payer_closing_test.go, payer_counted_test.go, payer_escrow_test.go and payer_spent_test.go
import { describe, expect, it } from 'vitest';

import type { session } from '../../src/index.js';
import { Payer } from '../../src/session/index.js';

const MB = 1_000_000n;

const received = (rxBytes: bigint): session.Usage => ({ rxBytes, seconds: 0n, txBytes: 0n });

function payerOf(price: bigint, escrow: bigint, tolerancePercent: number): Payer {
  return new Payer({ block: 100n * MB, escrow, terms: { basis: 'per_gb', price }, tolerancePercent });
}

describe('T1/go/session/payer_closing/TestPayer_Closing_SignsTheCountedUse', () => {
  it('is what was settled and the own count, and none when it adds nothing', () => {
    const payer = payerOf(5_000n, 100_000n, 0);
    payer.resume(0n, 40n);
    payer.recordIssued(790n);

    expect(payer.closing(received(60n * MB), received(0n))).toEqual({ cumulative: 340n, issue: true });
    // No use, and as much as is signed or more: the last voucher covers it already.
    expect(payer.closing(received(0n), received(0n)).issue).toBe(false);
    expect(payer.closing(received(200n * MB), received(0n)).issue).toBe(false);
  });
});

describe('T1/go/session/payer_closing/TestPayer_Closing_PaysTheNodeInsideTheTolerance', () => {
  it('takes the count of the node within the tolerance, else the own one', () => {
    const payer = payerOf(5_000n, 1_000_000n, 10);
    payer.recordIssued(900_000n);
    const own = received(1_000n * MB);

    expect(payer.closing(own, received(1_016n * MB))).toEqual({ cumulative: 5_080n, issue: true });
    expect(payer.closing(own, received(1_500n * MB)).cumulative).toBe(5_000n);
    expect(payer.closing(own, received(900n * MB)).cumulative).toBe(5_000n);
  });

  it('takes it at the end of the tolerance, and not one byte later', () => {
    const payer = payerOf(1_000_000_000n, 1n << 40n, 10);
    payer.recordIssued(1n << 39n);
    const own = received(1_000n * MB);
    // 10 % of the own count and of one block.
    expect(payer.closing(own, received(1_110n * MB)).cumulative).toBe(1_110n * MB);
    expect(payer.closing(own, received(1_110n * MB + 1n)).cumulative).toBe(1_000n * MB);
  });
});

describe('T1/go/session/payer_counted/TestPayer_Counted', () => {
  it('is the own count, between what is settled and what is signed', () => {
    const payer = payerOf(1_000n, 1_000n, 5);
    // Nothing is signed yet, so there is nothing to sign below.
    expect(payer.counted(received(100n * MB))).toEqual({ cumulative: 100n, issue: false });

    payer.resume(600n, 200n);
    expect(payer.counted(received(100n * MB))).toEqual({ cumulative: 300n, issue: true });
    expect(payer.counted(received(0n)).issue).toBe(false);
    expect(payer.counted(received(400n * MB))).toEqual({ cumulative: 600n, issue: false });
    // Never above the deposit.
    expect(payer.counted(received(5_000n * MB))).toEqual({ cumulative: 1_000n, issue: false });
  });
});

describe('T1/go/session/payer_escrow/TestPayer_RaiseEscrow', () => {
  it('signs up to the larger deposit, and never lowers it', () => {
    const payer = payerOf(1_000n, 1_000n, 5);
    const heavy = received(150_000n * MB);

    expect(payer.next(heavy, heavy)).toEqual({ cumulative: 1_000n, issue: true });
    payer.recordIssued(1_000n);
    expect(payer.next(heavy, heavy).issue).toBe(false);

    expect(payer.raiseEscrow(1_000n)).toBe(false);
    expect(payer.raiseEscrow(500n)).toBe(false);
    expect(payer.escrow).toBe(1_000n);

    expect(payer.raiseEscrow(5_000n)).toBe(true);
    expect(payer.escrow).toBe(5_000n);
    expect(payer.next(heavy, heavy)).toEqual({ cumulative: 5_000n, issue: true });
  });
});

describe('T1/go/session/payer_spent/TestPayer_SpentPaid', () => {
  it('is true when the own count has used all that is signed', () => {
    const payer = payerOf(5_000n, 100_000n, 10);
    expect(payer.spentPaid(received(1n << 30n))).toBe(false);

    payer.resume(0n, 40n);
    payer.recordIssued(540n);
    expect(payer.spentPaid(received(99n * MB))).toBe(false);
    expect(payer.spentPaid(received(100n * MB))).toBe(true);
  });
});
