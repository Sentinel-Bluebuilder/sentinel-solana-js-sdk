import { getAddressEncoder, type Address, type ReadonlyUint8Array } from '@solana/kit';

import { InvalidConfigError } from '../validate/validate.js';

const MAX_BATCH_ADDRESSES = 60;
const MAX_TRANSACTION_BYTES_V1 = 4096;
const REDEEM_STREAMS_BASE_BYTES = 265;
const REDEEM_STREAMS_PER_ITEM_BYTES = 33;
const REDEEM_VOUCHERS_BASE_BYTES = 269;
const REDEEM_VOUCHERS_PER_ITEM_BYTES = 105;

/** The most channels that one transaction can fund. */
export const CAPACITY_FUND = 50;
/** The most subjects that one transaction can sweep. */
export const CAPACITY_SWEEP = 55;
/** The size of a transaction that every server takes. */
export const DEFAULT_MAX_TRANSACTION_BYTES = 1232;

/** What `fundChannels` costs without a channel; each channel adds its own part. */
export const FUND_BASE_COMPUTE_UNITS = 17_600;
/** What each channel adds to `fundChannels`. */
export const FUND_PER_ITEM_COMPUTE_UNITS = 2_700;
/** What `redeemStreams` costs without a channel. */
export const REDEEM_STREAMS_BASE_COMPUTE_UNITS = 8_200;
/** What each channel adds to `redeemStreams`. */
export const REDEEM_STREAMS_PER_ITEM_COMPUTE_UNITS = 3_000;
/** What `redeemVouchers` costs without a voucher. */
export const REDEEM_VOUCHERS_BASE_COMPUTE_UNITS = 8_100;
/** What each voucher adds to `redeemVouchers`. */
export const REDEEM_VOUCHERS_PER_ITEM_COMPUTE_UNITS = 17_700;
/** What a sweep costs without a subject. */
export const SWEEP_BASE_COMPUTE_UNITS = 12_500;
/** What each subject adds to a sweep. */
export const SWEEP_PER_ITEM_COMPUTE_UNITS = 2_300;

/** The program takes the subjects of a batch only in the order of their bytes, each one once. */
export class BatchNotSortedError extends Error {
  override readonly name = 'BatchNotSortedError';

  constructor(index: number, options?: ErrorOptions) {
    super(`batch not sorted: subject ${String(index)}`, options);
  }
}

/** The batch does not fit into one transaction. */
export class BatchTooLargeError extends Error {
  override readonly name = 'BatchTooLargeError';

  constructor(count: number, capacity: number, options?: ErrorOptions) {
    super(`batch too large: ${String(count)} subjects exceed ${String(capacity)}`, options);
  }
}

/** One batch: `values[i]` belongs to `subjects[i]`. */
export interface PairBatch<TValue> {
  readonly subjects: readonly Address[];
  readonly values: TValue[];
}

/** What one instruction does to many accounts. */
export type BatchKind = 'fund' | 'redeemStreams' | 'redeemVouchers' | 'sweep';

/** How many subjects fit into one transaction of the given size. */
export function capacity(kind: BatchKind, maxBytes: number = DEFAULT_MAX_TRANSACTION_BYTES): number {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new InvalidConfigError('maxBytes integer gt=0');
  switch (kind) {
    case 'fund':
      return CAPACITY_FUND;
    case 'redeemStreams':
      return fitting(maxBytes, REDEEM_STREAMS_BASE_BYTES, REDEEM_STREAMS_PER_ITEM_BYTES);
    case 'redeemVouchers':
      return fitting(maxBytes, REDEEM_VOUCHERS_BASE_BYTES, REDEEM_VOUCHERS_PER_ITEM_BYTES);
    case 'sweep':
      return CAPACITY_SWEEP;
  }
}

/** How many compute units a batch needs. */
export function computeUnits(kind: BatchKind, count: number): number {
  switch (kind) {
    case 'fund':
      return FUND_BASE_COMPUTE_UNITS + count * FUND_PER_ITEM_COMPUTE_UNITS;
    case 'redeemStreams':
      return REDEEM_STREAMS_BASE_COMPUTE_UNITS + count * REDEEM_STREAMS_PER_ITEM_COMPUTE_UNITS;
    case 'redeemVouchers':
      return REDEEM_VOUCHERS_BASE_COMPUTE_UNITS + count * REDEEM_VOUCHERS_PER_ITEM_COMPUTE_UNITS;
    case 'sweep':
      return SWEEP_BASE_COMPUTE_UNITS + count * SWEEP_PER_ITEM_COMPUTE_UNITS;
  }
}

/**
 * The subjects in the order that the program asks for, each one once. Where each subject has a value of its own, such as
 * an amount, take `splitPairs`: a list of values beside this one would keep its old order.
 */
export function sortedUniqueSubjects(subjects: readonly Address[]): readonly Address[] {
  return [...new Set(subjects)]
    .map((subject) => ({ bytes: getAddressEncoder().encode(subject), subject }))
    .sort((a, b) => compareBytes(a.bytes, b.bytes))
    .map(({ subject }) => subject);
}

/**
 * Sorts the subjects and splits them, one batch for each transaction. No batch when not even one subject fits. As in Go,
 * `validateBatch` and the functions of the SDK take no batch that was split for more than the usual `maxBytes`.
 *
 * Each batch is a payment of its own: after a failure, repeat only those that did not land. Where each subject has a value
 * of its own, such as an amount, take `splitPairs`: a list of values beside this one would keep its old order.
 */
export function splitBatches(
  kind: BatchKind,
  subjects: readonly Address[],
  maxBytes?: number,
): readonly (readonly Address[])[] {
  const sorted = sortedUniqueSubjects(subjects);
  const size = capacity(kind, maxBytes);
  if (size === 0) return [];

  const batches: (readonly Address[])[] = [];
  for (let start = 0; start < sorted.length; start += size) batches.push(sorted.slice(start, start + size));
  return batches;
}

/**
 * Like `splitBatches`, for subjects that each have a value of their own: the `amounts` of `fundChannels`, or the
 * `vouchers` of a redemption. Each value stays with its subject.
 */
export function splitPairs<TValue>(
  kind: BatchKind,
  pairs: ReadonlyMap<Address, TValue>,
  maxBytes?: number,
): readonly PairBatch<TValue>[] {
  return splitBatches(kind, [...pairs.keys()], maxBytes).map((subjects) => ({
    subjects,
    // Every subject is a key of the map.
    values: subjects.map((subject) => pairs.get(subject) as TValue),
  }));
}

/** Refuses a batch that the program would refuse. */
export function validateBatch(kind: BatchKind, subjects: readonly Address[]): void {
  const most = capacity(kind);
  if (subjects.length > most) throw new BatchTooLargeError(subjects.length, most);

  const { encode } = getAddressEncoder();
  let last: ReadonlyUint8Array | undefined;
  for (const [index, subject] of subjects.entries()) {
    const bytes = encode(subject);
    if (last !== undefined && compareBytes(last, bytes) >= 0) throw new BatchNotSortedError(index);
    last = bytes;
  }
}

function compareBytes(a: ReadonlyUint8Array, b: ReadonlyUint8Array): number {
  const index = a.findIndex((byte, i) => byte !== b[i]);
  return index < 0 ? 0 : (a[index] ?? 0) - (b[index] ?? 0);
}

function fitting(maxBytes: number, baseBytes: number, bytesPerItem: number): number {
  const free = Math.min(maxBytes, MAX_TRANSACTION_BYTES_V1) - baseBytes;
  return free < 0 ? 0 : Math.min(Math.floor(free / bytesPerItem), MAX_BATCH_ADDRESSES);
}
