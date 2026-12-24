// The list of who may claim what, as the distributor program checks it: hashes, trees, addresses and signatures.
// Written after sentinel-programs/crates/distributor of the public upstream repository at commit 26de524.
import { createECDH, createHash, createPrivateKey, sign, type KeyObject } from 'node:crypto';

import { getU32Encoder, getU64Encoder, type Address, type ReadonlyUint8Array } from '@solana/kit';
import { keccak_256 } from '@noble/hashes/sha3.js';

import * as distributor from '../../src/generated/distributor/index.js';

export const SHARD_COUNT = 128;
export const NO_HASH = new Uint8Array(32);
/** In place of a public key that nobody has seen yet. */
export const UNREVEALED = new Uint8Array(33);

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const LEAF = 'sentinel-migration/v1';
// The order of the curve of the keys.
const ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

type Bytes = ReadonlyUint8Array | Uint8Array;

/** Somebody with an address on the old chain. */
export interface Claimant {
  readonly address: string;
  readonly key: KeyObject;
  readonly publicKey: Uint8Array;
}

/** What somebody may claim. */
export interface Entry {
  readonly address: string;
  /** Without it, the next free one of the shard. */
  readonly leafIndex?: number;
  readonly liquid?: bigint;
  readonly locked?: bigint;
  readonly publicKey: Uint8Array;
  readonly scheduleHash?: Uint8Array;
  /** Without it, the one that the address belongs to. */
  readonly shardId?: number;
}

export interface Leaf extends Required<Entry> {
  readonly proof: readonly Uint8Array[];
}

export interface Ledger {
  readonly leafCounts: readonly number[];
  readonly leaves: readonly Leaf[];
  readonly roots: readonly Uint8Array[];
}

/** An address of 20 bytes in the letters of the old chain. */
export function bech32(bytes: Bytes, prefix = 'sent'): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  const words = (bits.match(/.{1,5}/g) ?? []).map((group) => Number.parseInt(group.padEnd(5, '0'), 2));
  const letters = Array.from(prefix, (letter) => letter.charCodeAt(0));
  const spread = [...letters.map((code) => code >> 5), 0, ...letters.map((code) => code & 31)];
  const checksum = polymod([...spread, ...words, 0, 0, 0, 0, 0, 0]) ^ 1;
  const all = [...words, ...[25, 20, 15, 10, 5, 0].map((shift) => (checksum >> shift) & 31)];
  return `${prefix}1${all.map((word) => BECH32[word] ?? '').join('')}`;
}

export function buildLedger(entries: readonly Entry[]): Ledger {
  const shards = Array.from({ length: SHARD_COUNT }, (): Required<Entry>[] => []);
  for (const entry of entries) {
    const shardId = entry.shardId ?? shardOf(entry.address);
    const shard = shards[shardId];
    if (!shard) throw new Error(`there is no shard ${String(shardId)}`);
    shard.push({ leafIndex: shard.length, liquid: 0n, locked: 0n, scheduleHash: NO_HASH, ...entry, shardId });
  }
  const trees = shards.map((shard) => treeOf(shard.map(leafHash)));
  return {
    leafCounts: shards.map(({ length }) => length),
    leaves: shards.flatMap((shard, i) => shard.map((leaf, j) => ({ ...leaf, proof: trees[i]?.proofs[j] ?? [] }))),
    roots: trees.map(({ root }) => root),
  };
}

/** The same number gives the same person. */
export function claimantOf(seed: number): Claimant {
  const secret = createHash('sha256').update(Uint8Array.of(seed)).digest();
  const curve = createECDH('secp256k1');
  curve.setPrivateKey(secret);
  const point = curve.getPublicKey();
  const part = (from: number, to: number): string => point.subarray(from, to).toString('base64url');
  const jwk = { crv: 'secp256k1', d: secret.toString('base64url'), kty: 'EC', x: part(1, 33), y: part(33, 65) };
  const publicKey = new Uint8Array(curve.getPublicKey(null, 'compressed'));
  return { address: bech32(hash160(publicKey)), key: createPrivateKey({ format: 'jwk', key: jwk }), publicKey };
}

export function hash160(publicKey: Bytes): Uint8Array {
  const inner = createHash('sha256').update(new Uint8Array(publicKey)).digest();
  return new Uint8Array(createHash('ripemd160').update(inner).digest());
}

export function keccak(...parts: readonly (Bytes | string)[]): Uint8Array {
  const hash = keccak_256.create();
  for (const part of parts) hash.update(typeof part === 'string' ? text(part) : new Uint8Array(part));
  return hash.digest();
}

/** The other signature of the same message. Only one of the two is allowed. */
export function otherSignature(signature: Uint8Array): Uint8Array {
  return Uint8Array.of(...signature.subarray(0, 32), ...toBytes(ORDER - toNumber(signature.subarray(32))));
}

/** What the program compares before the list is final. */
export function rootsCommitment(roots: readonly Bytes[], leafCounts: readonly number[], total: bigint): Uint8Array {
  return keccak(
    'sentinel-migration/roots/v1',
    u32(roots.length),
    ...roots,
    u32(leafCounts.length),
    ...leafCounts.map(u32),
    u64(total),
  );
}

export function scheduleBytes(schedule: distributor.ScheduleArgs): Uint8Array {
  return new Uint8Array(distributor.getScheduleEncoder().encode(schedule));
}

export function shardOf(address: string): number {
  const [low = 0, high = 0] = keccak('sentinel-migration/shard/v1', bytesOf(address));
  return (low + high * 256) % SHARD_COUNT;
}

/** What the wallet of the old chain signs for a claim. Other people cannot use it: it names who gets the tokens. */
export function signClaim(
  { key }: Claimant,
  { address, beneficiary, commitment }: { address: string; beneficiary: Address; commitment: Bytes },
): Uint8Array {
  const signature = new Uint8Array(
    sign('sha256', signDoc(address, claimPayload(beneficiary, commitment)), { dsaEncoding: 'ieee-p1363', key }),
  );
  // Node gives either of the two signatures; the program takes the one with the small half.
  return toNumber(signature.subarray(32)) > ORDER / 2n ? otherSignature(signature) : signature;
}

export function signDoc(address: string, payload: string): Uint8Array {
  const data = Buffer.from(payload).toString('base64');
  const fee = '{"amount":[],"gas":"0"}';
  const messages = `[{"type":"sign/MsgSignData","value":{"data":"${data}","signer":"${address}"}}]`;
  return text(`{"account_number":"0","chain_id":"","fee":${fee},"memo":"","msgs":${messages},"sequence":"0"}`);
}

/** The bytes of an address; the checksum is not looked at. */
function bytesOf(address: string): Uint8Array {
  const words = Array.from(address.slice(address.lastIndexOf('1') + 1, -6), (letter) => BECH32.indexOf(letter));
  const bits = words.map((word) => word.toString(2).padStart(5, '0')).join('');
  return Uint8Array.from((bits.match(/.{8}/g) ?? []).map((group) => Number.parseInt(group, 2)));
}

function claimPayload(beneficiary: Address, commitment: Bytes): string {
  const hex = Buffer.from(new Uint8Array(commitment)).toString('hex');
  return `sentinel-claim:${beneficiary}:${hex}:${distributor.DISTRIBUTOR_PROGRAM_ADDRESS}`;
}

function leafHash(entry: Required<Entry>): Uint8Array {
  const { address, leafIndex, liquid, locked, publicKey, scheduleHash, shardId } = entry;
  const shard = Uint8Array.of(shardId & 255, shardId >> 8);
  const person = [publicKey, u32(address.length), address];
  return keccak(Uint8Array.of(0), LEAF, shard, u32(leafIndex), ...person, u64(liquid), u64(locked), scheduleHash);
}

function nodeHash(left: Uint8Array, right: Uint8Array): Uint8Array {
  const [low, high] = Buffer.compare(left, right) <= 0 ? [left, right] : [right, left];
  return keccak(Uint8Array.of(1), LEAF, low, high);
}

function polymod(values: readonly number[]): number {
  const factors = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let sum = 1;
  for (const value of values) {
    const top = sum >> 25;
    sum = ((sum & 0x1ffffff) << 5) ^ value;
    factors.forEach((factor, bit) => {
      if ((top >> bit) & 1) sum ^= factor;
    });
  }
  return sum;
}

function text(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function toBytes(value: bigint): Uint8Array {
  return new Uint8Array(Buffer.from(value.toString(16).padStart(64, '0'), 'hex'));
}

function toNumber(bytes: Uint8Array): bigint {
  return BigInt(`0x${Buffer.from(bytes).toString('hex')}`);
}

/** The root, and for each leaf the hashes that lead to it. A last one without a partner moves up as it is. */
function treeOf(leaves: readonly Uint8Array[]): {
  readonly proofs: readonly (readonly Uint8Array[])[];
  readonly root: Uint8Array;
} {
  const proofs = leaves.map((): Uint8Array[] => []);
  let level = leaves;
  for (let size = 1; level.length > 1; size *= 2) {
    const current = level;
    proofs.forEach((proof, i) => {
      const partner = current[Math.floor(i / size) ^ 1];
      if (partner) proof.push(partner);
    });
    level = current.flatMap((left, i) => {
      const right = current[i + 1];
      return i % 2 === 1 ? [] : [right ? nodeHash(left, right) : left];
    });
  }
  return { proofs, root: level[0] ?? NO_HASH };
}

function u32(value: number): ReadonlyUint8Array {
  return getU32Encoder().encode(value);
}

function u64(value: bigint): ReadonlyUint8Array {
  return getU64Encoder().encode(value);
}
