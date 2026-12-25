import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDoorTransport, Door } from '../../src/door/door.js';
import { REST_CREDIT_MS, withRandomPart } from '../../src/door/door-rest.js';
import { RpcError, RpcLostError, RpcRefusedError } from '../../src/door/rpc-error.js';
import {
  busy,
  call,
  cut,
  fakeChain,
  failure,
  GOOD,
  inside,
  READ,
  run,
  SEND,
  times,
  useFakeClock,
} from './fake-chain.js';

const SECOND = 1000;
const HOUR = 3_600_000;

const codeOf = (error: unknown): number | undefined => (error instanceof RpcError ? error.code : undefined);

beforeEach(useFakeClock);
afterEach(() => {
  vi.useRealTimers();
});

describe('T1/go/cli/door_internal/TestDoor_CallersRestTogether', () => {
  it('lets one of twenty refused callers ask for all of them', async () => {
    const chain = fakeChain((_, atMs) => {
      if (atMs === 0) return busy(0, 100); // slow enough for all of them to be on their way
      return atMs < 2 * SECOND ? busy() : { takesMs: 100 };
    });
    await run(Promise.all(Array.from({ length: 20 }, () => call(chain, READ))));

    const at = new Map<number, number>();
    for (const time of times(chain)) at.set(time, (at.get(time) ?? 0) + 1);
    expect([...at]).toEqual([
      [0, 20], // all at once, all refused
      [1100, 1], // one asks: still refused
      [3100, 1], // one asks: answered
      [3200, 19], // then the others go
    ]);
  });
});

describe('T1/go/cli/door_internal/TestDoor_GivesUpAfterTheWaitBudget', () => {
  it('asks four times and gives the error of the server', async () => {
    const chain = fakeChain(() => busy());
    const error = await run(failure(call(chain, READ)));
    expect(error).toBeInstanceOf(RpcError);
    expect((error as RpcError).status).toBe(429);
    expect(times(chain)).toEqual([0, 1000, 3000, 7000]);
  });
});

describe('T1/go/cli/door_internal/TestDoor_RetryAfterIsKeptButNotForever', () => {
  it.each([
    [0, SECOND],
    [5 * SECOND, 5 * SECOND],
    [24 * HOUR, 60 * SECOND],
  ])('asked for %d ms, comes back after %d ms', async (asked, want) => {
    const chain = fakeChain((request) => (request > 1 ? GOOD : busy(asked)));
    const untilAnswered = async (): Promise<void> => {
      while (
        await call(chain, READ).then(
          () => false,
          () => true,
        )
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    };
    await run(untilAnswered());
    expect(times(chain)).toEqual([0, want]);
  });
});

describe('T1/go/cli/door_internal/TestDoor_NoWaitThatOutlastsTheCaller', () => {
  it('tells a caller with little time at once, and sends nothing for it', async () => {
    const chain = fakeChain(() => busy());
    const start = performance.now();
    const deadline = start + 500;

    await run(failure(call(chain, READ, { deadline })));
    const error = await run(failure(call(chain, SEND, { deadline })));
    expect(codeOf(error)).toBe(429); // every caller knows it as a refusal
    expect(error).toMatchObject({ reason: 'resting' });
    expect(performance.now() - start).toBe(0);
    expect(chain.arrivals).toHaveLength(1);
  });
});

// The error of a payment decides whether it is signed again, so a refusal that proves nothing must never be hidden or
// repeated.
describe('T1/go/cli/door_internal/TestDoor_WhatIsRepeated', () => {
  it.each([
    { name: 'read, 429', first: busy(), method: READ, requests: 2 },
    { name: 'send, 429', first: busy(), method: SEND, requests: 2 },
    { name: 'read, busy inside a 200', first: inside(-32429), method: READ, requests: 2 },
    { name: 'send, busy inside a 200', first: inside(-32429), method: SEND, requests: 1, code: -32429 },
    { name: 'send, server behind', first: inside(-32005), method: SEND, requests: 1, code: -32005 },
    { name: 'health, server behind', first: inside(-32005), method: 'getHealth', requests: 1, code: -32005 },
    { name: 'health, busy', first: inside(-32429), method: 'getHealth', requests: 2 },
    { name: 'read, internal error', first: inside(-32603), method: READ, requests: 2 },
    { name: 'send, internal error', first: inside(-32603), method: SEND, requests: 1, code: -32603 },
    { name: 'read, a clear no', first: inside(-32602), method: READ, requests: 1, code: -32602 },
    { name: 'unknown method, busy', first: inside(-32429), method: 'moveFunds', requests: 1, code: -32429 },
  ])('$name', async ({ code, first, method, requests }) => {
    const chain = fakeChain((request) => (request === 1 ? first : GOOD));
    const ended = call(chain, method);
    if (code === undefined) await expect(run(ended)).resolves.toEqual({ result: 42 });
    else expect(codeOf(await run(failure(ended)))).toBe(code);
    expect(chain.arrivals).toHaveLength(requests);
  });
});

describe('T1/go/cli/door_internal/TestDoor_LostAnswer', () => {
  it.each([
    [READ, 2],
    [SEND, 1],
  ])('%s goes out %d times', async (method, requests) => {
    const chain = fakeChain(() => ({ error: cut }));
    expect(await run(failure(call(chain, method)))).toBe(cut);
    expect(chain.arrivals).toHaveLength(requests);
  });

  it.each([
    ['after a timeout', { timedOut: true }],
    ['when no connection was made', { neverConnected: true }],
  ])('a read does not go out again %s', async (_, details) => {
    const chain = fakeChain(() => ({ error: new RpcLostError('no answer', details) }));
    expect(await run(failure(call(chain, READ)))).toBeInstanceOf(RpcLostError);
    expect(chain.arrivals).toHaveLength(1);
  });

  it.each([
    ['lost', { error: cut }],
    ['refused inside a 200', inside(-32429)],
  ])('a batch with one send in it goes out once when it is %s', async (_, answer) => {
    const chain = fakeChain(() => answer);
    await run(failure(chain.transport({ payload: [{ method: READ }, { method: SEND }] })));
    expect(chain.arrivals).toHaveLength(1);
  });
});

describe('T1/go/cli/door_internal/TestDoor_LostSendAfterARefusalIsReportedAsLost', () => {
  it('gives the lost answer, because that send may land', async () => {
    const chain = fakeChain((request) => (request === 1 ? busy() : { error: cut }));
    expect(await run(failure(call(chain, SEND)))).toBe(cut);
    expect(chain.arrivals).toHaveLength(2);
  });
});

describe('T4/log-that-throws: the log of the door', () => {
  it('a log that throws does not take the end of the call away, and the door lets the next one try', async () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    const chain = fakeChain((request) => (request === 1 ? { error: new RpcError('pay', { status: 402 }) } : GOOD));
    chain.door.setLog(() => {
      throw new Error('full');
    });
    expect(await run(failure(call(chain, READ)))).toBeInstanceOf(RpcRefusedError);
    await vi.advanceTimersByTimeAsync(2 * REST_CREDIT_MS);
    await expect(run(call(chain, READ))).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('T1/go/cli/door_internal/TestDoor_OutOfCredit', () => {
  it('ends the call at once and rests ten minutes', async () => {
    const chain = fakeChain((_, atMs) =>
      atMs < 900 * SECOND ? { error: new RpcError('pay', { status: 402 }) } : GOOD,
    );
    const log = vi.fn();
    chain.door.setLog(log);

    const start = performance.now();
    const error = await run(failure(call(chain, READ)));
    expect(error).toBeInstanceOf(RpcRefusedError);
    expect((error as RpcRefusedError).reason).toBe('credit');
    expect(performance.now() - start).toBe(0);

    const untilAnswered = async (): Promise<void> => {
      while (
        await call(chain, READ).then(
          () => false,
          () => true,
        )
      ) {
        await new Promise((resolve) => setTimeout(resolve, SECOND));
      }
    };
    await run(untilAnswered());
    expect(times(chain)).toEqual([0, REST_CREDIT_MS, 2 * REST_CREDIT_MS]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('out of credit'));
  });

  it('says so again when the credit is used up a second time', async () => {
    const chain = fakeChain((request) => (request === 2 ? GOOD : { error: new RpcError('pay', { status: 402 }) }));
    const log = vi.fn();
    chain.door.setLog(log);
    await run(failure(call(chain, READ)));
    await vi.advanceTimersByTimeAsync(REST_CREDIT_MS);
    await run(call(chain, READ));
    expect(log).toHaveBeenCalledTimes(1);
    await run(failure(call(chain, READ)));
    expect(log).toHaveBeenCalledTimes(2);
  });
});

describe('T1/go/cli/door_internal/TestDoor_ACancelledTryIsHandedOver', () => {
  it('lets another call take over from the one that gave up', async () => {
    const chain = fakeChain((request) => {
      if (request === 1) return busy();
      return request === 2 ? { takesMs: HOUR } : GOOD;
    });
    const impatient = new AbortController();
    const gaveUp = failure(call(chain, READ, { signal: impatient.signal }));
    await vi.advanceTimersByTimeAsync(1500); // its second request is on the way

    const other = call(chain, READ);
    await vi.advanceTimersByTimeAsync(0);
    expect(chain.arrivals).toHaveLength(2); // the other one waits

    impatient.abort();
    expect(await gaveUp).toBe(impatient.signal.reason);
    await expect(run(other)).resolves.toEqual({ result: 42 });
    expect(chain.arrivals).toHaveLength(3);
  });
});

describe('T1/go/cli/door_internal/TestDoor_ATryWhoseDeadlinePassesIsHandedOver', () => {
  it('gives the try back when the deadline of its caller ends it', async () => {
    const chain = fakeChain((request) => {
      if (request === 1) return busy();
      return request === 2 ? { takesMs: HOUR } : GOOD;
    });
    const gaveUp = failure(call(chain, READ, { deadline: performance.now() + 3 * SECOND }));
    await vi.advanceTimersByTimeAsync(1500);

    const other = call(chain, READ);
    await vi.advanceTimersByTimeAsync(0);
    expect(chain.arrivals).toHaveLength(2);

    expect(await run(gaveUp)).toMatchObject({ name: 'TimeoutError' });
    await run(other);
    expect(times(chain)[2]).toBe(3 * SECOND); // taken over when the deadline passed
  });
});

describe('the rest of a server ends only with the answer to the call that tries', () => {
  it.each(['before it went out', 'on its way', 'by its deadline'])(
    'a try that ended %s: one call tries next, and the others wait',
    async (how) => {
      const chain = fakeChain((request) => (request === 1 ? inside(-32429) : { takesMs: HOUR }));
      await run(failure(call(chain, SEND)));
      await vi.advanceTimersByTimeAsync(SECOND);

      const first = new AbortController();
      if (how === 'before it went out') first.abort();
      const end = how === 'by its deadline' ? { deadline: performance.now() + 10 } : { signal: first.signal };
      const gaveUp = failure(call(chain, READ, end));
      await vi.advanceTimersByTimeAsync(10);
      first.abort();
      await gaveUp;

      const before = chain.arrivals.length;
      const others = new AbortController();
      const ended = Array.from({ length: 3 }, () => failure(call(chain, READ, { signal: others.signal })));
      await vi.advanceTimersByTimeAsync(0);
      expect(chain.arrivals).toHaveLength(before + 1);
      others.abort();
      await Promise.all(ended);
    },
  );

  it('the late answer to an older call ends nothing, and lets no second call try', async () => {
    const answers = [{ takesMs: 1500 }, busy(), { takesMs: SECOND }];
    const chain = fakeChain((request) => answers[request - 1] ?? GOOD);
    const ended = [call(chain, READ), call(chain, READ)];
    await vi.advanceTimersByTimeAsync(1600);
    ended.push(call(chain, READ));
    await run(Promise.all(ended));
    expect(times(chain)).toEqual([0, 0, SECOND, 2 * SECOND]);
  });

  it('a call waits 10 seconds for the try of another one, asleep, and then fails', async () => {
    const chain = fakeChain((request) => (request === 1 ? inside(-32429) : { takesMs: HOUR }));
    await run(failure(call(chain, SEND)));
    await vi.advanceTimersByTimeAsync(SECOND);
    const caller = new AbortController();
    const trying = failure(call(chain, READ, { signal: caller.signal }));
    await vi.advanceTimersByTimeAsync(0);

    const start = performance.now();
    const timers = vi.spyOn(globalThis, 'setTimeout');
    expect(await run(failure(call(chain, READ)))).toMatchObject({ reason: 'resting' });
    expect(performance.now() - start).toBe(10 * SECOND);
    expect(timers).toHaveBeenCalledTimes(1);
    timers.mockRestore();
    expect(chain.arrivals).toHaveLength(2);
    caller.abort();
    await trying;
  });
});

describe('a call with a signal and a deadline', () => {
  it.each([
    ['the signal', 'AbortError', 10],
    ['the deadline', 'TimeoutError', SECOND],
  ])('ends with %s when that comes first', async (which, name, afterMs) => {
    const chain = fakeChain(() => ({ takesMs: HOUR }));
    const start = performance.now();
    const caller = new AbortController();
    const ended = failure(call(chain, SEND, { deadline: start + SECOND, signal: caller.signal }));
    await vi.advanceTimersByTimeAsync(10);
    if (which === 'the signal') caller.abort();
    expect(await run(ended)).toMatchObject({ name });
    expect(performance.now() - start).toBe(afterMs);
  });
});

describe('T1/go/cli/door_internal/TestDoor_CancelledWhileWaiting', () => {
  it('ends a read with the reason of the caller, not as a busy server', async () => {
    const chain = fakeChain(() => busy());
    const controller = new AbortController();
    const ended = failure(call(chain, READ, { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await ended).toBe(controller.signal.reason);
    expect(chain.arrivals).toHaveLength(1);
  });

  it('ends a send with the refusal, which proves that nothing was sent', async () => {
    const chain = fakeChain(() => busy());
    const controller = new AbortController();
    const ended = failure(call(chain, SEND, { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await ended).toMatchObject({ status: 429 });
    expect(chain.arrivals).toHaveLength(1);
  });

  it('proves it also for a send that never went out', async () => {
    const chain = fakeChain(() => busy());
    const first = failure(call(chain, READ));
    await vi.advanceTimersByTimeAsync(0);

    const controller = new AbortController();
    const ended = failure(call(chain, SEND, { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await ended).toMatchObject({ code: 429, reason: 'cancelled' });
    expect(chain.arrivals.map(({ method }) => method)).not.toContain(SEND);
    await run(first);
  });
});

describe('T4/http-402-credit', () => {
  it('knows the words of a server that says it inside a 200', async () => {
    const chain = fakeChain(() => inside(-32000, 'Max usage reached for this month'));
    await run(failure(call(chain, READ)));
    expect(chain.door.calls()).toEqual([{ count: 1, method: READ, result: 'credit' }]);
    expect(await run(failure(call(chain, READ)))).toMatchObject({ reason: 'resting' });
    expect(chain.arrivals).toHaveLength(1);
  });
});

describe('T4/wall-clock-set-back', () => {
  it('waits as long as before when the clock is set back an hour', async () => {
    const chain = fakeChain((request) => (request === 1 ? busy() : GOOD));
    const ended = call(chain, READ);
    await vi.advanceTimersByTimeAsync(500);
    vi.setSystemTime(Date.now() - HOUR);
    await run(ended);
    expect(times(chain)).toEqual([0, 1000]);
  });
});

describe('T1/wait-random-part', () => {
  it('adds 0 to 20 % and never shortens', () => {
    expect(withRandomPart(1000, () => 0)).toBe(1000);
    expect(withRandomPart(1000, () => 0.5)).toBe(1100);
    expect(withRandomPart(1000, () => 1)).toBe(1200);
    for (let i = 0; i < 1000; i += 1) {
      const waitMs = withRandomPart(1000, Math.random);
      expect(waitMs).toBeGreaterThanOrEqual(1000);
      expect(waitMs).toBeLessThanOrEqual(1200);
    }
  });

  it('is part of each rest and of the pause before a lost read', async () => {
    const resting = fakeChain((request) => (request < 3 ? busy() : GOOD), { random: () => 1 });
    await run(call(resting, READ));
    expect(times(resting)).toEqual([0, 1200, 3600]);

    const lost = fakeChain((request) => (request === 1 ? { error: cut } : GOOD), { random: () => 1 });
    await run(call(lost, READ));
    expect(times(lost)).toEqual([0, 600]);
  });
});

describe('a signal that has already fired', () => {
  it.each([READ, SEND])('sends no %s', async (method) => {
    const chain = fakeChain(() => GOOD);
    const signal = AbortSignal.abort();
    const error = await run(failure(call(chain, method, { signal })));
    if (method === READ) expect(error).toBe(signal.reason);
    else expect(error).toMatchObject({ code: 429, reason: 'cancelled' });
    expect(chain.arrivals).toEqual([]);
    expect(chain.door.calls()).toEqual([]);
  });

  it('does not keep the try after a rest for itself', async () => {
    const chain = fakeChain((request) => (request === 1 ? inside(-32429) : GOOD));
    await run(failure(call(chain, SEND)));
    await vi.advanceTimersByTimeAsync(SECOND);
    await run(failure(call(chain, READ, { signal: AbortSignal.abort() })));
    await run(call(chain, READ));
    expect(chain.arrivals).toHaveLength(2);
  });
});

describe('T4/nothing-left-open', () => {
  it.each(['answered', 'refused', 'aborted', 'deadline'])('leaves no timer: %s', async (how) => {
    const chain = fakeChain(() => (how === 'answered' ? GOOD : busy()));
    const controller = new AbortController();
    const deadline = performance.now() + (how === 'deadline' ? 2 * SECOND : HOUR);
    const options = { deadline, signal: controller.signal };
    const ended = call(chain, READ, options).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(10);
    if (how === 'aborted') controller.abort();
    await run(ended);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('every call on its own, without the shared door', () => {
  it('waits no longer than 10 seconds together', async () => {
    const chain = fakeChain(() => busy(4 * SECOND), { off: true });
    expect(await run(failure(call(chain, READ)))).toMatchObject({ status: 429 });
    expect(times(chain)).toEqual([0, 4 * SECOND, 8 * SECOND]);
  });

  it('begins no wait that outlasts the caller', async () => {
    const chain = fakeChain(() => busy(2 * SECOND), { off: true });
    const start = performance.now();
    const error = await run(failure(call(chain, READ, { deadline: start + 3 * SECOND })));
    expect(error).toMatchObject({ status: 429 });
    expect(times(chain)).toEqual([0, 2 * SECOND]);
    expect(performance.now() - start).toBe(2 * SECOND);
  });

  it('its refusals do not hold the calls that use the door', async () => {
    const chain = fakeChain(() => busy(4 * SECOND), { off: true });
    const ended = failure(call(chain, READ));
    await vi.advanceTimersByTimeAsync(10);
    expect(await chain.door.pass({ leftMs: 0 }, 'normal', [READ])).toBe(false);
    await run(ended);
  });

  it('gives the refusal of the server when the caller stops during a wait', async () => {
    const chain = fakeChain(() => busy(SECOND), { off: true });
    const controller = new AbortController();
    const ended = failure(call(chain, SEND, { signal: controller.signal }));
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    expect(await run(ended)).toMatchObject({ status: 429 });
    expect(chain.arrivals).toHaveLength(1);
  });
});

describe('T4/door-counts-equal-wire: how a call that the caller ended is counted', () => {
  it.each([
    ['stops', 'cancelled'],
    ['has no more time', 'lost'],
  ])('the caller %s: %s', async (how, result) => {
    const chain = fakeChain(() => ({ takesMs: HOUR }));
    const controller = new AbortController();
    const options = how === 'stops' ? { signal: controller.signal } : { deadline: performance.now() + SECOND };
    const ended = failure(call(chain, SEND, options));
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    const error = await run(ended);
    if (result === 'lost') expect(error).toMatchObject({ message: 'the deadline of the call has passed' });
    expect(chain.door.calls()).toEqual([{ count: 1, method: SEND, result }]);
  });
});

describe('answers and calls in an odd form', () => {
  it('a server that is behind has answered the question for its health', async () => {
    const chain = fakeChain(() => inside(-32005));
    await run(failure(call(chain, 'getHealth')));
    expect(chain.door.calls()).toEqual([{ count: 1, method: 'getHealth', result: 'answered' }]);
  });

  it('a 429 as the code of an error inside a 200 is a busy server', async () => {
    const chain = fakeChain((request) => (request === 1 ? inside(429) : GOOD));
    await run(call(chain, READ));
    expect(chain.door.calls().map(({ result }) => result)).toEqual(['busy', 'ok']);
  });

  it.each([null, 'getSlot', {}, { method: 5 }])(
    'a call without a name is counted all the same: %j',
    async (payload) => {
      const door = new Door();
      const transport = createDoorTransport({ attempt: () => Promise.resolve({ body: 1 }), door });
      expect(await run(transport({ payload }))).toBe(1);
      expect(door.calls()).toEqual([{ count: 1, method: '', result: 'ok' }]);
      expect(door.waiting).toBe(0);
    },
  );

  it('an attempt that fails without an error is still a failure', async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the point
    const attempt = (): Promise<never> => Promise.reject(undefined);
    const transport = createDoorTransport({ attempt, door: new Door() });
    expect(await run(failure(transport({ payload: { method: SEND } })))).toBeInstanceOf(Error);
  });
});

describe('T4/wait-that-is-no-time', () => {
  it.each([Number.NaN, -5])('a server that wants %d ms is asked again after the usual rest', async (ms) => {
    const chain = fakeChain((request) => (request === 1 ? busy(ms) : GOOD));
    await run(call(chain, READ));
    expect(times(chain)).toEqual([0, SECOND]);
    await run(call(chain, READ));
    expect(chain.arrivals).toHaveLength(3);
  });

  it('without the door it ends too', async () => {
    const chain = fakeChain(() => busy(Number.NaN), { off: true });
    expect(await run(failure(call(chain, READ)))).toMatchObject({ status: 429 });
    expect(chain.arrivals.length).toBeLessThan(10);
  });
});
