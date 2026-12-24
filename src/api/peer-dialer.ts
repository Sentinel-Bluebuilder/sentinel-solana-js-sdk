import { lookup as systemLookup } from 'node:dns/promises';
import { connect, type Socket } from 'node:net';

import { messageOf } from '../core/wrap-error.js';
import { checkNames } from '../validate/validate.js';
import { parseAddr, validatePublicAddr } from './public-addr.js';

const NAMES: Readonly<Record<keyof PeerDialerOptions, true>> = { allowPrivateAddress: true, dial: true, lookup: true };
const V4_IN_V6 = '0,0,0,0,0,0,0,0,0,0,255,255,';

/** The name leads to no address. */
export class MissingPeerAddrsError extends Error {
  override readonly name = 'MissingPeerAddrsError';

  constructor(host: string) {
    super(`resolving ${JSON.stringify(host)}: missing peer addresses`);
  }
}

/** Opens a connection to an IP address. */
export type Dial = (address: string, port: number, signal: AbortSignal) => Promise<Socket>;

/** Finds the IP addresses of a name. */
export type Lookup = (host: string) => Promise<readonly string[]>;

/** Which addresses may be reached, and how names are looked up. */
export interface PeerDialerOptions {
  /** Also takes addresses in private and reserved networks. */
  readonly allowPrivateAddress?: boolean | undefined;
  readonly dial?: Dial | undefined;
  /** The resolver of the system when it is not given. */
  readonly lookup?: Lookup | undefined;
}

interface PeerAddr {
  readonly bytes: readonly number[];
  readonly text: string;
}

/**
 * Connects to a node or a provider. The name is looked up once, and the connection goes to an address that was checked:
 * one private address among the public ones refuses them all.
 */
export function newPeerDialer(options: PeerDialerOptions = {}): Dial {
  checkNames(options, NAMES);
  const { dial = dialTcp } = options;
  return async (host, port, signal) => {
    const errors: unknown[] = [];
    for (const address of await resolve(host, options)) {
      try {
        return await dial(address, port, signal);
      } catch (error) {
        signal.throwIfAborted();
        errors.push(error);
      }
    }
    throw new AggregateError(errors, errors.map(messageOf).join('\n'));
  };
}

/** An IPv4 address before an IPv6 address, and then by the bytes. */
function compare({ bytes: a }: PeerAddr, { bytes: b }: PeerAddr): number {
  if (a.length !== b.length) return a.length - b.length;
  const index = a.findIndex((byte, i) => byte !== b[i]);
  return index < 0 ? 0 : (a[index] ?? 0) - (b[index] ?? 0);
}

function dialTcp(address: string, port: number, signal: AbortSignal): Promise<Socket> {
  return new Promise((done, fail) => {
    const socket = connect({ host: address, port, signal });
    socket.once('error', fail);
    socket.once('connect', () => {
      socket.off('error', fail);
      done(socket);
    });
  });
}

async function lookupAll(host: string): Promise<readonly string[]> {
  return (await systemLookup(host, { all: true })).map(({ address }) => address);
}

/** Reads an address without its zone. An IPv6 address that holds an IPv4 address becomes that one. */
function readAddr(text: string): PeerAddr {
  const plain = text.replace(/%.*$/s, '');
  const bytes = parseAddr(plain);
  if (!bytes) throw new Error(`no ip address: ${JSON.stringify(text)}`);
  if (!bytes.join().startsWith(V4_IN_V6)) return { bytes, text: plain };
  const inner = bytes.slice(V4_IN_V6.split(',').length - 1);
  return { bytes: inner, text: inner.join('.') };
}

async function resolve(
  host: string,
  { allowPrivateAddress = false, lookup = lookupAll }: PeerDialerOptions,
): Promise<readonly string[]> {
  let found: readonly string[];
  try {
    found = parseAddr(host) ? [host] : await lookup(host);
  } catch (error) {
    throw new Error(`resolving ${JSON.stringify(host)}: ${messageOf(error)}`, { cause: error });
  }
  if (found.length === 0) throw new MissingPeerAddrsError(host);

  const texts = found
    .map(readAddr)
    .sort(compare)
    .map(({ text }) => text);
  if (!allowPrivateAddress) texts.forEach(validatePublicAddr);
  return [...new Set(texts)];
}
