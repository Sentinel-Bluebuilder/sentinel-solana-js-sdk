import { guardLog, type Log } from '../core/guard-log.js';
import { RpcLostError, RpcRefusedError } from './rpc-error.js';
import type { CallResult } from './door.js';

const HTTP_TOO_MANY_REQUESTS = 429;
const MAX_RANDOM_PART = 0.2;
const READ_PREFIXES = ['get', 'is', 'simulate'];

/** How long one call waits for a resting server, all its tries together. */
export const CALL_WAIT_BUDGET_MS = 10_000;
export const LOST_READ_PAUSE_MS = 500;
export const REST_CREDIT_MS = 600_000;
const REST_FIRST_MS = 1000;
const REST_GROWTH = 2;
const REST_MAX_MS = 15_000;
/** The longest Retry-After that is followed. */
const REST_ASKED_MAX_MS = 60_000;

/** The one who waits: what its call may still wait, and what ends the wait. */
export interface Caller {
  /** In the time of `performance.now()`. */
  readonly deadline?: number | undefined;
  leftMs: number;
  readonly signal?: AbortSignal | undefined;
}

/** How a call ended, for the door. */
export interface Leaving {
  readonly isTry: boolean;
  readonly result: CallResult;
  readonly retryAfterMs: number;
}

/** A number from 0 up to 1, as `Math.random` gives it. */
export type Random = () => number;

/** The state of a server that refuses calls. */
export class Rest {
  readonly #random: Random;
  readonly #waiting = new Set<() => void>();
  #credit = false;
  /** 0 while the server does not refuse. */
  #lengthMs = 0;
  #log: Log | undefined;
  #trying = false;
  #until = 0;

  constructor(random: Random) {
    this.#random = random;
  }

  get isResting(): boolean {
    return this.#lengthMs !== 0;
  }

  /**
   * Lets a call through at once, or holds it while the server rests. After a rest one call tries, and gets `true`; the
   * others wait for its answer. A wait that would outlast what the call may wait, or its own deadline, fails at once.
   */
  async enter(caller: Caller): Promise<boolean> {
    for (;;) {
      if (!this.isResting) return false;

      const now = performance.now();
      let waitMs = this.#until - now;
      if (waitMs <= 0 && !this.#trying) {
        this.#trying = true;
        return true;
      }

      if (caller.leftMs <= 0 || waitMs > caller.leftMs) throw new RpcRefusedError('resting');
      if (caller.deadline !== undefined && caller.deadline - now <= waitMs) throw new RpcRefusedError('resting');
      if (waitMs <= 0) waitMs = caller.leftMs; // a try is on its way

      await sleep(waitMs, caller.signal, this.#waiting);
      caller.leftMs -= performance.now() - now;
      caller.signal?.throwIfAborted();
    }
  }

  /** Tells how a call ended. `isTry` is what `enter` returned for it. */
  leave({ isTry, result, retryAfterMs }: Leaving): void {
    if (result === 'busy' || result === 'credit') {
      this.#rest(isTry, result === 'credit', retryAfterMs);
    } else if (isTry && result !== 'cancelled') {
      this.#lengthMs = 0;
      this.#credit = false;
    }

    if (!isTry) return;
    this.#trying = false;
    for (const wake of [...this.#waiting]) wake();
  }

  /** Sets where the door writes that the server is out of credit. */
  setLog(log: Log): void {
    this.#log = guardLog(log);
  }

  #rest(isTry: boolean, credit: boolean, retryAfterMs: number): void {
    const now = performance.now();
    let waitMs = Math.min(retryAfterMs, REST_ASKED_MAX_MS);

    // Otherwise this call was on its way when the rest began: it says nothing new.
    if (!this.isResting) {
      this.#lengthMs = REST_FIRST_MS;
      waitMs = Math.max(waitMs, this.#lengthMs);
    } else if (isTry) {
      this.#lengthMs = Math.min(REST_GROWTH * this.#lengthMs, REST_MAX_MS);
      waitMs = Math.max(waitMs, this.#lengthMs);
    }

    if (credit) {
      waitMs = REST_CREDIT_MS;
      if (!this.#credit) {
        this.#credit = true;
        this.#log?.(
          'the chain server is out of credit; nothing on the chain works until it is paid or another address is set',
        );
      }
    }

    this.#until = Math.max(this.#until, now + withRandomPart(waitMs, this.#random));
  }
}

/**
 * Reports whether a call that ended this way may go out once more, with the same bytes.
 *
 * A call that changes something is repeated only after HTTP status 429: the server never took it. A refusal inside an
 * HTTP 200 answer does not prove that, and hiding it behind a later 429 would make a payment that landed look unsent.
 */
export function again(methods: readonly string[], result: CallResult, status: number | undefined): boolean {
  if (result !== 'busy') return false;
  return status === HTTP_TOO_MANY_REQUESTS || onlyReads(methods);
}

/**
 * Reports whether a read whose answer got lost is worth a second try. After a timeout or without a connection it is
 * not: the caller has waited long enough, or nobody is there.
 */
export function lostReadAgain(methods: readonly string[], result: CallResult, error: unknown): boolean {
  if (result !== 'lost' || !onlyReads(methods)) return false;
  return !(error instanceof RpcLostError && (error.timedOut || error.neverConnected));
}

/** Reports whether none of the methods can change anything on the chain. */
export function onlyReads(methods: readonly string[]): boolean {
  return methods.every((method) => READ_PREFIXES.some((prefix) => method.startsWith(prefix)));
}

/** Waits, or reports false when the caller has no time for it. */
export async function pause(ms: number, caller: Caller): Promise<boolean> {
  if (caller.deadline !== undefined && caller.deadline - performance.now() <= ms) return false;

  await sleep(ms, caller.signal);
  return caller.signal?.aborted !== true;
}

/** Adds up to a fifth, so that many clients do not come back at the same moment. It never shortens the wait. */
export function withRandomPart(ms: number, random: Random): number {
  return ms * (1 + MAX_RANDOM_PART * random());
}

/** Ends when the time is over, the signal is aborted, or a function in `wakers` is called. */
function sleep(ms: number, signal?: AbortSignal, wakers?: Set<() => void>): Promise<void> {
  return new Promise((resolve) => {
    const wake = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', wake);
      wakers?.delete(wake);
      resolve();
    };
    const timer = setTimeout(wake, Math.ceil(ms));
    signal?.addEventListener('abort', wake);
    wakers?.add(wake);
    if (signal?.aborted === true) wake();
  });
}
