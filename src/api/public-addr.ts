const BITS_PER_BYTE = 8;
const HEXADECIMAL = 16;
const LABEL_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const MAX_BYTE = 255;
const MAX_HOSTNAME_BYTES = 253;
const V4_BYTES = 4;
const V6_BYTES = 16;
const V6_GROUPS = 8;

/** IPv6 addresses that lead to the IPv4 address inside them, and the byte where that one begins. */
const V4_INSIDE = [
  { at: 12, prefix: parsePrefix('::ffff:0:0/96') },
  // A network without IPv4 makes these for ordinary servers.
  { at: 12, prefix: parsePrefix('64:ff9b::/96') },
  { at: 2, prefix: parsePrefix('2002::/16') },
];

/** Everything that is not one computer on the public internet. */
const NOT_PUBLIC = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
  '::/96',
  '64:ff9b:1::/48',
  '2001:db8::/32',
  'fc00::/7',
  'fe80::/10',
  'ff00::/8',
].map(parsePrefix);

/** The address leads into a private or reserved network. */
export class AddrNotPublicError extends Error {
  override readonly name = 'AddrNotPublicError';

  constructor(addr: string) {
    super(`address is not public: ${addr}`);
  }
}

/** The text is no host name. */
export class InvalidHostnameError extends Error {
  override readonly name = 'InvalidHostnameError';

  constructor(detail: string) {
    super(`invalid hostname: ${detail}`);
  }
}

interface Prefix {
  readonly bits: number;
  readonly bytes: readonly number[];
}

/** The bytes of an IP address, 4 or 16, or undefined when the text is none. A zone is not taken. */
export function parseAddr(text: string): readonly number[] | undefined {
  return text.includes(':') ? parseV6(text) : parseV4(text);
}

/** Refuses a text that is no host name. */
export function validateHostname(host: string): void {
  if (host.length === 0 || host.length > MAX_HOSTNAME_BYTES) {
    throw new InvalidHostnameError(`length ${host.length.toString()}`);
  }
  const wrong = host.split('.').find((label) => !LABEL_PATTERN.test(label));
  if (wrong !== undefined) throw new InvalidHostnameError(`label ${JSON.stringify(wrong)}`);
}

/**
 * Refuses an IP address in a private or reserved network, so that a peer cannot send a client into its own network. An
 * IPv6 address that leads to an IPv4 address is judged by that one.
 */
export function validatePublicAddr(addr: string): void {
  const bytes = parseAddr(addr);
  if (!bytes) throw new AddrNotPublicError(addr);

  const at = V4_INSIDE.find(({ prefix }) => startsWith(bytes, prefix))?.at;
  const plain = at === undefined ? bytes : bytes.slice(at, at + V4_BYTES);
  if (NOT_PUBLIC.some((prefix) => startsWith(plain, prefix))) throw new AddrNotPublicError(addr);
}

function parseGroups(text: string): readonly number[] | undefined {
  if (text === '') return [];

  const groups = text.split(':');
  const last = groups.at(-1) ?? '';
  const v4 = last.includes('.') ? parseV4(last) : [];
  if (!v4) return undefined;

  const plain = last.includes('.') ? groups.slice(0, -1) : groups;
  if (plain.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return undefined;
  return [...plain.flatMap((group) => split(Number.parseInt(group, HEXADECIMAL))), ...v4];
}

function parsePrefix(text: string): Prefix {
  const [addr = '', bits = ''] = text.split('/');
  return { bits: Number(bits), bytes: parseAddr(addr) ?? [] };
}

function parseV4(text: string): readonly number[] | undefined {
  const parts = text.split('.');
  const isGood = (part: string): boolean => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= MAX_BYTE;
  return parts.length === V4_BYTES && parts.every(isGood) ? parts.map(Number) : undefined;
}

function parseV6(text: string): readonly number[] | undefined {
  const [head = '', tail, ...more] = text.split('::');
  if (more.length > 0) return undefined;

  const [first, second] = [parseGroups(head), tail === undefined ? [] : parseGroups(tail)];
  if (!first || !second) return undefined;
  // An IPv4 part may stand at the end only.
  if (tail !== undefined && head.includes('.')) return undefined;

  const missing = V6_BYTES - first.length - second.length;
  if (tail === undefined) return missing === 0 ? first : undefined;
  // "::" stands for one group of zeros at least.
  if (missing < V6_BYTES / V6_GROUPS) return undefined;
  return [...first, ...Array<number>(missing).fill(0), ...second];
}

function split(group: number): readonly number[] {
  return [group >> BITS_PER_BYTE, group & MAX_BYTE];
}

function startsWith(bytes: readonly number[], { bits, bytes: prefix }: Prefix): boolean {
  if (bytes.length !== prefix.length) return false;

  for (let bit = 0; bit < bits; bit += 1) {
    const at = Math.floor(bit / BITS_PER_BYTE);
    const mask = 1 << (BITS_PER_BYTE - 1 - (bit % BITS_PER_BYTE));
    if (((bytes[at] ?? 0) & mask) !== ((prefix[at] ?? 0) & mask)) return false;
  }
  return true;
}
