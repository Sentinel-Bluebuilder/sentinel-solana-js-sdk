import { type Caller, pause, type Rest } from './door-rest.js';
import { RpcRefusedError } from './rpc-error.js';
import type { Lane } from '../lane/lane.js';

// The two public servers allow 40 calls in 10 s from one internet address, all methods together, and fewer of some
// methods. A refused call counts as well, so whoever keeps asking gets nothing more. The numbers here stay a tenth
// below.
export const LIMIT_TOTAL = 36;
/** Of the total, kept for payments. */
export const LIMIT_MONEY_ONLY = 4;
export const LIMIT_PERIOD_MS = 10_000;
/** The server looks at this period and at the one before. */
const REMEMBER_MS = 20_000;
const LIMIT_LOW = 9;
const LIMIT_MIDDLE = 18;
export const LIMIT_BY_METHOD: ReadonlyMap<string, number> = new Map([
  ['getProgramAccounts', LIMIT_LOW],
  ['getRecentPrioritizationFees', LIMIT_MIDDLE],
  ['getSignatureStatuses', LIMIT_LOW],
  ['getSignaturesForAddress', LIMIT_LOW],
  ['getTokenAccountsByOwner', LIMIT_LOW],
  ['getTransaction', LIMIT_LOW],
  ['sendTransaction', LIMIT_MIDDLE],
]);
const LIMITED_HOSTS = ['api.devnet.solana.com', 'api.mainnet-beta.solana.com'];

export const QUEUE_STEP_MS = 100;
const QUEUE_WAIT_MAX_MS = 60_000;

const URGENCY: Readonly<Record<Lane, number>> = { background: -1, normal: 0, money: 1 };

/** What a call needs to get its turn. */
export interface Turn {
  readonly caller: Caller;
  /** The call that tries after a rest goes at once. */
  readonly isTry: boolean;
  readonly lane: Lane;
  readonly methods: readonly string[];
}

/** The calls that went out in the last two periods, and those that wait for their turn. */
export class Limit {
  readonly #rest: Rest;
  #sent: SentCall[] = [];
  #sequence = 0;
  readonly #waiting = new Set<Queued>();

  constructor(rest: Rest) {
    this.#rest = rest;
  }

  get waiting(): number {
    return this.#waiting.size;
  }

  /**
   * Holds a call until the limits allow it and no more urgent one is waiting. It gives `false` when the server began
   * to refuse meanwhile: the call then has to wait for the end of the rest first.
   */
  async queue({ caller, isTry, lane, methods }: Turn): Promise<boolean> {
    this.#sequence += 1;
    const call: Queued = { lane, needs: countMethods(methods), sequence: this.#sequence };
    this.#waiting.add(call);

    const started = performance.now();
    try {
      for (;;) {
        const now = performance.now();
        if (!isTry && this.#rest.isResting) return false;

        if (isTry || this.#mayGo(call, methods.length, now)) {
          this.#sent.push(...methods.map((method) => ({ at: now, method })));
          return true;
        }

        if (now - started >= QUEUE_WAIT_MAX_MS) throw new RpcRefusedError('queue');
        if (await pause(QUEUE_STEP_MS, caller)) continue;

        caller.signal?.throwIfAborted();
        throw new RpcRefusedError('queue'); // the caller's time is as good as up
      }
    } finally {
      this.#waiting.delete(call);
    }
  }

  #mayGo(call: Queued, total: number, now: number): boolean {
    this.#sent = this.#sent.filter(({ at }) => now - at < REMEMBER_MS);

    const limit = call.lane === 'money' ? LIMIT_TOTAL : LIMIT_TOTAL - LIMIT_MONEY_ONLY;
    const allCalls = this.#sent.map(({ at }) => now - at);
    if (!fits(allCalls, total, limit)) return false;

    const known = new Map<string, boolean>(); // each method is looked up once
    const methodFits = (method: string, need: number): boolean => {
      const methodLimit = LIMIT_BY_METHOD.get(method);
      if (methodLimit === undefined) return true;

      const id = `${method} ${need.toString()}`;
      const found = known.get(id);
      if (found !== undefined) return found;

      const ages = this.#sent.filter((sent) => sent.method === method).map(({ at }) => now - at);
      const answer = fits(ages, need, methodLimit);
      known.set(id, answer);
      return answer;
    };
    const methodsFit = ({ needs }: Queued): boolean => [...needs].every(([method, need]) => methodFits(method, need));

    if (!methodsFit(call)) return false;

    // A more urgent call goes first, unless only the limit of its own method holds it.
    return ![...this.#waiting].some((other) => other !== call && isBefore(other, call) && methodsFit(other));
  }
}

/** A call that waits for its turn under the limits. */
interface Queued {
  readonly lane: Lane;
  readonly needs: ReadonlyMap<string, number>;
  readonly sequence: number;
}

interface SentCall {
  readonly at: number;
  readonly method: string;
}

/** Reports whether the address is one of the public servers. */
export function hasLimits(url: string): boolean {
  return URL.canParse(url) && LIMITED_HOSTS.includes(new URL(url).hostname);
}

function countMethods(methods: readonly string[]): ReadonlyMap<string, number> {
  const needs = new Map<string, number>();
  for (const method of methods) needs.set(method, (needs.get(method) ?? 0) + 1);
  return needs;
}

/**
 * Reports whether `need` more calls stay within the limit; `ages` are the times since the earlier ones. The server adds
 * the calls of its current 10 s period to a share of those in the period before, which shrinks as the current one goes
 * on. Where its periods begin is not known, so this looks at the worst case.
 */
function fits(ages: readonly number[], need: number, limit: number): boolean {
  const allowed = limit - Math.min(need, limit); // a batch above the limit goes when nothing else counts

  // The sum is highest when a period has just begun with one of the calls, or two periods ago.
  const begins = [0, ...ages.map((age) => (age < LIMIT_PERIOD_MS ? age : age - LIMIT_PERIOD_MS))];

  return begins.every((elapsed) => {
    const share = 1 - elapsed / LIMIT_PERIOD_MS;
    let sum = 0;
    for (const age of ages) {
      if (age <= elapsed) sum += 1;
      else if (age <= elapsed + LIMIT_PERIOD_MS) sum += share;
    }
    return sum <= allowed;
  });
}

function isBefore(call: Queued, other: Queued): boolean {
  if (call.lane !== other.lane) return URGENCY[call.lane] > URGENCY[other.lane];
  return call.sequence < other.sequence;
}
