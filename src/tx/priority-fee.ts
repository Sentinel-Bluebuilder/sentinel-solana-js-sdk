const FEE_THRESHOLD_MICRO_LAMPORTS = 1_000n;
const FEE_WINDOW_SLOTS = 20;
const HALF = 2;

/** The price of a compute unit is given in millionths of a lamport. */
export const MICRO_LAMPORTS_PER_LAMPORT = 1_000_000n;

/** One entry of getRecentPrioritizationFees. */
export interface PriorityFeeSample {
  readonly prioritizationFee: bigint;
  readonly slot: bigint;
}

/**
 * Estimates the whole priority fee in lamports: the median of the newest slots times the compute units, rounded up and
 * never above `maxFee`. A median below the threshold gives 0.
 */
export function estimatePriorityFee(samples: readonly PriorityFeeSample[], units: number, maxFee: bigint): bigint {
  const fees = [...samples]
    .sort((a, b) => compare(b.slot, a.slot))
    .slice(0, FEE_WINDOW_SLOTS)
    .map(({ prioritizationFee }) => prioritizationFee)
    .sort(compare);

  const median = fees[Math.floor((fees.length - 1) / HALF)];
  if (median === undefined || median < FEE_THRESHOLD_MICRO_LAMPORTS) return 0n;

  const total = (median * BigInt(units) + MICRO_LAMPORTS_PER_LAMPORT - 1n) / MICRO_LAMPORTS_PER_LAMPORT;
  return total < maxFee ? total : maxFee;
}

function compare(a: bigint, b: bigint): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
