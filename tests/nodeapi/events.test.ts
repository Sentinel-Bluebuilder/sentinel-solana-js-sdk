import { describe, expect, it } from 'vitest';

import { InvalidResponseError } from '../../src/api/schema.js';
import { decodeEvent } from '../../src/nodeapi/events.js';
import * as nodeapi from '../../src/nodeapi/nodeapi.js';
import { damaged } from '../support/damage.js';
import { LARGE, POSITION } from './fixtures.js';

const { EVENT_CLOSED, EVENT_VOUCHER_REQUEST } = nodeapi;

const event = (name: string, data: string): Parameters<typeof decodeEvent>[0] => ({
  data: new TextEncoder().encode(data),
  isComment: false,
  name,
});

describe('T1/go/nodeapi/events/TestDecodeEvent', () => {
  it('closed', () => {
    expect(decodeEvent(event(EVENT_CLOSED, '{"reason":"idle"}'))).toEqual({
      data: { reason: nodeapi.REASON_IDLE },
      name: EVENT_CLOSED,
    });
  });

  it('voucher request', () => {
    expect(decodeEvent(event(EVENT_VOUCHER_REQUEST, POSITION))).toMatchObject({
      data: {
        consumption: { owedBaseUnits: LARGE, usage: { rxBytes: 1n, seconds: 2n, txBytes: 3n } },
        ledger: { basis: 'per_gb', escrowBaseUnits: 10n, status: 'open' },
      },
      name: EVENT_VOUCHER_REQUEST,
    });
  });

  it.each([
    ['closed case variant key', EVENT_CLOSED, '{"reason":"idle","REASON":"\\u001b[31mpwned\\nline2"}'],
    ['closed unknown reason', EVENT_CLOSED, '{"reason":"boom"}'],
    ['voucher request negative owed', EVENT_VOUCHER_REQUEST, POSITION.replace('9007199254740993', '-1')],
    ['malformed json', EVENT_CLOSED, '{'],
    ['the data of another event', EVENT_VOUCHER_REQUEST, '{"reason":"idle"}'],
  ])('refuses: %s', (_, name, data) => {
    expect(() => decodeEvent(event(name, data))).toThrow(InvalidResponseError);
  });

  it('names the event in the error', () => {
    const name = 'invalid response: closed event: at /reason: ';
    expect(() => decodeEvent(event(EVENT_CLOSED, '{"reason":"boom"}'))).toThrow(name);
    expect(() => decodeEvent(event(EVENT_VOUCHER_REQUEST, '{'))).toThrow('invalid response: voucher_request event: ');
  });

  it('unknown name', () => {
    expect(decodeEvent(event('mystery', '{}'))).toBeUndefined();
    expect(decodeEvent(event('', '{'))).toBeUndefined();
  });

  it('comment', () => {
    expect(decodeEvent({ ...event(EVENT_CLOSED, 'ping'), isComment: true })).toBeUndefined();
  });
});

describe('T1/go/nodeapi/events/TestDecodeEvent_BoundsErrorText', () => {
  it('shows a short text without control characters', () => {
    const run = (): unknown => decodeEvent(event(EVENT_CLOSED, `{"reason":"${'\\u001b'.repeat(100_000)}"}`));
    expect(run).toThrow(InvalidResponseError);
    // eslint-disable-next-line no-control-regex -- control characters are what must not be there
    expect(run).toThrow(/^[^\u0000-\u001f]{1,400}$/);
  });
});

describe('T1/go/nodeapi/fuzz/FuzzDecodeEvent', () => {
  it.each([
    [EVENT_CLOSED, '{"reason":"idle","reason":"closed by operator"}'],
    [EVENT_CLOSED, 'null'],
    [EVENT_VOUCHER_REQUEST, '{"consumption":{"owed_base_units":1e30}}'],
    [EVENT_VOUCHER_REQUEST, POSITION.replace('9007199254740993', '1e30')],
  ])('refuses %s %s', (name, data) => {
    expect(() => decodeEvent(event(name, data))).toThrow(InvalidResponseError);
  });

  it('refuses a damaged event with its own error, or reads it', () => {
    let read = 0;
    for (let round = 0; round < 5000; round += 1) {
      const data = damaged(POSITION);
      try {
        if (decodeEvent(event(EVENT_VOUCHER_REQUEST, data)) !== undefined) read += 1;
      } catch (error) {
        if (!(error instanceof InvalidResponseError)) throw new Error(data, { cause: error });
      }
    }
    expect(read).toBeGreaterThan(0);
  });
});
