// The connections that Node makes for us: which address they go to, and what happens when an old one is gone.
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { connect as connectTcp } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

import { describe, expect, it, onTestFinished } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import type { Dial } from '../../src/api/peer-dialer.js';
import type { HttpRequest } from '../../src/api/validated-transport.js';
import { connect, defaultRpcConfig } from '../../src/index.js';
import { newCertificate } from '../support/certificate.js';

/** Node by itself gives an address up after 250 ms when another one follows. */
const SLOW_MS = 600;
const { cert, fingerprint, key } = newCertificate();

async function listen(server: Server, host: string): Promise<{ readonly port: number; readonly sockets: Socket[] }> {
  const sockets: Socket[] = [];
  server.on('connection', (socket: Socket) => sockets.push(socket));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(0, host, resolve);
  });
  onTestFinished(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  return { port: (server.address() as AddressInfo).port, sockets };
}

const requestTo = (port: number): HttpRequest => ({
  body: undefined,
  fingerprint,
  headers: new Headers(),
  method: 'GET',
  signal: AbortSignal.timeout(10_000),
  url: `https://node.example:${String(port)}/v1/info`,
});

const newNode = (): Server => createHttps({ cert, key }, (_, response) => response.writeHead(204).end());

describe('T8/node-several-addresses', () => {
  it('passes a dead address over', async () => {
    // Nothing listens on the first one. macOS has no other address of its own than these two.
    const { port, sockets } = await listen(newNode(), '::1');
    const lookup = (): Promise<string[]> => Promise.resolve(['127.0.0.1', '::1']);
    const transport = newNodeTransport({ allowPrivateAddress: true, lookup });
    expect((await transport(requestTo(port))).status).toBe(204);
    expect(sockets).toHaveLength(1);
  });

  it('waits for a good address that is far away, although another one follows', async () => {
    const { port } = await listen(newNode(), '127.0.0.1');
    const dialed: string[] = [];
    const dial: Dial = async (address, at) => {
      dialed.push(address);
      await sleep(SLOW_MS);
      return connectTcp(at, address);
    };
    const lookup = (): Promise<string[]> => Promise.resolve(['127.0.0.1', '127.0.0.2']);
    const transport = newNodeTransport({ allowPrivateAddress: true, dial, lookup });
    expect((await transport(requestTo(port))).status).toBe(204);
    expect(dialed).toEqual(['127.0.0.1']);
  });
});

describe('T8/node-closed-pool', () => {
  it('a node gets a new connection for each call, so none can be old', async () => {
    const { port, sockets } = await listen(newNode(), '127.0.0.1');
    const lookup = (): Promise<string[]> => Promise.resolve(['127.0.0.1']);
    const transport = newNodeTransport({ allowPrivateAddress: true, lookup });
    for (let calls = 1; calls <= 2; calls += 1) {
      expect((await transport(requestTo(port))).status).toBe(204);
      expect(sockets).toHaveLength(calls);
    }
  });

  it('the chain: the next call opens a new connection when the old one is closed', async () => {
    let slot = 0;
    const server = createHttp((request, response) => {
      request.resume().on('end', () => {
        slot += 1;
        response.setHeader('content-type', 'application/json');
        response.end(`{"id":"1","jsonrpc":"2.0","result":${String(slot)}}`);
      });
    });
    const { port, sockets } = await listen(server, '127.0.0.1');
    const url = `http://127.0.0.1:${String(port)}`;
    const { rpc } = connect({
      ...defaultRpcConfig('localnet', { url, wsUrl: url.replace('http', 'ws') }),
      useDoor: false,
    });

    expect(await rpc.getSlot().send()).toBe(1n);
    // `fetch` of Node needs a moment before it takes a connection as free.
    await sleep(20);
    expect(await rpc.getSlot().send()).toBe(2n);
    // The second call used the connection of the first, so there is one to lose.
    expect(sockets).toHaveLength(1);
    server.closeIdleConnections();
    await expect.poll(() => sockets[0]?.destroyed).toBe(true);
    expect(await rpc.getSlot().send()).toBe(3n);
    expect(sockets).toHaveLength(2);
  });

  it('the chain: a call in flight ends well when idle connections are closed', async () => {
    let arrived = (): void => undefined;
    const isHere = new Promise<void>((resolve) => (arrived = resolve));
    let release = (): void => undefined;
    const isReleased = new Promise<void>((resolve) => (release = resolve));
    const server = createHttp((request, response) => {
      request.resume().on('end', () => {
        arrived();
        void isReleased.then(() => response.end('{"id":"1","jsonrpc":"2.0","result":7}'));
      });
    });
    const { port } = await listen(server, '127.0.0.1');
    const url = `http://127.0.0.1:${String(port)}`;
    const { rpc } = connect({
      ...defaultRpcConfig('localnet', { url, wsUrl: url.replace('http', 'ws') }),
      useDoor: false,
    });
    const call = rpc.getSlot().send();
    await isHere;
    server.closeIdleConnections();
    release();
    expect(await call).toBe(7n);
  });
});
