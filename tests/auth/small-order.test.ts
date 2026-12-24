// The points of small order: with one of them as signer or in the signature, anybody can sign for it. The runtime says
// yes to everything here, so only our own check can refuse. The list is checked against the equation of the curve.
import { generateKeyPairSigner, getAddressDecoder, getAddressEncoder } from '@solana/kit';
import type { MessagePartialSigner } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signBytes, SignatureMissingError, verifyBytes } from '../../src/auth/ed25519.js';
import { fromHex, toHex } from '../vectors.js';

const P = 2n ** 255n - 19n;
const SIGN_BIT = 0x80;
const MESSAGE = new TextEncoder().encode('message');

const mod = (value: bigint): bigint => ((value % P) + P) % P;
function power(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  for (let square = mod(base), rest = exponent; rest > 0n; rest >>= 1n, square = mod(square * square)) {
    if ((rest & 1n) === 1n) result = mod(result * square);
  }
  return result;
}
const encode = (y: bigint): Uint8Array => fromHex(y.toString(16).padStart(64, '0')).reverse();
const decode = (point: Uint8Array): bigint => BigInt(`0x${toHex(Uint8Array.from(point).reverse())}`);

const D = mod(-121665n * power(121666n, P - 2n));
// The two heights of the points of order 8.
const ORDER_8 = [
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
];
// Order 4, 1 and 2, and the first two once more in the form that is not reduced.
const POINTS = [0n, 1n, P - 1n, P, P + 1n].map(encode).concat(ORDER_8.map((hex) => fromHex(hex)));
const BOTH_SIGNS = POINTS.flatMap((point) => {
  const other = Uint8Array.from(point);
  other[31] = (other[31] ?? 0) | SIGN_BIT;
  return [point, other];
});

beforeEach(() => {
  vi.spyOn(crypto.subtle, 'verify').mockResolvedValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('T2/small-order-points', () => {
  it('are of order 8: twice the point has the height 0', () => {
    for (const hex of ORDER_8) {
      const square = mod(decode(fromHex(hex)) ** 2n);
      expect(mod(D * square * square + 2n * square - 1n)).toBe(0n);
    }
    expect(new Set(BOTH_SIGNS.map(toHex)).size).toBe(14);
  });

  it.each(BOTH_SIGNS.map((point) => [toHex(point), point] as const))('%s', async (_, point) => {
    const { address } = await generateKeyPairSigner();
    const usual = getAddressEncoder().encode(address);
    const rest = new Uint8Array(32);
    const good = Uint8Array.from([...usual, ...rest]);
    expect(await verifyBytes(address, MESSAGE, good)).toBe(true);
    expect(await verifyBytes(getAddressDecoder().decode(point), MESSAGE, good)).toBe(false);
    expect(await verifyBytes(address, MESSAGE, Uint8Array.from([...point, ...rest]))).toBe(false);
  });
});

describe('a signature that is not there', () => {
  it('is not good with another length', async () => {
    const { address } = await generateKeyPairSigner();
    const usual = getAddressEncoder().encode(address);
    for (const length of [0, 63, 65]) {
      const signature = Uint8Array.from({ length }, (_, i) => usual[i] ?? 0);
      expect(await verifyBytes(address, MESSAGE, signature)).toBe(false);
    }
  });

  it.each([
    ['no answer', []],
    ['an answer without the key', [{}]],
  ])('%s names the signer', async (_, answer) => {
    const { address } = await generateKeyPairSigner();
    const mute = { address, signMessages: () => Promise.resolve(answer) } as unknown as MessagePartialSigner;
    const error: unknown = await signBytes(mute, MESSAGE).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(SignatureMissingError);
    expect(error).toMatchObject({ message: `signing: ${address} gave no signature`, name: 'SignatureMissingError' });
  });
});
