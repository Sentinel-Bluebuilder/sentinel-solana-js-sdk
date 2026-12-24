import { createHash } from 'node:crypto';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { isIP, type Socket } from 'node:net';
import { Readable } from 'node:stream';
import { connect as connectTls, type TLSSocket } from 'node:tls';

import { newPeerDialer, type PeerDialerOptions } from './peer-dialer.js';
import type { HttpRequest, HttpTransport } from './validated-transport.js';

export { MissingPeerAddrsError, type Dial, type Lookup, type PeerDialerOptions } from './peer-dialer.js';

const HTTPS_PORT = 443;
const MAX_HEADER_BYTES = 65_536;
// eslint-disable-next-line @typescript-eslint/no-magic-numbers -- no content, reset content, not modified
const STATUS_WITHOUT_BODY: readonly number[] = [204, 205, 304];

/** The server showed another certificate than the one it must have. Nothing was sent to it. */
export class FingerprintMismatchError extends Error {
  override readonly name = 'FingerprintMismatchError';

  constructor() {
    super('server certificate fingerprint mismatch');
  }
}

/**
 * Calls nodes and providers from Node. They make their certificates themselves, so `fetch` refuses them; this one
 * checks the fingerprint instead, before it sends anything. It also refuses names that lead into a private network.
 */
export function newNodeTransport(options?: PeerDialerOptions): HttpTransport {
  const dial = newPeerDialer(options);
  return async (request) => {
    const url = new URL(request.url);
    if (url.protocol !== 'https:') throw new TypeError(`only https is spoken, not ${url.protocol}`);

    const host = url.hostname.replace(/^\[|\]$/g, '');
    const socket = await dial(host, url.port === '' ? HTTPS_PORT : Number(url.port), request.signal);
    try {
      return toResponse(await exchange(await secure(socket, host, request), url, request));
    } catch (error) {
      socket.destroy();
      throw error;
    }
  };
}

/** Sends the request over the connection, which ends with the answer. */
function exchange(
  socket: TLSSocket,
  url: URL,
  { body, headers, method, signal }: HttpRequest,
): Promise<IncomingMessage> {
  return new Promise((done, fail) => {
    const sent = httpRequest({
      createConnection: () => socket,
      headers: { ...Object.fromEntries(headers), connection: 'close', host: url.host },
      maxHeaderSize: MAX_HEADER_BYTES,
      method,
      path: `${url.pathname}${url.search}`,
      signal,
    });
    sent.once('error', fail);
    sent.once('response', done);
    sent.end(body);
  });
}

/** Makes the connection secret and looks at the certificate. */
function secure(socket: Socket, host: string, { fingerprint, signal }: HttpRequest): Promise<TLSSocket> {
  return new Promise((done, fail) => {
    const stop = (): void => {
      socket.destroy();
      fail(new Error('the call has ended', { cause: signal.reason }));
    };
    signal.addEventListener('abort', stop, { once: true });
    const secured = connectTls({
      minVersion: 'TLSv1.2',
      // No authority signs these certificates: the fingerprint proves them.
      rejectUnauthorized: false,
      socket,
      ...(isIP(host) === 0 && { servername: host }),
    });
    secured.once('error', fail);
    secured.once('close', () => {
      fail(new Error('the server closed the connection'));
    });
    secured.once('secureConnect', () => {
      signal.removeEventListener('abort', stop);
      const { raw } = secured.getPeerCertificate() as { readonly raw?: Uint8Array };
      const found = raw && createHash('sha256').update(raw).digest('hex');
      if (fingerprint !== undefined && found !== fingerprint) fail(new FingerprintMismatchError());
      else done(secured);
    });
  });
}

function toResponse(message: IncomingMessage): Response {
  const headers = new Headers();
  for (const [name, values = []] of Object.entries(message.headersDistinct)) {
    for (const value of values) headers.append(name, value);
  }
  const { statusCode: status = 0 } = message;
  if (STATUS_WITHOUT_BODY.includes(status)) {
    message.resume();
    return new Response(null, { headers, status });
  }
  // The same stream under two names: Node and the web have a type for it each.
  const body = Readable.toWeb(message) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { headers, status });
}
