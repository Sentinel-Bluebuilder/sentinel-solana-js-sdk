import { vi } from 'vitest';

import { createDoorTransport, Door } from '../../src/door/door.js';
import type { Answer, DoorOptions, DoorRequest, DoorTransport } from '../../src/door/door.js';
import { RpcError, RpcLostError } from '../../src/door/rpc-error.js';

export const READ = 'getSlot';
export const SEND = 'sendTransaction';

/** One answer of the pretended server. */
export interface ChainAnswer {
  readonly error?: Error;
  readonly retryAfterMs?: number;
  readonly takesMs?: number;
}

export interface FakeChain {
  readonly arrivals: { readonly atMs: number; readonly method: string }[];
  readonly door: Door;
  readonly transport: DoorTransport;
}

export const GOOD: ChainAnswer = {};

export const cut = new RpcLostError('connection cut');

/** An answer with a JSON-RPC error inside HTTP 200. */
export function inside(code: number, message = 'no'): ChainAnswer {
  return { error: new RpcError(message, { code, status: 200 }) };
}

export function busy(retryAfterMs = 0, takesMs = 0): ChainAnswer {
  return { error: new RpcError('HTTP 429', { retryAfterMs, status: 429 }), takesMs };
}

/** A door in front of a pretended server, under the fake clock. The random part of the waits is 0. */
export function fakeChain(
  answer: (request: number, atMs: number) => ChainAnswer,
  { off = false, ...options }: DoorOptions & { readonly off?: boolean } = {},
): FakeChain {
  const start = performance.now();
  const arrivals: { readonly atMs: number; readonly method: string }[] = [];
  const door = new Door({ random: () => 0, ...options });

  const attempt = async ({
    payload,
    signal,
  }: {
    payload: unknown;
    signal?: AbortSignal | undefined;
  }): Promise<Answer> => {
    const atMs = Math.round(performance.now() - start);
    arrivals.push({ atMs, method: (payload as { method: string }).method });
    const { error, takesMs = 0 } = answer(arrivals.length, atMs);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, takesMs);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      });
    });
    if (error) throw error;
    return { body: { result: 42 }, status: 200 };
  };

  return { arrivals, door, transport: createDoorTransport({ attempt, door, off }) };
}

export function call(chain: FakeChain, method: string, options: Omit<DoorRequest, 'payload'> = {}): Promise<unknown> {
  return chain.transport({ ...options, payload: { id: '1', jsonrpc: '2.0', method, params: [] } });
}

/** The error of a call that must fail. */
export async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('the call did not fail');
}

/** Lets the fake clock run until the promise ends, and gives what it gave. */
export async function run<T>(promise: Promise<T>): Promise<T> {
  let ended = false;
  const end = (): void => {
    ended = true;
  };
  promise.then(end, end);
  for (let step = 0; step < 100_000; step += 1) {
    await vi.advanceTimersByTimeAsync(0);
    // `ended` changes in a callback, which the type checker does not see.
    if (ended as boolean) return promise;
    await vi.advanceTimersToNextTimerAsync();
  }
  throw new Error('the promise does not end');
}

export const times = (chain: FakeChain): readonly number[] => chain.arrivals.map(({ atMs }) => atMs);

/** The clock does not begin at 0: at 0 a time and the time since then are the same, and a mistake would not show. */
export function useFakeClock(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.advanceTimersByTime(5_000_000);
}
