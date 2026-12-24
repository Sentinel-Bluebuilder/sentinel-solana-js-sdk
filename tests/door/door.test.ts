import type { Base64EncodedWireTransaction } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import type { CallResult, Door } from '../../src/door/door.js';
import { RpcError, RpcLostError, RpcRefusedError } from '../../src/door/rpc-error.js';
import { isRefused } from '../../src/tx/rpc-failure.js';
import { newClient } from '../../src/door/rpc.js';
import { good, reply, rpcError, rpcServer } from './rpc-server.js';
import type { Handler } from './rpc-server.js';

const LONG = 20_000; // the door rests 1, 2 and 4 s before it gives up

const counts = (door: Door, method = 'getSlot'): Partial<Record<CallResult, number>> =>
  Object.fromEntries(
    door.calls().map((entry) => {
      expect(entry.method).toBe(method);
      return [entry.result, entry.count];
    }),
  );

describe.concurrent('T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire)', () => {
  const twiceRefused: Handler = (request, response, body) => {
    (request <= 2 ? reply(429, '') : reply(200, good))(request, response, body);
  };
  const cases: {
    readonly handler: Handler;
    readonly name: string;
    readonly want: Partial<Record<CallResult, number>>;
  }[] = [
    { handler: reply(200, good), name: 'answered', want: { ok: 1 } },
    { handler: reply(200, rpcError(-32602)), name: 'a clear no', want: { answered: 1 } },
    { handler: reply(200, rpcError(-32429)), name: 'busy inside a 200 (T4/rate-limit-inside-200)', want: { busy: 4 } },
    { handler: reply(200, rpcError(-32005)), name: 'server behind (T4/server-behind)', want: { busy: 4 } },
    { handler: reply(200, rpcError(-32603)), name: 'internal error', want: { lost: 2 } },
    { handler: reply(200, '<html>hello</html>'), name: 'web page', want: { lost: 2 } },
    { handler: reply(502, '<html>bad gateway</html>'), name: 'bad gateway', want: { lost: 2 } },
    { handler: reply(402, 'pay'), name: 'out of credit (T4/http-402-credit)', want: { credit: 1 } },
    { handler: reply(429, ''), name: 'refused to the end', want: { busy: 4 } },
    { handler: reply(429, rpcError(-1)), name: 'refused with a JSON body', want: { busy: 4 } },
    { handler: twiceRefused, name: 'refused twice, then answered', want: { busy: 2, ok: 1 } },
    { handler: (_, response) => response.destroy(), name: 'connection cut', want: { lost: 2 } },
  ];

  it.for(cases)('$name', { timeout: LONG }, async ({ handler, want }, { expect: check, onTestFinished }) => {
    const server = await rpcServer(handler, onTestFinished);
    const { door, rpc } = newClient(server.config);
    await rpc
      .getSlot()
      .send()
      .catch(() => undefined);

    check(counts(door)).toEqual(want);
    const total = door.calls().reduce((sum, { count }) => sum + count, 0);
    check(total).toBe(server.arrivals.length); // every request that arrives is counted
  });
});

describe('T1/go/cli/door/TestDoor_CountsEachCallOfABatch', () => {
  const batch = [
    { id: 1, jsonrpc: '2.0', method: 'getSlot' },
    { id: 2, jsonrpc: '2.0', method: 'getSlot' },
    { id: 3, jsonrpc: '2.0', method: 'getBlock' },
  ];
  const answers = (code: number, wrap: (id: number) => unknown = (id) => id): string =>
    JSON.stringify(
      batch
        .map(({ id, method }) =>
          method === 'getSlot' ? { id: wrap(id), result: 1 } : { error: { code, message: 'no' }, id: wrap(id) },
        )
        .reverse(), // a server may answer in any order
    );

  it.each([
    ['the same ids', (id: number) => id],
    ['ids that became text', String],
  ])('with %s', async (_, wrap) => {
    const server = await rpcServer(reply(200, answers(-32602, wrap)));
    const { door, transport } = newClient(server.config);
    await expect(transport({ payload: batch })).resolves.toHaveLength(3);
    expect(door.calls()).toEqual([
      { count: 2, method: 'getSlot', result: 'ok' },
      { count: 1, method: 'getBlock', result: 'answered' },
    ]);
  });

  it('T4/batch-refused-whole: one busy call sends the whole batch again', async () => {
    const server = await rpcServer((request, response, body) => {
      reply(200, request === 1 ? answers(-32429) : answers(-32602))(request, response, body);
    });
    await newClient(server.config).transport({ payload: batch });
    expect(server.arrivals.map(({ body }) => body)).toEqual([batch, batch]);
  });

  it.each(['[]', good])('takes %s for a lost answer', async (body) => {
    const server = await rpcServer(reply(200, body));
    await expect(newClient(server.config).transport({ payload: batch })).rejects.toBeInstanceOf(RpcLostError);
  });
});

describe('T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted', () => {
  it.each([true, false])('with a signal that has already fired; door: %s', async (useDoor) => {
    const server = await rpcServer(reply(200, good));
    const { door, rpc } = newClient({ ...server.config, useDoor });
    const abortSignal = AbortSignal.abort();
    await expect(rpc.getSlot().send({ abortSignal })).rejects.toBe(abortSignal.reason);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.arrivals).toEqual([]);
    expect(door.calls()).toEqual([]);
  });
});

describe('T1/go/cli/door/TestDoor_OnePerAddress', () => {
  it('counts two clients of one address together, and another address apart', async () => {
    const first = await rpcServer(reply(200, good));
    const second = await rpcServer(reply(200, good));
    for (let client = 0; client < 2; client += 1) await newClient(first.config).rpc.getSlot().send();

    expect(counts(newClient(first.config).door)).toEqual({ ok: 2 });
    expect(newClient(second.config).door.calls()).toEqual([]);
  });
});

describe('T1/go/cli/door/TestDoor_ARepeatedSendIsTheSameSignedBytes (T4/http-429-before-send, T4/retry-after)', () => {
  it('sends the same bytes a third time', { timeout: LONG }, async () => {
    const server = await rpcServer((request, response, body) => {
      (request <= 2 ? reply(429, '') : reply(200, good))(request, response, body);
    });
    const bytes = Buffer.from('signed bytes').toString('base64') as Base64EncodedWireTransaction;
    await newClient(server.config).rpc.sendTransaction(bytes, { encoding: 'base64', skipPreflight: true }).send();

    const params = server.arrivals.map(({ body }) => (body as { params: unknown[] }).params);
    expect(params).toHaveLength(3);
    for (const one of params) expect(one).toEqual([bytes, expect.objectContaining({ skipPreflight: true })]);
  });
});

describe('T4/null-answer', () => {
  it('passes null on when the server says null', async () => {
    const server = await rpcServer(reply(200, '{"jsonrpc":"2.0","id":"1","result":null}'));
    const answer = await newClient(server.config).transport({ payload: { id: '1', method: 'getBlock' } });
    expect(answer).toMatchObject({ result: null });
  });

  it.each(['null', '{}', '{"jsonrpc":"2.0","id":"1"}', '{"error":null}', '[]', ''])(
    'takes %j for lost',
    async (body) => {
      const server = await rpcServer(reply(200, body));
      const ended = newClient(server.config).transport({ payload: { id: '1', method: 'sendTransaction' } });
      await expect(ended).rejects.toMatchObject({ name: 'RpcLostError', neverConnected: false, status: 200 });
      expect(server.arrivals).toHaveLength(1);
    },
  );
});

describe('T4/silent-server', () => {
  const silent: Handler = () => undefined;
  const half: Handler = (_, response) => {
    response.writeHead(200, { 'content-length': '100' });
    response.write('{');
  };

  it.each([
    ['says nothing', silent],
    ['stops in the middle of its answer', half],
  ])('ends a send at the time limit when the server %s', async (_, handler) => {
    const server = await rpcServer(handler);
    const { transport } = newClient({ ...server.config, timeoutMs: 100 });
    const start = performance.now();
    await expect(transport({ payload: { method: 'sendTransaction' } })).rejects.toMatchObject({
      name: 'RpcLostError',
      neverConnected: false,
      timedOut: true,
    });
    expect(performance.now() - start).toBeLessThan(1000);
    expect(server.arrivals).toHaveLength(1);
  });

  it('ends at the deadline of the caller, and T4/nothing-left-open: closes the connection', async () => {
    const server = await rpcServer(silent);
    const { transport } = newClient(server.config);
    const start = performance.now();
    const deadline = start + 100;
    const ended = transport({ deadline, payload: { method: 'sendTransaction' } });
    await expect(ended).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(performance.now() - start).toBeLessThan(1000);
    await expect.poll(() => server.arrivals[0]?.ended()).toBe(true);
  });

  it('ends when the caller stops, and closes the connection', async () => {
    const server = await rpcServer(silent);
    const { door, rpc } = newClient(server.config);
    const controller = new AbortController();
    const ended = rpc.getSlot().send({ abortSignal: controller.signal });
    ended.catch(() => undefined);
    await expect.poll(() => server.arrivals.length).toBe(1);
    const start = performance.now();
    controller.abort();
    await expect(ended).rejects.toBe(controller.signal.reason);
    expect(performance.now() - start).toBeLessThan(1000); // at once, not at the time limit
    await expect.poll(() => server.arrivals[0]?.ended()).toBe(true);
    expect(counts(door)).toEqual({ cancelled: 1 });
  });
});

describe('the parts of an error', () => {
  it.each([
    ['an error inside 200', 200, rpcError(-32002, 'simulation failed'), { code: -32002, status: 200 }],
    ['a refusal with a body', 400, rpcError(-32600), { code: -32600, status: 400 }],
    ['a refusal without one', 503, 'down', { code: undefined, status: 503 }],
  ])('%s', async (_, status, body, want) => {
    const server = await rpcServer(reply(status, body));
    const ended = newClient(server.config).transport({ payload: { method: 'sendTransaction' } });
    const error = await ended.catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject(want);
  });

  it.each(['cancelled', 'credit', 'queue', 'resting'] as const)(
    'a refusal of the door proves that nothing was sent: %s (T4/door-refusal-looks-unsent)',
    (reason) => {
      expect(isRefused(new RpcRefusedError(reason))).toBe(true);
      expect(isRefused(new Error('sending', { cause: new RpcRefusedError(reason) }))).toBe(true);
    },
  );

  it('a refusal of the door has its own name', () => {
    expect(new RpcRefusedError('queue').name).toBe('RpcRefusedError');
  });

  it('has a cause only when there is one', () => {
    const cause = new Error('socket hang up');
    expect('cause' in new RpcError('busy', {})).toBe(false);
    expect('cause' in new RpcLostError('no answer')).toBe(false);
    expect(new RpcError('busy', { cause }).cause).toBe(cause);
    expect(new RpcLostError('no answer', { cause }).cause).toBe(cause);
  });
});
