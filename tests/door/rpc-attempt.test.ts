import { gzipSync } from 'node:zlib';

import { SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SolanaError, type RpcTransport } from '@solana/kit';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { addressOf, cleaner, createAttempt, fetchTransport } from '../../src/door/rpc-attempt.js';
import { RpcError, RpcLostError } from '../../src/door/rpc-error.js';
import { good, rpcServer } from './rpc-server.js';

const HOST = 'https://rpc.example.org';
const URL_WITH_KEY = `${HOST}/SECRETPATH/v2?key=SECRETKEY`;
const withUser = (user: string): string => HOST.replace('://', `://${user}@`);
const READ = { id: '1', jsonrpc: '2.0', method: 'getSlot', params: [] };
const CALLING = `calling getSlot at ${HOST}`;

/** A transport that ends in this way, whatever it is asked. */
const failing = (reason: unknown): RpcTransport => vi.fn().mockRejectedValue(reason);
const answering = (body: unknown): RpcTransport => vi.fn().mockResolvedValue(body);

/** The error of one request. */
async function errorOf(transport: RpcTransport, payload: unknown = READ, signal?: AbortSignal): Promise<unknown> {
  const attempt = createAttempt({ timeoutMs: 1_000, url: URL_WITH_KEY }, transport);
  return attempt({ payload, ...(signal && { signal }) }).then(
    () => 'no error',
    (error: unknown) => error,
  );
}

/** The error of one request that goes through `fetch`. */
async function errorOfHttp(status: number, body: string, headers: Record<string, string> = {}): Promise<unknown> {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { headers, status })));
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return errorOf(fetchTransport(URL_WITH_KEY));
}

const systemError = (syscall: string): Error => Object.assign(new Error(`${syscall} failed`), { syscall });

describe('addressOf', () => {
  const headers = { accept: 'application/json', 'content-type': 'application/json; charset=utf-8' };
  const basic = (text: string): string => `Basic ${Buffer.from(text, 'utf8').toString('base64')}`;

  it('leaves an address without a user as it is', () => {
    expect(addressOf(URL_WITH_KEY)).toEqual({ address: URL_WITH_KEY, headers });
  });

  it.each([
    ['a user and a password', 'bob:pass', 'bob:pass'],
    ['a user alone', 'bob', 'bob:'],
    ['a password alone', ':pass', ':pass'],
    ['characters that are written with %', 'b%40b:p%C3%A4ss', 'b@b:päss'],
  ])('puts %s into the header', (_name, user, text) => {
    expect(addressOf(`${withUser(user)}/a`)).toEqual({
      address: `${HOST}/a`,
      headers: { ...headers, authorization: basic(text) },
    });
  });
});

describe('T8/compressed-answers', () => {
  it('asks for a compressed answer and reads it', async () => {
    const { arrivals, url } = await rpcServer((_, response) => {
      response.writeHead(200, { 'content-encoding': 'gzip' });
      response.end(gzipSync(good));
    });
    const attempt = createAttempt({ timeoutMs: 5_000, url }, fetchTransport(url));
    expect(await attempt({ payload: READ })).toMatchObject({ body: { result: 42n }, status: 200 });
    expect(arrivals[0]?.headers['accept-encoding']).toMatch(/\bgzip\b/);
  });
});

describe('T13/redaction: cleaner', () => {
  const clean = cleaner(URL_WITH_KEY);

  it.each([
    ['the whole address', `at ${URL_WITH_KEY} now`, `at ${HOST} now`],
    ['the path with the query', 'GET /SECRETPATH/v2?key=SECRETKEY', 'GET ***'],
    ['the query', 'bad ?key=SECRETKEY', 'bad ***'],
    ['the path', 'no /SECRETPATH/v2 here', 'no *** here'],
    ['one part of the path', 'unknown key SECRETPATH', 'unknown key ***'],
    ['the value of the query', 'unknown key SECRETKEY', 'unknown key ***'],
    ['a word that is no key', 'use v2 or key', 'use v2 or key'],
  ])('%s', (_name, text, want) => {
    expect(clean(text)).toBe(want);
  });

  it('takes a part for a key from 8 characters on', () => {
    expect(cleaner(`${HOST}/12345678`)('12345678')).toBe('***');
    expect(cleaner(`${HOST}/1234567`)('1234567')).toBe('1234567');
  });

  it('hides the user, the password and what the caller sends besides', () => {
    const all = cleaner(withUser('bob:pass'), ['extra']);
    expect(all('bob, pass, extra')).toBe('***, ***, ***');
    expect(all(`${withUser('bob:pass')}/a`)).toBe(`${HOST}/a`);
  });

  it.each([HOST, `${HOST}/`])('changes nothing when %s has no secret', (url) => {
    const text = `${HOST}/ and ${HOST}: and/or a path /a/b?c=d`;
    expect(cleaner(url)(text)).toBe(text);
  });
});

describe('the text of an error', () => {
  const noAnswer = 'the answer is not JSON-RPC';

  it.each([
    ['one call', READ, CALLING],
    ['a batch', [READ, READ], `calling a batch of 2 at ${HOST}`],
    ['a payload without a method', { id: '1' }, `calling the server at ${HOST}`],
    ['a method that is no text', { method: 1 }, `calling the server at ${HOST}`],
    ['no payload', null, `calling the server at ${HOST}`],
  ])('names %s', async (_name, payload, calling) => {
    const error = await errorOf(answering('hello'), payload);
    expect(error).toBeInstanceOf(RpcLostError);
    expect(error).toMatchObject({ message: `${calling}: ${noAnswer}`, neverConnected: false, timedOut: false });
  });

  it.each([
    ['an error', new Error('fetch failed'), 'fetch failed'],
    ['an error with a cause', new Error('fetch failed', { cause: new Error('no route') }), 'fetch failed: no route'],
    ['a cause that is no error', new Error('fetch failed', { cause: 'x' }), 'fetch failed'],
    ['something else', 'a text', 'the transport failed'],
  ])('says what %s says', async (_name, reason, text) => {
    expect(await errorOf(failing(reason))).toMatchObject({ message: `${CALLING}: ${text}`, name: 'RpcLostError' });
  });

  it.each([
    ['its words', { code: -32_602, message: 'bad params' }, 'bad params'],
    ['no words', { code: -32_602 }, 'no message'],
    ['words that are no text', { code: -32_602, message: 7 }, 'no message'],
  ])('a refusal has %s', async (_name, error, message) => {
    expect(await errorOf(answering({ error }))).toMatchObject({ code: -32_602, message, name: 'RpcError' });
  });

  it('is a refusal from HTTP 400 on, and below that the answer is lost', async () => {
    const refused = await errorOfHttp(400, 'no', { 'retry-after': '2' });
    expect(refused).toBeInstanceOf(RpcError);
    expect(refused).toMatchObject({ message: `${CALLING}: HTTP 400`, retryAfterMs: 2_000, status: 400 });
    expect(await errorOfHttp(399, 'no')).toMatchObject({ name: 'RpcLostError', status: 399 });
  });

  it.each([
    ['with', { 'retry-after': '3' }, 3_000],
    ['without', {}, undefined],
  ])('takes a refusal of the transport of Kit %s a time to wait', async (_name, headers, retryAfterMs) => {
    const context = { headers: new Headers(headers), message: 'busy', statusCode: 503 };
    const error = await errorOf(failing(new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, context)));
    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject({ message: `${CALLING}: HTTP 503`, retryAfterMs, status: 503 });
  });
});

describe('T4/http-429-before-send, T4/reset-on-send: whether the request may have left', () => {
  const timeout = Object.assign(new Error('slow'), { code: 'UND_ERR_CONNECT_TIMEOUT' });
  const wrapped = (cause: unknown): Error => new TypeError('fetch failed', { cause });
  const wrappedTimes = (times: number): Error =>
    Array.from({ length: times }).reduce<Error>((error) => wrapped(error), systemError('connect'));

  it.each([
    ['no connection', systemError('connect'), true],
    ['no address for the name', wrapped(systemError('getaddrinfo')), true],
    ['no connection in time', wrapped(timeout), true],
    [
      'no connection to any address',
      wrapped(new AggregateError([systemError('connect'), systemError('connect')])),
      true,
    ],
    ['one address that was reached', wrapped(new AggregateError([systemError('connect'), systemError('read')])), false],
    ['a list without errors', wrapped(new AggregateError([])), false],
    ['a list that is none', Object.assign(systemError('connect'), { errors: 'x' }), true],
    ['a connection that broke', wrapped(systemError('read')), false],
    ['an error that says nothing', wrapped(undefined), false],
    ['another code', Object.assign(new Error('x'), { code: 'UND_ERR_SOCKET' }), false],
    ['no error at all', 'x', false],
    // Eight errors are looked at, and no more.
    ['no connection, as the eighth error', wrappedTimes(7), true],
    ['no connection, as the ninth error', wrappedTimes(8), false],
  ])('%s', async (_name, reason, neverConnected) => {
    const error = await errorOf(failing(reason));
    expect(error).toBeInstanceOf(RpcLostError);
    expect(error).toMatchObject({ neverConnected });
  });

  it.each([
    ['an error that is its own cause', 1],
    ['two errors that name each other', 2],
    ['a list that holds itself', 0],
  ])('%s counts as one that may have left', async (_name, length) => {
    const errors = Array.from({ length }, () => new Error('round'));
    errors.forEach((error, i) => (error.cause = errors[(i + 1) % length]));
    const list = new AggregateError([]);
    list.errors.push(list);
    const error = await errorOf(failing(errors[0] ?? list));
    expect(error).toBeInstanceOf(RpcLostError);
    expect(error).toMatchObject({ neverConnected: false });
  });
});

describe('the end of a request', () => {
  const silent: RpcTransport = () => new Promise(() => undefined);

  it('comes at the time limit, and says so', async () => {
    const attempt = createAttempt({ timeoutMs: 20, url: URL_WITH_KEY }, silent);
    await expect(attempt({ payload: READ })).rejects.toMatchObject({
      message: `${CALLING}: no answer in 20 ms`,
      name: 'RpcLostError',
      timedOut: true,
    });
  });

  it('comes at once when the caller has stopped before', async () => {
    const reason = new Error('stopped');
    expect(await errorOf(silent, READ, AbortSignal.abort(reason))).toBe(reason);
  });

  it('is a refusal that came, although the caller stops at the same moment', async () => {
    const caller = new AbortController();
    const transport = vi.fn().mockImplementation(() => {
      const answer = Promise.resolve({ error: { code: -32_602, message: 'no' } });
      void answer.then(() => {
        caller.abort(new Error('stopped'));
      });
      return answer;
    });
    const error = await errorOf(transport, READ, caller.signal);
    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject({ code: -32_602 });
  });

  it('leaves no timer behind', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await errorOf(answering('hello'));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('T13/redaction: what caused an error', () => {
  const causeOf = async (reason: unknown): Promise<unknown> => ((await errorOf(failing(reason))) as Error).cause;

  it('is the error itself when it shows nothing', async () => {
    const reason = new Error('fetch failed', { cause: new Error('no route') });
    expect(await causeOf(reason)).toBe(reason);
    const bare = new Error('fetch failed');
    delete bare.stack;
    expect(await causeOf(bare)).toBe(bare);
  });

  it('is a copy when a text in it shows the key', async () => {
    const reason = new TypeError('no SECRETKEY');
    const cause = await causeOf(reason);
    expect(cause).not.toBe(reason);
    expect(cause).toMatchObject({ message: 'no ***', name: 'TypeError' });
    expect('cause' in (cause as Error)).toBe(false);
  });

  it('is a copy when only its stack or its own cause shows the key', async () => {
    const stack = Object.assign(new Error('failed'), { stack: 'Error: failed at SECRETKEY' });
    expect((await causeOf(stack)) as Error).not.toBe(stack);
    expect(((await causeOf(stack)) as Error).stack).not.toContain('SECRETKEY');

    const inner = new Error('no SECRETKEY');
    const outer = (await causeOf(new Error('failed', { cause: inner }))) as Error;
    expect(outer).toMatchObject({ cause: { message: 'no ***' }, message: 'failed' });
  });

  it('ends after 8 errors', async () => {
    let chain = new Error('last');
    for (let i = 0; i < 11; i += 1) chain = new Error('next', { cause: chain });
    let depth = 0;
    for (let at = await causeOf(chain); at instanceof Error; at = at.cause) depth += 1;
    expect(depth).toBe(8);
  });

  it('hides the key in the data of a refusal, and keeps no data when there is none', async () => {
    const error = { code: 1, data: { at: 'SECRETKEY', slot: 5n }, message: 'no SECRETKEY' };
    expect(await errorOf(answering({ error }))).toMatchObject({ data: { at: '***', slot: 5n }, message: 'no ***' });
    expect(await errorOf(answering({ error: { code: 1 } }))).toMatchObject({ data: undefined });
  });
});
