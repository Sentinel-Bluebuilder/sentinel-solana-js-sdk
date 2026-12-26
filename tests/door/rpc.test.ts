import { inspect } from 'node:util';
import { createDefaultRpcTransport } from '@solana/kit';
import type { RpcTransport } from '@solana/kit';
import { describe, expect, it, vi } from 'vitest';

import { createAttempt } from '../../src/door/rpc-attempt.js';
import { REFUSED_CODES, RpcError, RpcLostError } from '../../src/door/rpc-error.js';
import { connect, defaultRpcConfig, newClient, redactUrl, validateRpcConfig } from '../../src/door/rpc.js';
import type { RpcConfig } from '../../src/door/rpc.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { good, refusedUrl, reply, rpcError, rpcServer } from './rpc-server.js';

const READ = { id: '1', jsonrpc: '2.0', method: 'getSlot', params: [] };
const SEND = { id: '1', jsonrpc: '2.0', method: 'sendTransaction', params: [] };

const failure = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => {
      throw new Error('the call did not fail');
    },
    (error: unknown) => error,
  );

const QUERY = 'SECRETQUERY';
/** Puts a secret in every place of an address that can hold one. */
const decorate = (base: string): string =>
  `${base.replace('://', '://SECRETUSER:SECRETPASS@')}/SECRETPATH/v1?api-key=${QUERY}&b=SECRET%20TWO`;

const localnet = (url: string): RpcConfig => ({ ...defaultRpcConfig('localnet'), url });

/** Everything that a log could show of an error. */
const allTextOf = (error: unknown): string => {
  const texts = [inspect(error, { depth: null, showHidden: true })];
  for (let at = error; at instanceof Error; at = at.cause) texts.push(at.message, at.stack ?? '', JSON.stringify(at));
  return texts.join('\n');
};

describe('T1/go/cli/rpc/TestDefaultRPCConfig', () => {
  it.each([
    ['devnet', 'https://api.devnet.solana.com', 'wss://api.devnet.solana.com'],
    ['localnet', 'http://127.0.0.1:8899', 'ws://127.0.0.1:8900'],
  ] as const)('%s', (network, url, wsUrl) => {
    const config = defaultRpcConfig(network);
    expect(config).toEqual({ commitment: 'confirmed', timeoutMs: 10_000, url, wsUrl });
    expect(() => {
      validateRpcConfig(config);
    }).not.toThrow();
  });

  it('has no address for mainnet, on purpose (T1/mainnet-needs-address)', () => {
    expect(() => defaultRpcConfig('mainnet')).toThrow(InvalidConfigError);
    expect(() => defaultRpcConfig('mainnet')).toThrow('url required: mainnet has no default address');
    const urls = { url: 'https://rpc.example.org', wsUrl: 'wss://rpc.example.org' };
    expect(defaultRpcConfig('mainnet', urls)).toMatchObject(urls);
  });
});

describe('T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment', () => {
  it.each([
    ['processed', false],
    ['confirmed', true],
    ['finalized', true],
  ])('%s: %s', (commitment, valid) => {
    const config = { ...defaultRpcConfig('devnet'), commitment } as RpcConfig;
    if (valid) expect(connect(config)).toHaveProperty('rpcSubscriptions');
    else {
      expect(() => connect(config)).toThrow(/commitment/);
      expect(() => newClient(config)).toThrow('commitment oneof=confirmed finalized');
    }
  });

  it.each([
    ['timeoutMs', 0],
    ['timeoutMs', Number.NaN],
    ['timeoutMs', Number.POSITIVE_INFINITY],
    ['url', 'not an address'],
    ['wsUrl', ''],
  ])('refuses %s = %j', (field, value) => {
    const config = { ...defaultRpcConfig('devnet'), [field]: value };
    expect(() => {
      validateRpcConfig(config);
    }).toThrow(new RegExp(`^invalid configuration: ${field} `));
  });

  it('a connected client can listen', () => {
    const { rpcSubscriptions } = connect(defaultRpcConfig('devnet'));
    expect(rpcSubscriptions.slotNotifications).toBeTypeOf('function');
  });

  it('a client for calls refuses a time limit that would be over at once', () => {
    const config = { ...defaultRpcConfig('devnet'), timeoutMs: Number.POSITIVE_INFINITY };
    expect(() => newClient(config)).toThrow('invalid configuration: timeoutMs max=');
  });

  it('refuses a name that it does not know, and takes an optional one without a value', () => {
    const wrong = { ...defaultRpcConfig('devnet'), timeoutMS: 5 };
    const want = 'invalid configuration: timeoutMS is not known';
    expect(() => {
      validateRpcConfig(wrong);
    }).toThrow(want);
    expect(() => newClient(wrong)).toThrow(want);
    const options = { transprt: () => Promise.reject(new Error('not this one')) } as object;
    expect(() => connect(defaultRpcConfig('devnet'), options)).toThrow('transprt is not known');
    const open = { ...defaultRpcConfig('devnet'), useDoor: undefined } as unknown as RpcConfig;
    expect(connect(open)).toHaveProperty('rpc');
  });
});

describe('T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor', () => {
  it.each([
    ['recovers after one 429', 1, 2, false],
    ['gives up after the attempt cap', 1000, 5, true],
  ])('%s', async (_, limited, wantCalls, wantError) => {
    const server = await rpcServer((request, response, body) => {
      (request <= limited ? reply(429, '') : reply(200, good))(request, response, body);
    });
    const { door, rpc } = newClient({ ...server.config, useDoor: false });
    const ended = rpc.getSlot().send();
    if (wantError) await expect(ended).rejects.toMatchObject({ status: 429 });
    else await expect(ended).resolves.toBe(42n);

    expect(server.arrivals).toHaveLength(wantCalls);
    expect(door.calls().reduce((sum, { count }) => sum + count, 0)).toBe(wantCalls);
  });

  it('repeats nothing else', async () => {
    const server = await rpcServer(reply(503, ''));
    await failure(newClient({ ...server.config, useDoor: false }).transport({ payload: READ }));
    expect(server.arrivals).toHaveLength(1);
  });

  it.each([
    ['its wait is longer than the budget', '11', undefined],
    ['its wait outlasts the caller', '5', 1000],
  ])('gives the refusal at once when %s', async (_, retryAfter, leftMs) => {
    const server = await rpcServer(reply(429, '', { 'retry-after': retryAfter }));
    const { transport } = newClient({ ...server.config, useDoor: false });
    const start = performance.now();
    const limit = leftMs === undefined ? {} : { deadline: start + leftMs };
    expect(await failure(transport({ ...limit, payload: READ }))).toMatchObject({ status: 429 });
    expect(performance.now() - start).toBeLessThan(500);
    expect(server.arrivals).toHaveLength(1);
  });
});

describe('T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost', () => {
  it.each([
    ['%zz', ''],
    ['http://127.0.0.1:8899/', 'http://127.0.0.1:8899'],
    ['https://rpc.example.org/?api-key=SECRETQ', 'https://rpc.example.org'],
    [`${decorate('https://x.example.org:8443')}#SECRETFRAG`, 'https://x.example.org:8443'],
    ['wss://api.devnet.solana.com', 'wss://api.devnet.solana.com'],
  ])('%s', (raw, want) => {
    expect(redactUrl(raw)).toBe(want);
  });
});

describe('T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction)', () => {
  const answering = async (status: number, body: string): Promise<string> => (await rpcServer(reply(status, body))).url;

  it.each([
    ['refused', refusedUrl, { name: 'RpcLostError', neverConnected: true }],
    ['status 500', () => answering(500, 'boom'), { name: 'RpcError', status: 500 }],
    ['garbage body', () => answering(200, 'not json'), { name: 'RpcLostError', neverConnected: false }],
  ])('%s', async (_, start, want) => {
    const base = await start();
    const { transport } = newClient(localnet(decorate(base)));
    for (const payload of [READ, [READ]]) {
      const error = await failure(transport({ payload }));
      expect(error).toMatchObject(want);
      expect((error as Error).message).toContain(base);
      expect(allTextOf(error)).not.toMatch(/SECRET/);
    }
  });

  it('hides an address that the server or the transport repeats', async () => {
    const url = decorate('http://rpc.example.org');
    const data = { asked: url };
    const inner = new Error(`inner ${url}`);
    const errors = [
      new TypeError(`cannot reach ${url}`, { cause: inner }),
      new RpcError(`bad path /SECRETPATH/v1`, { cause: inner, code: -32000, data }),
      new RpcLostError(`lost ${url}`, { cause: inner }),
    ];
    for (const thrown of errors) {
      const transport = newClient(localnet(url), { transport: () => Promise.reject(thrown) }).transport;
      const error = await failure(transport({ payload: SEND }));
      expect(allTextOf(error)).not.toMatch(/SECRET/);
      expect((error as Error).cause).toBeInstanceOf(Error);
    }
  });

  it('writes nothing about it to the console', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((name) => vi.spyOn(console, name));
    await failure(newClient(localnet(decorate(await refusedUrl()))).transport({ payload: SEND }));
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it('sends a user and a password as the header they stand for', async () => {
    const server = await rpcServer(reply(200, good));
    await newClient(localnet(server.url.replace('://', '://user:p%40ss@'))).transport({ payload: READ });
    const want = `Basic ${Buffer.from('user:p@ss').toString('base64')}`;
    expect(server.arrivals[0]?.headers.authorization).toBe(want);
  });
});

describe('a connection that was never made', () => {
  const system = (code: string, syscall?: string): Error =>
    Object.assign(new Error(code), { code, ...(syscall !== undefined && { syscall }) });
  const refused = system('ECONNREFUSED', 'connect');
  const fetchFailed = (cause: unknown): TypeError => new TypeError('fetch failed', { cause });

  it.each([
    ['one address refused', refused, true],
    ['name not found', system('ENOTFOUND', 'getaddrinfo'), true],
    ['connect took too long', system('UND_ERR_CONNECT_TIMEOUT'), true],
    ['every address failed', new AggregateError([refused, system('ENETUNREACH', 'connect')]), true],
    ['one address failed later', new AggregateError([refused, system('ECONNRESET', 'read')]), false],
    ['one address failed for no known reason', new AggregateError([refused, new Error('?')]), false],
    ['no address at all', new AggregateError([]), false],
    ['cut while reading', system('ECONNRESET', 'read'), false],
    ['cut without a word', system('UND_ERR_SOCKET'), false],
    ['no cause', undefined, false],
  ])('%s: %s', async (_, cause, want) => {
    const transport: RpcTransport = () => Promise.reject(fetchFailed(cause));
    const url = `http://${Math.random().toString(36).slice(2)}.example.org`;
    const error = await failure(createAttempt(localnet(url), transport)({ payload: SEND }));
    expect(error).toBeInstanceOf(RpcLostError);
    expect(error).toHaveProperty('neverConnected', want);
    // It can be the connection to the target of a redirect when the transport is one of the app.
    const ofTheApp = await failure(newClient(localnet(url), { transport }).transport({ payload: SEND }));
    expect(ofTheApp).toMatchObject({ name: 'RpcLostError', neverConnected: false });
  });

  it('is known from the real error of fetch, and not when the server cut the connection', async () => {
    const none = await failure(newClient(localnet(await refusedUrl())).transport({ payload: SEND }));
    expect(none).toHaveProperty('neverConnected', true);

    const server = await rpcServer((_, response) => response.destroy());
    const cut = await failure(newClient(server.config).transport({ payload: SEND }));
    expect(cut).toHaveProperty('neverConnected', false);
  });
});

describe('T4/own-transport', () => {
  it('carries every call and the door still counts', async () => {
    const server = await rpcServer(reply(200, good));
    const seen = vi.fn(createDefaultRpcTransport({ url: server.url })) as unknown as RpcTransport;
    const { door, rpc } = newClient(localnet('http://never.example.org'), { transport: seen });
    await expect(rpc.getSlot().send()).resolves.toBe(42n);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(door.calls()).toEqual([{ count: 1, method: 'getSlot', result: 'ok' }]);
  });

  it("reads the HTTP status from Kit's own error, with its Retry-After", async () => {
    const server = await rpcServer((request, response, body) => {
      const refusal = reply(429, '', { 'retry-after': '2' });
      (request === 1 ? refusal : reply(200, good))(request, response, body);
    });
    const transport = createDefaultRpcTransport({ url: server.url });
    const start = performance.now();
    await newClient(server.config, { transport }).transport({ payload: READ });
    expect(performance.now() - start).toBeGreaterThanOrEqual(1990);
    expect(server.arrivals).toHaveLength(2);
  });

  it.each([true, false])(
    'a failed send is told as lost, with the status, and not repeated (door %s)',
    async (useDoor) => {
      const server = await rpcServer(reply(429, ''));
      const transport = createDefaultRpcTransport({ url: server.url });
      const client = newClient({ ...server.config, useDoor }, { transport });
      const error = await failure(client.transport({ payload: SEND }));
      expect(error).toMatchObject({ name: 'RpcLostError', neverConnected: false, status: 429 });
      expect((error as Error).cause).toMatchObject({ name: 'RpcError', status: 429 });
      expect(server.arrivals).toHaveLength(1);
      // The door knows all the same that the server is busy.
      expect(client.door.calls()).toEqual([{ count: 1, method: 'sendTransaction', result: 'busy' }]);
    },
  );

  it.each([true, false])('a send that is answered is told as that (door %s)', async (useDoor) => {
    const server = await rpcServer(reply(200, good));
    const transport = createDefaultRpcTransport({ url: server.url });
    const client = newClient({ ...server.config, useDoor }, { transport });
    await expect(client.transport({ payload: SEND })).resolves.toMatchObject({ result: 42n });
    expect(server.arrivals).toHaveLength(1);
  });

  it('a send without an answer is lost, and its time is not said to be up', async () => {
    const transport: RpcTransport = () => Promise.reject(new TypeError('fetch failed'));
    const error = await failure(
      newClient(localnet('http://gone.example.org'), { transport }).transport({ payload: SEND }),
    );
    expect(error).toMatchObject({ name: 'RpcLostError', neverConnected: false, timedOut: false });
  });

  it('ends at the time limit also when it does not look at the signal', async () => {
    const transport: RpcTransport = () => new Promise(() => undefined);
    const config = { ...localnet('http://deaf.example.org'), timeoutMs: 50 };
    const error = await failure(newClient(config, { transport }).transport({ payload: SEND }));
    expect(error).toMatchObject({ timedOut: true });
  });

  it('turns a JSON-RPC error of its answer into an RpcError', async () => {
    const transport = (() => Promise.resolve(JSON.parse(rpcError(-32002)) as unknown)) as RpcTransport;
    const client = newClient(localnet('http://own.example.org'), { transport });
    expect(await failure(client.transport({ payload: READ }))).toMatchObject({ code: -32002, name: 'RpcError' });
  });
});

describe('the parts of an error', () => {
  it('names the codes after which the server has forwarded nothing', () => {
    expect(REFUSED_CODES).toEqual([429, -32602, -32600, -32601, -32003]);
  });

  it.each([
    [0, 0],
    [5, 5],
    [-1, undefined],
    [Number.NaN, undefined],
    [undefined, undefined],
  ])('a wait of %s ms that the server asks for is kept as %s', (retryAfterMs, kept) => {
    expect(new RpcError('no', { retryAfterMs }).retryAfterMs).toBe(kept);
  });
});

describe('a configuration that cannot work', () => {
  it('is refused before anything is connected', () => {
    expect(() => connect({ ...defaultRpcConfig('devnet'), wsUrl: 'nowhere' })).toThrow('wsUrl url');
    const config = { ...defaultRpcConfig('devnet'), commitment: 'processed' } as unknown as RpcConfig;
    expect(() => {
      validateRpcConfig(config);
    }).toThrow('commitment oneof=confirmed finalized');
  });
});

describe('what goes over the wire', () => {
  it('keeps integers over 2^53 exact in both directions, and asks with the configured commitment', async () => {
    const server = await rpcServer(reply(200, '{"jsonrpc":"2.0","id":"1","result":18446744073709551615}'));
    const { rpc } = newClient({ ...server.config, commitment: 'finalized' });
    await expect(rpc.getSlot().send()).resolves.toBe(18_446_744_073_709_551_615n);

    const confirmed = newClient(server.config).rpc;
    await confirmed.getSlot({ minContextSlot: 5n }).send();
    expect(server.arrivals[1]?.body).toMatchObject({ params: [{ commitment: 'confirmed', minContextSlot: 5 }] });
  });
});
