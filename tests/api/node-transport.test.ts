import { getEventListeners } from 'node:events';
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { connect, createServer as createTcpServer, Socket, type AddressInfo } from 'node:net';
import { createServer as createTlsServer } from 'node:tls';

import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';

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

/** A server that notes every byte it can read, answers without a body and never closes a connection by itself. */
async function startTls(): Promise<{
  readonly hasClosed: () => boolean;
  readonly seen: () => string;
  readonly url: string;
}> {
  let [closed, text] = [0, ''];
  const sockets = new Set<Socket>();
  const tls = createTlsServer({ cert, key }, (socket) => {
    socket.on('error', () => undefined);
    socket.on('data', (chunk: Buffer) => {
      text += chunk.toString();
      if (text.endsWith('\r\n\r\n')) socket.write('HTTP/1.1 204 No Content\r\n\r\n');
    });
  });
  tls.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined).on('close', () => (closed += 1));
  });
  await new Promise<void>((resolve) => tls.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    for (const socket of sockets) socket.destroy();
    tls.close();
  });
  return {
    hasClosed: () => closed > 0 && closed === sockets.size,
    seen: () => text,
    url: `https://127.0.0.1:${String((tls.address() as AddressInfo).port)}/`,
  };
}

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

  it('not one byte, also not a part of a request, and the connection is closed', async () => {
    const { hasClosed, seen, url } = await startTls();
    const wrong = request({ fingerprint: '0'.repeat(fingerprint.length), url });
    await expect(local(wrong)).rejects.toMatchObject({
      message: 'server certificate fingerprint mismatch',
      name: 'FingerprintMismatchError',
    });
    await expect.poll(hasClosed).toBe(true);
    expect(seen()).toBe('');

    // The same server does see a request that may go out.
    expect((await local(request({ url }))).status).toBe(204);
    expect(seen()).toMatch(/^GET /);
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
  { dialed: ['200.1.1.1'], name: 'IPv4 before IPv6, found last', resolved: ['2606:4700::1111', '200.1.1.1'] },
  { dialed: ['200.1.1.1'], name: 'IPv4 before IPv6, found first', resolved: ['200.1.1.1', '2606:4700::1111'] },
  { dialed: ['2606:4700::1111'], name: 'zone is cut off', resolved: ['2606:4700::1111%eth0'] },
  { error: AddrNotPublicError, name: 'private with a zone', resolved: ['8.8.8.8', 'fe80::1%eth0'] },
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

  const { signal } = new AbortController();

  it('says which address failed, and why, one per line', async () => {
    const dial = newPeerDialer({
      dial: (address) => Promise.reject(new Error(`dial failed ${address}`)),
      lookup: () => Promise.resolve(['8.8.8.8', '1.1.1.1']),
    });
    const error = await dial('peer.example', 443, signal).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as Error).message).toBe('dial failed 1.1.1.1\ndial failed 8.8.8.8');
    expect((error as AggregateError).errors).toHaveLength(2);
  });

  it('tries no other address once the caller has stopped', async () => {
    const caller = new AbortController();
    const seen: string[] = [];
    const dial = newPeerDialer({
      dial: (address) => {
        seen.push(address);
        caller.abort(new Error('the caller stopped'));
        return Promise.reject(new Error('dial failed'));
      },
      lookup: () => Promise.resolve(['1.1.1.1', '8.8.8.8']),
    });
    await expect(dial('peer.example', 443, caller.signal)).rejects.toThrow('the caller stopped');
    expect(seen).toEqual(['1.1.1.1']);
  });

  it('checks what the resolver of the system finds', async () => {
    const seen: string[] = [];
    const dial = newPeerDialer({
      dial: (address) => {
        seen.push(address);
        return Promise.resolve(new Socket());
      },
    });
    await expect(dial('localhost', 443, signal)).rejects.toThrow(AddrNotPublicError);
    expect(seen).toEqual([]);
  });

  it('a port where nobody listens is an error', async () => {
    await new Promise((done) => server.close(done));
    await expect(newPeerDialer({ allowPrivateAddress: true })('127.0.0.1', port, signal)).rejects.toThrow(
      'ECONNREFUSED',
    );
  });

  it('a resolver that gives no address, or none that can be read, is named', async () => {
    const find = (...found: string[]): Promise<Socket> =>
      newPeerDialer({ lookup: () => Promise.resolve(found) })('peer.example', 443, signal);
    await expect(find()).rejects.toMatchObject({
      message: 'resolving "peer.example": missing peer addresses',
      name: 'MissingPeerAddrsError',
    });
    await expect(find('nowhere')).rejects.toThrow('no ip address: "nowhere"');
  });

  it('keeps the error of the resolver', async () => {
    const cause = new Error('no such host');
    const dial = newPeerDialer({ lookup: () => Promise.reject(cause) });
    await expect(dial('peer.example', 443, signal)).rejects.toHaveProperty('cause', cause);
  });
});

describe('T6/node-transport: the way to the server', () => {
  it.each(['dail', 'lookUp'])('refuses the option %s, or the call would go past the proxy of the app', (name) => {
    const options = { [name]: () => Promise.reject(new Error('not this one')) };
    expect(() => newNodeTransport(options)).toThrow(`invalid configuration: ${name} is not known`);
  });

  it.each([
    ['https://8.8.8.8/', ['8.8.8.8', 443]],
    ['https://8.8.8.8:8443/', ['8.8.8.8', 8443]],
    ['https://[2606:4700::1111]/', ['2606:4700::1111', 443]],
  ])('%s', async (url, want) => {
    const seen: unknown[] = [];
    const transport = newNodeTransport({
      dial: (...to) => {
        seen.push(to.slice(0, 2));
        return Promise.reject(new Error('far enough'));
      },
    });
    await expect(transport(request({ url }))).rejects.toThrow('far enough');
    expect(seen).toEqual([want]);
  });

  it('asks for the certificate of the name, and for none by an address', async () => {
    const seen: unknown[] = [];
    answer = ({ headers, socket }, response) => {
      seen.push(['servername' in socket && socket.servername, headers.connection]);
      response.writeHead(204).end();
    };
    const byName = newNodeTransport({ allowPrivateAddress: true, lookup: () => Promise.resolve(['127.0.0.1']) });
    await byName(request({ url: `https://node.example:${String(port)}/` }));
    await local(request());
    expect(seen).toEqual([
      ['node.example', 'close'],
      [false, 'close'],
    ]);
  });

  /** A server that takes the connection and never speaks TLS. */
  const startSilent = async (onSocket: (socket: Socket) => void): Promise<string> => {
    const silent = createTcpServer(onSocket);
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      silent.close();
    });
    return `https://127.0.0.1:${String((silent.address() as AddressInfo).port)}/`;
  };

  it('closes the connection after an answer without a body, although the server does not', async () => {
    const { hasClosed, url } = await startTls();
    expect((await local(request({ url }))).status).toBe(204);
    await expect.poll(hasClosed).toBe(true);
  });

  it('a call that has ended leaves nothing on the signal, which an app may use for many calls', async () => {
    const { signal } = new AbortController();
    const dial = (address: string, to: number): Promise<Socket> => Promise.resolve(connect(to, address));
    const transport = newNodeTransport({ allowPrivateAddress: true, dial });
    for (let calls = 0; calls < 3; calls += 1) await transport(request({ signal }));
    await expect.poll(() => getEventListeners(signal, 'abort').length).toBe(0);
  });

  it('a connection of the app that closes by itself is an error, and not a wait without end', async () => {
    let mine: Socket | undefined;
    const url = await startSilent((socket) => {
      socket.on('error', () => undefined).once('data', () => mine?.destroy());
    });
    const dial = (address: string, to: number): Promise<Socket> => Promise.resolve((mine = connect(to, address)));
    const transport = newNodeTransport({ allowPrivateAddress: true, dial });
    await expect(transport(request({ url }))).rejects.toThrow('the server closed the connection');
  });

  it('stops while the connection is made secret, and closes it', async () => {
    const stop = new AbortController();
    const reason = new Error('the user stopped');
    let isClosed = false;
    const url = await startSilent((socket) => {
      socket.on('error', () => undefined).on('close', () => (isClosed = true));
      socket.once('data', () => {
        stop.abort(reason);
      });
    });
    // An app's own way to connect may not look at the signal.
    const dial = (address: string, to: number): Promise<Socket> => Promise.resolve(connect(to, address));
    const transport = newNodeTransport({ allowPrivateAddress: true, dial });
    await expect(transport(request({ signal: stop.signal, url }))).rejects.toMatchObject({
      cause: reason,
      message: 'the call has ended',
    });
    await expect.poll(() => isClosed).toBe(true);
  });

  it('a server that hangs up before the connection is secret is an error', async () => {
    const url = await startSilent((socket) => {
      socket.on('error', () => undefined).once('data', () => socket.end());
    });
    await expect(local(request({ url }))).rejects.toThrow();
  });
});
