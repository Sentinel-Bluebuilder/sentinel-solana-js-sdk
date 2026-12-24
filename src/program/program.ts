import { getBase16Encoder, type ReadonlyUint8Array } from '@solana/kit';

import type { Config } from '../generated/dvpn/accounts/config.js';
import type { Node } from '../generated/dvpn/accounts/node.js';
import type { Provider } from '../generated/dvpn/accounts/provider.js';
import * as dvpn from '../generated/dvpn/constants/dvpn.js';

const COUNTRY = /^[A-Za-z]{2}$/;
const ID = /^[0-9a-fA-F]{64}$/;

/** Sign tickets for a provider. */
export const PERM_ISSUE_TICKETS = dvpn.PERM_OPEN_LEASE;
/** Sign the metadata of a node. */
export const PERM_SIGN_NODE_METADATA = dvpn.PERM_UPDATE_NODE;
/** Sign the metadata of a provider. */
export const PERM_SIGN_PROVIDER_METADATA = dvpn.PERM_UPDATE_PROVIDER;
/** Use a channel of the owner. */
export const PERM_USE_CHANNEL = dvpn.PERM_OPEN_CHANNEL;
/** Use a lease of the owner. */
export const PERM_USE_LEASE = dvpn.PERM_OPEN_LEASE;
/** Use a subscription of the owner. */
export const PERM_USE_SUBSCRIPTION = dvpn.PERM_OPEN_SUBSCRIPTION;

/** All that a client needs to act for a user. */
export const PERMS_CLIENT =
  dvpn.PERM_OPEN_CHANNEL |
  dvpn.PERM_FUND_CHANNELS |
  dvpn.PERM_START_CLOSE_CHANNEL |
  dvpn.PERM_CLOSE_CHANNEL |
  dvpn.PERM_OPEN_SUBSCRIPTION;
/** All that a node needs to act for its owner. */
export const PERMS_NODE = dvpn.PERM_LIST_NODE | dvpn.PERM_UPDATE_NODE;
/** All that a provider's server needs to act for its owner. */
export const PERMS_PROVIDER =
  dvpn.PERM_UPDATE_PROVIDER |
  dvpn.PERM_OPEN_LEASE |
  dvpn.PERM_FUND_LEASES |
  dvpn.PERM_START_CLOSE_LEASE |
  dvpn.PERM_CLOSE_LEASE;

/** An hour as the program counts it. */
export const SECONDS_PER_HOUR = 3600n;

/** The text is no country code. */
export class InvalidCountryError extends Error {
  override readonly name = 'InvalidCountryError';

  constructor(text: string, options?: ErrorOptions) {
    super(`country must be two ASCII letters: ${text}`, options);
  }
}

/** The text is no id. */
export class InvalidIdError extends Error {
  override readonly name = 'InvalidIdError';

  constructor(text: string, options?: ErrorOptions) {
    super(`id must be 64 hexadecimal characters: ${JSON.stringify(text)}`, options);
  }
}

/** What a payment stream has run up. */
export interface Stream {
  /** The most it can take, in base units. */
  readonly escrow: bigint;
  /** In base units. */
  readonly ratePerHour: bigint;
  /** Unix seconds. */
  readonly startedAt: bigint;
  /** What had run up before `startedAt`, in base units. */
  readonly streamBase: bigint;
}

/** Tells whether the listing of a node is still valid at `now`, in Unix seconds. */
export function live(
  node: Pick<Node, 'listedAt'>,
  config: Pick<Config, 'nodeListingTtlSeconds'>,
  now: bigint,
): boolean {
  return node.listedAt > 0n && now < node.listedAt + BigInt(config.nodeListingTtlSeconds);
}

/** The address of a node's API. */
export function nodeUri(node: Pick<Node, 'uri' | 'uriLen'>): string {
  return formatUri(node.uri, node.uriLen);
}

/** Reads a country code, in either case, as the program stores it. */
export function parseCountry(text: string): Uint8Array {
  if (!COUNTRY.test(text)) throw new InvalidCountryError(text);
  return new TextEncoder().encode(text.toUpperCase());
}

/** Reads the 32 bytes of an id. */
export function parseId(text: string): Uint8Array {
  if (!ID.test(text)) throw new InvalidIdError(text);
  return new Uint8Array(getBase16Encoder().encode(text));
}

/** The address of a provider's API. */
export function providerUri(provider: Pick<Provider, 'uri' | 'uriLen'>): string {
  return formatUri(provider.uri, provider.uriLen);
}

/** What a stream has run up at `now`, in Unix seconds: never more than its escrow. */
export function streamAccrued({ escrow, ratePerHour, startedAt, streamBase }: Stream, now: bigint): bigint {
  const elapsed = now > startedAt ? now - startedAt : 0n;
  const accrued = streamBase + (ratePerHour * elapsed) / SECONDS_PER_HOUR;
  return accrued < escrow ? accrued : escrow;
}

function formatUri(raw: ReadonlyUint8Array, length: number): string {
  if (length > raw.length) return '';
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(raw.slice(0, length)));
}
