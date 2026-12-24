import { generateKeyPairSigner, getBase64Encoder, type Address } from '@solana/kit';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { ApiError } from '../../src/api/error.js';
import { AddrNotPublicError } from '../../src/api/public-addr.js';
import { InvalidResponseError, type Schema } from '../../src/api/schema.js';
import { UnexpectedRedirectError, UnexpectedStatusError } from '../../src/api/transport.js';
import * as api from '../../src/api/validated-transport.js';
import type { ApiCallerOptions } from '../../src/api/validated-transport.js';
import { DOMAIN_API_REQUEST, verify } from '../../src/auth/auth.js';
import { requestMessage } from '../../src/auth/request.js';
import { ApiServer, errorReply, EVENT_STREAM, JSON_TYPE, jsonReply, type Received, type Reply } from './server.js';

const { ApiCaller } = api;

const response: Schema<{ readonly name: string }> = {
  isClosed: true,
  properties: { name: { type: 'string' } },
  required: ['name'],
  type: 'object',
};
const GET = { method: 'GET', name: 'getThing', path: '/v1/thing', response };
const FRAME = `data: ${'a'.repeat(32)}\n\n`;
const LIMITED = errorReply(429, 'rate_limited', 'slow down', { 'retry-after': '0' });

async function start(
  replies: readonly Reply[],
  options: Partial<ApiCallerOptions> = {},
): Promise<{ caller: api.ApiCaller; server: ApiServer }> {
  const server = await new ApiServer(...replies).listen();
  onTestFinished(() => server.close());
  return { caller: new ApiCaller({ allowPrivateAddress: true, baseUrl: server.url, ...options }), server };
}

async function check({ body, headers, method, path }: Received): Promise<string> {
  const header = (name: string): string => String(headers[`x-sentinel-${name}`]);
  const nonce = getBase64Encoder().encode(header('nonce'));
  const request = { body: new TextEncoder().encode(body), method, path: decodeURIComponent(path) };
  const message = await requestMessage(request, BigInt(header('timestamp')), nonce);
  const signature = getBase64Encoder().encode(header('signature'));
  await verify(header('signer') as Address, DOMAIN_API_REQUEST, { message, signature });
  return header('nonce');
}

describe('T1/go/api/validated_transport/TestValidatedTransport_RoundTrip', () => {
  const name = (size: number): string => `{"name":"${'a'.repeat(size - 11)}"}`;

  it.each([
    ['valid json', jsonReply('{"name":"x"}'), 'x'],
    [
      'json with charset parameter',
      { body: '{"name":"x"}', headers: { 'content-type': 'Application/JSON; charset=utf-8' }, status: 200 },
      'x',
    ],
    ['body of exactly max bytes', jsonReply(name(api.MAX_RESPONSE_BODY_BYTES)), 'a'.repeat(1_048_565)],
  ])('%s', async (_, reply, want) => {
    const { caller, server } = await start([reply]);
    await expect(caller.call(GET)).resolves.toEqual({ name: want });
    expect(server.received).toHaveLength(1);
  });

  it.each([
    ['body off schema', jsonReply('{"name":1}'), InvalidResponseError],
    ['redirect', { headers: { location: '/v1/stream' }, status: 302 }, UnexpectedRedirectError],
    ['redirect without a target', { status: 304 }, UnexpectedRedirectError],
    ['one byte over max bytes', jsonReply(name(api.MAX_RESPONSE_BODY_BYTES + 1)), api.ResponseTooLargeError],
    ['no content', { status: 204 }, UnexpectedStatusError],
    ['another good status', jsonReply('{"name":"x"}', 201), InvalidResponseError],
    ['error message over max length', errorReply(503, 'x', 'a'.repeat(257)), InvalidResponseError],
    ['error that is not json', { body: '<html>', headers: JSON_TYPE, status: 502 }, InvalidResponseError],
    ['error page', { body: '<html>', headers: { 'content-type': 'text/html' }, status: 502 }, InvalidResponseError],
    ['event stream on json route', { body: FRAME, headers: EVENT_STREAM, status: 200 }, InvalidResponseError],
    ['no content type', { body: '{"name":"x"}', status: 200 }, InvalidResponseError],
    ['429 without Retry-After', errorReply(429, 'rate_limited'), InvalidResponseError],
  ])('%s', async (_, reply, type) => {
    const { caller, server } = await start([reply]);
    await expect(caller.call(GET)).rejects.toThrow(type);
    expect(server.received).toHaveLength(1);
  });

  it('valid error body', async () => {
    const { caller } = await start([errorReply(503, 'internal', 'boom')]);
    await expect(caller.call(GET)).rejects.toMatchObject({ code: 'internal', detail: 'boom', httpStatus: 503 });
  });

  it('event stream over max bytes', async () => {
    const body = FRAME.repeat(30_000);
    const { caller } = await start([{ body, headers: EVENT_STREAM, status: 200 }]);
    const stream = await caller.stream(GET);
    await expect(new Response(stream).text()).resolves.toHaveLength(body.length);
  });

  it.each([
    ['with error status', { body: FRAME, headers: EVENT_STREAM, status: 503 }],
    ['json on event stream route', jsonReply('{"name":"x"}')],
  ])('event stream %s', async (_, reply) => {
    const { caller } = await start([reply]);
    await expect(caller.stream(GET)).rejects.toThrow(InvalidResponseError);
  });

  it('nothing on a route that gives nothing', async () => {
    const { caller } = await start([{ status: 204 }, jsonReply('{}'), errorReply(404, 'session_not_found')]);
    await expect(caller.callEmpty(GET)).resolves.toBeUndefined();
    await expect(caller.callEmpty(GET)).rejects.toThrow(InvalidResponseError);
    await expect(caller.callEmpty(GET)).rejects.toMatchObject({ code: 'session_not_found' });
  });
});

describe('T1/go/api/validated_transport/TestValidatedTransport_RoundTrip_BoundsErrorText', () => {
  it('shows a short text without control characters', async () => {
    const { caller } = await start([jsonReply(`{"name":["${'\\u001b'.repeat(100_000)}"]}`)]);
    const error: unknown = await caller.call(GET).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(String(error).length).toBeLessThanOrEqual(400);
    expect(String(error)).not.toContain('\u001b');
  });
});

describe('ApiCaller', () => {
  it('sends the query, signs the path alone, and shows no query in an error', async () => {
    const signer = await generateKeyPairSigner();
    const { caller, server } = await start([jsonReply('{"name":"a"}'), jsonReply('{}')], { signer });
    const call = { ...GET, query: { left: undefined, wanted: 'one,two&x=1' } };
    await caller.call(call);
    const [sent] = server.received;
    if (!sent) return expect.fail('nothing was sent');
    expect(sent.path).toBe('/v1/thing?wanted=one%2Ctwo%26x%3D1');
    await expect(check({ ...sent, path: '/v1/thing' })).resolves.toBe(sent.headers['x-sentinel-nonce']);
    await expect(check(sent)).rejects.toThrow('invalid signature');

    const error: unknown = await caller.call(call).catch((reason: unknown) => reason);
    expect(String(error)).toContain('GET /v1/thing: ');
    expect(String(error)).not.toContain('wanted');
  });

  it('stops reading at the limit', async () => {
    const { caller, server } = await start([{ ...jsonReply(' '.repeat(2_000_000)), hangs: true }]);
    await expect(caller.call(GET)).rejects.toThrow(api.ResponseTooLargeError);
    await expect.poll(() => server.closedEarly).toBe(1);
  });

  it('repeats after a 429 and signs each attempt anew', async () => {
    const signer = await generateKeyPairSigner();
    const { caller, server } = await start([LIMITED, jsonReply('{"name":"x"}')], { signer });
    const body = new TextEncoder().encode('{"a":1}');
    await expect(caller.call({ ...GET, body, method: 'POST', path: '/v1/a%20b' })).resolves.toEqual({ name: 'x' });

    expect(server.received.map((request) => request.body)).toEqual(['{"a":1}', '{"a":1}']);
    expect(server.received[0]).toMatchObject({ headers: { 'content-type': 'application/json' }, path: '/v1/a%20b' });
    const nonces = await Promise.all(server.received.map(check));
    expect(new Set(nonces).size).toBe(2);
    expect(server.received[0]?.headers['x-sentinel-signer']).toBe(signer.address);
  });

  it('gives the refusal after five attempts', async () => {
    const { caller, server } = await start([LIMITED]);
    await expect(caller.call(GET)).rejects.toMatchObject({ code: 'rate_limited', detail: 'slow down' });
    expect(server.received).toHaveLength(5);
  });

  it('does not wait longer than the time that is left', async () => {
    const { caller, server } = await start([errorReply(429, 'rate_limited', 'x', { 'retry-after': '5' })], {
      timeoutMs: 1000,
    });
    await expect(caller.call(GET)).rejects.toMatchObject({ code: 'rate_limited' });
    expect(server.received).toHaveLength(1);
  });

  it('repeats nothing else', async () => {
    const { caller, server } = await start([errorReply(503, 'internal'), jsonReply('{"name":"x"}')]);
    await expect(caller.call(GET)).rejects.toMatchObject({ code: 'internal' });
    expect(server.received).toHaveLength(1);
  });

  it('signs nothing without a signer', async () => {
    const { caller, server } = await start([jsonReply('{"name":"x"}')]);
    await caller.call(GET);
    expect(Object.keys(server.received[0]?.headers ?? {}).filter((key) => key.startsWith('x-sentinel'))).toEqual([]);
  });

  it.each([
    ['no answer', {}],
    ['an answer that never ends', { ...jsonReply('{"name":'), hangs: true }],
  ])('ends after the time limit: %s', async (_, reply) => {
    const { caller, server } = await start([reply], { timeoutMs: 100 });
    const error: unknown = await caller.call(GET).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(api.ApiTimeoutError);
    expect(String(error)).toContain('getThing: no answer in 100 ms');
    await expect.poll(() => server.closedEarly).toBe(1);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('a time limit of %d is refused', (timeoutMs) => {
    const want = 'invalid configuration: timeoutMs ';
    expect(() => new ApiCaller({ baseUrl: 'https://node.example', timeoutMs })).toThrow(want);
  });

  it('ends after the time limit with a transport that does not look at the signal', async () => {
    const { caller } = await start([], { timeoutMs: 50, transport: () => new Promise(() => undefined) });
    await expect(caller.call(GET)).rejects.toThrow(api.ApiTimeoutError);
  });

  it('ends when the caller stops, also while it waits for the next attempt', async () => {
    const { caller, server } = await start([errorReply(429, 'rate_limited', 'x', { 'retry-after': '9' })]);
    const stop = new AbortController();
    const reason = new Error('stopped');
    const call = caller.call(GET, { signal: stop.signal });
    setTimeout(() => {
      stop.abort(reason);
    }, 100);
    await expect(call).rejects.toBe(reason);
    await expect(caller.call(GET, { signal: stop.signal })).rejects.toBe(reason);
    expect(server.received).toHaveLength(1);
  });

  it.each([
    ['before the call', 0, 0],
    ['during the signature', 1, 0],
    ['before the next attempt', 1, 1],
  ])(
    'sends nothing more when the caller stops %s, also with a transport that does not look',
    async (_, signed, sent) => {
      const { address, signMessages } = await generateKeyPairSigner();
      const stop = new AbortController();
      const reason = new Error('stopped');
      const seen = { sent: 0, signed: 0 };
      const caller = new ApiCaller({
        baseUrl: 'https://node.example',
        signer: {
          address,
          signMessages: (messages) => {
            seen.signed += 1;
            if (sent === 0) stop.abort(reason);
            return signMessages(messages);
          },
        },
        transport: () => {
          seen.sent += 1;
          setTimeout(() => {
            stop.abort(reason);
          }, 20);
          const headers = { ...JSON_TYPE, 'retry-after': '1' };
          return Promise.resolve(
            new Response('{"error":{"code":"rate_limited","message":"x"}}', { headers, status: 429 }),
          );
        },
      });

      if (signed === 0) stop.abort(reason);
      await expect(caller.call(GET, { signal: stop.signal })).rejects.toBe(reason);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(seen).toEqual({ sent, signed });
    },
  );

  it('leaves a stream open after the time limit, until the caller stops', async () => {
    const { caller, server } = await start([{ body: FRAME, hangs: true, headers: EVENT_STREAM, status: 200 }], {
      timeoutMs: 50,
    });
    const stop = new AbortController();
    const reader = (await caller.stream(GET, { signal: stop.signal })).getReader();
    await expect(reader.read()).resolves.toMatchObject({ done: false });

    const next = reader.read();
    const outcome = next.catch((reason: unknown) => reason);
    await expect(Promise.race([outcome, new Promise((resolve) => setTimeout(resolve, 200, 'open'))])).resolves.toBe(
      'open',
    );
    stop.abort(new Error('stopped'));
    await expect(outcome).resolves.toBeInstanceOf(Error);
    await expect.poll(() => server.closedEarly).toBe(1);
  });

  it('gives the error of the transport as it is', async () => {
    const lost = new Error('connection lost');
    const { caller } = await start([], { transport: () => Promise.reject(lost) });
    await expect(caller.call(GET)).rejects.toBe(lost);
  });

  it('does not send with fetch when a certificate must be checked', async () => {
    const { caller, server } = await start([jsonReply('{"name":"x"}')], { fingerprint: '00' });
    await expect(caller.call(GET)).rejects.toThrow(api.PinUnsupportedError);
    expect(server.received).toEqual([]);
  });

  it('refuses a redirect that a browser hides', async () => {
    const hidden = { body: null, headers: new Headers(), status: 0, type: 'opaqueredirect' } as Response;
    const { caller } = await start([], { transport: () => Promise.resolve(hidden) });
    await expect(caller.call(GET)).rejects.toThrow(UnexpectedRedirectError);
  });
});

describe('the text of an error', () => {
  const lost = new Error('connection lost');
  const messageOf = async (call: Promise<unknown>): Promise<string> =>
    call.then(
      () => 'no error',
      (error: unknown) => (error as Error).message,
    );
  const broken = (status: number): Response =>
    new Response(
      new ReadableStream({
        pull: (controller) => {
          controller.error(lost);
        },
      }),
      { headers: { 'content-type': 'application/json' }, status },
    );

  it.each([
    ['a redirect', { status: 304 }, 'unexpected redirect: GET /v1/thing: status 304'],
    [
      'too many bytes',
      jsonReply(' '.repeat(api.MAX_RESPONSE_BODY_BYTES + 1)),
      'response too large: GET /v1/thing: over 1048576 bytes',
    ],
    [
      'a refusal with too many bytes',
      jsonReply(' '.repeat(16_385), 500),
      'response too large: GET /v1/thing: over 16384 bytes',
    ],
    ['a wrong answer', jsonReply('{}'), 'invalid response: GET /v1/thing: at /: property "name" is missing'],
    ['a wrong refusal', jsonReply('{}', 500), 'invalid response: GET /v1/thing: at /: property "error" is missing'],
  ])('names method and path: %s', async (_, reply, message) => {
    const { caller } = await start([reply]);
    expect(await messageOf(caller.call(GET))).toBe(message);
  });

  it('names no status for a redirect that a browser hides', async () => {
    const hidden = { body: null, headers: new Headers(), status: 0, type: 'opaqueredirect' } as Response;
    const { caller } = await start([], { transport: () => Promise.resolve(hidden) });
    expect(await messageOf(caller.call(GET))).toBe('unexpected redirect: GET /v1/thing');
  });

  it.each([200, 500])('says that the body broke off, with status %i', async (status) => {
    const { caller } = await start([], { transport: () => Promise.resolve(broken(status)) });
    const error: unknown = await caller.call(GET).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ cause: lost, message: 'reading response body GET /v1/thing: connection lost' });
  });

  it('keeps the first error of a wrong answer as its cause', async () => {
    const { caller } = await start([jsonReply('{')]);
    const error: unknown = await caller.call(GET).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ cause: { cause: expect.any(Error) as Error, name: 'InvalidResponseError' } });
  });

  it('counts the attempts from the second one on, and says when a signed request failed', async () => {
    const signer = await generateKeyPairSigner();
    const headers = { ...JSON_TYPE, 'retry-after': '0' };
    const limited = '{"error":{"code":"rate_limited","message":"x"}}';
    const failing = (first: number): { transport: api.HttpTransport } => {
      let sent = 0;
      return {
        transport: () => {
          sent += 1;
          if (sent < first) return Promise.resolve(new Response(limited, { headers, status: 429 }));
          return Promise.reject(lost);
        },
      };
    };

    const text = async (options: Partial<ApiCallerOptions>): Promise<string> =>
      messageOf((await start([], options)).caller.call(GET));
    expect(await text(failing(1))).toBe('connection lost');
    expect(await text(failing(3))).toBe('attempt 3: connection lost');
    expect(await text({ ...failing(1), signer })).toBe('performing request: connection lost');
    expect(await text({ ...failing(2), signer })).toBe('attempt 2: performing request: connection lost');
  });

  it('wraps no refusal, also with a signer and after a wait', async () => {
    const signer = await generateKeyPairSigner();
    const { caller } = await start([LIMITED, errorReply(503, 'internal', 'boom')], { signer });
    await expect(caller.call(GET)).rejects.toMatchObject({ code: 'internal', name: 'ApiError' });
  });

  it('says when the signature failed, and sends nothing', async () => {
    const { address } = await generateKeyPairSigner();
    const refused = new Error('the user said no');
    const signer = { address, signMessages: () => Promise.reject(refused) };
    const { caller, server } = await start([jsonReply('{"name":"x"}')], { signer });
    const error: unknown = await caller.call(GET).catch((reason: unknown) => reason);
    expect(String(error)).toBe('Error: signing request: the user said no');
    expect((error as Error).cause).toBe(refused);
    expect(server.received).toEqual([]);
  });
});

describe('a server in a private network', () => {
  it.each([
    'http://127.0.0.1:1',
    'https://0177.0.0.1',
    'https://2130706433',
    'https://0x7f.1',
    'https://[::1]:8443',
    'https://[::ffff:127.0.0.1]',
    'https://169.254.169.254',
    'https://10.0.0.1/',
    'https://127.0.0.1.',
  ])('is refused before anything is sent: %s', (baseUrl) => {
    expect(() => new ApiCaller({ baseUrl })).toThrow(AddrNotPublicError);
    expect(() => new ApiCaller({ allowPrivateAddress: false, baseUrl })).toThrow(AddrNotPublicError);
    expect(() => new ApiCaller({ allowPrivateAddress: true, baseUrl })).not.toThrow();
  });

  it.each(['https://8.8.8.8:8443', 'https://[2606:4700::1111]', 'https://134744072', 'https://node.example'])(
    'is not this: %s',
    (baseUrl) => {
      expect(() => new ApiCaller({ baseUrl })).not.toThrow();
    },
  );
});

describe('what is sent', () => {
  it.each(['https://node.example/base', 'https://node.example/base/'])('below %s', async (baseUrl) => {
    const seen: api.HttpRequest[] = [];
    const transport: api.HttpTransport = (request) => {
      seen.push(request);
      return Promise.resolve(new Response('{"name":"x"}', { headers: JSON_TYPE }));
    };
    await new ApiCaller({ baseUrl, transport }).call(GET);
    expect(seen.map(({ url }) => url)).toEqual(['https://node.example/base/v1/thing']);
    expect(Object.fromEntries(seen[0]?.headers ?? [])).toEqual({ accept: 'application/json, text/event-stream' });
  });
});

describe('the form of a refusal', () => {
  const refusal = (error: object, headers = JSON_TYPE): Reply => ({
    body: JSON.stringify(error),
    headers,
    status: 503,
  });
  const good = { code: 'internal', message: 'x' };

  it.each([
    ['another content type', refusal({ error: good }, { 'content-type': 'text/plain' })],
    ['a name in other letters', refusal({ Error: good, error: good })],
    ['a name in other letters inside', refusal({ error: { ...good, Code: 'x' } })],
    ['a code in another form', refusal({ error: { ...good, code: 'Not A Code' } })],
    ['a code that is no text', refusal({ error: { ...good, code: 5 } })],
    ['a control character first', refusal({ error: { ...good, message: '\u001bx' } })],
    ['a control character last', refusal({ error: { ...good, message: 'x\u001b' } })],
  ])('%s is refused', async (_, reply) => {
    const { caller } = await start([reply]);
    await expect(caller.call(GET)).rejects.toThrow(InvalidResponseError);
  });

  it('a space before the parameters of the content type is no fault', async () => {
    const headers = { 'content-type': 'application/json ; charset=utf-8' };
    const { caller } = await start([{ body: '{"name":"x"}', headers, status: 200 }]);
    await expect(caller.call(GET)).resolves.toEqual({ name: 'x' });
  });

  it.each([
    [300, UnexpectedRedirectError],
    [399, UnexpectedRedirectError],
    [400, ApiError],
  ])('status %i', async (status, type) => {
    const { caller } = await start([errorReply(status, 'internal')]);
    await expect(caller.call(GET)).rejects.toThrow(type);
  });

  it('closes the connection of a redirect that goes on speaking', async () => {
    const { caller, server } = await start([{ body: 'x', hangs: true, status: 302 }]);
    await expect(caller.call(GET)).rejects.toThrow(UnexpectedRedirectError);
    await expect.poll(() => server.closedEarly).toBe(1);
  });
});

describe('the waits between the attempts', () => {
  const limited = (seconds: number): Response =>
    new Response('{"error":{"code":"rate_limited","message":"x"}}', {
      headers: { ...JSON_TYPE, 'retry-after': String(seconds) },
      status: 429,
    });
  const count = (seconds: number): { caller: api.ApiCaller; sent: () => number } => {
    let sent = 0;
    const transport: api.HttpTransport = () => {
      sent += 1;
      return Promise.resolve(limited(seconds));
    };
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const caller = new ApiCaller({ baseUrl: 'https://node.example', timeoutMs: 60_000, transport });
    return { caller, sent: () => sent };
  };

  it('last no longer than 10 seconds together', async () => {
    const { caller, sent } = count(4);
    const ended = caller.call(GET).catch((reason: unknown) => reason);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await ended).toMatchObject({ code: 'rate_limited' });
    expect(sent()).toBe(3);
  });

  it('leave no timer when the caller stops', async () => {
    const { caller, sent } = count(9);
    const stop = new AbortController();
    const ended = caller.call(GET, { signal: stop.signal }).catch((reason: unknown) => reason);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    stop.abort(new Error('stopped'));
    await ended;
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(sent()).toBe(1);
  });
});
