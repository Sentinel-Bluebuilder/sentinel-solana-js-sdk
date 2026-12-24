/**
 * The time a payer by the hour counts as used, in seconds, from three counts of it.
 *
 * - `elapsed`: by the monotonic clock. It cannot be set, but on Linux it stands still while the computer sleeps.
 * - `wall`: by the wall clock. It counts a sleep, but it can be set, by hand or by the network.
 * - `node`: what the node says.
 *
 * It is the elapsed time, or the node's count when that is higher, up to the wall time. So a clock that is set forward
 * pays nothing by itself, a clock that is set back does not make an honest node look like one that overcharges, and a
 * sleep is paid. While the clock is ahead, a node can claim up to it.
 */
export function paidSeconds(elapsed: bigint, wall: bigint, node: bigint): bigint {
  const most = elapsed > wall ? elapsed : wall;
  const claimed = elapsed > node ? elapsed : node;
  return claimed < most ? claimed : most;
}
