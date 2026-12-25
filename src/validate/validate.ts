import { isAddress } from '@solana/kit';

/** The longest time of a timer, almost 25 days. A longer one ends after 1 ms. */
export const MAX_TIMER_MS = 2_147_483_647;

/** A configuration that cannot work. The message names the field and the rule. */
export class InvalidConfigError extends Error {
  override readonly name = 'InvalidConfigError';

  constructor(detail: string, options?: ErrorOptions) {
    super(`invalid configuration: ${detail}`, options);
  }
}

/** Refuses what is no address. Without one a generated function would take the address of the program that it knows. */
export function checkAddress(name: string, value: unknown): void {
  if (typeof value !== 'string' || !isAddress(value)) throw new InvalidConfigError(`${name} is not an address`);
}

/** Refuses `processed` too: what it shows can be gone again. */
export function checkCommitment(commitment: string): void {
  if (commitment !== 'confirmed' && commitment !== 'finalized') {
    throw new InvalidConfigError('commitment oneof=confirmed finalized');
  }
}

/** Refuses what is no SHA-256: a transport that gets none takes any certificate. */
export function checkFingerprint(fingerprint: string): void {
  if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new InvalidConfigError('fingerprint is not 64 small hex digits');
}

/** Refuses a name that is not known, which in plain JavaScript would take a limit away without a word. */
export function checkNames(config: object, known: object): void {
  const unknown = Object.keys(config).find((name) => !Object.hasOwn(known, name));
  if (unknown !== undefined) throw new InvalidConfigError(`${unknown} is not known`);
}

/** Refuses a time in milliseconds that a timer cannot keep: too long is over at once, and Node takes no fraction. */
export function checkTime(
  name: string,
  ms: unknown,
  { mayBeZero = false }: { readonly mayBeZero?: boolean } = {},
): void {
  if (typeof ms !== 'number' || !(mayBeZero ? ms >= 0 : ms > 0)) {
    throw new InvalidConfigError(`${name} ${mayBeZero ? 'gte' : 'gt'}=0`);
  }
  if (ms > MAX_TIMER_MS) throw new InvalidConfigError(`${name} max=${MAX_TIMER_MS.toString()}`);
  if (!Number.isInteger(ms)) throw new InvalidConfigError(`${name} integer`);
}
