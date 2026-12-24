import { connect } from 'node:net';

import { Code, ConnectError, createClient, type Client, type Interceptor } from '@connectrpc/connect';
import { createGrpcTransport, Http2SessionManager } from '@connectrpc/connect-node';

import { ClientService, DaemonService, NodeService, ProviderService } from '../generated/daemon/daemon_pb.js';
import { checkNames, checkTime } from '../validate/validate.js';

export { Code, ConnectError } from '@connectrpc/connect';
export * from '../generated/daemon/daemon_pb.js';
export * from './instance.js';

// The name is not used: every connection goes to the socket.
const BASE_URL = 'http://localhost';
const KEEPALIVE_INTERVAL_MS = 10_000;
const KEEPALIVE_TIMEOUT_MS = 20_000;
const NAMES: Readonly<Record<keyof DaemonOptions, true>> = { defaultTimeoutMs: true };

/** Nobody listens at the socket, or this user may not open it. The library calls that an internal error. */
const namesUnavailable: Interceptor = (next) => async (request) => {
  try {
    return await next(request);
  } catch (error) {
    const known = ConnectError.from(error);
    const cause = known.cause as NodeJS.ErrnoException | undefined;
    if (cause?.syscall !== 'connect') throw known;
    throw new ConnectError(known.rawMessage, Code.Unavailable, undefined, undefined, cause);
  }
};

/**
 * Controls one daemon on this computer. A failed call throws a `ConnectError` with a code. Calls are never repeated:
 * after a lost answer to `startSession`, look at `listSessions` and `listChannels` before you start again.
 */
export interface Daemon {
  /** For a daemon in the role `client`. */
  readonly client: Client<typeof ClientService>;
  /** For every daemon. */
  readonly daemon: Client<typeof DaemonService>;
  /** For a daemon in the role `node`. */
  readonly node: Client<typeof NodeService>;
  /** For a daemon in the role `provider`. */
  readonly provider: Client<typeof ProviderService>;
  /** Ends the connection, and every call that still runs. */
  close(): void;
}

/** How to call a daemon. */
export interface DaemonOptions {
  /** For each call that has no limit of its own. A watch then ends too, so leave it out for one. */
  readonly defaultTimeoutMs?: number;
}

/** Makes the client for a daemon; see `findEndpoint`. It connects with the first call. */
export function connectDaemon(endpoint: string, options: DaemonOptions = {}): Daemon {
  checkNames(options, NAMES);
  if (options.defaultTimeoutMs !== undefined) checkTime('defaultTimeoutMs', options.defaultTimeoutMs);
  const sessionManager = new Http2SessionManager(
    BASE_URL,
    {
      pingIdleConnection: true,
      pingIntervalMs: KEEPALIVE_INTERVAL_MS,
      pingTimeoutMs: KEEPALIVE_TIMEOUT_MS,
    },
    { createConnection: () => connect(endpoint) },
  );
  const transport = createGrpcTransport({
    ...options,
    baseUrl: BASE_URL,
    interceptors: [namesUnavailable],
    sessionManager,
  });
  return {
    client: createClient(ClientService, transport),
    close: () => {
      sessionManager.abort();
    },
    daemon: createClient(DaemonService, transport),
    node: createClient(NodeService, transport),
    provider: createClient(ProviderService, transport),
  };
}
