// A daemon that hangs keeps its socket open and says nothing. Only the pings of the client can tell that.
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createHttp2Server } from 'node:http2';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { create } from '@bufbuild/protobuf';
import { Code, ConnectError, type ConnectRouter } from '@connectrpc/connect';
import { connectNodeAdapter } from '@connectrpc/connect-node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientService, connectDaemon, DaemonService, SessionSchema } from '../../src/daemon/daemon.js';

const folder = (): string => mkdtempSync(join(tmpdir(), 'keepalive-'));

let cleanUp: (() => void)[];
let count = 0;

beforeEach(() => {
  cleanUp = [];
});

afterEach(() => {
  vi.useRealTimers();
  for (const end of cleanUp.reverse()) end();
});

const routes = (router: ConnectRouter): void => {
  router.service(DaemonService, { getVersion: () => ({ version: { tag: 'v1' } }) });
  router.service(ClientService, {
    async *watchSession({ id }, { signal }) {
      yield { session: create(SessionSchema, { id, status: 'active' }) };
      await new Promise((resolve) => {
        signal.addEventListener('abort', resolve);
      });
    },
  });
};

async function listen(server: Pick<Server, 'close' | 'listen'>): Promise<string> {
  count += 1;
  const own = folder();
  const name = `sentinel-keepalive-${String(process.pid)}-${String(count)}`;
  const endpoint = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(own, 'daemon.sock');
  await new Promise<void>((resolve) => {
    server.listen(endpoint, resolve);
  });
  cleanUp.push(() => {
    server.close();
    rmSync(own, { force: true, recursive: true });
  });
  return endpoint;
}

/** A daemon behind a line that can be cut without a word: nothing passes any more, and nothing is closed. */
async function startDaemon(): Promise<{ readonly endpoint: string; readonly hang: () => void }> {
  const daemon = await listen(createHttp2Server(connectNodeAdapter({ routes })));
  const sockets = new Set<Socket>();
  const line = createServer((from) => {
    const to = connect(daemon);
    for (const [one, other] of [
      [from, to],
      [to, from],
    ] as const) {
      sockets.add(one);
      one.on('error', () => other.destroy());
      one.pipe(other);
    }
  });
  const endpoint = await listen(line);
  cleanUp.push(() => {
    for (const socket of sockets) socket.destroy();
  });
  return {
    endpoint,
    hang: () => {
      for (const socket of sockets) {
        socket.unpipe();
        socket.pause();
      }
    },
  };
}

/** Moves the clock of the timers by a minute, and lets the sockets work in between. */
async function passMinute(): Promise<void> {
  for (let second = 0; second < 60; second += 1) {
    await vi.advanceTimersByTimeAsync(1_000);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('T7/daemon-that-hangs', () => {
  it('ends a watch with an error within a minute', async () => {
    vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });
    const { endpoint, hang } = await startDaemon();
    const daemon = connectDaemon(endpoint);
    cleanUp.push(() => {
      daemon.close();
    });

    const seen: string[] = [];
    let error: unknown;
    void (async () => {
      for await (const { session } of daemon.client.watchSession({ id: 'w' })) seen.push(session?.status ?? '');
    })().catch((reason: unknown) => {
      error = reason;
    });
    await expect.poll(() => seen).toEqual(['active']);
    hang();
    expect(error).toBeUndefined();

    await passMinute();
    await expect.poll(() => error).toBeInstanceOf(ConnectError);
    expect(error).toMatchObject({ code: Code.Unavailable });
  });

  it('is noticed without a call, so that the next one gets a new connection at once', async () => {
    vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });
    const { endpoint, hang } = await startDaemon();
    const daemon = connectDaemon(endpoint);
    cleanUp.push(() => {
      daemon.close();
    });

    expect((await daemon.daemon.getVersion({})).version?.tag).toBe('v1');
    hang();
    await passMinute();

    let tag: string | undefined;
    void daemon.daemon.getVersion({}).then(({ version }) => {
      tag = version?.tag;
    });
    await expect.poll(() => tag).toBe('v1');
  });
});

describe('T7/default-time-limit', () => {
  it('ends a call that has no limit of its own', async () => {
    const { endpoint } = await startDaemon();
    const daemon = connectDaemon(endpoint, { defaultTimeoutMs: 200 });
    cleanUp.push(() => {
      daemon.close();
    });
    const watching = (async (): Promise<void> => {
      for await (const { session } of daemon.client.watchSession({ id: 'w' })) expect(session?.id).toBe('w');
    })();
    await expect(watching).rejects.toMatchObject({ code: Code.DeadlineExceeded });
  });
});
