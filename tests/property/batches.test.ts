// Batches for any accounts: nothing is lost, nothing is there twice, and the program takes the order.
import { getAddressDecoder, getAddressEncoder } from '@solana/kit';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  BatchNotSortedError,
  BatchTooLargeError,
  capacity,
  DEFAULT_MAX_TRANSACTION_BYTES,
  sortedUniqueSubjects,
  splitBatches,
  validateBatch,
  type BatchKind,
} from '../../src/program/batch.js';
import { tryAll } from './limits.js';

const kind = fc.constantFrom<BatchKind[]>('fund', 'redeemStreams', 'redeemVouchers', 'sweep');
// Mostly zeros, so that many addresses are equal or differ late.
const address = fc
  .array(fc.constantFrom(0, 0, 0, 1, 255), { maxLength: 32, minLength: 32 })
  .map((bytes) => getAddressDecoder().decode(Uint8Array.from(bytes)));
const subjects = fc.array(address, { maxLength: 150 }).chain((some) => fc.shuffledSubarray([...some, ...some]));
const bytesOf = (text: Parameters<ReturnType<typeof getAddressEncoder>['encode']>[0]): Buffer =>
  Buffer.from(new Uint8Array(getAddressEncoder().encode(text)));

describe('T9/property-batches', () => {
  it('sorts by the bytes and keeps each one once', async () => {
    await tryAll(
      fc.property(subjects, (given) => {
        const sorted = sortedUniqueSubjects(given);
        expect(new Set(sorted)).toEqual(new Set(given));
        sorted.slice(1).forEach((subject, i) => {
          expect(Buffer.compare(bytesOf(sorted[i] ?? subject), bytesOf(subject))).toBe(-1);
        });
        expect(sortedUniqueSubjects(sorted)).toEqual(sorted);
      }),
    );
  });

  it('splits into batches that together are everything and that the SDK takes', async () => {
    const size = fc.integer({ max: DEFAULT_MAX_TRANSACTION_BYTES, min: 1 });
    await tryAll(
      fc.property(kind, subjects, size, (of, given, maxBytes) => {
        const batches = splitBatches(of, given, maxBytes);
        const most = capacity(of, maxBytes);
        expect(batches.flat()).toEqual(most === 0 ? [] : sortedUniqueSubjects(given));
        for (const [i, batch] of batches.entries()) {
          expect(batch).toHaveLength(i < batches.length - 1 ? most : batch.length);
          expect(batch.length).toBeGreaterThan(0);
          expect(batch.length).toBeLessThanOrEqual(most);
          validateBatch(of, batch);
        }
      }),
    );
  });

  it('refuses exactly those that are too many or out of order', async () => {
    await tryAll(
      fc.property(kind, fc.array(address, { maxLength: 70 }), (of, given) => {
        const isSorted = JSON.stringify(sortedUniqueSubjects(given)) === JSON.stringify(given);
        const check = (): void => {
          validateBatch(of, given);
        };
        if (given.length > capacity(of)) expect(check).toThrow(BatchTooLargeError);
        else if (isSorted) expect(check).not.toThrow();
        else expect(check).toThrow(BatchNotSortedError);
      }),
    );
  });

  it('has room for a whole number that grows with the size, up to the limits of the program', async () => {
    const size = fc.integer({ max: 10_000, min: 1 });
    await tryAll(
      fc.property(kind, size, size, (of, a, b) => {
        const [small, large] = [capacity(of, Math.min(a, b)), capacity(of, Math.max(a, b))];
        expect(Number.isInteger(small) && small >= 0).toBe(true);
        expect(large).toBeGreaterThanOrEqual(small);
        expect(large).toBeLessThanOrEqual(60);
      }),
    );
  });
});
