// Plays the sessions again that vectors/payer/main.go has played with the Go SDK, and looks for the first difference.
import type { session } from '../../src/index.js';
import { Payer } from '../../src/session/index.js';

const NS_PER_MS = 1e6;

/** One call, with all numbers as decimal text and all times in nanoseconds, and what Go answered. */
export interface GoStep {
  readonly call: string;
  readonly in: readonly string[];
  /** The answer, then the lead, the paid amount and the deposit after the call. */
  readonly out: readonly string[];
}

export interface GoSession {
  readonly basis: session.Basis;
  readonly block: string;
  readonly escrow: string;
  /** The times are no whole milliseconds. */
  readonly fine: boolean;
  readonly number: number;
  readonly percent: number;
  readonly price: string;
  readonly steps: readonly GoStep[];
}

/** Whole milliseconds are played on the clock of the day. Finer ones do not fit there, only on one that starts anew. */
const startOf = ({ fine }: GoSession): number => (fine ? 0 : 1_700_000_000_000);

/**
 * The first step at which the two differ, or `undefined`. `seen` gets each kind of answer, so that a test can tell
 * whether the sessions have reached it.
 */
export function firstDifference(played: GoSession, seen: Set<string>): string | undefined {
  const { basis, block, escrow, percent, price } = played;
  const payer = new Payer({
    block: BigInt(block),
    escrow: BigInt(escrow),
    terms: { basis, price: BigInt(price) },
    tolerancePercent: percent,
  });
  const startMs = startOf(played);

  for (const [index, step] of played.steps.entries()) {
    const answer = [...answerOf(payer, step, startMs)];
    seen.add(kindOf(step.call, answer));
    const own = [...answer, payer.lead, payer.paid, payer.escrow].map(String);
    if (own.length !== step.out.length || own.some((value, place) => value !== step.out[place])) {
      const where = `session ${String(played.number)}, step ${String(index)}, ${step.call}(${step.in.join(', ')})`;
      return `${where}: Go says ${step.out.join(', ')}; this SDK says ${own.join(', ')}`;
    }
  }
  return undefined;
}

type Answer = readonly (bigint | boolean | number | string)[];

/** Which way a call went: its name, with yes or no or the name of the error. */
function kindOf(call: string, answer: Answer): string {
  return [call, ...answer.filter((value) => typeof value === 'boolean' || typeof value === 'string')].join(' ').trim();
}

function answerOf(payer: Payer, { call, in: given }: GoStep, startMs: number): Answer {
  const numbers = given.map(BigInt);
  const at = (index: number): bigint => {
    const value = numbers[index];
    if (value === undefined) throw new Error(`${call} has no value ${String(index)}`);
    return value;
  };
  const usage = (from: number): session.Usage => ({ rxBytes: at(from), seconds: at(from + 1), txBytes: at(from + 2) });
  const msAt = (index: number): number => Number(at(index)) / NS_PER_MS;
  const decided = ({ cumulative, issue }: ReturnType<Payer['next']>): Answer => [cumulative, issue];

  const orders: Readonly<Record<string, () => void>> = {
    backoff: () => {
      payer.backoff(startMs + msAt(0));
    },
    capLead: () => {
      payer.capLead(at(0), at(1));
    },
    observeVoucherRtt: () => {
      payer.observeVoucherRtt(msAt(0));
    },
    recordIssued: () => {
      payer.recordIssued(at(0));
    },
    resume: () => {
      payer.resume(at(0), at(1));
    },
    setVoucherRate: () => {
      payer.setVoucherRate(at(0));
    },
  };
  const questions: Readonly<Record<string, () => Answer>> = {
    audit: () => [
      errorOf(() => {
        payer.audit(usage(0), { owed: at(7), settled: at(6), usage: usage(3) });
      })?.name ?? '',
    ],
    closing: () => decided(payer.closing(usage(0), usage(3))),
    counted: () => decided(payer.counted(usage(0))),
    next: () => decided(payer.next(usage(0), usage(3))),
    nextAt: () => decided(payer.nextAt(usage(0), usage(3), startMs + msAt(6))),
    opening: () => openingOf(payer, at(0), at(1)),
    raiseEscrow: () => [payer.raiseEscrow(at(0))],
    slowNode: () => [payer.slowNode().limited, Math.round(payer.slowNode().p95Ms * NS_PER_MS)],
    spentPaid: () => [payer.spentPaid(usage(0))],
  };
  const ask = questions[call];
  if (ask !== undefined) return ask();
  const order = orders[call];
  if (order === undefined) throw new Error(`no such call: ${call}`);
  order();
  return [];
}

/** Go returns an amount beside the error; here the error has it, and without one it is 0. */
function openingOf(payer: Payer, owed: bigint, minBlock: bigint): Answer {
  let cumulative = 0n;
  const error = errorOf(() => {
    cumulative = payer.opening(owed, minBlock);
  });
  if (error === undefined) return [cumulative, ''];
  return ['cumulative' in error && typeof error.cumulative === 'bigint' ? error.cumulative : 0n, error.name];
}

function errorOf(action: () => void): Error | undefined {
  try {
    action();
    return undefined;
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
}
