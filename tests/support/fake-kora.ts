// A Kora server that gives prepared answers and keeps what it was asked.
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Params = Readonly<Record<string, unknown>>;

type Answer = string | ((params: Params) => Promise<object> | object) | Readonly<Record<string, unknown>>;

export class FakeKora {
  readonly headers: IncomingMessage['headers'][] = [];
  readonly methods: string[] = [];
  readonly params = new Map<string, Params>();
  /** What each method answers: a result, or a function that makes one, or a text that is sent as it is. */
  readonly results = new Map<string, Answer>();
  redirect: string | undefined;
  silent = false;
  status = 200;
  url = '';

  readonly #server: Server = createServer((request, response) => {
    void this.#serve(request, response);
  });

  static async start(): Promise<FakeKora> {
    const fake = new FakeKora();
    await new Promise<void>((resolve) => fake.#server.listen(0, '127.0.0.1', resolve));
    fake.url = `http://127.0.0.1:${(fake.#server.address() as AddressInfo).port.toString()}/`;
    return fake;
  }

  close(): void {
    this.#server.closeAllConnections();
    this.#server.close();
  }

  async #serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const { method, params } = JSON.parse(Buffer.concat(parts).toString()) as { method: string; params: Params };
    this.headers.push(request.headers);
    this.methods.push(method);
    this.params.set(method, params);
    if (this.silent) return;

    response.statusCode = this.status;
    if (this.redirect !== undefined) response.setHeader('location', this.redirect);
    const prepared = this.results.get(method) ?? '';
    const result = typeof prepared === 'function' ? await prepared(params) : prepared;
    response.end(typeof result === 'string' ? result : JSON.stringify({ id: 1, jsonrpc: '2.0', result }));
  }
}
