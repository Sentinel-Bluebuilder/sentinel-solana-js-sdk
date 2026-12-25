// Plays the calls of the node API and of the provider API: each call against each answer that a server can give, with
// this SDK or with the program of vectors/side.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import type { Address } from '@solana/kit';
import { parseJsonWithBigInts, stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { ApiError } from '../../src/api/error.js';
import { decodeValue, encodeValue, InvalidResponseError } from '../../src/api/schema.js';
import { UnexpectedRedirectError, UnexpectedStatusError } from '../../src/api/transport.js';
import { ApiTimeoutError, ResponseTooLargeError } from '../../src/api/validated-transport.js';
import type { SignedMessage } from '../../src/auth/auth.js';
import { sleep } from '../../src/core/wait.js';
import { findCause } from '../../src/core/wrap-error.js';
import * as node from '../../src/nodeapi/api.js';
import type { NodeApi } from '../../src/nodeapi/api.js';
import { newInsecureClient as newNodeClient } from '../../src/nodeapi/nodeapi.js';
import * as provider from '../../src/providerapi/api.js';
import type { ProviderApi } from '../../src/providerapi/api.js';
import { newInsecureClient as newProviderClient } from '../../src/providerapi/providerapi.js';
import { addressOf } from '../support/fake-accounts.js';
import { longAsText, REFUSED, UNKNOWN_SERVICE } from './random-side.js';
import { askGo } from './side.js';

const ADDRESS_SEED = 6;
const HTTP_NO_CONTENT = 204;
const HTTP_OK = 200;
const SESSION_ID = '00000000-0000-4000-8000-000000000000';
/** Enough for five requests on a busy computer, and less than the longest wait of the case files, 5 seconds. */
const TIMEOUT_MS = 3_000;

const TYPES = { events: 'text/event-stream', json: 'application/json', nothing: undefined } as const;

/** One answer, played against every call that it fits. */
export interface AnswerCase {
  readonly api?: Operation['api'];
  readonly differs?: Readonly<Record<string, readonly string[]>>;
  /** How this SDK has to end. */
  readonly end: ApiEnd;
  readonly name: string;
  readonly only?: readonly Operation['gives'][];
  /** How often this SDK asks; once when it is not given. */
  readonly requests?: number;
  readonly steps: readonly ApiStep[];
}

export interface ApiCase {
  readonly answer: AnswerCase;
  /** The good answer as the server writes it. */
  readonly good: string;
  readonly name: string;
  readonly operation: Operation;
}

/** `lost`: the line was cut. `unreadable`: the answer passed the check and could not be read all the same. */
export type ApiEnd =
  'invalid' | 'lost' | 'redirect' | 'refused' | 'status' | 'timeout' | 'too-large' | 'unreadable' | 'value';

/** What the two sides are compared by, each field as text. */
export type ApiOutcome = ReadonlyMap<string, string>;

/** A good answer with the changes that are named here. */
interface ApiStep {
  /** Sent as it is. */
  readonly body?: string;
  readonly change?: 'broken' | 'capitals' | 'doubled' | 'extra' | 'followed' | 'marked' | 'missing' | 'none';
  readonly cut?: 'before' | 'inside';
  readonly delayMs?: number;
  /** A code and a message. */
  readonly error?: readonly [string, string];
  readonly location?: string;
  readonly retryAfter?: string;
  readonly silent?: true;
  /** With spaces behind it the body has this many bytes. */
  readonly size?: number;
  readonly status?: number;
  readonly times?: number;
  readonly type?: string;
}

interface Operation {
  readonly api: 'node' | 'provider';
  /** The body of the request, as it is on the wire. */
  readonly body?: unknown;
  readonly call: string;
  readonly gives: 'events' | 'json' | 'nothing';
  readonly good?: readonly unknown[];
  readonly tickets?: string;
}

interface Told {
  readonly code?: string;
  readonly end: ApiEnd;
  readonly message?: string;
  readonly status?: number;
  /** As JSON; of a stream its text. */
  readonly value?: string;
}

const NODE_CALLS: Readonly<Record<string, (api: NodeApi, operation: Operation) => Promise<unknown>>> = {
  closeSession: async (api) => api.closeSession(SESSION_ID),
  getChannel: async (api) => encodeValue(node.positionSchema, await api.getChannel(address())),
  getHealth: async (api) => encodeValue(node.healthSchema, await api.getHealth()),
  getLease: async (api, { tickets }) => encodeValue(node.leaseStateSchema, await api.getLease(address(), { tickets })),
  getLeaseEvents: async (api) => textOf(await api.getLeaseEvents(address())),
  getMetadata: async (api) => signedOnWire(await api.getMetadata()),
  getSession: async (api) => encodeValue(node.sessionSchema, await api.getSession(SESSION_ID)),
  getSessionEvents: async (api) => textOf(await api.getSessionEvents(SESSION_ID)),
  openSession: async (api, { body }) =>
    encodeValue(
      node.openSessionResponseSchema,
      await api.openSession(decodeValue(node.openSessionRequestSchema, body)),
    ),
  releaseTickets: async (api, { body }) =>
    encodeValue(
      node.releasedTicketsSchema,
      await api.releaseTickets(address(), decodeValue(node.releaseTicketsRequestSchema, body)),
    ),
  sendChannelVoucher: async (api, { body }) =>
    encodeValue(
      node.sendVoucherResponseSchema,
      await api.sendChannelVoucher(address(), decodeValue(node.sendVoucherRequestSchema, body)),
    ),
  sendLeaseVoucher: async (api, { body }) =>
    encodeValue(
      node.sendVoucherResponseSchema,
      await api.sendLeaseVoucher(address(), decodeValue(node.sendVoucherRequestSchema, body)),
    ),
};

const PROVIDER_CALLS: Readonly<Record<string, (api: ProviderApi, operation: Operation) => Promise<unknown>>> = {
  getHealth: async (api) => encodeValue(provider.healthSchema, await api.getHealth()),
  getMetadata: async (api) => signedOnWire(await api.getMetadata()),
  getNodes: async (api) => encodeValue(provider.nodesSchema, await api.getNodes()),
  getPlanNodes: async (api) => encodeValue(provider.nodesSchema, await api.getPlanNodes(address())),
  issueTicket: async (api, { body }) =>
    encodeValue(
      provider.issueTicketResponseSchema,
      await api.issueTicket(decodeValue(provider.issueTicketRequestSchema, body)),
    ),
};

/** Each call with each of its good answers, and with every other answer that fits it. */
export function readApiCases(): readonly ApiCase[] {
  // With large numbers, which JSON.parse would round.
  const operations = parseJsonWithBigInts(readCaseFile('api-operations')) as readonly Operation[];
  const answers = JSON.parse(readCaseFile('api-answers')) as readonly AnswerCase[];
  return operations.flatMap((operation) => {
    const { api, call, gives } = operation;
    const goods = (operation.good ?? ['']).map((good) => (gives === 'json' ? onWire(good) : (good as string)));
    const place = `${api} ${call}`;
    return [
      ...goods.map((good, i) => {
        const name = `good, form ${String(i + 1)}`;
        return { answer: { end: 'value' as const, name, steps: [{}] }, good, name: `${place}: ${name}`, operation };
      }),
      ...answers
        .filter((answer) => answer.only?.includes(gives) !== false && (answer.api ?? api) === api)
        .map((answer) => ({ answer, good: goods[0] ?? '', name: `${place}: ${answer.name}`, operation })),
    ];
  });
}

/** The calls that are answered with JSON, each with its good answers. */
export function readJsonCalls(): readonly { readonly goods: readonly string[]; readonly operation: Operation }[] {
  const operations = parseJsonWithBigInts(readCaseFile('api-operations')) as readonly Operation[];
  return operations
    .filter(({ gives }) => gives === 'json')
    .map((operation) => ({ goods: (operation.good ?? []).map(onWire), operation }));
}

/** Makes the same call again and again; the server gives the next of the answers each time. A refusal is `REFUSED`. */
export async function playAnswers(
  operation: Operation,
  answers: readonly string[],
  program?: string,
): Promise<readonly string[]> {
  let next = 0;
  const server = await startServer(async (request, response) => {
    await readRequest(request);
    response.setHeader('content-type', TYPES.json);
    response.end(answers[next] ?? '');
    next += 1;
  });
  const url = urlOf(server);
  try {
    const values = await (program === undefined
      ? repeatWithJs(operation, answers.length, url)
      : repeatWithGo({ ...jobOf(operation, url), count: answers.length }, program));
    if (next !== answers.length) throw new Error(`${String(next)} requests for ${String(answers.length)} calls`);
    // An empty signature is none. One side leaves it out when it writes the ledger again, the other one keeps it.
    return values.map((value) =>
      [REFUSED, UNKNOWN_SERVICE].includes(value)
        ? value
        : sorted(longAsText(value)).replace('"signature":"","status"', '"status"'),
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

export async function playApiWithGo(one: ApiCase, program: string): Promise<ApiOutcome> {
  return play(one, async (url) => (await askGo(program, jobOf(one.operation, url))) as Told);
}

export async function playApiWithJs(one: ApiCase): Promise<ApiOutcome> {
  return play(one, async (url) => {
    try {
      const value = await callWithJs(one.operation, url);
      if (value === undefined) return { end: 'value' };
      return { end: 'value', value: typeof value === 'string' ? value : onWire(value) };
    } catch (error) {
      return readError(error);
    }
  });
}

function address(): Address {
  return addressOf(ADDRESS_SEED);
}

/** What the case file does not write out itself is the good answer of this call. */
function bodyOf({ body, change, error, size = 0 }: ApiStep, good: string): string {
  const [code, message] = error ?? [];
  const plain = body ?? (error === undefined ? good : JSON.stringify({ error: { code, message } }));
  return changed(plain, change).padEnd(size);
}

async function callWithJs(operation: Operation, url: string): Promise<unknown> {
  const options = { allowPrivateAddress: true, timeoutMs: TIMEOUT_MS };
  const isNode = operation.api === 'node';
  const answer = isNode
    ? NODE_CALLS[operation.call]?.(newNodeClient(url, options), operation)
    : PROVIDER_CALLS[operation.call]?.(newProviderClient(url, options), operation);
  if (answer === undefined) throw new Error(`no such call: ${operation.call}`);
  return answer;
}

/** The good body with one thing changed. Every good body is an object with at least one name. */
function changed(good: string, change: ApiStep['change']): string {
  if (change === undefined || change === 'none') return good;
  const first = Object.keys(JSON.parse(good) as object)[0] ?? '';
  switch (change) {
    case 'broken':
      return good.slice(0, -1);
    case 'capitals':
      return `{"${first.toUpperCase()}":1,${good.slice(1)}`;
    case 'doubled':
      return `{"${first}":null,${good.slice(1)}`;
    case 'extra':
      return `{"later":{"a":[1,{}]},${good.slice(1)}`;
    case 'followed':
      return `${good} x`;
    case 'marked':
      return `\ufeff${good}`;
    case 'missing':
      return good.replace(`"${first}"`, '"later"');
  }
}

function headersOf(step: ApiStep, gives: Operation['gives']): ReadonlyMap<string, string> {
  const isOwn = step.error !== undefined || step.body !== undefined;
  const headers = {
    // One line for each request: what a side does with a used line that is cut is not asked here.
    connection: 'close',
    'content-type': step.type ?? (isOwn ? TYPES.json : TYPES[gives]),
    location: step.location,
    'retry-after': step.retryAfter,
  };
  return new Map(Object.entries(headers).flatMap(([name, value = '']) => (value === '' ? [] : [[name, value]])));
}

function jobOf({ api, body, call, tickets = '' }: Operation, url: string): object {
  const text = body === undefined ? '' : onWire(body);
  return { address: address(), api, body: text, call, sessionId: SESSION_ID, tickets, timeoutMs: TIMEOUT_MS, url };
}

function onWire(value: unknown): string {
  return stringifyJsonWithBigInts(value);
}

async function play({ answer, good, operation }: ApiCase, side: (url: string) => Promise<Told>): Promise<ApiOutcome> {
  const requests: string[] = [];
  const server = await startServer(async (request, response) => {
    requests.push(await readRequest(request));
    await give(request, response, stepOf(answer.steps, requests.length), { gives: operation.gives, good });
  });
  try {
    const { value, ...told } = await side(urlOf(server));
    const text = operation.gives === 'json' && value !== undefined ? sorted(value) : value;
    const fields = { ...told, requests, ...(text !== undefined && { value: text }) };
    return new Map(Object.entries(fields).map(([field, content]) => [field, JSON.stringify(content)]));
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

async function give(
  request: IncomingMessage,
  response: ServerResponse,
  step: ApiStep,
  { gives, good }: { readonly gives: Operation['gives']; readonly good: string },
): Promise<void> {
  if (step.silent === true) return;
  await sleep(step.delayMs ?? 0);
  if (step.cut === 'before') {
    request.socket.destroy();
    return;
  }

  response.statusCode = step.status ?? (gives === 'nothing' ? HTTP_NO_CONTENT : HTTP_OK);
  for (const [name, value] of headersOf(step, gives)) response.setHeader(name, value);
  if (response.statusCode === HTTP_NO_CONTENT) {
    response.end();
    return;
  }

  const body = bodyOf(step, good);
  if (step.cut === 'inside') {
    response.setHeader('content-length', Buffer.byteLength(body) + 1);
    response.write(body, () => request.socket.destroy());
    return;
  }
  response.end(body);
}

function readCaseFile(name: string): string {
  return readFileSync(join(import.meta.dirname, 'cases', `${name}.json`), 'utf8');
}

function readError(error: unknown): Told {
  const refusal = findCause(error, ApiError);
  if (refusal !== undefined) {
    return { code: refusal.code, end: 'refused', message: refusal.detail, status: refusal.httpStatus };
  }
  const status = findCause(error, UnexpectedStatusError);
  if (status !== undefined) return { end: 'status' };
  if (findCause(error, InvalidResponseError) !== undefined) return { end: 'invalid' };
  if (findCause(error, ResponseTooLargeError) !== undefined) return { end: 'too-large' };
  if (findCause(error, UnexpectedRedirectError) !== undefined) return { end: 'redirect' };
  return { end: findCause(error, ApiTimeoutError) === undefined ? 'lost' : 'timeout' };
}

/** What a server can tell of a request. The order of names and the way of escaping say nothing to it. */
async function readRequest(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  const body = Buffer.concat(parts).toString();
  const { pathname, searchParams } = new URL(request.url ?? '', 'http://127.0.0.1');
  const query = [...searchParams].map(([name, value]) => ` ${name}=${value}`).join('');
  const type = body === '' ? '' : ` ${request.headers['content-type'] ?? 'no type'} ${sorted(body)}`;
  return `${request.method ?? ''} ${decodeURIComponent(pathname)}${query}${type}`;
}

/** The payload stays the bytes that came, so it is put back by hand. */
function signedOnWire({ payload, signature, signer }: SignedMessage): object {
  return {
    payload: parseJsonWithBigInts(new TextDecoder().decode(new Uint8Array(payload))),
    signature: Buffer.from(new Uint8Array(signature)).toString('base64'),
    signer,
  };
}

/** The same JSON with its names in order. */
function sorted(json: string): string {
  const order = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(order);
    if (typeof value !== 'object' || value === null) return value;
    const entries = Object.entries(value).map(([name, part]) => [name, order(part)] as const);
    return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  };
  return onWire(order(parseJsonWithBigInts(json)));
}

async function repeatWithGo(job: object, program: string): Promise<readonly string[]> {
  return ((await askGo(program, job)) as { readonly results: readonly string[] }).results;
}

async function repeatWithJs(operation: Operation, count: number, url: string): Promise<readonly string[]> {
  const values: string[] = [];
  for (let call = 0; call < count; call += 1) {
    try {
      values.push(onWire(await callWithJs(operation, url)));
    } catch (error) {
      if (findCause(error, InvalidResponseError) === undefined) throw error;
      values.push(REFUSED);
    }
  }
  return values;
}

async function startServer(
  serve: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
): Promise<Server> {
  const server = createServer((request, response) => {
    void serve(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

function stepOf(steps: readonly ApiStep[], request: number): ApiStep {
  let last = 0;
  for (const step of steps) {
    last += step.times ?? 1;
    if (request <= last) return step;
  }
  return steps.at(-1) ?? {};
}

async function textOf(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

function urlOf(server: Server): string {
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}
