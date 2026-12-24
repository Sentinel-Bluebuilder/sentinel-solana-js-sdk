// A websocket server that answers each subscription with prepared notices.
import type { AddressInfo } from 'node:net';

import { createSolanaRpcSubscriptions } from '@solana/kit';
import type { RpcSubscriptions, SolanaRpcSubscriptionsApi } from '@solana/kit';
import { WebSocketServer } from 'ws';

interface Request {
  readonly id: unknown;
  readonly method: string;
  readonly params: readonly unknown[];
}

export class FakeWs {
  readonly requests: Request[] = [];
  /** Ends the connection after the notices. */
  hangUp = false;

  readonly #notices: readonly object[];
  readonly #server = new WebSocketServer({ host: '127.0.0.1', port: 0 });

  constructor(notices: readonly object[]) {
    this.#notices = notices;
    this.#server.on('connection', (socket) => {
      socket.on('message', (data: Buffer) => {
        const request = JSON.parse(data.toString()) as Request;
        this.requests.push(request);
        const send = (message: object): void => {
          socket.send(JSON.stringify({ jsonrpc: '2.0', ...message }));
        };
        const isStart = request.method.endsWith('Subscribe');
        send({ id: request.id, result: isStart ? 1 : true });
        if (!isStart) return;

        const method = request.method.replace('Subscribe', 'Notification');
        // Kit has to see the answer first; a real server has nothing to say in the same moment.
        setTimeout(() => {
          for (const result of this.#notices) send({ method, params: { result, subscription: 1 } });
          if (this.hangUp) socket.close();
        }, 20);
      });
    });
  }

  /** How many connections are open. */
  get open(): number {
    return this.#server.clients.size;
  }

  close(): void {
    for (const socket of this.#server.clients) socket.terminate();
    this.#server.close();
  }

  async connect(): Promise<RpcSubscriptions<SolanaRpcSubscriptionsApi>> {
    if (this.#server.address() === null) await new Promise((resolve) => this.#server.once('listening', resolve));
    const { port } = this.#server.address() as AddressInfo;
    return createSolanaRpcSubscriptions(`ws://127.0.0.1:${port.toString()}`);
  }
}
