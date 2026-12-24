import { InvalidHostnameError, parseAddr, validateHostname } from './public-addr.js';

const DEFAULT_PEER_PORT = 443;
const MAX_PEER_URL_BYTES = 128;
const MAX_PORT = 65_535;

// Read by hand: the URL class repairs what it is given, and would take texts that the Go nodes refuse.
const URL_PARTS =
  /^(?<scheme>[A-Za-z][A-Za-z0-9+.-]*):\/\/(?<authority>[^/?#]*)(?<path>[^?#]*)(?<query>\?[^#]*)?(?:#(?<fragment>.*))?$/s;
const AUTHORITY = /^(?:\[(?<v6>[^[\]]*)\]|(?<name>[^:[\]]*))(?<port>:.*)?$/s;

/** The text is no address of a node or a provider. */
export class InvalidPeerUrlError extends Error {
  override readonly name = 'InvalidPeerUrlError';

  constructor(part: string, raw: string) {
    super(`invalid peer url: ${part}: ${JSON.stringify(raw)}`);
  }
}

/** Where a node or a provider answers. It always speaks HTTPS. */
export interface PeerUrl {
  /** A host name or an IP address, in small letters and without brackets. */
  readonly host: string;
  readonly port: number;
}

/** Reads the address that a node or a provider gave on the chain or in its metadata. */
export function parsePeerUrl(raw: string): PeerUrl {
  const size = new TextEncoder().encode(raw).length;
  if (size > MAX_PEER_URL_BYTES) throw new InvalidPeerUrlError(`length ${size.toString()} bytes`, '');

  const groups = URL_PARTS.exec(raw)?.groups;
  if (!groups) throw new InvalidPeerUrlError('syntax', raw);
  const { authority = '', fragment = '', path = '', query, scheme = '' } = groups;
  const checks = {
    scheme: scheme.toLowerCase() === 'https',
    'user info': !authority.includes('@'),
    query: query === undefined,
    fragment: fragment === '',
    path: path === '' || path === '/',
  };
  const wrong = Object.entries(checks).find(([, isGood]) => !isGood);
  if (wrong) throw new InvalidPeerUrlError(wrong[0], raw);
  return readAuthority(authority, raw);
}

/** Writes the host and the port. */
export function peerAddr({ host, port }: PeerUrl): string {
  return `${host.includes(':') ? `[${host}]` : host}:${port.toString()}`;
}

/** Writes the address with its port, also when it is the usual one. */
export function peerUrlText(url: PeerUrl): string {
  return `https://${peerAddr(url)}`;
}

function isHost(host: string): boolean {
  if (parseAddr(host)) return true;
  try {
    validateHostname(host);
    return true;
  } catch (error) {
    if (error instanceof InvalidHostnameError) return false;
    throw error;
  }
}

function readAuthority(authority: string, raw: string): PeerUrl {
  const { name = '', port, v6 } = AUTHORITY.exec(authority)?.groups ?? {};
  const host = (v6 ?? name).toLowerCase();
  // Brackets hold an IPv6 address and nothing else.
  const isGood = v6 === undefined ? isHost(host) : host.includes(':') && parseAddr(host) !== undefined;
  if (!isGood) throw new InvalidPeerUrlError('host', raw);
  return { host, port: readPort(port, raw) };
}

function readPort(text: string | undefined, raw: string): number {
  if (text === undefined) return DEFAULT_PEER_PORT;

  const port = /^:\d+$/.test(text) ? Number(text.slice(1)) : 0;
  if (port === 0 || port > MAX_PORT) throw new InvalidPeerUrlError('port', raw);
  return port;
}
