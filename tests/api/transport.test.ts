import { describe, expect, it } from 'vitest';

import { parseRetryAfter, RETRY_BUDGET_MS, retryDelayMs } from '../../src/api/transport.js';

const NOW = new Date(1_700_000_000_000); // Tue, 14 Nov 2023 22:13:20 GMT
const LONGEST_MS = 9_223_372_036_000;

const first = { attempt: 1, budgetMs: RETRY_BUDGET_MS, retryAfterMs: undefined, status: 429 };

describe('T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter', () => {
  it.each([
    ['seconds', '3', 3000],
    ['zero', '0', 0],
    ['past date', 'Mon, 02 Jan 2006 15:04:05 GMT', 0],
    ['absent', '', 500],
    ['unparseable', 'soon', 500],
    ['negative', '-1', 500],
  ])('%s', (_, value, want) => {
    expect(retryDelayMs({ ...first, retryAfterMs: parseRetryAfter(value, NOW) })).toBe(want);
  });
});

describe('retryDelayMs', () => {
  it('doubles the wait and stops after five attempts', () => {
    const waits = [1, 2, 3, 4, 5].map((attempt) => retryDelayMs({ ...first, attempt }));
    expect(waits).toEqual([500, 1000, 2000, 4000, undefined]);
  });

  it.each([
    ['another status', { status: 503 }, undefined],
    ['no status', { status: undefined }, undefined],
    ['all of the budget', { retryAfterMs: 10_000 }, 10_000],
    ['more than the budget', { retryAfterMs: 10_001 }, undefined],
    ['the caller has more time', { remainingMs: 501 }, 500],
    ['the caller has just that time', { remainingMs: 500 }, undefined],
  ])('%s', (_, change, want) => {
    expect(retryDelayMs({ ...first, ...change })).toBe(want);
  });
});

describe('the date of a Retry-After', () => {
  it('is read in every month', () => {
    const start = new Date(Date.UTC(2026, 0, 1));
    for (let month = 0; month < 12; month += 1) {
      const at = new Date(Date.UTC(2026, month, 15, 1, 2, 3));
      expect(parseRetryAfter(at.toUTCString(), start)).toBe(at.getTime() - start.getTime());
    }
  });

  it.each([
    ['Tuesday, 31-Dec-68 00:00:00 GMT', Date.UTC(2068, 11, 31)],
    ['Wednesday, 01-Jan-69 00:00:00 GMT', Date.UTC(1969, 0, 1)],
    ['Friday, 01-Jan-71 00:00:00 GMT', Date.UTC(1971, 0, 1)],
  ])('%s has the century that Go gives it', (value, want) => {
    const now = new Date(Date.UTC(1960, 0, 1));
    expect(parseRetryAfter(value, now)).toBe(want - now.getTime());
  });

  it.each(['Tue, 14 Nov 2023 22:13:30 GMT', 'Tuesday, 14-Nov-23 22:13:30 GMT', 'Tue Nov 14 22:13:30 2023'])(
    'nothing may stand before or after it: %s',
    (value) => {
      expect(parseRetryAfter(value, NOW)).toBe(10_000);
      expect(parseRetryAfter(`1${value}`, NOW)).toBeUndefined();
      expect(parseRetryAfter(`${value}1`, NOW)).toBeUndefined();
    },
  );
});

describe('T1/go/api/fuzz/FuzzParseRetryAfter', () => {
  it.each([
    ['', undefined],
    ['0', 0],
    ['2', 2000],
    ['-1', undefined],
    ['+1', undefined],
    ['1.5', undefined],
    [' 1', undefined],
    ['0x10', undefined],
    ['18446744073709551615', LONGEST_MS],
    ['99999999999999999999999', LONGEST_MS],
    ['Fri, 31 Dec 9999 23:59:59 GMT', Date.UTC(9999, 11, 31, 23, 59, 59) - NOW.getTime()],
    ['Fri, 31 Dec 1999 23:59:59 GMT', 0],
    ['Tue, 14 Nov 2023 22:13:30 GMT', 10_000],
    ['Tuesday, 14-Nov-23 22:13:30 GMT', 10_000],
    ['Tue Nov 14 22:13:30 2023', 10_000],
    ['Sunday, 06-Nov-94 08:49:37 GMT', 0],
    ['Sun Nov  6 08:49:37 1994', 0],
    ['Mon, 01 Jan 0001 00:00:00 GMT', 0],
    ['Thu, 31 Feb 2030 00:00:00 GMT', undefined],
    ['Thu, 01 Foo 2030 00:00:00 GMT', undefined],
    ['Thu, 01 Jan 2030 25:00:00 GMT', undefined],
    ['2030-01-01', undefined],
    ['Tue, 14 Nov 2023 22:13:30 +0100', undefined],
  ])('%j is %s', (value, want) => {
    expect(parseRetryAfter(value, NOW)).toBe(want);
  });

  it('never gives less than 0 or something that is no number', () => {
    const random = (end: number): number => Math.floor(Math.random() * end);
    const letters = ' 0123456789,:-+GMTonFriDec';
    const farthestMs = 253_402_300_800_000; // the year 10000
    for (let round = 0; round < 20_000; round += 1) {
      // A good value with one letter changed, now and then: other text hardly ever gets past the first check.
      const good = round % 2 === 0 ? new Date(random(farthestMs)).toUTCString() : random(2 ** 40).toString();
      const at = random(good.length);
      const value =
        round % 3 === 0 ? good : good.slice(0, at) + letters.charAt(random(letters.length)) + good.slice(at + 1);
      const delayMs = parseRetryAfter(value, NOW);
      if (delayMs !== undefined && !(delayMs >= 0 && delayMs < Infinity)) expect.fail(`${value}: ${String(delayMs)}`);
    }
  });
});
