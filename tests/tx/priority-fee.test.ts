import { describe, expect, it } from 'vitest';

import { estimatePriorityFee } from '../../src/tx/priority-fee.js';

const UNITS = 200_000;
const samples = Array.from({ length: 30 }, (_, i) => ({ prioritizationFee: BigInt(1_000 * (i + 1)), slot: BigInt(i) }));
const low = [
  { prioritizationFee: 10n, slot: 1n },
  { prioritizationFee: 20n, slot: 2n },
];

describe('estimatePriorityFee (T1/go/tx/tx/TestEstimatePriorityFee)', () => {
  it.each([
    ['nothing without samples', [], 1_000_000n, 0n],
    ['the median of the newest 20 slots', samples, 1_000_000n, 4_000n],
    ['the same in any order', [...samples].reverse(), 1_000_000n, 4_000n],
    ['never more than the cap', samples, 100n, 100n],
    ['nothing below the threshold', low, 1_000_000n, 0n],
    ['a fee at the very threshold', [{ prioritizationFee: 1_000n, slot: 1n }], 1_000_000n, 200n],
    ['the cap when the product passes 64 bits', [{ prioritizationFee: 2n ** 64n - 1n, slot: 1n }], 7n, 7n],
  ])('gives %s', (_, given, cap, expected) => {
    expect(estimatePriorityFee(given, UNITS, cap)).toBe(expected);
  });

  it('rounds up to a whole lamport', () => {
    expect(estimatePriorityFee([{ prioritizationFee: 1_001n, slot: 1n }], 1_000, 10n)).toBe(2n);
  });
});
