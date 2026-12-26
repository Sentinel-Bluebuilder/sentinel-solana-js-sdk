import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  createSolanaRpc,
  SOLANA_ERROR__ADDRESSES__INVALID_BYTE_LENGTH,
  SOLANA_ERROR__MALFORMED_BIGINT_STRING,
  SolanaError,
} from '@solana/kit';
import { afterEach, describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import { neverConnected } from '../../src/door/rpc-attempt.js';
import { RpcError, RpcLostError } from '../../src/door/rpc-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import { EmptyAnswerError } from '../../src/tx/errors.js';
import { checkNetwork, WrongNetworkError } from '../../src/tx/network.js';
import { isRefused, isTransient, namesBlockhash, readRpcFailure } from '../../src/tx/rpc-failure.js';
import { UnknownNetworkError } from '../../src/version/version.js';

type Answer =
  { readonly body: object } | { readonly cut: true } | { readonly reset: true } | { readonly status: number };

// eslint-disable-next-line sentinel/no-address -- names the network
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
// eslint-disable-next-line sentinel/no-address -- names the network
const MAINNET = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';

const servers: Server[] = [];
let asked = 0;

afterEach(() => {
  asked = 0;
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function serve(answer: Answer): Promise<string> {
  const server = createServer((request, response) => {
    asked += 1;
    if ('reset' in answer) {
      request.socket.destroy();
      return;
    }
    if ('cut' in answer) {
      response.setHeader('content-length', 100);
      response.write('{"id":1,', () => request.socket.destroy());
      return;
    }
    response.statusCode = 'status' in answer ? answer.status : 200;
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify('body' in answer ? { id: 1, jsonrpc: '2.0', ...answer.body } : {}));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

async function closedPort(): Promise<string> {
  const url = await serve({ status: 200 });
  await new Promise((resolve) => servers.pop()?.close(resolve));
  return url;
}

async function failure(url: string, isOwn = true): Promise<unknown> {
  const { rpc } = isOwn
    ? newClient({ ...defaultRpcConfig('localnet'), url, useDoor: false })
    : { rpc: createSolanaRpc(url) };
  return rpc
    .getGenesisHash()
    .send()
    .then(
      () => expect.fail('the call should have failed'),
      (error: unknown) => error,
    );
}

const code = (value: number): Answer => ({ body: { error: { code: value, message: 'blockhash not found' } } });

describe('failures of real calls (T1/go/tx/tx/TestClassify)', () => {
  it.each([
    ['HTTP 429', { status: 429 }, true, true],
    ['HTTP 500', { status: 500 }, false, true],
    ['HTTP 503', { status: 503 }, false, true],
    ['HTTP 499', { status: 499 }, false, false],
    ['HTTP 402', { status: 402 }, false, false],
    ['code 429 inside a 200', code(429), true, true],
    ['-32429 inside a 200', code(-32429), false, false],
    ['-32602', code(-32602), true, false],
    ['-32600', code(-32600), true, false],
    ['-32601', code(-32601), true, false],
    ['-32003', code(-32003), true, false],
    ['-32002', code(-32002), false, false],
    ['-32005', code(-32005), false, true],
    ['-32603', code(-32603), false, false],
    ['a connection cut after the request', { reset: true }, false, true],
    ['a connection cut in the middle of the answer', { cut: true }, false, true],
  ] satisfies [string, Answer, boolean, boolean][])(
    '%s: refused and transient',
    async (_, answer, refused, transient) => {
      const error = await failure(await serve(answer));
      expect({ refused: isRefused(error), transient: isTransient(error) }).toEqual({ refused, transient });
      // The transport of Kit follows redirects, so it can be another server that said no.
      const ofKit = await failure(await serve(answer), false);
      expect({ refused: isRefused(ofKit), transient: isTransient(ofKit) }).toEqual({ refused: false, transient });
    },
  );

  it('a closed port proves that nothing was sent', async () => {
    const error = await failure(await closedPort());
    expect({ refused: isRefused(error), transient: isTransient(error) }).toEqual({ refused: true, transient: true });
    const ofKit = await failure(await closedPort(), false);
    expect({ refused: isRefused(ofKit), transient: isTransient(ofKit) }).toEqual({ refused: false, transient: true });
  });

  it('sees through a wrapped error', async () => {
    const error = new Error('sending', { cause: await failure(await serve({ status: 429 })) });
    expect(isRefused(error)).toBe(true);
  });
});

describe('failures from the door', () => {
  it('lets the code count before the status, as Go does', () => {
    expect(isRefused(new RpcError('no', { code: -1, status: 429 }))).toBe(false);
    expect(isRefused(new RpcError('no', { status: 429 }))).toBe(true);
  });

  it('tells a lost answer from a connection that never was', () => {
    expect(isRefused(new RpcLostError('lost', { neverConnected: false }))).toBe(false);
    expect(isRefused(new RpcLostError('lost', { neverConnected: true }))).toBe(true);
  });

  it.each([new Error('test error'), 'text', undefined, null])('proves nothing with %s', (error) => {
    expect({ refused: isRefused(error), transient: isTransient(error) }).toEqual({ refused: false, transient: false });
  });

  const system = (fields: object): Error => Object.assign(new Error('dial'), fields);
  const refusedAt = system({ code: 'ECONNREFUSED', syscall: 'connect' });

  it.each([
    ['nobody listens', refusedAt, true],
    ['the host is not there', system({ code: 'EHOSTUNREACH', syscall: 'connect' }), true],
    ['the name is not known', system({ code: 'ENOTFOUND', syscall: 'getaddrinfo' }), true],
    ['no connection in time', system({ code: 'UND_ERR_CONNECT_TIMEOUT' }), true],
    ['every address refuses', new AggregateError([refusedAt, refusedAt]), true],
    ['one of two addresses was reached', new AggregateError([refusedAt, system({ syscall: 'read' })]), false],
    ['a connection that broke', system({ code: 'ECONNRESET', syscall: 'read' }), false],
    ['a code that does not say what was being done', system({ code: 'ECONNREFUSED' }), false],
    ['no answer in time', system({ code: 'UND_ERR_HEADERS_TIMEOUT' }), false],
  ])('%s: proves that nothing was sent (T4/one-proof-of-no-connection)', (_, cause, refused) => {
    expect(neverConnected(new TypeError('fetch failed', { cause }))).toBe(refused);
    expect(isRefused(new TypeError('fetch failed', { cause }))).toBe(false);
  });

  it('a time limit may be tried again, a stop by the caller not', () => {
    expect(isTransient(new DOMException('late', 'TimeoutError'))).toBe(true);
    expect(isTransient(new DOMException('stopped', 'AbortError'))).toBe(false);
    expect(isTransient(Object.assign(new Error('late'), { name: 'TimeoutError' }))).toBe(false);
  });

  it('an answer with a code is not tried again because of what caused it', () => {
    expect(isTransient(new RpcError('no', { cause: new TypeError('x'), code: -32602 }))).toBe(false);
  });

  it('leaves out what is not known', () => {
    expect(readRpcFailure(new RpcError('no', { code: 5 }))).toEqual({ rpcCode: 5 });
    expect(readRpcFailure(new RpcError('no', { status: 503 }))).toEqual({ httpStatus: 503 });
    expect(readRpcFailure(new RpcLostError('lost', { neverConnected: true }))).toEqual({});
    // An error of Kit itself, not of a server.
    expect(readRpcFailure(new SolanaError(SOLANA_ERROR__MALFORMED_BIGINT_STRING, { value: 'x' }))).toEqual({});
    const badAddress = new SolanaError(SOLANA_ERROR__ADDRESSES__INVALID_BYTE_LENGTH, { actualLength: 1 });
    expect(readRpcFailure(badAddress)).toEqual({});
  });
});

describe('namesBlockhash', () => {
  it('needs the words of a server that answered with a code', async () => {
    expect(namesBlockhash(await failure(await serve(code(-32002))))).toBe(true);
    expect(namesBlockhash(await failure(await serve(code(0))))).toBe(true);
    expect(namesBlockhash(await failure(await serve(code(0)), false))).toBe(true);
    const refused = new RpcError('Blockhash not found', { code: -32002 });
    expect(namesBlockhash(new Error('sending', { cause: refused }))).toBe(true);
    expect(namesBlockhash(new RpcError('account not found', { code: -32002 }))).toBe(false);
    expect(namesBlockhash(new RpcError('blockhash not found', { status: 503 }))).toBe(false);
    expect(namesBlockhash(new Error('blockhash not found'))).toBe(false);
  });
});

describe('checkNetwork', () => {
  const check = async (network: string, answer: Answer): Promise<void> => {
    await checkNetwork(createSolanaRpc(await serve(answer)), network);
  };

  it('accepts the right network', async () => {
    await expect(check('devnet', { body: { result: DEVNET } })).resolves.toBeUndefined();
    await expect(check('mainnet', { body: { result: MAINNET } })).resolves.toBeUndefined();
  });

  it('refuses the wrong one', async () => {
    await expect(check('devnet', { body: { result: MAINNET } })).rejects.toThrow(WrongNetworkError);
    await expect(check('mainnet', { body: { result: DEVNET } })).rejects.toThrow(WrongNetworkError);
  });

  it('takes a failed read as an error, but not a server that does not offer the question (T4/network-check-fails)', async () => {
    await expect(check('devnet', code(-32603))).rejects.toThrow('asking the rpc server for its network');
    await expect(check('devnet', code(-32601))).resolves.toBeUndefined();
  });

  it('does not call it another network when the server names none', async () => {
    const error: unknown = await check('devnet', { body: { result: null } }).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(findCause(error, EmptyAnswerError)).toBeDefined();
    expect(findCause(error, WrongNetworkError)).toBeUndefined();
  });

  it('asks nothing for a local network or a wrong name', async () => {
    await expect(check('localnet', { status: 500 })).resolves.toBeUndefined();
    await expect(check('', { status: 500 })).rejects.toThrow(UnknownNetworkError);
    await expect(check('main', { body: { result: MAINNET } })).rejects.toThrow(UnknownNetworkError);
    expect(asked).toBe(0);
  });
});
