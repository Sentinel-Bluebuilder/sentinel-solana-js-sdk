// The claims in the tests of the distributor are made by tests/support/ledger.ts. The fixed values here are those of the
// public upstream tests (sentinel-programs/crates/distributor at commit 26de524), so the helper is right by itself.
import { createPublicKey, verify } from 'node:crypto';

import type { Address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { ScheduleKind } from '../../src/generated/distributor/index.js';
import {
  bech32,
  buildLedger,
  claimantOf,
  hash160,
  keccak,
  otherSignature,
  rootsCommitment,
  scheduleBytes,
  SHARD_COUNT,
  shardOf,
  signClaim,
  signDoc,
} from '../support/ledger.js';

const hexOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

describe('T3/distributor/ledger', () => {
  it('hashes like upstream', () => {
    expect(hexOf(keccak())).toBe('c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
    const publicKey = Buffer.from('0250863ad64a87ae8a2fe83c1af1a8403cb53f53e486d8511dad8a04887e5b2352', 'hex');
    expect(hexOf(hash160(publicKey))).toBe('f54a5851e9372b87810a8e60cdd2e7cfd80b6e31');
  });

  it('writes addresses like upstream', () => {
    expect(bech32(new Uint8Array(20))).toBe('sent1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqgckxrj');
  });

  it('puts an address in the shard of its 20 bytes', () => {
    const bytes = new Uint8Array(20).fill(0x42);
    const [low = 0, high = 0] = keccak('sentinel-migration/shard/v1', bytes);
    expect(shardOf(bech32(bytes))).toBe((low + 256 * high) % SHARD_COUNT);
  });

  it('writes a schedule as the program hashes it', () => {
    const periods = [{ amount: 40n, lengthSeconds: 10n }];
    const bytes = scheduleBytes({ endAt: 110n, kind: ScheduleKind.Periodic, periods, startAt: 100n, total: 40n });
    // Kind, start, end, number of periods, length and amount of each, total.
    expect(hexOf(bytes)).toBe(
      ['02', '6400000000000000', '6e00000000000000', '01000000', '0a00000000000000', '2800000000000000'].join('') +
        '2800000000000000',
    );
  });

  it.each([1, 2, 3, 5, 8])('leads every one of %i leaves to the root', (count) => {
    const entries = Array.from({ length: count }, (_, i) => {
      const { address, publicKey } = claimantOf(i);
      return { address, liquid: BigInt(i), publicKey, shardId: 7 };
    });
    const { leafCounts, leaves, roots } = buildLedger(entries);
    expect(leafCounts[7]).toBe(count);
    expect(new Set(leaves.map(({ leafIndex }) => leafIndex)).size).toBe(count);
    for (const { address, leafIndex, liquid, proof, publicKey } of leaves) {
      const numbers = Buffer.alloc(16);
      numbers.writeBigUInt64LE(liquid);
      const index = Uint8Array.of(7, 0, leafIndex, 0, 0, 0);
      const length = Uint8Array.of(address.length, 0, 0, 0);
      const parts = [index, publicKey, length, address, numbers, new Uint8Array(32)];
      const leaf = keccak(Uint8Array.of(0), 'sentinel-migration/v1', ...parts);
      const root = proof.reduce((hash, next) => {
        const [low, high] = [hash, next].sort((a, b) => Buffer.compare(a, b));
        return keccak(Uint8Array.of(1), 'sentinel-migration/v1', low ?? hash, high ?? next);
      }, leaf);
      expect(root).toEqual(roots[7]);
    }
  });

  it('commits to the roots, the counts and the total', () => {
    const roots = [new Uint8Array(32).fill(1), new Uint8Array(32).fill(2)];
    const all = Uint8Array.of(2, 0, 0, 0, ...new Uint8Array(32).fill(1), ...new Uint8Array(32).fill(2));
    const counts = Uint8Array.of(2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0);
    const total = Uint8Array.of(5, 0, 0, 0, 0, 0, 0, 0);
    expect(rootsCommitment(roots, [3, 4], 5n)).toEqual(keccak('sentinel-migration/roots/v1', all, counts, total));
  });

  it('signs the claim with the small half, for the key of the address', () => {
    const claimant = claimantOf(3);
    const beneficiary = '11111111111111111111111111111111' as Address;
    const commitment = new Uint8Array(32).fill(0x33);
    const key = createPublicKey(claimant.key);
    const payload =
      'sentinel-claim:11111111111111111111111111111111:' +
      `${'33'.repeat(32)}:SentineLDistributor111111111111111111111111`;
    const document = signDoc(claimant.address, payload);
    for (let i = 0; i < 20; i += 1) {
      const signature = signClaim(claimant, { address: claimant.address, beneficiary, commitment });
      expect((signature[32] ?? 255) < 0x80).toBe(true);
      const other = otherSignature(signature);
      expect((other[32] ?? 0) >= 0x7f).toBe(true);
      for (const one of [signature, other]) {
        expect(verify('sha256', document, { dsaEncoding: 'ieee-p1363', key }, one)).toBe(true);
      }
    }
  });
});
