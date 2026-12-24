// How often and how long the properties run. SJS_PROPERTY_RUNS=20 makes a quick look of it.
import * as fc from 'fast-check';

const MOST_MS = 4_000;
const RUNS = 100;
const FEW = Number(process.env['SJS_PROPERTY_RUNS'] ?? Infinity);

/** How many good cases must have come up. A quick look needs none. */
export function enough(count: number): number {
  return Number.isFinite(FEW) ? -1 : count;
}

/**
 * Tries the property.
 *
 * After a failure fast-check looks for a smaller example, and with large numbers it can look for hours, in a loop that
 * vitest cannot stop. With the limit it reports what it has. Running out of time without a failure is a failure as well.
 */
export function tryAll<TValue>(property: fc.Property<TValue>, runs = RUNS): Promise<void> {
  const plugins = [fc.interruptAfterTimeLimit(MOST_MS, { failOnInterrupt: true })];
  return fc.assert(property, { numRuns: Math.min(runs, FEW), plugins });
}
