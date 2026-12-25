import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  hasLimits,
  LIMIT_BY_METHOD,
  LIMIT_MONEY_ONLY,
  LIMIT_PERIOD_MS,
  LIMIT_TOTAL,
  QUEUE_STEP_MS,
} from '../../src/door/door-limit.js';
import { doorOf, withDeadline } from '../../src/door/door.js';
import { withLane } from '../../src/lane/lane.js';
import type { Lane } from '../../src/lane/lane.js';
import { busy, call, fakeChain, failure, GOOD, READ, run, SEND, times, useFakeClock } from './fake-chain.js';
import type { ChainAnswer, FakeChain } from './fake-chain.js';

const SECOND = 1000;
const PUBLIC_LIMIT = 40;

/**
 * Counts as the public server does: this period, plus the last one times the part of this period that is left; refused
 * calls count. `phaseMs` is how far its period is when the test begins.
 */
function publicServer(phaseMs: number): (request: number, atMs: number) => ChainAnswer {
  const counts = new Map<number, number>();
  return (_, atMs) => {
    const at = atMs + phaseMs;
    const period = Math.floor(at / LIMIT_PERIOD_MS);
    const now = (counts.get(period) ?? 0) + 1;
    counts.set(period, now);
    const share = 1 - (at % LIMIT_PERIOD_MS) / LIMIT_PERIOD_MS;
    return now + (counts.get(period - 1) ?? 0) * share > PUBLIC_LIMIT ? busy() : GOOD;
  };
}

const limited = (answer: (request: number, atMs: number) => ChainAnswer = () => GOOD): FakeChain =>
  fakeChain(answer, { limited: true });

const many = (count: number, make: () => Promise<unknown>): Promise<unknown>[] => Array.from({ length: count }, make);

beforeEach(useFakeClock);
afterEach(() => {
  vi.useRealTimers();
});

describe('T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window)', () => {
  it.each(Array.from({ length: 20 }, (_, index) => (index * LIMIT_PERIOD_MS) / 20))('phase %d ms', async (phaseMs) => {
    const chain = limited(publicServer(phaseMs));
    const start = performance.now();
    await run(Promise.all(many(80, () => call(chain, READ))));
    expect(chain.arrivals).toHaveLength(80);
    expect(chain.door.calls()).toEqual([{ count: 80, method: READ, result: 'ok' }]);
    expect(performance.now() - start).toBeLessThan(40 * SECOND);
  });

  it('counts the calls in full that a period of the server may have begun with', async () => {
    const chain = limited(publicServer(0));
    const some = (): Promise<unknown>[] => many(18, () => call(chain, READ, { lane: 'money' }));
    const ended = some();
    await vi.advanceTimersByTimeAsync(LIMIT_PERIOD_MS);
    ended.push(...some());
    await vi.advanceTimersByTimeAsync(LIMIT_PERIOD_MS / 2);
    ended.push(...some());
    await run(Promise.all(ended));
    expect(chain.door.calls()).toEqual([{ count: 54, method: READ, result: 'ok' }]);
  });
});

describe('T1/go/cli/door_limit_internal/TestDoor_TheSameBurstIsRefusedWithoutLimits', () => {
  it('is refused, so the test above can fail', async () => {
    const chain = fakeChain(publicServer(0));
    await run(Promise.allSettled(many(80, () => call(chain, READ))));
    expect(chain.door.calls().find(({ result }) => result === 'busy')?.count).toBeGreaterThan(0);
  });
});

describe('T1/go/cli/door_limit_internal/TestDoor_PaymentsGoFirst (T4/door-money-first)', () => {
  it('keeps places for payments and lets them pass waiting calls', async () => {
    const chain = limited();
    const ended = many(100, () => call(chain, 'getBlock', { lane: 'background' }));
    await vi.advanceTimersByTimeAsync(5 * SECOND);
    const first = LIMIT_TOTAL - LIMIT_MONEY_ONLY;
    expect(chain.arrivals).toHaveLength(first);
    expect(chain.door.waiting).toBe(100 - first);

    ended.push(call(chain, READ));
    ended.push(...many(LIMIT_MONEY_ONLY + 1, () => call(chain, SEND, { lane: 'money' })));
    await vi.advanceTimersByTimeAsync(QUEUE_STEP_MS);
    expect(chain.arrivals).toHaveLength(LIMIT_TOTAL); // the kept places are for the payments, at once

    await run(Promise.all(ended));
    expect(chain.arrivals.slice(first, first + 7).map(({ method }) => method)).toEqual([
      ...Array<string>(5).fill(SEND),
      READ,
      'getBlock',
    ]);
  });
});

describe('T1/go/cli/door_limit_internal/TestDoor_AMethodAtItsLimitHoldsNobodyElse', () => {
  it('lets other methods pass twenty scans', async () => {
    const chain = limited();
    const start = performance.now();
    const scans = many(20, () => call(chain, 'getProgramAccounts'));
    await vi.advanceTimersByTimeAsync(SECOND);
    expect(chain.arrivals).toHaveLength(LIMIT_BY_METHOD.get('getProgramAccounts') ?? 0);

    const read = call(chain, READ);
    await vi.advanceTimersByTimeAsync(0);
    await read;
    expect(performance.now() - start).toBe(SECOND);
    await run(Promise.all(scans));
  });

  it('holds a batch when the limit of one of its methods is reached', async () => {
    const chain = limited();
    const scans = many(9, () => call(chain, 'getProgramAccounts'));
    const payload = [{ method: 'getTransaction' }, { method: 'getProgramAccounts' }];
    const batch = chain.transport({ payload });
    await vi.advanceTimersByTimeAsync(SECOND);
    expect(chain.arrivals).toHaveLength(9);
    await run(Promise.all([...scans, batch]));
    expect(chain.arrivals).toHaveLength(10);
  });
});

describe('calls of one lane', () => {
  it('go in the order in which they came, also when a new one asks first', async () => {
    const chain = limited();
    const ended = many(LIMIT_TOTAL, () => call(chain, READ, { lane: 'money' }));
    ended.push(call(chain, 'getBlock'));
    // From 11,389 ms on there is a place, and the one that waits looks again at 11,400 ms.
    await vi.advanceTimersByTimeAsync(11_395);
    expect(chain.arrivals).toHaveLength(LIMIT_TOTAL);
    ended.push(call(chain, READ));
    await run(Promise.all(ended));
    expect(chain.arrivals.slice(LIMIT_TOTAL).map(({ method }) => method)).toEqual(['getBlock', READ]);
  });
});

describe('T4/method-limits', () => {
  // What both public servers name in `x-ratelimit-method-limit`: 10 calls in 10 s.
  it.each(['getSignatureStatuses', 'getSignaturesForAddress', 'getTransaction'])(
    'holds the tenth %s',
    async (method) => {
      const chain = limited();
      const calls = many(10, () => call(chain, method));
      await vi.advanceTimersByTimeAsync(SECOND);
      expect(chain.arrivals).toHaveLength(9);
      await run(Promise.all(calls));
    },
  );

  it.each([
    ['getTokenAccountsByOwner', 9],
    ['getRecentPrioritizationFees', 18],
    [SEND, 18],
  ])('holds %s after %i calls', async (method, allowed) => {
    const chain = limited();
    const calls = many(allowed + 1, () => call(chain, method));
    await vi.advanceTimersByTimeAsync(SECOND);
    expect(chain.arrivals).toHaveLength(allowed);
    await run(Promise.all(calls));
  });
});

describe('T1/go/cli/door_limit_internal/TestDoor_QueueEndsWithTheCallersTime', () => {
  it('tells a payment that it never went out', async () => {
    const chain = limited();
    const start = performance.now();
    await run(Promise.all(many(LIMIT_TOTAL, () => call(chain, READ, { lane: 'money' }))));

    const error = await run(failure(call(chain, SEND, { deadline: start + 2 * SECOND, lane: 'money' })));
    expect(error).toMatchObject({ code: 429, reason: 'queue' });
    expect(performance.now() - start).toBeLessThanOrEqual(2 * SECOND);
    expect(chain.arrivals).toHaveLength(LIMIT_TOTAL);
    expect(chain.door.waiting).toBe(0);
  });

  it('gives up after a minute without a deadline', async () => {
    const chain = limited();
    const flood = many(250, () => call(chain, READ).catch(() => undefined));
    const start = performance.now();
    const error = await run(failure(call(chain, READ, { lane: 'background' })));
    expect(error).toMatchObject({ reason: 'queue' });
    expect(performance.now() - start).toBe(60 * SECOND);
    await run(Promise.all(flood));
  });

  it.each([
    [READ, { name: 'AbortError' }],
    [SEND, { code: 429, reason: 'cancelled' }],
  ])('ends a waiting %s when its caller stops', async (method, want) => {
    const chain = limited();
    await run(Promise.all(many(LIMIT_TOTAL, () => call(chain, READ, { lane: 'money' }))));
    const controller = new AbortController();
    const ended = failure(call(chain, method, { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(50);
    controller.abort();
    expect(await ended).toMatchObject(want);
    expect(chain.door.waiting).toBe(0);
  });
});

describe('T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited', () => {
  it.each([
    ['https://api.devnet.solana.com', true],
    ['https://api.mainnet-beta.solana.com/', true],
    ['https://api.devnet.solana.com.example.org', false],
    ['https://rpc.example.org/?api-key=devnet', false],
    ['http://127.0.0.1:8899', false],
    ['https://api.devnet.solana.com:443/some/path', true],
  ])('%s: %s', (url, want) => {
    expect(hasLimits(url)).toBe(want);
    expect(doorOf(url).isLimited).toBe(want);
  });

  it('never delays a private server', async () => {
    const chain = fakeChain(() => GOOD);
    const start = performance.now();
    for (let i = 0; i < 200; i += 1) await run(call(chain, READ));
    expect(performance.now() - start).toBe(0);
  });
});

describe('a server that begins to refuse while calls wait for their turn', () => {
  it('holds them until the rest is over, also when the limits would let them go', async () => {
    const turnMs = 11_400; // when the limits alone would let the next call go
    const chain = limited((request) => {
      if (request === LIMIT_TOTAL) return busy(0, turnMs - 50);
      return GOOD;
    });
    const ended = many(LIMIT_TOTAL - 1, () => call(chain, READ, { lane: 'money' }));
    ended.push(call(chain, SEND, { lane: 'money' }), call(chain, 'getBlock'));
    await run(Promise.all(ended));
    const restEndsMs = turnMs - 50 + SECOND;
    expect(chain.arrivals.slice(LIMIT_TOTAL)).toEqual([
      { atMs: restEndsMs, method: SEND },
      { atMs: restEndsMs, method: 'getBlock' },
    ]);
  });

  it('the limits alone would let it go at that time', async () => {
    const chain = limited();
    await run(Promise.all(many(LIMIT_TOTAL, () => call(chain, READ, { lane: 'money' }))));
    await run(call(chain, 'getBlock'));
    expect(times(chain).at(-1)).toBe(11_400);
  });
});

describe('withLane and withDeadline', () => {
  const lanes = (wrap: (seen: Lane[]) => Promise<unknown>): Promise<Lane[]> => {
    const seen: Lane[] = [];
    return wrap(seen).then(() => seen);
  };
  const recorder =
    (seen: Lane[]) =>
    ({ lane = 'normal' }: { lane?: Lane }): Promise<never> => {
      seen.push(lane);
      return Promise.resolve(undefined as never);
    };

  it('T1/go/tx/lane/TestPaymentsUseTheMoneyLane: a payment of a background job is still a payment', async () => {
    const seen = await lanes((into) => withLane(withLane(recorder(into), 'background'), 'money')({ payload: 0 }));
    expect(seen).toEqual(['money']);
  });

  it('uses the lane normal when nobody says anything', async () => {
    const chain = limited();
    const ended = many(LIMIT_TOTAL, () => call(chain, READ));
    await vi.advanceTimersByTimeAsync(0);
    expect(chain.arrivals).toHaveLength(LIMIT_TOTAL - LIMIT_MONEY_ONLY);
    await run(Promise.all(ended));
  });

  it('keeps the nearest deadline', async () => {
    const deadlines: (number | undefined)[] = [];
    const transport = ({ deadline }: { deadline?: number }): Promise<never> => {
      deadlines.push(deadline);
      return Promise.resolve(undefined as never);
    };
    await withDeadline(withDeadline(transport, 5), 9)({ payload: 0 });
    await withDeadline(withDeadline(transport, 9), 5)({ payload: 0 });
    expect(deadlines).toEqual([5, 5]);
  });

  it('ends at the deadline when the transport does not look at it', async () => {
    const started = performance.now();
    const silent = (): Promise<never> => new Promise(() => undefined);
    const error = await run(failure(withDeadline(silent, started + SECOND)({ payload: 0 })));
    expect(error).toMatchObject({ name: 'TimeoutError' });
    expect(performance.now() - started).toBeGreaterThanOrEqual(SECOND);
    expect(performance.now() - started).toBeLessThan(2 * SECOND);
  });

  it('leaves no timer when the answer comes before the deadline: it would keep a program from ending', async () => {
    const transport = (): Promise<never> => Promise.resolve(undefined as never);
    await withDeadline(transport, performance.now() + SECOND)({ payload: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives the answer of the door first: only that says that the call never went out', async () => {
    const chain = fakeChain((request) => (request === 1 ? busy() : { takesMs: 30 * SECOND }));
    const reading = call(chain, READ);
    await vi.advanceTimersByTimeAsync(2 * SECOND);
    expect(chain.arrivals).toHaveLength(2);
    // The server rests, and the one call that tries has no answer yet: this send waits for it.
    const late = withDeadline(chain.transport, performance.now() + SECOND);
    const error = await run(failure(late({ payload: { method: SEND } })));
    expect(error).toMatchObject({ name: 'RpcRefusedError', reason: 'cancelled' });
    expect(chain.arrivals).toHaveLength(2);
    await run(reading);
  });

  it('takes Infinity for no deadline, and does not end the call at once', async () => {
    const chain = fakeChain(() => ({ takesMs: SECOND }));
    const answer = withDeadline(chain.transport, Infinity)({ payload: { method: READ } });
    await expect(run(answer)).resolves.toEqual({ result: 42 });
  });
});
