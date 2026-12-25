// What a node, a provider or a chain server sends can be any bytes. Reading them always ends, keeps the size limits, and
// gives a value or one of our errors.
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, parseError } from '../../src/api/error.js';
import { decodeEvents, UnexpectedEndError, type ApiEvent } from '../../src/api/event.js';
import { rawMember, repeatedName } from '../../src/api/repeated.js';
import { decodeJson, InvalidResponseError, type Schema } from '../../src/api/schema.js';
import { UnexpectedRedirectError, UnexpectedStatusError } from '../../src/api/transport.js';
import { ApiCaller, MAX_RESPONSE_BODY_BYTES, ResponseTooLargeError } from '../../src/api/validated-transport.js';
import { LIMIT_BY_METHOD, LIMIT_PERIOD_MS, LIMIT_TOTAL } from '../../src/door/door-limit.js';
import { createAttempt, fetchTransport } from '../../src/door/rpc-attempt.js';
import { RpcError, RpcLostError } from '../../src/door/rpc-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import type { Lane } from '../../src/lane/lane.js';
import { closedEventSchema, voucherRequestEventSchema } from '../../src/nodeapi/api.js';
import { IndeterminateError } from '../../src/tx/errors.js';
import { busy, call, fakeChain, GOOD, READ, run, SEND, useFakeClock } from '../door/fake-chain.js';
import { failure, setUp, transfer } from '../support/sender.js';

const MAX_EVENT_BYTES = 65_536;
const MAX_LINE_BYTES = 16_384;
const MOST_GROWTH = 10;
/** Far more than it takes on a slow computer: this finds work that is slow for each letter, and does not grow. */
const MOST_MS = 1_000;
const QUARTER = 4;
const ROUNDS = 4;
const SPARE_MS = 100;
const TRIES = 3;

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

/** A stream of the bytes, cut at the given places. */
function streamOf(input: Uint8Array, cuts: readonly number[] = []): ReadableStream<Uint8Array> {
  const places = [...new Set([0, ...cuts.map((cut) => cut % (input.length + 1)), input.length])].sort((a, b) => a - b);
  return new ReadableStream<Uint8Array>({
    start: (controller) => {
      places.slice(1).forEach((end, i) => {
        controller.enqueue(input.slice(places[i], end));
      });
      controller.close();
    },
  });
}

// ─── Events ───

interface ReadEvents {
  readonly events: readonly { readonly data: string; readonly isComment: boolean; readonly name: string }[];
  readonly failure: string;
}

const hexOf = (data: Uint8Array): string => Buffer.from(data).toString('hex');

async function readEvents(stream: ReadableStream<Uint8Array>): Promise<ReadEvents> {
  const events: ApiEvent[] = [];
  let failure = '';
  try {
    for await (const event of decodeEvents(stream)) events.push(event);
  } catch (error) {
    if (!(error instanceof ResponseTooLargeError || error instanceof UnexpectedEndError)) throw error;
    failure = error.name;
  }
  return { events: events.map(({ data, isComment, name }) => ({ data: hexOf(data), isComment, name })), failure };
}

/** The same rules once more, written for the whole input at once and in the simplest way. */
function expectedEvents(input: Uint8Array): ReadEvents {
  const events: ReadEvents['events'][number][] = [];
  const lines = Buffer.from(input).toString('latin1').split('\n');
  const rest = lines.pop() ?? '';
  let frame: string[] = [];
  let size = 0;
  for (const whole of lines) {
    size += whole.length + 1;
    if (whole.length >= MAX_LINE_BYTES || size > MAX_EVENT_BYTES) return { events, failure: 'ResponseTooLargeError' };
    const line = whole.replace(/\r$/, '');
    if (line !== '') {
      frame.push(line);
      continue;
    }
    const valuesOf = (field: string): string[] =>
      frame
        .filter((one) => one === field || one.startsWith(`${field}:`))
        .map((one) => one.slice(field.length + 1).replace(/^ /, ''));
    const data = valuesOf('data');
    const name = Buffer.from(valuesOf('event').at(-1) ?? '', 'latin1').toString();
    if (data.length > 0) {
      events.push({ data: Buffer.from(data.join('\n'), 'latin1').toString('hex'), isComment: false, name });
    } else if (frame.some((one) => one.startsWith(':'))) events.push({ data: '', isComment: true, name: '' });
    frame = [];
    size = 0;
  }
  if (rest.length >= MAX_LINE_BYTES) return { events, failure: 'ResponseTooLargeError' };
  return { events, failure: size > 0 || rest !== '' ? 'UnexpectedEndError' : '' };
}

describe('T9/fuzz-event-stream', () => {
  const token = fc.constantFrom('data', 'event', 'id', ':', ': ', ' ', '\n', '\n', '\n\n', '\r\n', '\r', '\uFEFF', 'ü');
  const line = fc
    .tuple(fc.constantFrom('data:', 'event: ', ':', 'data', '\uFEFFdata:', 'event:\uFEFF'), fc.string())
    .map((parts) => parts.join(''));
  const long = fc
    .integer({ max: MAX_LINE_BYTES + 2, min: MAX_LINE_BYTES - 12 })
    .map((size) => `data:${'x'.repeat(size - 6)}\n`);
  // Five lines and the empty one that ends the event: together at the limit, or a little less or more.
  const largest = fc.integer({ max: MAX_EVENT_BYTES + 3, min: MAX_EVENT_BYTES - 3 }).map((size) => {
    const full = `data:${'x'.repeat(15_994)}\n`;
    return bytesOf(`${full.repeat(4)}data:${'x'.repeat(size - 4 * full.length - 7)}\n\n`);
  });
  const text = (...parts: fc.Arbitrary<string>[]): fc.Arbitrary<Uint8Array> =>
    fc.array(fc.oneof(...parts), { maxLength: 40 }).map((all) => bytesOf(all.join('')));
  const cuts = fc.array(fc.nat(100_000), { maxLength: 12 });

  it.each([
    ['any bytes', fc.uint8Array({ maxLength: 400 })],
    ['pieces of events', text(token, token, line)],
    [
      'whole lines',
      text(
        line.map((one) => `${one}\n`),
        fc.constant('\n'),
      ),
    ],
    ['lines near the limit', text(long, long, long, fc.constant('\n'))],
    ['events near the limit', largest],
  ])('reads %s by the rules, however they are cut', async (_name, input) => {
    await fc.assert(
      fc.property(input, cuts, async (bytes, places) => {
        expect(await readEvents(streamOf(bytes, places))).toEqual(expectedEvents(bytes));
      }),
      { numRuns: 300 },
    );
  });

  it('stops a stream that never ends a line', async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent += 1_000;
        controller.enqueue(new Uint8Array(1_000).fill(0x61));
      },
    });
    expect((await readEvents(endless)).failure).toBe('ResponseTooLargeError');
    expect(sent).toBeLessThan(MAX_LINE_BYTES + 3_000);
  });
});

// ─── JSON ───

/** JSON text together with what is known about it. */
interface Known {
  readonly hasRepeated: boolean;
  readonly members: readonly (readonly [string, string])[];
  readonly text: string;
}

const space = fc.constantFrom('', '', ' ', '\n\t');
const plain = (text: string): Known => ({ hasRepeated: false, members: [], text });
/** A string as JSON; with `isEscaped` every letter is written as its number. */
const quoted = (text: string, isEscaped: boolean): string => {
  if (!isEscaped) return JSON.stringify(text);
  const units = Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0'));
  return `"${units.map((unit) => `\\u${unit}`).join('')}"`;
};
const nameOf = fc.oneof(fc.constantFrom('a', 'b', 'A', '', '$n', '__proto__', '"', '\\', '{', ':'), fc.string());

const { object } = fc.letrec<{ list: Known; object: Known; value: Known }>((tie) => ({
  list: fc.array(tie('value'), { maxLength: 4 }).map((items) => ({
    ...plain(`[${items.map(({ text }) => text).join(' ,')}]`),
    hasRepeated: items.some((item) => item.hasRepeated),
  })),
  object: fc.array(fc.tuple(nameOf, fc.boolean(), space, tie('value')), { maxLength: 4 }).map((all) => ({
    hasRepeated: new Set(all.map(([name]) => name)).size < all.length || all.some(([, , , one]) => one.hasRepeated),
    members: all.map(([name, , , value]) => [name, value.text] as const),
    text: `{${all.map(([name, isEscaped, gap, { text }]) => `${gap}${quoted(name, isEscaped)}${gap}:${gap}${text}${gap}`).join(',')}}`,
  })),
  value: fc.oneof(
    { maxDepth: 4 },
    fc.constantFrom('null', 'true', '0', '-0', '1e3', '0.5', '1E-7', '18446744073709551616').map(plain),
    fc.tuple(fc.string(), fc.boolean()).map(([text, isEscaped]) => plain(quoted(text, isEscaped))),
    tie('list'),
    tie('object'),
  ),
}));

/** What the reader says: nothing when it takes the text, and otherwise its error, which must be ours and short. */
function refusalOf(schema: Schema, json: Uint8Array): string {
  try {
    decodeJson(schema, json);
    return '';
  } catch (error) {
    if (!(error instanceof InvalidResponseError)) throw error;
    expect(error.message).toMatch(/^invalid response: [\x20-\x7e]{1,259}$/);
    return error.message;
  }
}

/** A text with some of its parts replaced, or left out. */
const damaged = (seed: string): fc.Arbitrary<Uint8Array> =>
  fc
    .array(fc.tuple(fc.nat(seed.length), fc.nat(6), fc.oneof(fc.string(), fc.json())), { maxLength: 3, minLength: 1 })
    .map((all) => bytesOf(all.reduce((text, [at, cut, put]) => text.slice(0, at) + put + text.slice(at + cut), seed)));

const LARGE: readonly (readonly [string, string])[] = [
  ['open lists', '['.repeat(1_000_000)],
  ['lists in lists', `{"a":${'['.repeat(500_000)}${']'.repeat(500_000)}}`],
  ['objects in objects', `${'{"a":'.repeat(150_000)}1${'}'.repeat(150_000)}`],
  ['one number', `{"a":${'9'.repeat(1_000_000)}}`],
  ['a number with a huge exponent', '{"a":1e999999999}'],
  ['many numbers', `{"a":[${'1,'.repeat(500_000)}1]}`],
  ['many names', `{${Array.from({ length: 80_000 }, (_, i) => `"${String(i)}":1`).join(',')}}`],
  ['escapes without an end', `{"a":"${'\\"'.repeat(500_000)}`],
];

/** The shortest of a few tries: something else on the computer can only make one longer. */
function fastestMs(text: string): number {
  const json = bytesOf(text);
  const times = Array.from({ length: TRIES }, () => {
    const start = performance.now();
    try {
      repeatedName(json);
    } catch (error) {
      // Only valid JSON gets here in the clients. Anything else may fail, but it has to end.
      expect(() => JSON.parse(text) as unknown).toThrow(Error);
      expect(error).toBeInstanceOf(Error);
    }
    return performance.now() - start;
  });
  return Math.min(...times);
}

describe('T9/fuzz-json', () => {
  it('finds each name that is given twice, and no other, however it is written', async () => {
    let repeated = 0;
    await fc.assert(
      fc.property(object, ({ hasRepeated, text }) => {
        repeated += hasRepeated ? 1 : 0;
        const refusal = refusalOf({ type: 'json' }, bytesOf(text));
        if (hasRepeated) expect(refusal).toContain('is given twice');
        else expect(refusal).toBe('');
      }),
      { numRuns: 2_000 },
    );
    expect(repeated).toBeGreaterThan(50);
  });

  it('gives the bytes of a value as they came', async () => {
    await fc.assert(
      fc.property(object, ({ hasRepeated, members, text }) => {
        fc.pre(!hasRepeated);
        for (const [name, value] of members) {
          expect(new TextDecoder().decode(rawMember(bytesOf(text), [name]))).toBe(value);
        }
      }),
      { numRuns: 1_000 },
    );
  });

  it.each([
    ['closed', closedEventSchema],
    ['voucher_request', voucherRequestEventSchema],
  ])('reads a damaged event %s or refuses it with its own error', async (_name, schema) => {
    const seed = '{"reason":"node_shutdown","channel":"11111111111111111111111111111111","amount":1,"cumulative":"1"}';
    await fc.assert(
      fc.property(fc.oneof(damaged(seed), fc.uint8Array(), fc.json().map(bytesOf)), (json) => {
        refusalOf(schema, json);
      }),
      { numRuns: 1_000 },
    );
  });

  // Nearly all of this time is Kit's parser, about 2 s for 1 MB of small numbers. The size limits of the clients keep it
  // short, so here it only has to end.
  it.each(LARGE)('ends with %s', { timeout: 60_000 }, (_name, text) => {
    refusalOf({ type: 'json' }, bytesOf(text));
    expect(parseError(500, bytesOf(text))).toBeInstanceOf(UnexpectedStatusError);
  });

  // Compared with a quarter of the same text on the same computer, as a fixed time would only measure the computer: work
  // that grows with the text takes 4 times as long, and work that grows with its square 16 times.
  it.each(LARGE.filter(([, text]) => text.length > MAX_LINE_BYTES))(
    'our own part is quick with %s',
    { timeout: 60_000 },
    (_name, text) => {
      // A busy computer can slow the long text down alone, for longer than its few tries. Both are then measured again: work
      // that really grows too fast is over the limit each time.
      let over = Infinity;
      for (let round = 0; round < ROUNDS && over >= 0; round += 1) {
        const quarter = fastestMs(text.slice(0, text.length / QUARTER));
        // The whole text could then take minutes, and nothing can stop it.
        if (quarter > MOST_MS) break;
        const limit = Math.min(MOST_GROWTH * quarter + SPARE_MS, MOST_MS);
        over = Math.min(over, fastestMs(text) - limit);
      }
      expect(over).toBeLessThan(0);
    },
  );
});

// ─── Answers of an API ───

/** Also line ends, control characters and letters that are not in ASCII. */
const anyText = fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom('a\nb', '\u001b[31m', 'ü'));

const envelope = fc
  .record({
    code: fc.oneof(fc.constantFrom('internal', 'invalid_ticket', 'newer_code'), anyText),
    message: anyText,
  })
  .map((error) => JSON.stringify({ error }));

describe('T9/fuzz-api-error', () => {
  it('gives what the body says, or only the status', async () => {
    let read = 0;
    const body = fc.oneof(envelope.map(bytesOf), envelope.chain(damaged), fc.uint8Array(), fc.json().map(bytesOf));
    await fc.assert(
      fc.property(fc.integer({ max: 599, min: 200 }), body, (status, bytes) => {
        const error = parseError(status, bytes);
        expect(error.message).toMatch(/^[\x20-\x7e]{1,384}$/);
        if (!(error instanceof ApiError)) {
          expect(error).toBeInstanceOf(UnexpectedStatusError);
          return;
        }
        read += 1;
        const said = JSON.parse(new TextDecoder().decode(bytes)) as { error: { code: string; message: string } };
        expect(error).toMatchObject({ detail: said.error.message, httpStatus: status });
        if (error.code !== said.error.code) expect(said.error.code).toBe('invalid_ticket');
      }),
      // Twice as many as the good cases below need on average.
      { numRuns: 4_000 },
    );
    expect(read).toBeGreaterThan(100);
  });

  it('T9/fuzz-api-answer: a call ends with its value or with one of our errors', async () => {
    const OURS = [
      ApiError,
      InvalidResponseError,
      ResponseTooLargeError,
      UnexpectedRedirectError,
      UnexpectedStatusError,
    ];
    const status = fc.oneof(
      fc.constantFrom(200, 200, 200, 204, 302, 404, 429, 500),
      fc.integer({ max: 599, min: 200 }),
    );
    const type = fc.constantFrom('application/json', 'Application/JSON; charset=utf-8', 'text/html', '');
    // A wait of 99,999 s is longer than any call, so the refusal is given at once.
    const retryAfter = fc.constantFrom('99999', undefined);
    const body = fc.oneof(envelope.map(bytesOf), fc.uint8Array(), fc.constant(bytesOf('{"a":1}')));
    const response: Schema<{ a: number }> = { properties: { a: { type: 'number' } }, required: ['a'], type: 'object' };
    let good = 0;
    await fc.assert(
      fc.property(status, type, retryAfter, body, async (code, contentType, after, bytes) => {
        const headers = { 'content-type': contentType, ...(after !== undefined && { 'retry-after': after }) };
        const content = [204, 205, 304].includes(code) ? null : streamOf(bytes);
        const caller = new ApiCaller({
          baseUrl: 'https://node.example',
          transport: () => Promise.resolve(new Response(content, { headers, status: code })),
        });
        try {
          expect(await caller.call({ method: 'GET', name: 'test', path: '/', response })).toEqual({ a: 1 });
          expect(code).toBe(200);
          good += 1;
        } catch (error) {
          if (!OURS.some((ours) => error instanceof ours)) throw error;
        }
      }),
      // About one in thirty is good, so nearly a hundred on average.
      { numRuns: 3_000 },
    );
    expect(good).toBeGreaterThan(20);
  });

  it.each([
    [200, MAX_RESPONSE_BODY_BYTES],
    [500, 16_384],
  ])('T9/fuzz-api-answer: with status %i it stops reading an answer without an end', async (status, limit) => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent += 5_000;
        controller.enqueue(new Uint8Array(5_000).fill(0x20));
      },
    });
    const caller = new ApiCaller({
      baseUrl: 'https://node.example',
      transport: () =>
        Promise.resolve(new Response(endless, { headers: { 'content-type': 'application/json' }, status })),
    });
    const ended = caller.call({ method: 'GET', name: 'test', path: '/', response: { type: 'json' } });
    await expect(ended).rejects.toBeInstanceOf(ResponseTooLargeError);
    expect(sent).toBeLessThan(limit + 15_000);
  });
});

// ─── Answers of a chain server ───

describe('T9/fuzz-rpc-answer', () => {
  const KEY = 'k3y-of-the-account';
  const URL_WITH_KEY = `https://rpc.example/v2/${KEY}?api-key=${KEY}`;
  const single = { id: '1', jsonrpc: '2.0', method: 'sendTransaction', params: [] };
  const attempt = createAttempt({ timeoutMs: 5_000, url: URL_WITH_KEY }, fetchTransport(URL_WITH_KEY));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Everything that a user could see of an error, with what caused it. */
  function shownOf(error: unknown): string {
    if (!(error instanceof Error)) return '';
    const data = error instanceof RpcError ? error.data : undefined;
    const text = JSON.stringify(data, (_, value: unknown) => (typeof value === 'bigint' ? value.toString() : value));
    return [error.message, error.stack, text, shownOf(error.cause)].join('\n');
  }

  async function answerTo(payload: unknown, status: number, body: string): Promise<unknown> {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status })));
    try {
      return await attempt({ payload });
    } catch (error) {
      if (!(error instanceof RpcError || error instanceof RpcLostError)) throw error;
      return error;
    }
  }

  // The key goes to the server with every request, and a server can say it back: "invalid key: …". So the bare key has to
  // be hidden too, not only the whole address.
  it('is an answer or one of our errors, and no error shows the key', async () => {
    const part = fc.oneof(fc.jsonValue(), fc.constantFrom<fc.JsonValue[]>(URL_WITH_KEY, KEY, -32_002, 429, '1', 1));
    const error = fc.record({ code: part, data: part, message: part }, { requiredKeys: [] });
    const item = fc.record({ error: fc.oneof(error, part), id: part, result: part }, { requiredKeys: [] });
    const body = fc.oneof(
      item.map((one) => JSON.stringify(one)),
      fc.array(item, { maxLength: 3 }).map((all) => JSON.stringify(all)),
      fc.json(),
      fc.string(),
      fc.constant(`<html>${URL_WITH_KEY}</html>`),
    );
    const payload = fc.constantFrom<unknown[]>(single, [single, { ...single, id: '2' }]);
    await fc.assert(
      fc.property(payload, fc.constantFrom(200, 400, 429, 503), body, async (sent, status, text) => {
        expect(shownOf(await answerTo(sent, status, text))).not.toContain(KEY);
      }),
      { numRuns: 2_000 },
    );
  });

  it('is one of our errors also when it is nested so deep that it can just be read', async () => {
    let refused = 0;
    for (let depth = 200; depth <= 6_000; depth += 25) {
      const deep = `${'['.repeat(depth)}${']'.repeat(depth)}`;
      const error = await answerTo(single, 200, `{"error":{"code":-32002,"message":"no","data":${deep}}}`);
      // What could be read keeps its code; the rest is a lost answer.
      if (error instanceof RpcError) expect(error.code).toBe(-32_002);
      else expect(error).toBeInstanceOf(RpcLostError);
      refused += error instanceof RpcError ? 1 : 0;
    }
    expect(refused).toBeGreaterThan(5);
  });

  // How deep is too deep differs by runtime, so here the error comes for certain.
  it('keeps the code when the data cannot be written again', async () => {
    const write = JSON.stringify.bind(JSON) as (...given: unknown[]) => string;
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation((...given: unknown[]) => {
      if (Array.isArray(given[0])) throw new RangeError('Maximum call stack size exceeded');
      return write(...given);
    });
    const error = await answerTo(single, 200, '{"error":{"code":-32002,"message":"no","data":[1]}}');
    spy.mockRestore();
    expect(error).toBeInstanceOf(RpcError);
    expect(error).toMatchObject({ code: -32_002, data: undefined });
  });

  it.each(LARGE)('ends with %s', { timeout: 60_000 }, async (_name, text) => {
    const answer = await answerTo(single, 200, text);
    expect(answer).toBeInstanceOf(RpcLostError);
  });

  // The transaction arrived, and only the answer cannot be read. Whoever hears "not sent" here pays twice.
  it.each([
    ['data nested deep', `{"error":{"code":-32002,"message":"no","data":${'['.repeat(1_500)}${']'.repeat(1_500)}}}`],
    ['data nested too deep to read', `{"error":{"code":-32602,"message":"no","data":${'['.repeat(100_000)}`],
    ['a number that is too large', '{"jsonrpc":"2.0","id":"1","result":1e999999999}'],
    ['a code that is none', '{"error":{"code":{"valueOf":1},"message":"no"}}'],
    ['a code in words', '{"error":{"code":"refused","message":"not sent"}}'],
    ['bytes', '\u0000\u0001\uFFFD'],
  ])('after a send, %s leaves the outcome open', async (_name, body) => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => {
      if (method === 'sendTransaction') return { arrives: true, body, status: 200 };
      return ['getEpochInfo', 'getSignatureStatuses'].includes(method) ? {} : undefined;
    };
    const client = newClient({ ...defaultRpcConfig('localnet'), url: fake.url });
    const sender = newSender({ confirmTimeoutMs: 1_000 }, { client });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(fake.signatures).toHaveLength(1);
  });
});

// ─── The queue in front of a public chain server ───

describe('T9/fuzz-queue', () => {
  const PUBLIC_LIMIT = 40;
  const SCAN = 'getProgramAccounts';
  const calls = fc.array(
    fc.record({
      atMs: fc.oneof(fc.constant(0), fc.nat(15_000)),
      lane: fc.constantFrom<Lane[]>('background', 'money', 'normal'),
      method: fc.constantFrom(READ, READ, READ, SEND, SCAN),
    }),
    { maxLength: 70, minLength: 30 },
  );

  beforeEach(useFakeClock);
  afterEach(() => {
    vi.useRealTimers();
  });

  // Each step of the fake clock is a turn of the event loop. An endless wait still fails: `run` counts the steps.
  it('every call gets its turn, and the server never has to refuse one', { timeout: 60_000 }, async () => {
    let waited = 0;
    await fc.assert(
      fc.property(calls, fc.nat(LIMIT_PERIOD_MS - 1), async (all, phaseMs) => {
        const counts = new Map<number, number>();
        // Counts as the public server does: this period, and the share of the last one that is left.
        const chain = fakeChain(
          (_, atMs) => {
            const period = Math.floor((atMs + phaseMs) / LIMIT_PERIOD_MS);
            const share = 1 - ((atMs + phaseMs) % LIMIT_PERIOD_MS) / LIMIT_PERIOD_MS;
            counts.set(period, (counts.get(period) ?? 0) + 1);
            const sum = (counts.get(period) ?? 0) + (counts.get(period - 1) ?? 0) * share;
            return sum > PUBLIC_LIMIT ? busy() : GOOD;
          },
          { limited: true },
        );
        const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
        const ended = all.map(({ atMs, lane, method }) => later(atMs).then(() => call(chain, method, { lane })));
        await run(Promise.all(ended));

        expect(chain.door.calls().every(({ result }) => result === 'ok')).toBe(true);
        expect(chain.arrivals).toHaveLength(all.length);
        expect(chain.door.waiting).toBe(0);
        const scans = chain.arrivals.filter(({ method }) => method === SCAN).map(({ atMs }) => atMs);
        const inOnePeriod = scans.map((from) => scans.filter((at) => at >= from && at < from + LIMIT_PERIOD_MS).length);
        expect(Math.max(0, ...inOnePeriod)).toBeLessThanOrEqual(LIMIT_BY_METHOD.get(SCAN) ?? 0);
        waited += all.length > LIMIT_TOTAL ? 1 : 0;
      }),
      { numRuns: 40 },
    );
    expect(waited).toBeGreaterThan(0);
  });
});
