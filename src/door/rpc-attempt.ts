// One request to the chain server: what the Go SDK leaves to its JSON-RPC library, `attemptTransport` and `redactingRPC`.

import { isSolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR } from '@solana/kit';
import type { RpcTransport } from '@solana/kit';
import { parseJsonWithBigInts, stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { parseRetryAfter } from '../api/transport.js';
import { checkTime } from '../validate/validate.js';
import type { Answer, Attempt } from './door.js';
import { RpcError, RpcLostError } from './rpc-error.js';

const HTTP_FIRST_ERROR = 400;
const MAX_CAUSES = 8;

/** What the system was doing when no connection was made: looking up the name, or connecting. */
const CONNECT_CALLS: readonly unknown[] = ['connect', 'getaddrinfo'];
const CONNECT_TIMEOUT = 'UND_ERR_CONNECT_TIMEOUT';
const HIDDEN = '***';
/**
 * A part of an address with this many characters can be a key; a shorter one is a word like `v2`. So a shorter key is
 * shown when a server repeats it alone, without its address.
 */
const MIN_KEY_LENGTH = 8;

/**
 * The transports made here. Only their errors can prove that a send never went out: one of an app may ask two servers, and
 * then the refusal of the second hides that the first has the transaction.
 */
export const ownTransports = new WeakSet();

/** Where a request goes, and how long it may take. */
export interface AttemptConfig {
  /** For one request, not for a whole call with its repeats. */
  readonly timeoutMs: number;
  readonly url: string;
}

/** An answer that `fetch` brought, with what the headers say. Any other transport gives the body alone. */
class HttpAnswer implements Answer {
  readonly body: unknown;
  readonly retryAfterMs: number | undefined;
  readonly status: number;

  constructor(body: unknown, response: Response) {
    this.body = body;
    this.retryAfterMs = retryAfterOf(response.headers);
    this.status = response.status;
  }
}

/** Takes the address, and with it the key of the account, out of a text. */
export type Clean = (text: string) => string;

type JsonObject = Readonly<Record<string, unknown>>;

/** `fetch` refuses an address with a user and a password in it, so they go into the header that they stand for. */
export function addressOf(url: string): {
  readonly address: string;
  readonly headers: Readonly<Record<string, string>>;
} {
  const headers = { accept: 'application/json', 'content-type': 'application/json; charset=utf-8' };
  const parsed = new URL(url);
  const { password, username } = parsed;
  if (username === '' && password === '') return { address: url, headers };

  parsed.username = '';
  parsed.password = '';
  const bytes = new TextEncoder().encode(`${decodeURIComponent(username)}:${decodeURIComponent(password)}`);
  const authorization = `Basic ${btoa(String.fromCharCode(...bytes))}`;
  return { address: parsed.href, headers: { ...headers, authorization } };
}

/** `secrets` are texts that the caller sends besides the address, for example a key in a header. */
export function cleaner(url: string, secrets: readonly string[] = []): Clean {
  const { href, password, pathname, search, searchParams, username } = new URL(url);
  const redacted = redactUrl(url);
  const whole = [url, href].filter((form) => form !== redacted && form !== `${redacted}/`);
  // A server may also repeat the key alone.
  const keys = [...pathname.split('/'), ...searchParams.values()].filter((form) => form.length >= MIN_KEY_LENGTH);
  const parts = [`${pathname}${search}`, search, pathname, password, username, ...keys, ...secrets].filter(
    (form) => form.length > 1,
  );

  return (text) => {
    const shown = whole.reduce((rest, form) => rest.replaceAll(form, redacted), text);
    return parts.reduce((rest, form) => rest.replaceAll(form, HIDDEN), shown);
  };
}

/** Makes requests with a time limit. The error of a failed one has typed parts and does not show the address. */
export function createAttempt({ timeoutMs, url }: AttemptConfig, transport: RpcTransport): Attempt {
  checkTime('timeoutMs', timeoutMs);
  const clean = cleaner(url);

  return async ({ payload, signal }) => {
    const calling = `calling ${describe(payload)} at ${redactUrl(url)}`;
    const limit = new AbortController();
    const timer = setTimeout(() => {
      limit.abort();
    }, timeoutMs);
    const either = signal ? AbortSignal.any([signal, limit.signal]) : limit.signal;

    try {
      // The race ends the wait also when the transport does not look at the signal.
      const answer = await Promise.race([transport<unknown>({ payload, signal: either }), whenAborted(either)]);
      return readAnswer(payload, answer instanceof HttpAnswer ? answer : { body: answer }, calling);
    } catch (error) {
      if (!(error instanceof RpcError)) {
        signal?.throwIfAborted();
        if (limit.signal.aborted) {
          throw new RpcLostError(`${calling}: no answer in ${timeoutMs.toString()} ms`, { timedOut: true });
        }
      }
      throw typedError(error, calling, clean);
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * Sends JSON with `fetch`, and keeps every integer exact. It follows no redirect: when nobody answers at the new address,
 * that would read as proof that nothing was sent, but the first server had the transaction.
 */
export function fetchTransport(url: string): RpcTransport {
  const { address, headers } = addressOf(url);

  return async <TResponse>({ payload, signal }: Parameters<RpcTransport>[0]) => {
    const response = await fetch(address, {
      body: stringifyJsonWithBigInts(payload),
      headers,
      method: 'POST',
      redirect: 'manual',
      signal: signal ?? null,
    });
    const text = await response.text();

    return new HttpAnswer(parseBody(text), response) as TResponse;
  };
}

/**
 * Without a connection no server has taken the request. With several addresses every one must have failed. The `fetch` of
 * Node asks once more by itself after a 421, and it can be this second connection that failed. That still counts: a 421
 * says that the server does not handle the request.
 */
export function neverConnected(error: unknown, depth = 0): boolean {
  // An error can be its own cause.
  if (!(error instanceof Error) || depth >= MAX_CAUSES) return false;
  if ('errors' in error && Array.isArray(error.errors)) {
    return error.errors.length > 0 && error.errors.every((one) => neverConnected(one, depth + 1));
  }
  if ('syscall' in error) return CONNECT_CALLS.includes(error.syscall);
  if ('code' in error && error.code === CONNECT_TIMEOUT) return true;
  return neverConnected(error.cause, depth + 1);
}

/** Keeps only the scheme and the host: a path or a query often holds the key of the account. */
export function redactUrl(raw: string): string {
  if (!URL.canParse(raw)) return '';
  const { host, protocol } = new URL(raw);
  return `${protocol}//${host}`;
}

/** The same error, or a copy without the address when a text in it shows the address. */
function cleanCause(error: unknown, clean: Clean, depth = 0): unknown {
  if (!(error instanceof Error) || depth >= MAX_CAUSES) return undefined;

  const cause = cleanCause(error.cause, clean, depth + 1);
  const texts = [error.message, error.stack ?? ''];
  if (cause === error.cause && texts.every((text) => clean(text) === text)) return error;

  const copy = new Error(clean(error.message), cause === undefined ? undefined : { cause });
  copy.name = error.name;
  return copy;
}

/** Undefined when it is nested too deep to be written again: the code and the message still say what happened. */
function cleanData(data: unknown, clean: Clean): unknown {
  try {
    return data === undefined ? undefined : parseBody(clean(stringifyJsonWithBigInts(data)));
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

function describe(payload: unknown): string {
  if (Array.isArray(payload)) return `a batch of ${payload.length.toString()}`;
  return isObject(payload) && typeof payload['method'] === 'string' ? payload['method'] : 'the server';
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Undefined when the text is no JSON, for example the error page of a proxy. */
function parseBody(text: string): unknown {
  try {
    return parseJsonWithBigInts(text);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

function readAnswer(payload: unknown, answer: Answer, calling: string): Answer {
  const { body, retryAfterMs, status } = answer;
  if (Array.isArray(payload)) {
    if (Array.isArray(body) && body.length > 0)
      return { ...answer, body, refusals: readRefusals(payload, body, answer) };
  } else if (isObject(body)) {
    if (isObject(body['error'])) throw readError(body['error'], answer);
    if ('result' in body) return { ...answer, body };
  }

  if (status !== undefined && status >= HTTP_FIRST_ERROR) {
    throw new RpcError(`${calling}: HTTP ${status.toString()}`, { retryAfterMs, status });
  }
  const shown = status === undefined ? '' : `, HTTP ${status.toString()}`;
  throw new RpcLostError(`${calling}: the answer is not JSON-RPC${shown}`, { status });
}

/** The message is the server's alone: a method name in it could be taken for something that the server said. */
function readError({ code, data, message }: JsonObject, { retryAfterMs, status }: Answer): RpcError {
  const text = typeof message === 'string' ? message : 'no message';
  return new RpcError(text, { code: Number(code ?? 0), data, retryAfterMs, status });
}

/** The errors in the order of the calls. They are matched by the text of the id: an answer may hold it in another type. */
function readRefusals(payload: readonly unknown[], body: readonly unknown[], answer: Answer): (RpcError | undefined)[] {
  const byId = new Map<string, RpcError>();
  for (const item of body) {
    if (isObject(item) && isObject(item['error'])) byId.set(String(item['id']), readError(item['error'], answer));
  }
  return payload.map((item) => (isObject(item) ? byId.get(String(item['id'])) : undefined));
}

function retryAfterOf(headers: Headers): number | undefined {
  return parseRetryAfter(headers.get('retry-after') ?? '', new Date());
}

function typedError(error: unknown, calling: string, clean: Clean): Error {
  if (error instanceof RpcError) {
    const { code, retryAfterMs, status } = error;
    const data = cleanData(error.data, clean);
    return new RpcError(clean(error.message), {
      cause: cleanCause(error.cause, clean),
      code,
      data,
      retryAfterMs,
      status,
    });
  }
  if (error instanceof RpcLostError) {
    const { neverConnected: unsent, status, timedOut } = error;
    const cause = cleanCause(error.cause, clean);
    return new RpcLostError(clean(error.message), { cause, neverConnected: unsent, status, timedOut });
  }

  const cause = cleanCause(error, clean);
  if (isSolanaError(error, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    const { headers, statusCode: status } = error.context;
    const retryAfterMs = retryAfterOf(headers);
    return new RpcError(`${calling}: HTTP ${status.toString()}`, { cause, retryAfterMs, status });
  }

  const inner = error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : '';
  const text = error instanceof Error ? `${error.message}${inner}` : 'the transport failed';
  return new RpcLostError(`${calling}: ${clean(text)}`, { cause, neverConnected: neverConnected(error) });
}

function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const abort = (): void => {
      reject(signal.reason as Error);
    };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}
