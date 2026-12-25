// A session of a payer with a node that counts, asks, refuses and ends it, in steps of 10 ms and without a clock. After
// the function simulate in sentinel-go-sdk/session/payer_lead_test.go. One base unit is one byte, so what is signed
// beyond what was delivered is the lead.
import { session } from '../../src/index.js';
import {
  CREDIT_GRACE_MS,
  IN_FLIGHT_FLOOR_BYTES,
  LEAD_CEILING_BYTES,
  LEAD_FLOOR_BYTES,
  LEAD_REACTION_MS,
  Payer,
} from '../../src/session/index.js';

export const MB = 1_000_000n;
export const LEAD_BLOCK = 100n * MB;
export const LEAD_CEILING = 256n << 20n;
export const LEAD_ESCROW = 1n << 40n;
export const START_MS = 1_700_000_000_000;

/** One sample of 200 ms and a round trip of 150 ms: the pace at a node that takes 10 vouchers per second. */
export const FAST_REACTION_MS = 350;

const STEP_MS = 10;
const STEP_SECONDS = 0.01;
const SAMPLE_MS = 200;
const POLL_MS = 5_000;
const ROUND_TRIP_MS = 150;
const GRACE_CHECK_MS = 100;
/** The node takes one call per second, and so many at once. */
const BURST = 5;

/** How many bytes per second flow at a time of the session. */
export type Rate = (atMs: number) => number;

export interface Simulation {
  /** The node takes this long to accept a voucher; they go one at a time and are measured. 0: 150 ms, not measured. */
  readonly acceptMs?: number;
  readonly block: bigint;
  /** The deposit of the channel. */
  readonly escrow?: bigint;
  /** How many bytes the node lets pass beyond what is paid; 0: it ends the session at once. */
  readonly grace?: bigint;
  /** The node counts this part more than it delivered. */
  readonly inflate?: number;
  readonly lengthMs: number;
  readonly minBlock: bigint;
  /** When the node makes its check of each second. */
  readonly nodePhaseMs?: number;
  readonly rate: Rate;
  /** The node asks for a voucher at each step. */
  readonly spam?: boolean;
  /** The client signs nothing after the opening. */
  readonly vanish?: boolean;
  /** The vouchers per second that the node names; 0: none. */
  readonly voucherRate?: number;
}

export interface SimulationResult {
  readonly delivered: bigint;
  /** When the node ended the session for want of credit; 0 when it did not. */
  readonly exhaustedAtMs: number;
  /** Vouchers that the node did not take because they came too fast. */
  readonly refused: number;
  readonly signed: bigint;
  /** The most that was signed and not delivered in the last 5 seconds. */
  readonly steadyLead: bigint;
  /** What was used beyond the last voucher that reached the node, at the end. */
  readonly unpaid: bigint;
  readonly vouchers: number;
}

export function received(rxBytes: bigint): session.Usage {
  return { rxBytes, seconds: 0n, txBytes: 0n };
}

export function cappedPayer(block: bigint, minBlock: bigint, escrow = LEAD_ESCROW): Payer {
  const terms = { basis: 'per_gb', price: 1_000_000_000n } as const;
  const payer = new Payer({ block, escrow, terms, tolerancePercent: 5 });
  payer.capLead(minBlock, LEAD_CEILING);
  return payer;
}

/** The lead that a steady speed needs, for the time that it has to cover. */
export function leadAt(minBlock: bigint, rate: bigint, reactionMs = LEAD_REACTION_MS): bigint {
  const floor = largest(LEAD_FLOOR_BYTES, minBlock / 2n + IN_FLIGHT_FLOOR_BYTES);
  const wanted = BigInt(Math.trunc(1.5 * Number(rate) * (reactionMs / 1_000)));
  return smallest(largest(floor, wanted), LEAD_CEILING_BYTES);
}

/** Nothing until a time, then a steady speed. */
export function idleThen(rate: bigint, fromMs: number): Rate {
  return (atMs) => (atMs < fromMs ? 0 : Number(rate));
}

/** Idle for 10 seconds, then the whole speed from one moment to the next. */
export function stepTo(rate: bigint): Rate {
  return idleThen(rate, 10_030);
}

/** Idle for 10 seconds, then faster and faster for one second. */
export function rampTo(rate: bigint): Rate {
  return (atMs) => {
    if (atMs < 10_000) return 0;
    if (atMs < 11_000) return Math.trunc(Number(rate) * ((atMs - 10_000) / 1_000));
    return Number(rate);
  };
}

/** The phases of the check of the node, over its one second. */
export function phases(stepMs: number): readonly number[] {
  return Array.from({ length: 1_000 / stepMs }, (_, index) => index * stepMs);
}

export function simulate(simulation: Simulation): SimulationResult {
  return new Session(simulation).run();
}

interface InFlight {
  readonly atMs: number;
  readonly cumulative: bigint;
}

class Session {
  readonly #acceptMs: number;
  readonly #escrow: bigint;
  readonly #flightMs: number;
  readonly #grace: bigint;
  readonly #graceMs: number;
  readonly #inflate: number;
  readonly #payer: Payer;
  readonly #phaseMs: number;
  readonly #simulation: Simulation;
  readonly #voucherBurst: number;
  readonly #voucherRate: number;

  #busyUntilMs = 0;
  #delivered = 0;
  #landed: bigint;
  #owingFromMs: number | undefined;
  #pending: InFlight[] = [];
  #refused = 0;
  #retry: InFlight | undefined;
  #signed = 0n;
  #steadyLead = 0n;
  /** The opening has taken one. */
  #tokens = BURST - 1;
  #voucherTokens: number;
  #vouchers = 0;

  constructor(simulation: Simulation) {
    const {
      acceptMs = 0,
      block,
      escrow = LEAD_ESCROW,
      grace = 0n,
      inflate = 0,
      minBlock,
      nodePhaseMs = 0,
    } = simulation;
    this.#acceptMs = acceptMs;
    this.#escrow = escrow;
    this.#flightMs = acceptMs > 0 ? acceptMs : ROUND_TRIP_MS;
    this.#grace = grace;
    // A node that accepts slowly waits for twice as long as it takes itself.
    this.#graceMs = Math.max(CREDIT_GRACE_MS, 2 * acceptMs);
    this.#inflate = inflate;
    this.#phaseMs = nodePhaseMs;
    this.#simulation = simulation;
    this.#voucherRate = simulation.voucherRate ?? 0;
    this.#voucherBurst = 2 * this.#voucherRate;
    this.#voucherTokens = this.#voucherBurst;

    this.#payer = cappedPayer(block, minBlock, escrow);
    this.#payer.setVoucherRate(BigInt(this.#voucherRate));
    this.#landed = this.#payer.opening(0n, minBlock);
    if (acceptMs > 0) this.#payer.observeVoucherRtt(acceptMs);
    this.#payer.recordIssued(this.#landed);
  }

  run(): SimulationResult {
    const { lengthMs, minBlock, rate, spam = false } = this.#simulation;
    const opening = this.#landed;
    let exhaustedAtMs = 0;
    let unpaid = 0n;

    for (let nowMs = 0; nowMs < lengthMs; nowMs += STEP_MS) {
      this.#delivered += rate(nowMs) * STEP_SECONDS;
      this.#tokens = Math.min(BURST, this.#tokens + STEP_SECONDS);
      this.#voucherTokens = Math.min(this.#voucherBurst, this.#voucherTokens + this.#voucherRate * STEP_SECONDS);

      this.#sendAgain(nowMs);
      this.#land(nowMs);
      // The client asks for the state of its session too, and that takes one of the calls.
      if (nowMs > 0 && nowMs % POLL_MS === 0) this.#take();
      if (nowMs % SAMPLE_MS === 0) this.#sign(nowMs);

      const isNodeCheck = nowMs >= this.#phaseMs && (nowMs - this.#phaseMs) % 1_000 === 0;
      if (this.#isOver(nowMs, isNodeCheck)) {
        exhaustedAtMs = nowMs;
        unpaid = this.#nodeUsage() - smallest(this.#landed, this.#nodeUsage());
        break;
      }

      if (spam || (isNodeCheck && this.#isNearEnd(minBlock))) this.#sign(nowMs);
      if (nowMs >= lengthMs - 5_000) {
        // As a u64: less signed than delivered is a very large lead, so that no test can miss it.
        const lead = BigInt.asUintN(64, largest(this.#signed, this.#landed) - whole(this.#delivered));
        this.#steadyLead = largest(this.#steadyLead, lead);
      }
    }

    return {
      delivered: whole(this.#delivered),
      exhaustedAtMs,
      refused: this.#refused,
      signed: largest(this.#signed, opening),
      steadyLead: this.#steadyLead,
      unpaid,
      vouchers: this.#vouchers,
    };
  }

  /** Go counts in u64 here: with more used than paid the difference is a very large number, and the node does not ask. */
  #isNearEnd(minBlock: bigint): boolean {
    const left = this.#landed - this.#nodeUsage();
    return left >= 0n && left <= minBlock / 2n;
  }

  #isOver(nowMs: number, isNodeCheck: boolean): boolean {
    const used = this.#nodeUsage();
    if (this.#grace === 0n) return isNodeCheck && this.#landed <= used;
    if (nowMs < this.#phaseMs || (nowMs - this.#phaseMs) % GRACE_CHECK_MS !== 0) return false;

    if (this.#landed > used) {
      this.#owingFromMs = undefined;
      return false;
    }
    this.#owingFromMs ??= nowMs;
    // Never more than the part of the deposit that is not signed.
    const grace = smallest(this.#grace, session.headroom(this.#escrow, this.#landed));
    return used - this.#landed > grace || nowMs - this.#owingFromMs > this.#graceMs;
  }

  #land(nowMs: number): void {
    const landed = this.#pending.filter(({ atMs }) => atMs <= nowMs);
    if (landed.length === 0) return;
    this.#pending = this.#pending.filter(({ atMs }) => atMs > nowMs);
    for (const { cumulative } of landed) {
      this.#landed = largest(this.#landed, cumulative);
      if (this.#acceptMs > 0) this.#payer.observeVoucherRtt(this.#acceptMs);
      this.#payer.recordIssued(cumulative);
    }
  }

  #nodeUsage(): bigint {
    return whole(this.#delivered * (1 + this.#inflate));
  }

  #send(nowMs: number, cumulative: bigint): void {
    this.#vouchers += 1;
    if (this.#takeForVoucher()) {
      this.#busyUntilMs = nowMs + this.#flightMs;
      this.#pending.push({ atMs: this.#busyUntilMs, cumulative });
      return;
    }

    this.#refused += 1;
    const missing = this.#voucherRate > 0 ? (1 - this.#voucherTokens) / this.#voucherRate : 1 - this.#tokens;
    this.#retry = { atMs: nowMs + Math.ceil(missing) * 1_000, cumulative };
  }

  #sendAgain(nowMs: number): void {
    const retry = this.#retry;
    if (retry === undefined || nowMs < retry.atMs) return;
    this.#retry = undefined;
    this.#send(nowMs, retry.cumulative);
  }

  #sign(nowMs: number): void {
    // It waits to send a refused one again, or it is gone.
    if (this.#retry !== undefined || this.#simulation.vanish === true) return;
    if (this.#acceptMs > 0 && nowMs < this.#busyUntilMs) return;

    const local = received(whole(this.#delivered));
    const { cumulative, issue } = this.#payer.nextAt(local, received(this.#nodeUsage()), START_MS + nowMs);
    if (!issue) return;
    this.#signed = largest(this.#signed, cumulative);
    this.#send(nowMs, cumulative);
  }

  #take(): boolean {
    if (this.#tokens < 1) return false;
    this.#tokens -= 1;
    return true;
  }

  #takeForVoucher(): boolean {
    if (this.#voucherRate === 0) return this.#take();
    if (this.#voucherTokens < 1) return false;
    this.#voucherTokens -= 1;
    return true;
  }
}

function largest(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

function smallest(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

function whole(bytes: number): bigint {
  return BigInt(Math.trunc(bytes));
}
