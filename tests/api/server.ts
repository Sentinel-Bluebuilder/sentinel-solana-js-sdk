import { createServer, type IncomingHttpHeaders, type RequestListener, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';

import type { HttpTransport } from '../../src/api/validated-transport.js';
import type { Certificate } from '../support/certificate.js';

export interface Reply {
  readonly body?: string;
  /** Leaves the answer open after the body, or, without a status, gives no answer at all. */
  readonly hangs?: boolean;
  readonly headers?: Readonly<Record<string, string>>;
  readonly status?: number;
}

export interface Received {
  readonly body: string;
  readonly headers: IncomingHttpHeaders;
  readonly method: string;
  readonly path: string;
}

/** A server that gives these answers one after the other, the last one again and again. */
export class ApiServer {
  readonly received: Received[] = [];
  /** How many connections the client closed before the answer was complete. */
  closedEarly = 0;
  readonly #replies: readonly Reply[];
  #scheme = 'http';
  #server: Server = createServer();

  constructor(...replies: readonly Reply[]) {
    this.#replies = replies;
  }

  get url(): string {
    return `${this.#scheme}://127.0.0.1:${(this.#server.address() as AddressInfo).port.toString()}`;
  }

  async close(): Promise<void> {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  /** Speaks https when a certificate is given. */
  async listen(certificate?: Certificate): Promise<this> {
    this.#scheme = certificate ? 'https' : 'http';
    this.#server = certificate ? createHttpsServer(certificate, this.#answer) : createServer(this.#answer);
    await new Promise<void>((resolve) => this.#server.listen(0, '127.0.0.1', resolve));
    return this;
  }

  readonly #answer: RequestListener = (request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const { headers, method = '', url: path = '' } = request;
      this.received.push({ body: Buffer.concat(chunks).toString('utf8'), headers, method, path });
      const reply = this.#replies[Math.min(this.received.length, this.#replies.length) - 1];
      if (reply?.status === undefined) return;

      response.writeHead(reply.status, reply.headers);
      response.flushHeaders();
      if (reply.body !== undefined) response.write(reply.body);
      if (reply.hangs !== true) response.end();
    });
    response.on('close', () => {
      if (!response.writableFinished) this.closedEarly += 1;
    });
  };
}

export const EVENT_STREAM = { 'content-type': 'text/event-stream' };
export const JSON_TYPE = { 'content-type': 'application/json' };

/** A node has a certificate of its own; the test server has none, so https becomes http on the way. */
export const plainTransport: HttpTransport = ({ body, headers, method, signal, url }) =>
  fetch(url.replace('https:', 'http:'), {
    body: body ? new Uint8Array(body) : null,
    headers,
    method,
    redirect: 'manual',
    signal,
  });

export function errorReply(status: number, code: string, message = 'x', headers: Record<string, string> = {}): Reply {
  return { body: JSON.stringify({ error: { code, message } }), headers: { ...JSON_TYPE, ...headers }, status };
}

export function jsonReply(body: string, status = 200): Reply {
  return { body, headers: JSON_TYPE, status };
}
