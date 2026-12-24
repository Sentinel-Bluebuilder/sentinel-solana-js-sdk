import { getAddressEncoder, type Address, type ReadonlyUint8Array } from '@solana/kit';

const MAX_BATCH_ADDRESSES = 60;
const MAX_TRANSACTION_BYTES_V1 = 4096;
const REDEEM_STREAMS_BASE_BYTES = 265;
const REDEEM_STREAMS_PER_ITEM_BYTES = 33;
const REDEEM_VOUCHERS_BASE_BYTES = 269;
const REDEEM_VOUCHERS_PER_ITEM_BYTES = 105;

export const CAPACITY_FUND = 50;
export const CAPACITY_SWEEP = 55;
export const DEFAULT_MAX_TRANSACTION_BYTES = 1232;

export const FUND_BASE_COMPUTE_UNITS = 17_600;
export const FUND_PER_ITEM_COMPUTE_UNITS = 2_700;
export const REDEEM_STREAMS_BASE_COMPUTE_UNITS = 8_200;
export const REDEEM_STREAMS_PER_ITEM_COMPUTE_UNITS = 3_000;
export const REDEEM_VOUCHERS_BASE_COMPUTE_UNITS = 8_100;
export const REDEEM_VOUCHERS_PER_ITEM_COMPUTE_UNITS = 17_700;
export const SWEEP_BASE_COMPUTE_UNITS = 12_500;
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

/** What one instruction does to many accounts. */
export type BatchKind = 'fund' | 'redeemStreams' | 'redeemVouchers' | 'sweep';

/** How many subjects fit into one transaction of the given size. */
export function capacity(kind: BatchKind, maxBytes: number = DEFAULT_MAX_TRANSACTION_BYTES): number {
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

/** The subjects in the order that the program asks for, each one once. */
export function sortedUniqueSubjects(subjects: readonly Address[]): readonly Address[] {
  return [...new Set(subjects)]
    .map((subject) => ({ bytes: getAddressEncoder().encode(subject), subject }))
    .sort((a, b) => compareBytes(a.bytes, b.bytes))
    .map(({ subject }) => subject);
}

/**
 * Sorts the subjects and splits them, one batch for each transaction. No batch when not even one subject fits. As in Go,
 * `validateBatch` and the functions of the SDK take no batch that was split for more than the usual `maxBytes`.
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
