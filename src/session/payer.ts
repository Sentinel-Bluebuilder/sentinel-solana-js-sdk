import { amountOf, headroom, owed, PrepayTooSmallError, PrepayZeroError, tolerance } from './session.js';
import type { Terms, Usage } from './session.js';

/** A voucher goes at half of the pace that the node allows: one in so many permitted ones. */
const ONE_IN = 2;

const LEAD_FACTOR = 1.5;
const LEAD_HALF_LIFE_MS = 2_000;
const LEFT_AFTER_HALF_LIFE = 0.5;
const MAX_U64 = 0xffff_ffff_ffff_ffffn;
const MIB = 1_048_576n;
const NS_PER_MS = 1e6;
const NS_PER_SECOND = 1e9;

/** Half of the largest u64: a wanted lead above it is cut, far above every ceiling. */
const MOST_LEAD = 9_223_372_036_854_775_808;

/** A voucher is due at a half of the lead, at once at a quarter, and in steps of an eighth. */
const HALF = 2n;
const QUARTER = 4n;
const STEP = 8n;
const LEAST_STEP_BYTES = MIB;

/** The smallest price of a prepaid block, in base units. */
const MIN_PREPAY_PRICE = 2n;

/** How fast usage grows: from samples of the last seconds, over a full second, so that a short burst counts little. */
const RATE_MIN_DELTA = MIB;
const RATE_MIN_SPAN_MS = 200;
const RATE_WINDOW_MS = 5_000;
const SUSTAINED_MS = 1_000;

/** The time that a voucher needs to the node and back, assumed and measured. */
const ACCEPT_MARGIN_MS = 200;
const ACCEPT_SAMPLES = 16;
const P95 = 95;
const PERCENT = 100;
const SLOW_ACCEPT_MS = 350;
const VOUCHER_RTT_MS = 150;

/** The one on its way and the one behind it. */
const VOUCHERS_AT_ONCE = 2;

const EMERGENCY_INTERVAL_MS = 500;
/** Calls may come a little out of order. A time that is so much older says that the clock was set back. */
const CLOCK_BACK_MS = 5_000;

/** The node may count this much more than the client, whatever the block: bytes that are still on their way. */
export const IN_FLIGHT_FLOOR_BYTES = 8_388_608n;

/** The least that is signed ahead of the usage, when the lead is capped. */
export const LEAD_FLOOR_BYTES = 58_388_608n;

/** The most that is signed ahead of the usage, when the lead is capped, however slowly the node takes vouchers. */
export const LEAD_CEILING_BYTES = 134_217_728n;

/** The least time between two vouchers, when the node names no rate of its own. */
export const VOUCHER_INTERVAL_MS = 2_000;

/** The time that a lead has to cover at that pace. */
export const LEAD_REACTION_MS = VOUCHER_INTERVAL_MS + VOUCHER_RTT_MS;

/** How far and how long a node lets a session by the GB go on when the usage has passed the last voucher. */
export const CREDIT_GRACE_BYTES = 88_000_000n;
export const CREDIT_GRACE_MS = 2_000;

/** The deposit does not reach for what the node wants ahead. */
export class EscrowExhaustedError extends Error {
  override readonly name = 'EscrowExhaustedError';
  /** The most that can still be signed. */
  readonly cumulative: bigint | undefined;

  constructor(cumulative?: bigint, options?: ErrorOptions) {
    super('escrow exhausted', options);
    this.cumulative = cumulative;
  }
}

/** The record of a node is not signed by the key of this channel. */
export class InvalidLedgerError extends Error {
  override readonly name = 'InvalidLedgerError';

  constructor(options?: ErrorOptions) {
    super('node ledger is not signed by this operator key', options);
  }
}

/** The record of a node does not fit what the chain says. */
export class LedgerMismatchError extends Error {
  override readonly name = 'LedgerMismatchError';

  constructor(options?: ErrorOptions) {
    super('node ledger disagrees with the chain', options);
  }
}

/** The node asks for another price than it has on the chain. */
export class NodePriceChangedError extends Error {
  override readonly name = 'NodePriceChangedError';

  constructor(options?: ErrorOptions) {
    super('node price differs from the listing', options);
  }
}

/** The node says that more was used than was paid. */
export class OwedExceedsPaidError extends Error {
  override readonly name = 'OwedExceedsPaidError';

  constructor(options?: ErrorOptions) {
    super('node claims unpaid usage', options);
  }
}

/** What the node wants does not follow from the usage that it names. */
export class OwedMismatchError extends Error {
  override readonly name = 'OwedMismatchError';

  constructor(found: bigint, expected: bigint) {
    super(`node owed does not match its usage (node owed ${found.toString()}, expected ${expected.toString()})`);
  }
}

/** The part of the channel that was settled before this session has changed. */
export class SettledChangedError extends Error {
  override readonly name = 'SettledChangedError';

  constructor(found: bigint, recorded: bigint) {
    super(
      `node settled changed during the session (node settled ${found.toString()}, recorded ${recorded.toString()})`,
    );
  }
}

/** The node wants more for earlier sessions than their records allow. */
export class SettledExceedsBoundError extends Error {
  override readonly name = 'SettledExceedsBoundError';

  constructor(options?: ErrorOptions) {
    super('node settled exceeds the recorded sessions', options);
  }
}

/** The node counts more usage than the client, by more than two honest counts can differ. */
export class UsageMismatchError extends Error {
  override readonly name = 'UsageMismatchError';

  constructor(node: bigint, local: bigint, allowed: bigint) {
    super(
      `node usage exceeds local usage beyond tolerance (node ${node.toString()}, local ${local.toString()}, ` +
        `tolerance ${allowed.toString()})`,
    );
  }
}

/** What the node says about a session. */
export interface NodeClaim {
  /** All that it wants from the channel, in base units. */
  readonly owed: bigint;
  /** The part of it that is from before this session. */
  readonly settled: bigint;
  readonly usage: Usage;
}

/** What a payer needs to know at its start. */
export interface PayerOptions {
  /** The prepaid block, in bytes or seconds, from `prepayBlock`. */
  readonly block: bigint;
  /** The deposit of the channel, in base units, as the chain says. Nothing above it is ever signed. */
  readonly escrow: bigint;
  /** By how many percent the count of the node may be above the own one. */
  readonly tolerancePercent: number;
  readonly terms: Terms;
}

/** The answer to: is a voucher due, and for how much? */
export interface VoucherDecision {
  /** The amount of the voucher: all that the channel pays from its beginning, not only the new part. */
  readonly cumulative: bigint;
  /** Without it there is nothing to sign now. */
  readonly issue: boolean;
}

interface Sample {
  readonly amount: bigint;
  readonly atMs: number;
}

/**
 * Decides during a session when the next voucher is due and for how much. It signs and sends nothing: the caller does,
 * and reports back with `recordIssued`. All times are in milliseconds and come from one clock, best `performance.now()`:
 * after a clock is set back, the pace begins anew.
 */
export class Payer {
  readonly #block: bigint;
  #capped = false;
  #ceiling = 0n;
  #escrow: bigint;
  #intervalMs = VOUCHER_INTERVAL_MS;
  #lastIssueMs: number | undefined;
  #minBlock = 0n;
  #notBeforeMs = -Infinity;
  #paid = 0n;
  #rate = 0;
  #rateAtMs: number | undefined;
  #roundTripsMs: readonly number[] = [];
  #samples: readonly Sample[] = [];
  #settled = 0n;
  #slowLimited = false;
  readonly #terms: Terms;
  readonly #tolerancePercent: number;

  constructor({ block, escrow, terms, tolerancePercent }: PayerOptions) {
    checkAmounts({ block, escrow, price: terms.price });
    if (!Number.isFinite(tolerancePercent)) throw new RangeError(`no tolerancePercent: ${String(tolerancePercent)}`);
    this.#block = block;
    this.#escrow = escrow;
    // A copy: the price of a running session is agreed, whatever the app does with its own object.
    this.#terms = { ...terms };
    this.#tolerancePercent = tolerancePercent;
  }

  /** The deposit up to which it signs. */
  get escrow(): bigint {
    return this.#escrow;
  }

  /** How much is signed ahead of the usage now, in bytes or seconds. */
  get lead(): bigint {
    return this.#leadNow();
  }

  /** The largest voucher that the node has. */
  get paid(): bigint {
    return this.#paid;
  }

  /** Compares what the node says with the own count, and throws when it wants more than it may. */
  audit(local: Usage, node: NodeClaim): void {
    const localAmount = this.#amount(local);
    const nodeAmount = this.#amount(node.usage);
    const allowed = this.#tolerance(localAmount);
    if (nodeAmount > add(localAmount, allowed)) throw new UsageMismatchError(nodeAmount, localAmount, allowed);
    if (node.settled !== this.#settled) throw new SettledChangedError(node.settled, this.#settled);

    const expected = add(this.#settled, this.#owed(nodeAmount));
    if (node.owed !== expected) throw new OwedMismatchError(node.owed, expected);
  }

  /** The node has refused a voucher until this time. The next one contains the refused one. */
  backoff(untilMs: number): void {
    if (untilMs > this.#notBeforeMs) this.#notBeforeMs = untilMs;
  }

  /**
   * Signs ahead by a small lead that follows the own speed, in place of a whole block. Only for payment by the GB.
   * `minBlock` is the smallest block of the node, `ceiling` the most that the user allows ahead.
   */
  capLead(minBlock: bigint, ceiling: bigint): void {
    checkAmounts({ ceiling, minBlock });
    this.#capped = this.#terms.basis === 'per_gb';
    this.#minBlock = minBlock;
    this.#ceiling = ceiling;
  }

  /**
   * The last voucher of a session: what was used, not what was signed ahead. It takes the count of the node when that is
   * within the tolerance of the own one, else the own count.
   */
  closing(local: Usage, node: Usage): VoucherDecision {
    const localAmount = this.#amount(local);
    const nodeAmount = this.#amount(node);
    const isHonest = nodeAmount > localAmount && nodeAmount <= add(localAmount, this.#tolerance(localAmount));
    return this.#within(isHonest ? nodeAmount : localAmount);
  }

  /** A voucher for the own count alone, while the session runs. It never gives the node more than it has already. */
  counted(local: Usage): VoucherDecision {
    return this.#within(this.#amount(local));
  }

  /**
   * Is a voucher due? Without a time it is, when half of the lead is used. The larger of the two counts decides, so call
   * `audit` first: only that refuses a count that is too high.
   */
  next(local: Usage, node: Usage): VoucherDecision {
    return this.#decide(local, node, undefined);
  }

  /** Like `next`, at a pace. Learns the own speed from each call, never from what the node says. */
  nextAt(local: Usage, node: Usage, nowMs: number): VoucherDecision {
    // Such a time would stay in the measured speed for ever.
    if (!Number.isFinite(nowMs)) throw new RangeError(`no time: ${String(nowMs)}`);
    if (this.#rateAtMs !== undefined && nowMs < this.#rateAtMs - CLOCK_BACK_MS) this.#forgetTimes();
    this.#observe(this.#amount(local), nowMs);
    return this.#decide(local, node, nowMs);
  }

  /** How long a voucher took until the node had it. */
  observeVoucherRtt(ms: number): void {
    if (ms > 0) this.#roundTripsMs = [...this.#roundTripsMs, ms].slice(-ACCEPT_SAMPLES);
  }

  /** The first voucher of a session. `owedNow` is what the channel owes already, `minBlock` the smallest block of the node. */
  opening(owedNow: bigint, minBlock: bigint): bigint {
    checkAmounts({ minBlock, owedNow });
    if (this.#block === 0n) throw new PrepayZeroError();
    if (this.#terms.price > 0n && this.#owed(this.#block) < MIN_PREPAY_PRICE) throw new PrepayTooSmallError();
    if (this.#capped) this.#minBlock = minBlock;

    const wanted = add(owedNow, this.#owed(this.#leadNow()));
    const cumulative = least(this.#escrow, most(this.#paid, wanted));
    if (headroom(cumulative, owedNow) < this.#owed(minBlock) / HALF) throw new EscrowExhaustedError(cumulative);
    return cumulative;
  }

  /** After the channel was funded. Only with a deposit that was read from the chain, never with the word of the node. */
  raiseEscrow(escrow: bigint): boolean {
    checkAmounts({ escrow });
    if (escrow <= this.#escrow) return false;
    this.#escrow = escrow;
    return true;
  }

  /** The node has a voucher for this amount. */
  recordIssued(cumulative: bigint): void {
    checkAmounts({ cumulative });
    this.#paid = most(this.#paid, cumulative);
  }

  /** Goes on in a channel that was used before: what is signed, and what earlier sessions used of it. */
  resume(paid: bigint, settled: bigint): void {
    checkAmounts({ paid, settled });
    this.#paid = most(this.#paid, paid);
    this.#settled = settled;
  }

  /** The vouchers per second that the node takes; 0 when it names none. A voucher goes at half of that pace. */
  setVoucherRate(perSecond: bigint): void {
    this.#intervalMs = VOUCHER_INTERVAL_MS;
    if (perSecond <= 1n) return;
    const intervalMs = Math.trunc((ONE_IN * NS_PER_SECOND) / Number(perSecond)) / NS_PER_MS;
    this.#intervalMs = Math.min(VOUCHER_INTERVAL_MS, Math.max(RATE_MIN_SPAN_MS, intervalMs));
  }

  /** Was the lead cut because the node takes vouchers slowly? With the time that 95 % of them stay under. */
  slowNode(): { readonly limited: boolean; readonly p95Ms: number } {
    return { limited: this.#slowLimited, p95Ms: this.#p95() };
  }

  /** By the own count, all that was signed is used. A node that got no newer voucher then ends the session. */
  spentPaid(local: Usage): boolean {
    return this.#paid > 0n && add(this.#settled, this.#owed(this.#amount(local))) >= this.#paid;
  }

  #amount(usage: Usage): bigint {
    return amountOf(usage, this.#terms.basis);
  }

  #decide(local: Usage, node: Usage, nowMs: number | undefined): VoucherDecision {
    const nothing = { cumulative: this.#paid, issue: false };
    const owedNow = add(this.#settled, most(this.#owed(this.#amount(local)), this.#owed(this.#amount(node))));
    const lead = this.#leadNow();
    const leadOwed = this.#owed(lead);
    if (this.#paid >= this.#escrow) return nothing;

    const left = headroom(this.#paid, owedNow);
    const isDue = this.#capped && nowMs !== undefined ? this.#isDue(lead, left, nowMs) : left <= leadOwed / HALF;
    if (!isDue) return nothing;

    const cumulative = least(this.#escrow, add(owedNow, leadOwed));
    const issue = cumulative > this.#paid;
    if (issue && nowMs !== undefined) this.#lastIssueMs = nowMs;
    return { cumulative, issue };
  }

  /** The clock was set back. Times of before would hold back every voucher until it has caught up. */
  #forgetTimes(): void {
    this.#lastIssueMs = undefined;
    this.#notBeforeMs = -Infinity;
    this.#rateAtMs = undefined;
    this.#samples = [];
  }

  #isDue(lead: bigint, left: bigint, nowMs: number): boolean {
    if (nowMs < this.#notBeforeMs) return false;

    const leadOwed = this.#owed(lead);
    const sinceMs = this.#lastIssueMs === undefined ? Infinity : since(this.#lastIssueMs, nowMs);
    let isLow = left < leadOwed / HALF;
    if (this.#intervalMs < VOUCHER_INTERVAL_MS) {
      // The node takes vouchers often: small steps at each interval.
      isLow = left <= leadOwed - least(leadOwed, this.#owed(most(LEAST_STEP_BYTES, lead / STEP)));
    }
    const isPaced = isLow && sinceMs >= this.#intervalMs;
    const isEmergency = left < leadOwed / QUARTER && sinceMs >= EMERGENCY_INTERVAL_MS;
    return isPaced || isEmergency;
  }

  #leadNow(): bigint {
    if (!this.#capped) return this.#block;

    const floor = most(LEAD_FLOOR_BYTES, add(this.#minBlock / HALF, IN_FLIGHT_FLOOR_BYTES));
    const wanted = LEAD_FACTOR * this.#rate * seconds(this.#reactionMs());
    let lead = wanted > Number(floor) ? BigInt(Math.trunc(Math.min(wanted, MOST_LEAD))) : floor;
    if (this.#ceiling > 0n) lead = least(lead, most(this.#ceiling, floor));

    // A slow answer buys the node no more than the pace itself needs.
    const design = LEAD_FACTOR * this.#rate * seconds(this.#intervalMs + VOUCHER_RTT_MS);
    const hard = Math.min(Math.max(design, Number(LEAD_FLOOR_BYTES)), Number(LEAD_CEILING_BYTES));
    const hardest = BigInt(Math.trunc(hard));
    if (lead <= hardest) return lead;
    if (this.#p95() > SLOW_ACCEPT_MS) this.#slowLimited = true;
    return hardest;
  }

  #observe(own: bigint, nowMs: number): void {
    const isLater = this.#rateAtMs === undefined || nowMs > this.#rateAtMs;
    if (this.#rateAtMs !== undefined && isLater) {
      this.#rate *= LEFT_AFTER_HALF_LIFE ** (seconds(since(this.#rateAtMs, nowMs)) / seconds(LEAD_HALF_LIFE_MS));
    }

    // From the newest sample that is a second old, or the oldest one of a young session.
    const from = this.#samples.filter(({ atMs }) => since(atMs, nowMs) >= SUSTAINED_MS).at(-1) ?? this.#samples[0];
    if (from !== undefined && own >= from.amount) {
      const spanMs = since(from.atMs, nowMs);
      const delta = own - from.amount;
      if ((spanMs >= RATE_MIN_SPAN_MS && delta >= RATE_MIN_DELTA) || spanMs >= SUSTAINED_MS) {
        this.#rate = Math.max(this.#rate, Number(delta) / seconds(Math.max(spanMs, SUSTAINED_MS)));
      }
    }

    if (isLater) this.#rateAtMs = nowMs;
    const samples = [...this.#samples, { amount: own, atMs: nowMs }];
    const firstKept = samples.findIndex(({ atMs }) => since(atMs, nowMs) <= RATE_WINDOW_MS);
    this.#samples = samples.slice(firstKept);
  }

  #owed(amount: bigint): bigint {
    return owed(this.#terms.basis, this.#terms.price, amount);
  }

  #p95(): number {
    const sorted = [...this.#roundTripsMs].sort((a, b) => a - b);
    return sorted[Math.ceil((sorted.length * P95) / PERCENT) - 1] ?? 0;
  }

  /** One interval and a round trip: the assumed one, or two of the slowest that were measured. */
  #reactionMs(): number {
    const slowest = Math.max(0, ...this.#roundTripsMs);
    const measured = slowest > 0 ? VOUCHERS_AT_ONCE * (slowest + ACCEPT_MARGIN_MS) : 0;
    return this.#intervalMs + Math.max(VOUCHER_RTT_MS, measured);
  }

  #tolerance(localAmount: bigint): bigint {
    const allowed = tolerance(localAmount, this.#block, this.#tolerancePercent);
    return this.#terms.basis === 'per_hour' ? allowed : most(allowed, IN_FLIGHT_FLOOR_BYTES);
  }

  /** A voucher for this amount, if it lies between what is settled and what is signed. */
  #within(amount: bigint): VoucherDecision {
    const cumulative = least(this.#escrow, add(this.#settled, this.#owed(amount)));
    return { cumulative, issue: cumulative > this.#settled && cumulative < this.#paid };
  }
}

function add(a: bigint, b: bigint): bigint {
  return least(a + b, MAX_U64);
}

/** Refuses what is no amount of the chain: with undefined as the escrow the payer would sign without a limit. */
function checkAmounts(amounts: Readonly<Record<string, unknown>>): void {
  for (const [name, amount] of Object.entries(amounts)) {
    if (typeof amount === 'bigint' && amount >= 0n && amount <= MAX_U64) continue;
    throw new RangeError(`${name} is not a bigint from 0 to 2^64 - 1`);
  }
}

function least(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

function most(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

/** Whole seconds and the rest apart, as Go does it: the last bit of the result can depend on it. */
function seconds(ms: number): number {
  const ns = Math.round(ms * NS_PER_MS);
  const whole = Math.trunc(ns / NS_PER_SECOND);
  return whole + (ns - whole * NS_PER_SECOND) / NS_PER_SECOND;
}

/**
 * The time between two moments, to the nanosecond. `performance.now()` gives parts of a millisecond, and the difference of
 * two such numbers can come out just below the limit that it is compared with.
 */
function since(fromMs: number, toMs: number): number {
  return Math.round((toMs - fromMs) * NS_PER_MS) / NS_PER_MS;
}
