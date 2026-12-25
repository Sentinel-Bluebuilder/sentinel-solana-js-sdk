import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as errors from '../../src/api/error.js';
import { UnexpectedStatusError } from '../../src/api/transport.js';

const { API_ERRORS, ApiError, parseError } = errors;

const envelope = (code: unknown, message: unknown): Uint8Array => bytes(JSON.stringify({ error: { code, message } }));

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('T1/go/api/error/TestCodes', () => {
  it('knows the codes, their status and their message', () => {
    expect(API_ERRORS.prepay_below_minimum).toEqual({ httpStatus: 402, message: 'prepay below node minimum' });
    expect(Object.keys(API_ERRORS)).toHaveLength(24);
    expect(API_ERRORS).toHaveProperty('channel_node_stale');
    expect(API_ERRORS).toHaveProperty('conflict');
    expect(API_ERRORS).not.toHaveProperty('credit_exhausted');
  });

  it('shows the code and the message', () => {
    const error = new ApiError({ code: 'prepay_below_minimum', ...API_ERRORS.prepay_below_minimum });
    expect(error.message).toBe('prepay_below_minimum: prepay below node minimum');
    expect(error).toMatchObject({ code: 'prepay_below_minimum', detail: 'prepay below node minimum', httpStatus: 402 });
  });

  it.each(['nodeapi', 'providerapi'])('knows every code of %s', (name) => {
    const text = readFileSync(new URL(`../../openapi/${name}.yaml`, import.meta.url), 'utf8');
    const list = /\n {4}ErrorCode:\n(?: {6}.*\n)*? {6}enum:\n((?: {8}- .*\n)+)/.exec(text)?.[1] ?? '';
    const codes = list.match(/[a-z_]+/g) ?? [];
    expect(codes.length).toBeGreaterThan(20);
    expect(codes.filter((code) => !Object.hasOwn(API_ERRORS, code))).toEqual([]);
  });
});

describe('T1/go/api/error/TestParseError', () => {
  it.each([
    ['known code', envelope('session_not_found', 'gone'), 404, 'session_not_found'],
    ['unknown code', envelope('made_up', 'x'), 502, 'made_up'],
    ['finer code', envelope('invalid_ticket', 'plan provider did not answer'), 401, 'provider_unreachable'],
    [
      'stale',
      envelope('invalid_ticket', 'ticket request is stale: check the device clock'),
      403,
      'ticket_request_stale',
    ],
    ['plain invalid_ticket', envelope('invalid_ticket', 'no'), 401, 'invalid_ticket'],
    ['the text with another code', envelope('conflict', 'plan provider did not answer'), 409, 'conflict'],
    ['longest message', envelope('internal', 'a'.repeat(256)), 500, 'internal'],
    ['longest code', envelope('a'.repeat(64), 'x'), 500, 'a'.repeat(64)],
  ])('%s', (_, body, status, code) => {
    const error = parseError(status, body);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code, httpStatus: status });
  });

  it.each([
    ['malformed code', envelope('Made Up', 'x')],
    ['code too long', envelope('a'.repeat(65), 'x')],
    ['code is a number', envelope(5, 'x')],
    ['long message', envelope('session_not_found', 'a'.repeat(257))],
    ['control byte', envelope('session_not_found', 'a\u001bb')],
    ['no message', bytes('{"error":{"code":"internal"}}')],
    ['error is null', bytes('{"error":null}')],
    ['error is a text', bytes('{"error":"internal"}')],
    ['null', bytes('null')],
    ['not json', bytes('not json')],
    ['empty', bytes('')],
  ])('%s', (_, body) => {
    const error = parseError(502, body);
    expect(error).toBeInstanceOf(UnexpectedStatusError);
    expect(error.message).toBe('unexpected status 502');
  });
});

describe('T1/go/api/fuzz/FuzzParseError', () => {
  const SHOWABLE = /^[\x20-\x7e]{1,384}$/;

  it.each([
    [429, '{"error":{"code":"rate_limited","message":"slow down"}}', 'rate_limited: slow down'],
    [
      401,
      '{"error":{"code":"invalid_ticket","message":"provider unreachable"}}',
      'invalid_ticket: provider unreachable',
    ],
    [500, '{"error":{"code":"x\\u001b[31m","message":"a"}}', 'unexpected status 500'],
    [500, '{"error":{"code":"internal","message":"a\\nb"}}', 'unexpected status 500'],
    [502, '<html>', 'unexpected status 502'],
    [0, 'null', 'unexpected status 0'],
  ])('status %i with %s', (status, body, want) => {
    expect(parseError(status, bytes(body)).message).toBe(want);
  });

  it('gives a short text that can be shown, whatever the body is', () => {
    const random = (end: number): number => Math.floor(Math.random() * end);
    const parts = [
      '{',
      '}',
      '"',
      ':',
      ',',
      '\\u001b',
      '\u001b',
      '\n',
      'ü',
      'error',
      'code',
      'message',
      '"internal"',
      'null',
      '1',
    ];
    const seeds = [
      '{"error":{"code":"internal","message":"x"}}',
      `{"error":{"code":"internal","message":"${'a'.repeat(300)}"}}`,
      '{"error":{"code":"internal","message":"a\\u001b[31m"}}',
      '{"error":{"code":"a\\nb","message":"x"}}',
      '[]',
    ];
    for (let round = 0; round < 5000; round += 1) {
      const seed = seeds[round % seeds.length] ?? '';
      const at = random(seed.length + 1);
      const body =
        round < seeds.length ? seed : seed.slice(0, at) + (parts[random(parts.length)] ?? '') + seed.slice(at);
      const text = parseError(random(1000), bytes(body)).message;
      if (!SHOWABLE.test(text)) throw new Error(JSON.stringify({ body, text }));
    }
    expect(seeds.map((seed) => parseError(500, bytes(seed)) instanceof ApiError)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('T1/go/api/error/TestParseError_PrepayBelowMinimum', () => {
  it('reads what a node writes', () => {
    const { httpStatus, message } = API_ERRORS.prepay_below_minimum;
    expect(parseError(httpStatus, envelope('prepay_below_minimum', message))).toMatchObject({
      code: 'prepay_below_minimum',
      httpStatus,
    });
  });
});

describe('errors that share a code', () => {
  it.each([
    ['CHAIN_BUSY', errors.CHAIN_BUSY, 'rate_limited'],
    ['PLAN_DATA_RESERVED', errors.PLAN_DATA_RESERVED, 'invalid_ticket'],
    ['TICKET_USED_UP', errors.TICKET_USED_UP, 'invalid_ticket'],
  ] as const)('%s keeps the code %s', (_, { code, httpStatus, message }, want) => {
    const error = parseError(httpStatus, envelope(code, message));
    expect(error).toMatchObject({ code: want, detail: message, httpStatus: API_ERRORS[want].httpStatus });
  });
});
