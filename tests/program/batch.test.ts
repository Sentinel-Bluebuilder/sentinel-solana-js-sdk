import {
  appendTransactionMessageInstruction,
  blockhash,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getTransactionEncoder,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLoadedAccountsDataSizeLimit,
  setTransactionMessagePriorityFeeLamports,
} from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import * as batch from '../../src/program/batch.js';
import { remainingAccounts } from '../../src/program/client.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { addressOf } from '../support/fake-accounts.js';

describe('T1/go/program/batch/TestCapacityFor', () => {
  it.each([
    ['redeemVouchers', 1232, 9],
    ['redeemVouchers', 4096, 36],
    ['redeemVouchers', 5000, 36],
    ['redeemStreams', 1232, 29],
    ['redeemStreams', 4096, 60],
    ['redeemVouchers', 100, 0],
    ['fund', 1232, batch.CAPACITY_FUND],
    ['sweep', 100, batch.CAPACITY_SWEEP],
  ] as const)('%s in %i bytes: %i', (kind, maxBytes, want) => {
    expect(batch.capacity(kind, maxBytes)).toBe(want);
  });
});

describe('T1/go/program/batch/TestCapacityFor_SerializedRedeemTransactions', () => {
  it.each([
    ['redeemVouchers', 9, 1214],
    ['redeemVouchers', 10, 1319],
    ['redeemStreams', 29, 1222],
    ['redeemStreams', 30, 1255],
    ['redeemStreams', 60, 2245],
  ] as const)('%s of %i: %i bytes', async (kind, count, want) => {
    const signer = createNoopSigner(addressOf(250));
    const subjects = Array.from({ length: count }, (_, i) => addressOf(i + 1, ...new Array<number>(30).fill(0), 1));
    const input = { node: addressOf(), signer };
    const voucher = { cumulativeAmount: 0n, signature: new Uint8Array(64) };
    const built =
      kind === 'redeemVouchers'
        ? await dvpn.getRedeemChannelVouchersInstructionAsync({ ...input, vouchers: subjects.map(() => voucher) })
        : await dvpn.getRedeemChannelStreamsInstructionAsync(input);
    const instruction = { ...built, accounts: [...built.accounts, ...remainingAccounts(subjects)] };

    const message = pipe(
      createTransactionMessage({ version: 1 }),
      (empty) => setTransactionMessageFeePayer(signer.address, empty),
      (empty) =>
        setTransactionMessageLifetimeUsingBlockhash(
          { blockhash: blockhash(addressOf()), lastValidBlockHeight: 0n },
          empty,
        ),
      (empty) => setTransactionMessageComputeUnitLimit(200_000, empty),
      (empty) => setTransactionMessageLoadedAccountsDataSizeLimit(65_536, empty),
      (empty) => setTransactionMessagePriorityFeeLamports(1n, empty),
      (empty) => appendTransactionMessageInstruction(instruction, empty),
    );
    const { length } = getTransactionEncoder().encode(compileTransaction(message));
    expect(length).toBe(want);
    expect(count <= batch.capacity(kind)).toBe(length <= batch.DEFAULT_MAX_TRANSACTION_BYTES);
  });
});

describe('T1/go/program/batch/TestComputeUnits', () => {
  it.each([
    ['redeemVouchers', 9, 8_100 + 9 * 17_700],
    ['fund', 50, 17_600 + 50 * 2_700],
    ['redeemStreams', 29, 8_200 + 29 * 3_000],
    ['sweep', 55, 12_500 + 55 * 2_300],
  ] as const)('%s of %i', (kind, count, want) => {
    expect(batch.computeUnits(kind, count)).toBe(want);
  });
});

describe('T1/go/program/batch/TestSplitBatches', () => {
  const subjects = Array.from({ length: 80 }, (_, i) => addressOf(i % 40, Math.floor(i / 40)));

  it('fills each batch in the order of the bytes', () => {
    const batches = batch.splitBatches('redeemVouchers', subjects);
    expect(batches.map(({ length }) => length)).toEqual([9, 9, 9, 9, 9, 9, 9, 9, 8]);
    expect(batch.splitBatches('redeemVouchers', subjects, 4096)).toHaveLength(3);
    const sorted = Array.from({ length: 80 }, (_, i) => addressOf(Math.floor(i / 2), i % 2));
    expect(batches.flat()).toEqual(sorted);
    expect(batch.sortedUniqueSubjects([...subjects, ...subjects])).toEqual(sorted);
    for (const each of batches) {
      expect(() => {
        batch.validateBatch('redeemVouchers', each);
      }).not.toThrow();
    }
  });

  it('refuses what the program refuses', () => {
    const [first = addressOf(), second = addressOf()] = subjects;
    const check = (kind: batch.BatchKind, of: Parameters<typeof batch.validateBatch>[1]) => (): void => {
      batch.validateBatch(kind, of);
    };
    expect(check('redeemVouchers', subjects.slice(0, 10))).toThrow(batch.BatchTooLargeError);
    expect(check('sweep', [second, first])).toThrow(batch.BatchNotSortedError);
    expect(check('sweep', [first, first])).toThrow(batch.BatchNotSortedError);
    expect(check('sweep', [first, second])).not.toThrow();
  });
});

describe('T1/go/program/batch/TestSplitBatches_UnknownKind', () => {
  it('has no batch when there is nothing, or when nothing fits', () => {
    expect(batch.splitBatches('sweep', [])).toEqual([]);
    expect(batch.splitBatches('redeemVouchers', [addressOf()], 100)).toEqual([]);
    // @ts-expect-error -- an unknown kind does not compile
    batch.computeUnits('other', 1);
  });
});

describe('T1/batch-size-refused', () => {
  it.each([0, -1, 1.5, NaN, Infinity, '1232' as never, null as never])(
    '%s bytes: an error, no lost subject',
    (size) => {
      for (const kind of ['fund', 'redeemStreams', 'redeemVouchers', 'sweep'] as const) {
        expect(() => batch.splitBatches(kind, [addressOf()], size)).toThrow(InvalidConfigError);
      }
    },
  );
});

describe('T1/split-pairs', () => {
  it('keeps each value with its subject, in the order of the bytes', () => {
    const pairs = new Map([3, 1, 2].map((i) => [addressOf(i), BigInt(i)]));
    expect(batch.splitPairs('fund', pairs)).toEqual([
      { subjects: [addressOf(1), addressOf(2), addressOf(3)], values: [1n, 2n, 3n] },
    ]);
  });

  it('splits like splitBatches, and leaves no value out', () => {
    const pairs = new Map(Array.from({ length: 60 }, (_, i) => [addressOf(59 - i), 59 - i]));
    const batches = batch.splitPairs('fund', pairs);
    expect(batches.map(({ subjects }) => subjects)).toEqual(batch.splitBatches('fund', [...pairs.keys()]));
    expect(batches.map(({ values }) => values.length)).toEqual([50, 10]);
    expect(batches.flatMap(({ values }) => values)).toEqual(Array.from({ length: 60 }, (_, i) => i));
    expect(batch.splitPairs('redeemVouchers', pairs, 4096).map(({ values }) => values.length)).toEqual([36, 24]);
    expect(batch.splitPairs('fund', new Map())).toEqual([]);
  });
});
