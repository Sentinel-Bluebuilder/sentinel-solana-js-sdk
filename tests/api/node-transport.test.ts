import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Socket, type AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FingerprintMismatchError, newNodeTransport } from '../../src/api/node-transport.js';
import { MissingPeerAddrsError, newPeerDialer } from '../../src/api/peer-dialer.js';
import { AddrNotPublicError } from '../../src/api/public-addr.js';
import { chunksOf, type HttpRequest } from '../../src/api/validated-transport.js';
import { newCertificate } from '../support/certificate.js';

const { cert, fingerprint, key } = newCertificate();

let answer: (request: IncomingMessage, response: ServerResponse) => void;
let port: number;
let requests: string[];
let server: Server;

beforeEach(async () => {
  requests = [];
  answer = (_request, response) => response.writeHead(204).end();
  server = createServer({ cert, key }, (request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      requests.push(`${request.method ?? ''} ${request.url ?? ''} ${request.headers.host ?? ''} ${body}`);
      answer(request, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  ({ port } = server.address() as AddressInfo);
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const request = (change: Partial<HttpRequest> = {}): HttpRequest => ({
  body: undefined,
  fingerprint,
  headers: new Headers({ 'x-test': 'a' }),
  method: 'GET',
  signal: new AbortController().signal,
  url: `https://127.0.0.1:${String(port)}/v1/info?a=b`,
  ...change,
});

const local = newNodeTransport({ allowPrivateAddress: true });

describe('T1/go/api/transport/TestNewPinnedHTTPClient', () => {
  it('takes the server with the right certificate', async () => {
    expect((await local(request())).status).toBe(204);
    expect(requests).toEqual([`GET /v1/info?a=b 127.0.0.1:${String(port)} `]);
  });

  it('sends nothing to a server with another one', async () => {
    const body = new TextEncoder().encode('secret');
    // One certificate in 256 begins with 00.
    const other = `${fingerprint.startsWith('00') ? '01' : '00'}${fingerprint.slice(2)}`;
    const wrong = request({ body, fingerprint: other, method: 'POST' });
    await expect(local(wrong)).rejects.toThrow(FingerprintMismatchError);
    expect(requests).toEqual([]);
  });

  it('takes any certificate when no fingerprint is asked for', async () => {
    expect((await local(request({ fingerprint: undefined }))).status).toBe(204);
  });
});

describe('T1/go/api/transport/TestNewPinnedHTTPClient_RefusesRedirect', () => {
  it('gives the redirect to the caller and does not follow it', async () => {
    answer = (_request, response) => response.writeHead(302, { location: '/elsewhere' }).end();
    expect((await local(request())).status).toBe(302);
    expect(requests).toHaveLength(1);
  });
});

describe('T6/node-transport', () => {
  it('carries a body in both directions, and the headers', async () => {
    answer = ({ headers }, response) => {
      response
        .writeHead(200, { 'content-type': 'application/json', 'x-back': String(headers['x-test']) })
        .end('{"a":1}');
    };
    const response = await local(request({ body: new TextEncoder().encode('hello'), method: 'POST' }));
    expect(response.headers.get('x-back')).toBe('a');
    expect(await response.json()).toEqual({ a: 1 });
    expect(requests[0]).toMatch(/hello$/);
  });

  it('gives a stream piece by piece, and the signal ends it', async () => {
    let isOpen = true;
    answer = (_request, response) => {
      response.on('close', () => (isOpen = false));
      response.writeHead(200).write('one');
    };
    const stop = new AbortController();
    const { body } = await local(request({ signal: stop.signal }));
    const chunks = chunksOf(body ?? new ReadableStream(), 'reading');
    expect(new TextDecoder().decode((await chunks.next()).value ?? undefined)).toBe('one');
    stop.abort();
    await expect(chunks.next()).rejects.toThrow();
    await expect.poll(() => isOpen).toBe(false);
  });

  it('stops when the signal fires before there is an answer', async () => {
    answer = () => undefined;
    await expect(local(request({ signal: AbortSignal.timeout(100) }))).rejects.toThrow();
  });

  it('a server that hangs up is an error', async () => {
    answer = (incoming) => incoming.socket.destroy();
    await expect(local(request())).rejects.toThrow();
  });

  it('speaks only https', async () => {
    await expect(local(request({ url: 'http://127.0.0.1/' }))).rejects.toThrow('only https');
  });

  it('refuses a name that leads into a private network', async () => {
    const transport = newNodeTransport({ lookup: () => Promise.resolve(['127.0.0.1']) });
    await expect(transport(request({ url: `https://node.example:${String(port)}/` }))).rejects.toThrow(
      AddrNotPublicError,
    );
    expect(requests).toEqual([]);
  });
});

interface Case {
  readonly allowPrivateAddress?: boolean;
  readonly dialed?: readonly string[];
  readonly error?: new (text: string) => Error;
  readonly failing?: readonly string[];
  readonly host?: string;
  readonly lookups?: number;
  readonly name: string;
  readonly resolved?: readonly string[];
  readonly words?: readonly string[];
}

const CASES: readonly Case[] = [
  { dialed: ['8.8.8.8'], name: 'public host', resolved: ['8.8.8.8'] },
  { error: MissingPeerAddrsError, name: 'no addresses', resolved: [] },
  { dialed: ['8.8.8.8'], host: '::ffff:8.8.8.8', lookups: 0, name: 'mapped public literal skips lookup' },
  { error: AddrNotPublicError, name: 'private only', resolved: ['10.0.0.1'] },
  { error: AddrNotPublicError, name: 'mixed', resolved: ['8.8.8.8', '10.0.0.1'] },
  { error: AddrNotPublicError, host: '::ffff:10.0.0.1', lookups: 0, name: 'mapped private literal skips lookup' },
  { allowPrivateAddress: true, dialed: ['10.0.0.1'], name: 'allow private', resolved: ['10.0.0.1'] },
  {
    allowPrivateAddress: true,
    dialed: ['10.0.0.1', '10.0.0.2'],
    failing: ['10.0.0.1'],
    name: 'fallback in order',
    resolved: ['10.0.0.2', '10.0.0.1', '10.0.0.1'],
  },
  {
    dialed: ['1.1.1.1', '8.8.8.8'],
    failing: ['8.8.8.8', '1.1.1.1'],
    name: 'all dials fail',
    resolved: ['8.8.8.8', '1.1.1.1'],
    words: ['dial failed 1.1.1.1', 'dial failed 8.8.8.8'],
  },
];

describe('T1/go/api/peer_dialer/TestNewPeerDialer', () => {
  it.each(CASES)('$name', async (row) => {
    const { allowPrivateAddress, dialed = [], error, failing = [], host = 'peer.example', lookups = 1, words } = row;
    const socket = new Socket();
    const seen: string[] = [];
    let looked = 0;
    const dial = newPeerDialer({
      allowPrivateAddress,
      dial: (address, to) => {
        expect(to).toBe(443);
        seen.push(address);
        return failing.includes(address)
          ? Promise.reject(new Error(`dial failed ${address}`))
          : Promise.resolve(socket);
      },
      lookup: () => {
        looked += 1;
        return Promise.resolve(row.resolved ?? []);
      },
    });

    const connection = dial(host, 443, new AbortController().signal);
    if (error) await expect(connection).rejects.toThrow(error);
    else if (words) for (const text of words) await expect(connection).rejects.toThrow(text);
    else expect(await connection).toBe(socket);
    expect(seen).toEqual(dialed);
    expect(looked).toBe(lookups);
  });
});
