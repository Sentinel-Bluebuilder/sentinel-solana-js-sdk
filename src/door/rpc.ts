import { createRpc, createSolanaRpcApi, createSolanaRpcSubscriptions, DEFAULT_RPC_CONFIG } from '@solana/kit';
import type { Rpc, RpcSubscriptions, RpcTransport, SolanaRpcApi, SolanaRpcSubscriptionsApi } from '@solana/kit';

import { checkCommitment, checkNames, checkTime, InvalidConfigError } from '../validate/validate.js';
import type { NetworkName } from '../version/version.js';
import { createDoorTransport, doorOf } from './door.js';
import type { Door, DoorTransport } from './door.js';
import { createAttempt, fetchTransport } from './rpc-attempt.js';

export { redactUrl } from './rpc-attempt.js';

const DEFAULT_TIMEOUT_MS = 10_000;

const NAMES: Readonly<Record<keyof RpcConfig, true>> = {
  commitment: true,
  timeoutMs: true,
  url: true,
  useDoor: true,
  wsUrl: true,
};

const OPTION_NAMES: Readonly<Record<keyof ClientOptions, true>> = { transport: true };

/** The public mainnet address is not for apps, so mainnet has none. */
const DEFAULT_URLS: Readonly<Partial<Record<NetworkName, RpcUrls>>> = {
  devnet: { url: 'https://api.devnet.solana.com', wsUrl: 'wss://api.devnet.solana.com' },
  localnet: { url: 'http://127.0.0.1:8899', wsUrl: 'ws://127.0.0.1:8900' },
};

/** How calls to an RPC server travel. */
export interface ClientOptions {
  /**
   * Carries every call in place of `fetch`: for a proxy, or for the app's own server. It must never send a
   * `sendTransaction` twice or to a second server: one of them may refuse what the other has taken, and the refusal
   * would read as proof that nothing was sent. For the same reason it must not try again by itself after a failure,
   * and must not follow a redirect. Kit's own transport does follow one, so a send that went out and failed never counts
   * as never sent here: its signature is followed until it lands, can no longer land, or the time to confirm is up.
   */
  readonly transport?: RpcTransport;
}

/** A client that can also listen, over a websocket. */
export interface ConnectedRpcClient extends RpcClient {
  readonly rpcSubscriptions: RpcSubscriptions<SolanaRpcSubscriptionsApi>;
}

/** A client of a Solana RPC server that stays under the limits of the server. */
export interface RpcClient {
  readonly door: Door;
  /** Kit's client, with every call in the lane `normal`. */
  readonly rpc: Rpc<SolanaRpcApi>;
  readonly transport: DoorTransport;
}

/** The RPC server of a network. */
export interface RpcConfig {
  /** A block that is only processed can still be dropped, so no payment may be decided on it. */
  readonly commitment: 'confirmed' | 'finalized';
  /** For one request, not for a whole call with its repeats. */
  readonly timeoutMs: number;
  readonly url: string;
  /** `false` gives every call its own retries, without the shared door. */
  readonly useDoor?: boolean;
  readonly wsUrl: string;
}

/** The addresses of an RPC server. */
export interface RpcUrls {
  readonly url: string;
  readonly wsUrl: string;
}

/** Checks the configuration and makes the clients for calls and for subscriptions. */
export function connect(config: RpcConfig, options?: ClientOptions): ConnectedRpcClient {
  validateRpcConfig(config);
  return { ...newClient(config, options), rpcSubscriptions: dialWs(config) };
}

/** The usual configuration for a network. Mainnet has no default address: the caller must give one. */
export function defaultRpcConfig(network: NetworkName, urls: RpcUrls | undefined = DEFAULT_URLS[network]): RpcConfig {
  if (urls === undefined) throw new InvalidConfigError(`url required: ${network} has no default address`);
  return { commitment: 'confirmed', timeoutMs: DEFAULT_TIMEOUT_MS, url: urls.url, wsUrl: urls.wsUrl };
}

/** Kit's client for subscriptions. It connects with the first subscription. */
export function dialWs(config: RpcConfig): RpcSubscriptions<SolanaRpcSubscriptionsApi> {
  return createSolanaRpcSubscriptions(config.wsUrl);
}

/**
 * A client for the configured address. All clients for one address share its door. It counts on a `fetch` that does not try
 * again by itself: an app that has replaced the global one has to see to that.
 */
export function newClient(config: RpcConfig, options: ClientOptions = {}): RpcClient {
  checkNames(config, NAMES);
  checkNames(options, OPTION_NAMES);
  checkCommitment(config.commitment);
  const door = doorOf(config.url);
  const attempt = createAttempt(config, options.transport ?? fetchTransport(config.url));
  const isForeign = options.transport !== undefined;
  const transport = createDoorTransport({ attempt, door, isForeign, off: config.useDoor === false });
  const api = createSolanaRpcApi({ ...DEFAULT_RPC_CONFIG, defaultCommitment: config.commitment });
  return { door, rpc: createRpc<SolanaRpcApi, DoorTransport>({ api, transport }), transport };
}

/** Refuses a configuration that cannot work, with the name of the field. */
export function validateRpcConfig(config: RpcConfig): void {
  checkNames(config, NAMES);
  checkCommitment(config.commitment);
  checkTime('timeoutMs', config.timeoutMs);
  if (!URL.canParse(config.url)) throw new InvalidConfigError('url url');
  if (!URL.canParse(config.wsUrl)) throw new InvalidConfigError('wsUrl url');
}
