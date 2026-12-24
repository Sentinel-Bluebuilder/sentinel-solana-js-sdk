import { HTTP_TOO_MANY_REQUESTS } from '../core/http-status.js';

const MAX_SECONDS = 9_223_372_036n; // the longest time.Duration of Go
const MS_PER_SECOND = 1000;
const RETRY_ATTEMPTS = 5;
const RETRY_BASE_DELAY_MS = 500;
const RETRY_GROWTH = 2;

/** How long all waits between the attempts of one request may last together. */
export const RETRY_BUDGET_MS = 10_000;

const CENTURY = 100;
const FIRST_YEAR_OF_1900S = 69;
const YEAR_1900 = 1900;
const YEAR_2000 = 2000;
const DATE_DIGITS = 2;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// The three forms that HTTP allows, as in Go: IMF-fixdate, RFC 850 and asctime. `Date.parse` takes far more than that.
const DATE_FORMS = [
  /^[a-z]{3}, (?<day>\d{2}) (?<month>[a-z]{3}) (?<year>\d{4}) (?<time>\d{2}:\d{2}:\d{2}) GMT$/i,
  /^[a-z]+day, (?<day>\d{2})-(?<month>[a-z]{3})-(?<year>\d{2}) (?<time>\d{2}:\d{2}:\d{2}) GMT$/i,
  /^[a-z]{3} (?<month>[a-z]{3}) {1,2}(?<day>\d{1,2}) (?<time>\d{2}:\d{2}:\d{2}) (?<year>\d{4})$/i,
];

/** The server sent the request somewhere else. It is not followed: it may hold a key or a signature. */
export class UnexpectedRedirectError extends Error {
  override readonly name = 'UnexpectedRedirectError';

  constructor(detail?: string, options?: ErrorOptions) {
    super(`unexpected redirect${detail === undefined ? '' : `: ${detail}`}`, options);
  }
}

/** The server answered with an HTTP status that says nothing more. */
export class UnexpectedStatusError extends Error {
  override readonly name = 'UnexpectedStatusError';
  readonly status: number;

  constructor(status: number, options?: ErrorOptions) {
    super(`unexpected status ${status.toString()}`, options);
    this.status = status;
  }
}

/** One attempt that ended, and what is left for more. */
export interface RetryState {
  /** From 1. */
  readonly attempt: number;
  readonly budgetMs: number;
  /** What the caller still has, or undefined when nobody set a deadline. */
  readonly remainingMs?: number | undefined;
  /** What the server asked for, or undefined when it asked for nothing readable. */
  readonly retryAfterMs: number | undefined;
  readonly status: number | undefined;
}

/** Reads a Retry-After header, a number of seconds or a date, as milliseconds from now. */
export function parseRetryAfter(value: string, now: Date): number | undefined {
  if (/^\d+$/.test(value)) {
    const seconds = BigInt(value);
    return Number(seconds < MAX_SECONDS ? seconds : MAX_SECONDS) * MS_PER_SECOND;
  }

  const at = parseHttpDate(value);
  return at === undefined ? undefined : Math.max(at - now.getTime(), 0);
}

/** The wait before the next attempt, or undefined when there is none: only a 429 is repeated. */
export function retryDelayMs(state: RetryState): number | undefined {
  if (state.status !== HTTP_TOO_MANY_REQUESTS || state.attempt >= RETRY_ATTEMPTS) return undefined;

  const delayMs = state.retryAfterMs ?? RETRY_BASE_DELAY_MS * RETRY_GROWTH ** (state.attempt - 1);
  if (delayMs > state.budgetMs) return undefined;
  if (state.remainingMs !== undefined && state.remainingMs <= delayMs) return undefined;
  return delayMs;
}

function fullYear(text: string): number {
  const year = Number(text);
  if (year >= CENTURY) return year;
  return year >= FIRST_YEAR_OF_1900S ? YEAR_1900 + year : YEAR_2000 + year;
}

function parseHttpDate(value: string): number | undefined {
  const groups = DATE_FORMS.map((form) => form.exec(value)?.groups).find((found) => found !== undefined);
  if (groups === undefined) return undefined;

  const { day = '', month = '', time = '', year = '' } = groups;
  const monthNumber = (MONTHS.indexOf(month.toLowerCase()) + 1).toString().padStart(DATE_DIGITS, '0');
  const date = `${fullYear(year).toString()}-${monthNumber}-${day.padStart(DATE_DIGITS, '0')}`;
  const at = Date.parse(`${date}T${time}Z`);

  // A day that the month does not have rolls over to the next month.
  return Number.isNaN(at) || !new Date(at).toISOString().startsWith(date) ? undefined : at;
}
