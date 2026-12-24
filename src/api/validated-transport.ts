import type { MessagePartialSigner } from '@solana/kit';

import { applyRequestSignature, signRequest } from '../auth/request.js';
import { inStep } from '../core/wrap-error.js';
import { checkTime } from '../validate/validate.js';
import { CODE_PATTERN, MAX_ERROR_MESSAGE_BYTES, parseError } from './error.js';
import { parseAddr, validatePublicAddr } from './public-addr.js';
import { atPlace, decodeJson, InvalidResponseError, type Schema } from './schema.js';
import {
  parseRetryAfter,
  RETRY_BUDGET_MS,
  retryDelayMs,
  UnexpectedRedirectError,
  UnexpectedStatusError,
} from './transport.js';

const DEFAULT_TIMEOUT_MS = 15_000;
const EVENT_STREAM_MEDIA_TYPE = 'text/event-stream';
const HTTP_BAD_REQUEST = 400;
const HTTP_MULTIPLE_CHOICES = 300;
const HTTP_NO_CONTENT = 204;
const HTTP_OK = 200;
const HTTP_TOO_MANY_REQUESTS = 429;
const JSON_MEDIA_TYPE = 'application/json';
/** An error is a code and a short message. Reading JSON is slow, so nobody can make the caller read much more. */
const MAX_ERROR_BODY_BYTES = 16_384;
const RETRY_AFTER = 'retry-after';

/** The largest answer that is read, unless the caller sets less. */
export const MAX_RESPONSE_BODY_BYTES = 1_048_576;

/** The form of an error answer. A code outside the list of this version is taken: a newer peer may add one. */
const ERROR_SCHEMA: Schema = {
  isClosed: true,
  properties: {
    error: {
      isClosed: true,
      properties: {
        code: { pattern: CODE_PATTERN, type: 'string' },
        message: { maxLength: MAX_ERROR_MESSAGE_BYTES, pattern: /^[\x20-\x7e]*$/, type: 'string' },
      },
      required: ['code', 'message'],
      type: 'object',
    },
  },
  required: ['error'],
  type: 'object',
};

/** No answer came in time. The server may have done what was asked all the same. */
export class ApiTimeoutError extends Error {
  override readonly name = 'ApiTimeoutError';

  constructor(call: string, timeoutMs: number) {
    super(`${call}: no answer in ${timeoutMs.toString()} ms`);
  }
}

/** The certificate of the server must be checked, and the transport in use cannot do that. */
export class PinUnsupportedError extends Error {
  override readonly name = 'PinUnsupportedError';

  constructor() {
    super('fetch cannot check a pinned certificate: give a transport that can');
  }
}

/** The answer is larger than what is read. */
export class ResponseTooLargeError extends Error {
  override readonly name = 'ResponseTooLargeError';

  constructor(detail: string) {
    super(`response too large: ${detail}`);
  }
}

/** One call of an API. */
export interface ApiCall {
  /** JSON that is written already. */
  readonly body?: Uint8Array | undefined;
  readonly method: string;
  /** For errors. */
  readonly name: string;
  /** From the root of the server, with everything escaped that needs it. */
  readonly path: string;
  /** What is undefined is left out. As in Go it is not signed, and no error shows it. */
  readonly query?: Readonly<Record<string, string | undefined>>;
}

export interface ApiCallerOptions extends ClientOptions {
  /** `https://host:port` */
  readonly baseUrl: string;
  readonly fingerprint?: string | undefined;
  /** The largest good answer that is read; `MAX_RESPONSE_BODY_BYTES` when it is not given. */
  readonly maxResponseBytes?: number | undefined;
  /** Signs every request. */
  readonly signer?: MessagePartialSigner | undefined;
}

/** What a single call can be given. */
export interface CallOptions {
  /** Ends the call, and also a stream that it gave. */
  readonly signal?: AbortSignal | undefined;
}

/** How a client reaches its server. */
export interface ClientOptions {
  /**
   * Also takes a server whose address is an IP address in a private or reserved network. Without it such an address is
   * refused before anything is sent. A name that leads to one is not seen here, only by a transport that looks it up.
   */
  readonly allowPrivateAddress?: boolean | undefined;
  /** For a call with all its repeats; for a stream, until it begins. 15 seconds when it is not given. */
  readonly timeoutMs?: number | undefined;
  /** `fetch` when it is not given. */
  readonly transport?: HttpTransport | undefined;
}

/** A request as it goes out. */
export interface HttpRequest {
  readonly body: Uint8Array | undefined;
  /**
   * The SHA-256 of the certificate that the server must show, in hexadecimal. A transport that cannot check it must
   * throw. When it is undefined the certificate proves nothing, and what the server says is proved by its signature.
   */
  readonly fingerprint: string | undefined;
  readonly headers: Headers;
  readonly method: string;
  readonly signal: AbortSignal;
  readonly url: string;
}

/** Makes one request. It must not follow a redirect and must not repeat anything. */
export type HttpTransport = (request: HttpRequest) => Promise<Response>;

/** What one request came to: the value of a good answer, or a refusal in the form of the API. */
type Answer<T> =
  { readonly value: T } | { readonly failure: Error; readonly retryAfter: string; readonly status: number };

/** The status of a good answer, and how its value is read. */
interface Good<T> {
  readonly read: (response: Response) => Promise<T>;
  readonly status: number;
}

interface Limits {
  readonly deadline: number;
  readonly signal: AbortSignal;
}

/** Makes the calls of one server: signs them, repeats them after a 429, and checks every answer. */
export class ApiCaller {
  readonly #options: ApiCallerOptions;
  readonly #timeoutMs: number;
  readonly #transport: HttpTransport;

  constructor(options: ApiCallerOptions) {
    if (options.allowPrivateAddress !== true) refusePrivate(options.baseUrl);
    this.#options = options;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    checkTime('timeoutMs', this.#timeoutMs);
    this.#transport = options.transport ?? fetchHttp;
  }

  /** A call that is answered with JSON. */
  call<T>(call: ApiCall & { readonly response: Schema<T> }, options?: CallOptions): Promise<T> {
    const read = async (response: Response): Promise<T> => {
      requireJson(response.headers);
      return decodeJson(call.response, await readBody(response, placeOf(call), this.#options.maxResponseBytes));
    };
    return this.#inTime(call, options, (limits) => this.#send(call, { read, status: HTTP_OK }, limits));
  }

  /** A call that is answered with nothing. */
  callEmpty(call: ApiCall, options?: CallOptions): Promise<void> {
    const good = { read: () => Promise.resolve(), status: HTTP_NO_CONTENT };
    return this.#inTime(call, options, (limits) => this.#send(call, good, limits));
  }

  /** A call that is answered with events. */
  stream(call: ApiCall, options?: CallOptions): Promise<ReadableStream<Uint8Array>> {
    const read = async (response: Response): Promise<ReadableStream<Uint8Array>> => {
      requireMediaType(response.headers, EVENT_STREAM_MEDIA_TYPE);
      return Promise.resolve(response.body ?? new Blob([]).stream());
    };
    return this.#inTime(call, options, (limits) => this.#send(call, { read, status: HTTP_OK }, limits));
  }

  /** Signs and makes one request. As in Go, a signed one says so in every error that is not a refusal. */
  async #attempt<T>(call: ApiCall, good: Good<T>, signal: AbortSignal): Promise<Answer<T>> {
    signal.throwIfAborted();
    const { body, method, path, query = {} } = call;
    const { baseUrl, fingerprint, signer } = this.#options;
    const url = new URL(`.${path}`, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    for (const [name, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(name, value);
    const headers = new Headers({ accept: `${JSON_MEDIA_TYPE}, ${EVENT_STREAM_MEDIA_TYPE}` });
    if (body) headers.set('content-type', JSON_MEDIA_TYPE);
    if (signer) {
      // The server checks the signature against the path without its escapes.
      const request = { body, method, path: decodeURIComponent(url.pathname) };
      const signature = await inStep('signing request', () => signRequest(signer, request, new Date()));
      applyRequestSignature(signature, headers);
    }

    // A signature can take long, and a transport may not look at the signal: nothing goes out for a call that has ended.
    signal.throwIfAborted();
    const request = { body, fingerprint, headers, method, signal, url: url.href };
    const exchange = (): Promise<Answer<T>> => this.#exchange(placeOf(call), good, request);
    return signer ? inStep('performing request', exchange) : exchange();
  }

  /** Makes the request and checks the answer. Throws when the answer is not in the form of the API. */
  async #exchange<T>(place: string, good: Good<T>, request: HttpRequest): Promise<Answer<T>> {
    const response = await this.#transport(request);
    const { headers, status, type } = response;
    // A browser does not show the status of a redirect, only that there is one.
    const isHidden = type === 'opaqueredirect';
    if (isHidden || (status >= HTTP_MULTIPLE_CHOICES && status < HTTP_BAD_REQUEST)) {
      discard(response);
      throw new UnexpectedRedirectError(isHidden ? place : `${place}: status ${status.toString()}`);
    }

    try {
      if (status === good.status) return { value: await good.read(response) };
      return { failure: await failureOf(response, place), retryAfter: headers.get(RETRY_AFTER) ?? '', status };
    } catch (error) {
      throw atPlace(place, error);
    }
  }

  async #inTime<T>({ name }: ApiCall, { signal }: CallOptions = {}, run: (limits: Limits) => Promise<T>): Promise<T> {
    const timeoutMs = this.#timeoutMs;
    const limit = new AbortController();
    const timer = setTimeout(() => {
      limit.abort(new ApiTimeoutError(name, timeoutMs));
    }, timeoutMs);
    const either = signal ? AbortSignal.any([signal, limit.signal]) : limit.signal;

    try {
      // The race ends the wait also when the transport does not look at the signal.
      const limits = { deadline: performance.now() + timeoutMs, signal: either };
      return await Promise.race([run(limits), whenAborted(either)]);
    } catch (error) {
      either.throwIfAborted();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Repeats a call that the server refused with a 429. Each attempt has its own signature. */
  async #send<T>(call: ApiCall, good: Good<T>, { deadline, signal }: Limits): Promise<T> {
    let budgetMs = RETRY_BUDGET_MS;
    for (let attempt = 1; ; attempt += 1) {
      const run = (): Promise<Answer<T>> => this.#attempt(call, good, signal);
      const answer = await (attempt === 1 ? run() : inStep(`attempt ${attempt.toString()}`, run));
      if ('value' in answer) return answer.value;

      const { failure, retryAfter, status } = answer;
      const delayMs = retryDelayMs({
        attempt,
        budgetMs,
        remainingMs: deadline - performance.now(),
        retryAfterMs: parseRetryAfter(retryAfter, new Date()),
        status,
      });
      if (delayMs === undefined) throw failure;

      await wait(delayMs, signal);
      budgetMs -= delayMs;
    }
  }
}

/**
 * The chunks of a stream; `doing` stands in front of an error of the stream. A reader is used, because not every browser
 * can loop over a stream.
 */
export async function* chunksOf(
  stream: ReadableStream<Uint8Array>,
  doing: string,
): AsyncGenerator<Uint8Array, void, undefined> {
  const reader = stream.getReader();
  let isDone = false;
  try {
    for (;;) {
      const { done, value } = await inStep(doing, () => reader.read());
      if (done) {
        isDone = true;
        return;
      }
      yield value;
    }
  } finally {
    // Not awaited: a peer that says nothing must not hold the caller. A stream that failed has nothing to cancel.
    if (!isDone) reader.cancel().catch(() => undefined);
  }
}

/** Reads the body, but never more than the limit. */
export async function readBody(
  response: Response,
  place: string,
  maxBytes = MAX_RESPONSE_BODY_BYTES,
): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early also ends the request.
  for await (const chunk of chunksOf(response.body, `reading response body ${place}`)) {
    size += chunk.length;
    if (size > maxBytes) throw new ResponseTooLargeError(`${place}: over ${maxBytes.toString()} bytes`);
    chunks.push(chunk);
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

function discard(response: Response): void {
  response.body?.cancel().catch(() => undefined); // the answer is refused already
}

/** Reads an answer that is not the good one. An answer that is not in the form of the API throws. */
async function failureOf(response: Response, place: string): Promise<Error> {
  const { headers, status } = response;
  if (status === HTTP_NO_CONTENT) return new UnexpectedStatusError(status);

  requireJson(headers);
  const body = await readBody(response, place, MAX_ERROR_BODY_BYTES);
  decodeJson(ERROR_SCHEMA, body);
  if (status === HTTP_TOO_MANY_REQUESTS && !headers.has(RETRY_AFTER)) {
    throw new InvalidResponseError('response header "Retry-After" missing');
  }
  return parseError(status, body);
}

async function fetchHttp({ body, fingerprint, headers, method, signal, url }: HttpRequest): Promise<Response> {
  if (fingerprint !== undefined) throw new PinUnsupportedError();
  return fetch(url, {
    body: body ? new Uint8Array(body) : null,
    cache: 'no-store',
    credentials: 'omit',
    headers,
    method,
    redirect: 'manual',
    signal,
  });
}

/** The method and the path of a call, for errors. */
function placeOf({ method, path }: ApiCall): string {
  return `${method} ${path}`;
}

/** The URL class reads a host as `fetch` does: 0177.0.0.1 and 2130706433 are 127.0.0.1 there. */
function refusePrivate(url: string): void {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if (parseAddr(host)) validatePublicAddr(host);
}

function requireJson(headers: Headers): void {
  requireMediaType(headers, JSON_MEDIA_TYPE);
}

function requireMediaType(headers: Headers, wanted: string): void {
  const found = (headers.get('content-type') ?? '').replace(/;.*$/s, '').trim().toLowerCase();
  if (found !== wanted) {
    throw new InvalidResponseError(`response header Content-Type has unexpected value: ${JSON.stringify(found)}`);
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const wake = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', wake);
      resolve();
    };
    const timer = setTimeout(wake, Math.ceil(ms));
    signal.addEventListener('abort', wake);
  });
}

function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener(
      'abort',
      () => {
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });
}
