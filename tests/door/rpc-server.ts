import { createServer } from 'node:http';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { onTestFinished } from 'vitest';

import { defaultRpcConfig } from '../../src/door/rpc.js';
import type { RpcConfig } from '../../src/door/rpc.js';

export interface Arrival {
  readonly body: unknown;
  /** Whether the connection of this request, or its answer, has ended. */
  readonly ended: () => boolean;
  readonly headers: IncomingHttpHeaders;
}

export interface RpcServer {
  readonly arrivals: Arrival[];
  readonly config: RpcConfig;
  readonly url: string;
}

/** Writes the answer to a request; `request` counts from 1. */
export type Handler = (request: number, response: ServerResponse, body: unknown) => void;

export function reply(status: number, body: string, headers: Record<string, string> = { 'retry-after': '0' }): Handler {
  return (_, response) => {
    response.writeHead(status, headers);
    response.end(body);
  };
}

export const good = '{"jsonrpc":"2.0","id":"1","result":42}';

export function rpcError(code: number, message = 'no'): string {
  return JSON.stringify({ error: { code, message }, id: '1', jsonrpc: '2.0' });
}

/** A local chain server that ends with the test. A concurrent test has to give its own `onTestFinished`. */
export async function rpcServer(
  handler: Handler,
  whenFinished: (end: () => Promise<void>) => void = onTestFinished,
): Promise<RpcServer> {
  const arrivals: Arrival[] = [];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      const body: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
      arrivals.push({ body, ended: () => response.closed, headers: request.headers });
      handler(arrivals.length, response, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  whenFinished(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port.toString()}`;
  return {
    arrivals,
    config: { ...defaultRpcConfig('localnet'), url },
    url,
  };
}

/** An address of this computer where nothing listens. */
export async function refusedUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return `http://127.0.0.1:${port.toString()}`;
}
