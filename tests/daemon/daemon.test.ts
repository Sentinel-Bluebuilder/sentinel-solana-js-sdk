// A real gRPC server on a real socket, or on a named pipe on Windows.
import { createServer, type Http2Server } from 'node:http2';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { create } from '@bufbuild/protobuf';
import { Code, ConnectError, type ConnectRouter } from '@connectrpc/connect';
import { connectNodeAdapter } from '@connectrpc/connect-node';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ClientService,
  connectDaemon,
  DaemonService,
  NodeService,
  ProviderService,
  SessionSchema,
  type Daemon,
  type StartSessionRequest,
} from '../../src/daemon/daemon.js';

const LARGE = 2n ** 64n - 1n;

let daemon: Daemon;
let folder: string;
let server: Http2Server;
let started: StartSessionRequest[];
let watchers: Set<symbol>;

const routes = (router: ConnectRouter): void => {
  router.service(DaemonService, { getVersion: () => ({ version: { network: 'devnet', tag: 'v1' } }) });
  router.service(ClientService, {
    getSession: () => {
      throw new ConnectError('session not found', Code.NotFound);
    },
    startSession: (request) => {
      started.push(request);
      return { session: { id: 's1', spent: LARGE, status: 'connecting' } };
    },
    async *watchSession({ id }, { signal }) {
      const [open, watcher] = [watchers, Symbol(id)];
      open.add(watcher);
      try {
        yield { session: create(SessionSchema, { id, status: 'connecting' }) };
        yield { session: create(SessionSchema, { id, status: 'active' }) };
        await new Promise((resolve) => {
          signal.addEventListener('abort', resolve);
        });
      } finally {
        open.delete(watcher);
      }
    },
  });
  router.service(NodeService, { redeemNow: () => ({ signatures: ['a', 'b'] }) });
  router.service(ProviderService, { getProviderInfo: () => ({ info: { nodes: 3 } }) });
};

beforeEach(async () => {
  started = [];
  watchers = new Set();
  folder = mkdtempSync(join(tmpdir(), 'daemon-'));
  const name = `sentinel-test-${String(process.pid)}-${String(Date.now())}`;
  const endpoint = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(folder, 'daemon.sock');
  server = createServer(connectNodeAdapter({ routes }));
  await new Promise<void>((resolve) => server.listen(endpoint, resolve));
  daemon = connectDaemon(endpoint);
});

afterEach(() => {
  daemon.close();
  server.close();
  rmSync(folder, { force: true, recursive: true });
});

describe('T7/surface', () => {
  it('has the 25 calls of the four services', () => {
    const services = [ClientService, DaemonService, NodeService, ProviderService];
    expect(services.flatMap(({ methods }) => methods)).toHaveLength(25);
    const parts = [daemon.client, daemon.daemon, daemon.node, daemon.provider];
    services.forEach(({ methods }, index) => {
      expect(Object.keys(parts[index] ?? {}).sort()).toEqual(methods.map(({ localName }) => localName).sort());
    });
  });
});

describe('T7/calls', () => {
  it('reaches every service over one socket', async () => {
    const { version } = await daemon.daemon.getVersion({});
    expect(version).toMatchObject({ network: 'devnet', programId: '', tag: 'v1' });
    expect((await daemon.node.redeemNow({})).signatures).toEqual(['a', 'b']);
    expect((await daemon.provider.getProviderInfo({})).info?.nodes).toBe(3);
  });

  it('keeps the last digit of an amount in both directions', async () => {
    const { session } = await daemon.client.startSession({
      credential: { kind: { case: 'newChannel', value: { escrow: LARGE, mode: 1 } } },
      node: 'n',
      terms: { basis: 1, prepay: LARGE - 1n, price: 2n },
    });
    expect(session?.spent).toBe(LARGE);
    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({
      credential: { kind: { case: 'newChannel', value: { escrow: LARGE } } },
      terms: { prepay: LARGE - 1n },
    });
  });
});

describe('T7/errors', () => {
  it('gives the code and the words of the daemon', async () => {
    const error = await daemon.client.getSession({ id: 'x' }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ConnectError);
    expect(error).toMatchObject({ code: Code.NotFound, rawMessage: 'session not found' });
  });

  it('says that there is no daemon', async () => {
    const nobody = connectDaemon(join(folder, 'nobody.sock'));
    await expect(nobody.daemon.getVersion({})).rejects.toMatchObject({ code: Code.Unavailable });
    nobody.close();
  });

  it('a call that the older daemon does not know is an error with a code', async () => {
    await expect(daemon.client.listTickets({})).rejects.toMatchObject({ code: Code.Unimplemented });
  });

  it('stops waiting', async () => {
    await expect(
      (async () => {
        for await (const { session } of daemon.client.watchSession({ id: 'w' }, { timeoutMs: 200 })) {
          expect(session?.id).toBe('w');
        }
      })(),
    ).rejects.toMatchObject({ code: Code.DeadlineExceeded });
  });
});

describe('T7/watch', () => {
  it('gives each state as it comes and ends the stream when the caller leaves', async () => {
    const seen: (string | undefined)[] = [];
    for await (const { session } of daemon.client.watchSession({ id: 'w' })) {
      seen.push(session?.status);
      if (seen.length === 2) {
        expect(watchers.size).toBe(1);
        break;
      }
    }
    expect(seen).toEqual(['connecting', 'active']);
    await expect.poll(() => watchers.size).toBe(0);
  });

  it('a daemon that dies is an error and not the end of the session', async () => {
    const watching = (async (): Promise<void> => {
      for await (const { session } of daemon.client.watchSession({ id: 'w' })) {
        if (session?.status === 'active') daemon.close();
      }
    })();
    await expect(watching).rejects.toBeInstanceOf(ConnectError);
  });
});
