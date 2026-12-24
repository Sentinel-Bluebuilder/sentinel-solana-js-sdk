import { isAddress } from '@solana/kit';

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

/** Refuses what is no SHA-256: a transport that gets none takes any certificate. */
export function checkFingerprint(fingerprint: string): void {
  if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw new InvalidConfigError('fingerprint is not 64 small hex digits');
}

/** Refuses a name that is not known, which in plain JavaScript would take a limit away without a word. */
export function checkNames(config: object, known: object): void {
  const unknown = Object.keys(config).find((name) => !Object.hasOwn(known, name));
  if (unknown !== undefined) throw new InvalidConfigError(`${unknown} is not known`);
}
