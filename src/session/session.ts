import { SECONDS_PER_HOUR } from '../program/program.js';
import { checkAmounts, MAX_U64 } from './amounts.js';

const PERCENT = 100n;

/** The smallest price of a prepaid block, in base units. */
const MIN_PREPAY_PRICE = 2n;

/** A gigabyte as the program counts it, not 2^30. */
export const BYTES_PER_GB = 1_000_000_000n;

/** The names of the two bases, as they are on the wire. */
export const BASES = ['per_gb', 'per_hour'] as const;

/** The text is no basis. */
export class InvalidBasisError extends Error {
  override readonly name = 'InvalidBasisError';

  constructor(text: string, options?: ErrorOptions) {
    super(`invalid basis: ${JSON.stringify(text)}`, options);
  }
}

/** The node asks for a larger prepaid block than the caller allows. */
export class PrepayExceedsMaximumError extends Error {
  override readonly name = 'PrepayExceedsMaximumError';

  constructor(options?: ErrorOptions) {
    super('node minimum prepay exceeds the configured maximum', options);
  }
}

/** The prepaid block would cost less than two base units. */
export class PrepayTooSmallError extends Error {
  override readonly name = 'PrepayTooSmallError';

  constructor(options?: ErrorOptions) {
    super('prepay block costs fewer than two base units', options);
  }
}

/** The prepaid block would be empty. */
export class PrepayZeroError extends Error {
  override readonly name = 'PrepayZeroError';

  constructor(options?: ErrorOptions) {
    super('prepay block is zero', options);
  }
}

/** What is paid for: traffic or time. */
export type Basis = (typeof BASES)[number];

/** The prices of a node for a channel, from its account or its metadata. */
export interface ChannelPrices {
  readonly channelPricePerGb: bigint;
  readonly channelPricePerHour: bigint;
}

/** The limits of a prepaid block, in bytes or in seconds, as the basis says. */
export interface PrepayLimits {
  readonly configured: bigint;
  readonly maximum: bigint;
  readonly minimum: bigint;
}

/** What a session costs. */
export interface Terms {
  readonly basis: Basis;
  /** In base units of the token, for one GB or one hour. */
  readonly price: bigint;
}

/** What a session has used. */
export interface Usage {
  readonly rxBytes: bigint;
  readonly seconds: bigint;
  readonly txBytes: bigint;
}

/** How much of the usage the price applies to: bytes or seconds. A count that is missing is refused, not guessed. */
export function amountOf({ rxBytes, seconds, txBytes }: Usage, basis: Basis): bigint {
  if (parseBasis(basis) === 'per_hour') {
    checkAmounts({ seconds });
    return seconds;
  }
  checkAmounts({ rxBytes, txBytes });
  return saturate(rxBytes + txBytes);
}

/** What is paid ahead of what is owed, in base units. */
export function headroom(paid: bigint, owed: bigint): bigint {
  return paid > owed ? paid - owed : 0n;
}

/** The price of an amount in base units, rounded up. A price above the largest u64 is the largest u64. */
export function owed(basis: Basis, price: bigint, amount: bigint): bigint {
  return saturate(divideUp(amount * price, unitOf(basis)));
}

/** Reads the name of a basis. */
export function parseBasis(text: string): Basis {
  const found = BASES.find((basis) => basis === text);
  if (found === undefined) throw new InvalidBasisError(text);
  return found;
}

/** The size of a prepaid block, in bytes or in seconds, that both sides accept. */
export function prepayBlock(terms: Terms, { configured, maximum, minimum }: PrepayLimits): bigint {
  checkAmounts({ configured, maximum, minimum, price: terms.price });
  if (minimum > maximum) throw new PrepayExceedsMaximumError();

  const floor = terms.price > 0n ? unitOf(terms.basis) / terms.price + 1n : 0n;
  const wanted = [configured, minimum, floor].reduce((most, value) => (value > most ? value : most));
  const block = wanted < maximum ? wanted : maximum;
  if (block === 0n) throw new PrepayZeroError();
  if (terms.price > 0n && owed(terms.basis, terms.price, block) < MIN_PREPAY_PRICE) throw new PrepayTooSmallError();
  return block;
}

/** The terms of a node for a channel. The price comes with its basis, so that the two cannot be mixed up. */
export function termsOf(basis: Basis, { channelPricePerGb, channelPricePerHour }: ChannelPrices): Terms {
  return { basis, price: parseBasis(basis) === 'per_hour' ? channelPricePerHour : channelPricePerGb };
}

/** By how much two counts of the same usage may differ: a part of the local count and one block, rounded up. */
export function tolerance(local: bigint, block: bigint, percent: number): bigint {
  return saturate(divideUp((local + block) * BigInt(percent), PERCENT));
}

/** How many bytes or seconds the price is for. */
export function unitOf(basis: Basis): bigint {
  return parseBasis(basis) === 'per_hour' ? SECONDS_PER_HOUR : BYTES_PER_GB;
}

/** Refuses terms with an unknown basis. */
export function validateTerms(terms: Terms): void {
  parseBasis(terms.basis);
}

function divideUp(value: bigint, divisor: bigint): bigint {
  return (value + divisor - 1n) / divisor;
}

function saturate(value: bigint): bigint {
  return value < MAX_U64 ? value : MAX_U64;
}
