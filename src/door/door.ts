import type { RpcResponse } from '@solana/rpc-spec-types';

import { RETRY_BUDGET_MS, retryDelayMs } from '../api/transport.js';
import { HTTP_PAYMENT_REQUIRED, HTTP_TOO_MANY_REQUESTS } from '../core/http-status.js';
import { messageOf } from '../core/wrap-error.js';
import { laneOf } from '../lane/lane.js';
import type { Lane } from '../lane/lane.js';
import { MAX_TIMER_MS } from '../validate/validate.js';
import { hasLimits, Limit } from './door-limit.js';
import {
  again,
  CALL_WAIT_BUDGET_MS,
  LOST_READ_PAUSE_MS,
  lostReadAgain,
  onlyReads,
  pause,
  Rest,
  withRandomPart,
} from './door-rest.js';
import type { Caller, Leaving, Random } from './door-rest.js';
import { ownTransports } from './rpc-attempt.js';
import { REFUSED_CODES, RpcError, RpcLostError, RpcRefusedError } from './rpc-error.js';

/** The door gives its own answer first: only the door knows whether the call went out. */
const DEADLINE_GRACE_MS = 100;
const NO_CREDIT_TEXT = 'max usage reached';
const RPC_CODE_BEHIND = -32005;
const RPC_CODE_BUSY = -32429;
const RPC_CODE_INTERNAL = -32603;

/** From the result that decides about a whole request to the one that says least. */
const WORST_FIRST: readonly CallResult[] = ['credit', 'busy', 'cancelled', 'lost', 'answered'];

// One door per address in a process is the point.
const doors = new Map<string, Door>();

/** One request to the chain server that went out: its answer, or an error of this module. */
export type Attempt = (request: AttemptRequest) => Promise<Answer>;

/** What came back. A refused call inside a batch stays in the batch and is named in `refusals`. */
export interface Answer {
  readonly body: unknown;
  /** The error of each call of a batch, in the order of the calls. */
  readonly refusals?: readonly (RpcError | undefined)[];
  readonly retryAfterMs?: number | undefined;
  readonly status?: number | undefined;
}

/** The request that goes out once. */
export interface AttemptRequest {
  readonly payload: unknown;
  readonly signal?: AbortSignal | undefined;
}

/** How many calls of a method ended with a result since the process started. */
export interface CallCount {
  readonly count: number;
  readonly method: string;
  readonly result: CallResult;
}

/**
 * What became of one call to the chain server.
 * - `ok`: answered.
 * - `answered`: the server looked and said no. Asking again gives the same answer.
 * - `busy`: refused, not looked at.
 * - `credit`: refused until the owner of the address pays.
 * - `lost`: no usable answer; the server may have done what was asked.
 * - `cancelled`: the caller stopped waiting.
 */
export type CallResult = 'answered' | 'busy' | 'cancelled' | 'credit' | 'lost' | 'ok';

/**
 * The one way to a chain server. All clients that a process makes for the same address share it. It counts what really
 * reaches the server. When the server refuses one call, all of them wait together, and one tries again.
 */
export class Door {
  /** @internal */
  readonly random: Random;
  readonly #calls = new Map<string, CallCount>();
  readonly #limit: Limit | undefined;
  readonly #rest: Rest;

  constructor({ limited = false, random = Math.random }: DoorOptions = {}) {
    this.random = random;
    this.#rest = new Rest(random);
    this.#limit = limited ? new Limit(this.#rest) : undefined;
  }

  get isLimited(): boolean {
    return this.#limit !== undefined;
  }

  /** How many calls wait for their turn under the limits of a public server. */
  get waiting(): number {
    return this.#limit?.waiting ?? 0;
  }

  /** The counts since the process started. */
  calls(): readonly CallCount[] {
    return [...this.#calls.values()];
  }

  /** @internal Counts one call. */
  count(method: string, result: CallResult): void {
    const key = `${method} ${result}`;
    this.#calls.set(key, { count: (this.#calls.get(key)?.count ?? 0) + 1, method, result });
  }

  /** @internal Tells the door how a call ended. */
  leave(leaving: Leaving): void {
    this.#rest.leave(leaving);
  }

  /**
   * @internal
   * Lets a call through when the server neither rests nor is at its limit. It gives `true` to the one call that tries
   * after a rest; its end has to be told to `leave` in every case.
   */
  async pass(caller: Caller, lane: Lane, methods: readonly string[]): Promise<boolean> {
    for (;;) {
      const isTry = await this.#rest.enter(caller);
      if (!this.#limit || (await this.#limit.queue({ caller, isTry, lane, methods }))) return isTry;
    }
  }

  /** Sets where the door writes that the server is out of credit. */
  setLog(log: (message: string) => void): void {
    this.#rest.setLog(log);
  }
}

/** How a door behaves. */
export interface DoorOptions {
  /** The server is a public one with known limits. */
  readonly limited?: boolean;
  /** Gives the random part of each wait. */
  readonly random?: Random;
}

/** One call, or one batch of calls, as a Kit transport gets it, with what the door has to know about it. */
export interface DoorRequest {
  /** When the caller gives up, in the time of `performance.now()`. A wait that would outlast it is not begun. */
  readonly deadline?: number;
  readonly lane?: Lane;
  readonly payload: unknown;
  readonly signal?: AbortSignal;
}

/** A Kit transport whose calls all go through a door. */
export type DoorTransport = <TResponse>(request: DoorRequest) => Promise<RpcResponse<TResponse>>;

/** What `createDoorTransport` puts together. */
export interface DoorTransportParts {
  readonly attempt: Attempt;
  readonly door: Door;
  /** The transport is one of the app: it may follow a redirect, so an error can come from a server that never had the send. */
  readonly isForeign?: boolean;
  /** The door only counts, and every call has its own retries. */
  readonly off?: boolean;
}

/** How one request ended. */
interface Ended {
  readonly body?: unknown;
  readonly error?: unknown;
  readonly result: CallResult;
  readonly retryAfterMs: number | undefined;
  readonly status: number | undefined;
}

interface Outgoing {
  readonly caller: Caller;
  /** Undefined when the door is switched off. */
  readonly isTry: boolean | undefined;
  readonly methods: readonly string[];
}

interface RefusedCall {
  readonly caller: Caller;
  readonly last: Ended | undefined;
  readonly methods: readonly string[];
}

/** Passes every call through a door. */
export function createDoorTransport(parts: DoorTransportParts): DoorTransport {
  const transport = async <TResponse>(request: DoorRequest): Promise<RpcResponse<TResponse>> => {
    const { caller, release } = callerOf(request);
    try {
      const ended = await (parts.off === true ? callOutside(parts, request, caller) : call(parts, request, caller));
      if (ended.error !== undefined) throw ended.error as Error;
      return ended.body as RpcResponse<TResponse>;
    } finally {
      release();
    }
  };
  ownTransports.add(transport);
  return transport;
}

/** The door for an address. */
export function doorOf(url: string): Door {
  const known = doors.get(url);
  if (known) return known;

  const door = new Door({ limited: hasLimits(url) });
  doors.set(url, door);
  return door;
}

/**
 * The same transport with every call ended at the deadline, in the time of `performance.now()`. The nearest one wins. A
 * transport of an app may not look at the deadline, so the wait for it ends here too, a moment later.
 */
export function withDeadline(transport: DoorTransport, deadline: number): DoorTransport {
  return async (request) => {
    const nearest = Math.min(deadline, request.deadline ?? Infinity);
    return endAt(nearest + DEADLINE_GRACE_MS, transport({ ...request, deadline: nearest }));
  };
}

/**
 * The status of an answer that is nothing but a refusal. With a result or another code in it the server may have taken
 * the call, and then only that answer tells what became of a payment: a repeat would hide it behind a later one.
 */
function bareStatus({ error, status }: Ended): number | undefined {
  const isBare = error instanceof RpcError && (error.code === undefined || REFUSED_CODES.includes(error.code));
  return isBare ? status : undefined;
}

/** Sends a call and repeats it while that is safe and there is time. */
async function call(parts: DoorTransportParts, request: DoorRequest, caller: Caller): Promise<Ended> {
  const methods = methodsOf(request.payload);
  let last: Ended | undefined;
  let lostBefore = false;

  for (;;) {
    let isTry: boolean;
    try {
      isTry = await parts.door.pass(caller, laneOf(request), methods);
    } catch (refusal) {
      return refused(refusal, { caller, last, methods });
    }

    if (isAborted(caller)) {
      parts.door.leave({ isTry, result: 'cancelled', retryAfterMs: 0 });
      return refused(caller.signal?.reason, { caller, last, methods });
    }

    last = await send(parts, request, { caller, isTry, methods });
    if (bareStatus(last) === HTTP_PAYMENT_REQUIRED) return { ...last, error: new RpcRefusedError('credit') };
    if (again(methods, last.result, bareStatus(last))) continue;

    if (lostBefore || isAborted(caller) || !lostReadAgain(methods, last.result, last.error)) return last;
    if (!(await pause(withRandomPart(LOST_READ_PAUSE_MS, parts.door.random), caller))) return last;
    lostBefore = true;
  }
}

/** Gives a request a signal that also fires at its deadline, and the means to end the timer behind it. */
function callerOf({ deadline, signal }: DoorRequest): { readonly caller: Caller; readonly release: () => void } {
  const leftMs = CALL_WAIT_BUDGET_MS;
  if (deadline === undefined) return { caller: { leftMs, signal }, release: () => undefined };

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(deadlinePassed());
  }, msUntil(deadline));
  const both = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  return {
    caller: { deadline, leftMs, signal: both },
    release: () => {
      clearTimeout(timer);
    },
  };
}

/** Every call on its own, as before the shared door: a 429 is repeated below the counting, a send only after a bare one. */
async function callOutside(parts: DoorTransportParts, request: DoorRequest, caller: Caller): Promise<Ended> {
  const methods = methodsOf(request.payload);
  let budgetMs = RETRY_BUDGET_MS;

  for (let attempt = 1; ; attempt += 1) {
    if (isAborted(caller)) return refused(caller.signal?.reason, { caller, last: undefined, methods });

    const ended = await send(parts, request, { caller, isTry: undefined, methods });
    const remainingMs = caller.deadline === undefined ? undefined : caller.deadline - performance.now();
    if (!again(methods, ended.result, bareStatus(ended))) return ended;
    const delayMs = retryDelayMs({ ...ended, attempt, budgetMs, remainingMs });
    if (delayMs === undefined) return ended;

    if (!(await pause(withRandomPart(delayMs, parts.door.random), caller))) return ended;
    budgetMs -= delayMs;
  }
}

function callResult(method: string, ended: Omit<Ended, 'result'>, caller: Caller): CallResult {
  const { error, status } = ended;
  const code = error instanceof RpcError ? error.code : undefined;

  // The status comes first: the body of a refusal may be readable JSON with a code of its own. Some services say in
  // words only that the credit is used up.
  if (status === HTTP_PAYMENT_REQUIRED) return 'credit';
  if (code !== undefined && (error as RpcError).message.toLowerCase().includes(NO_CREDIT_TEXT)) return 'credit';
  if (error === undefined) return 'ok';
  if (status === HTTP_TOO_MANY_REQUESTS) return 'busy';
  if (code !== undefined) return rpcResult(method, code);
  return isAborted(caller) && !isTimeout(caller.signal?.reason) ? 'cancelled' : 'lost';
}

function deadlinePassed(): DOMException {
  return new DOMException('the deadline of the call has passed', 'TimeoutError');
}

/** Waits for the answer until the deadline. A later answer is dropped. */
async function endAt<T>(deadline: number, answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(deadlinePassed());
    }, msUntil(deadline));
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

function isAborted({ signal }: Caller): boolean {
  return signal?.aborted === true;
}

function isTimeout(reason: unknown): boolean {
  return reason instanceof DOMException && reason.name === 'TimeoutError';
}

function methodsOf(payload: unknown): readonly string[] {
  return (Array.isArray(payload) ? payload : [payload]).map((item: unknown) =>
    typeof item === 'object' && item !== null && 'method' in item && typeof item.method === 'string' ? item.method : '',
  );
}

/** For a timer. No deadline can also be given as Infinity. */
function msUntil(deadline: number): number {
  return Math.min(Math.max(deadline - performance.now(), 0), MAX_TIMER_MS);
}

async function outcomeOf(answer: Promise<Answer>): Promise<Omit<Ended, 'result'> & Pick<Answer, 'refusals'>> {
  try {
    const { body, refusals, retryAfterMs, status } = await answer;
    return { body, ...(refusals && { refusals }), retryAfterMs, status };
  } catch (error) {
    const known = error instanceof RpcError ? error : undefined;
    return { error: error ?? new Error('unknown'), retryAfterMs: known?.retryAfterMs, status: known?.status };
  }
}

/** What a caller gets whose call was not let through. */
function refused(refusal: unknown, about: RefusedCall): Ended {
  const { caller, last, methods } = about;
  const none = { result: 'busy', retryAfterMs: undefined, status: undefined } as const;

  if (onlyReads(methods) && isAborted(caller)) return { ...none, error: refusal }; // cancelled, not a busy server
  if (last) return last;
  // Never sent, and the caller has to know that.
  if (isAborted(caller)) return { ...none, error: new RpcRefusedError('cancelled', caller.signal?.reason) };
  return { ...none, error: refusal };
}

function rpcResult(method: string, code: number): CallResult {
  switch (code) {
    case HTTP_TOO_MANY_REQUESTS:
    case RPC_CODE_BUSY:
      return 'busy';
    case RPC_CODE_BEHIND:
      return method === 'getHealth' ? 'answered' : 'busy'; // for getHealth that was the question
    case RPC_CODE_INTERNAL:
      return 'lost';
    default:
      return 'answered';
  }
}

/** Lets one request go out, counts it and tells the door how it ended. */
async function send(parts: DoorTransportParts, request: DoorRequest, out: Outgoing): Promise<Ended> {
  const { caller, isTry, methods } = out;
  const ended = await outcomeOf(parts.attempt({ payload: request.payload, signal: caller.signal }));
  const results = methods.map((method, index) => {
    const error = ended.error ?? ended.refusals?.[index];
    const result = callResult(method, { ...ended, error }, caller);
    parts.door.count(method, result);
    return result;
  });

  const result = worst(results);
  if (isTry !== undefined) {
    // When the caller's time was up, this says nothing about the server.
    const told = result === 'lost' && isAborted(caller) ? 'cancelled' : result;
    parts.door.leave({ isTry, result: told, retryAfterMs: ended.retryAfterMs ?? 0 });
  }
  if (parts.isForeign !== true || ended.error === undefined || onlyReads(methods)) return { ...ended, result };
  const { error: cause, status } = ended;
  const timedOut = cause instanceof RpcLostError && cause.timedOut;
  return { ...ended, error: new RpcLostError(messageOf(cause), { cause, status, timedOut }), result };
}

/** The result of a whole request: one refused call in a batch means that the server is refusing. */
function worst(results: readonly CallResult[]): CallResult {
  return WORST_FIRST.find((result) => results.includes(result)) ?? 'ok';
}
