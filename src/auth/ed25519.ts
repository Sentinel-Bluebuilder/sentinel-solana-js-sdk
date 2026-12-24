import {
  createSignableMessage,
  getAddressEncoder,
  getBase16Decoder,
  getPublicKeyFromAddress,
  type Address,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';

// The points of small order, without the bit for the sign: everybody can sign for them.
const LAST_BYTE = 31;
const WITHOUT_SIGN = 0x7f;
const SMALL_ORDER: ReadonlySet<string> = new Set([
  '0000000000000000000000000000000000000000000000000000000000000000',
  '0100000000000000000000000000000000000000000000000000000000000000',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  'edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  'eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
]);
const POINT_BYTES = 32;

/** The length of a signature. */
export const SIGNATURE_BYTES = 64;

/** The signer answered, but without a signature of its own. */
export class SignatureMissingError extends Error {
  override readonly name = 'SignatureMissingError';

  constructor(signer: Address, options?: ErrorOptions) {
    super(`signing: ${signer} gave no signature`, options);
  }
}

/** Tells whether these 32 bytes are a point of small order, in any of the ways to write one. */
export function isSmallOrder(point: ReadonlyUint8Array): boolean {
  const bytes = Uint8Array.from(point);
  bytes[LAST_BYTE] = (bytes[LAST_BYTE] ?? 0) & WITHOUT_SIGN;
  return SMALL_ORDER.has(getBase16Decoder().decode(bytes));
}

/** Signs the bytes as they are. */
export async function signBytes(signer: MessagePartialSigner, bytes: ReadonlyUint8Array): Promise<Uint8Array> {
  const [signatures] = await signer.signMessages([createSignableMessage(new Uint8Array(bytes))]);
  const signature = signatures?.[signer.address];
  if (signature === undefined) throw new SignatureMissingError(signer.address);
  return new Uint8Array(signature);
}

/**
 * Tells whether the signature is good. Unlike Go it refuses points of small order: some runtimes do and some do not, and
 * for such a signer everybody can sign.
 */
export async function verifyBytes(
  signer: Address,
  bytes: ReadonlyUint8Array,
  signature: ReadonlyUint8Array,
): Promise<boolean> {
  if (signature.length !== SIGNATURE_BYTES) return false;
  if (isSmallOrder(getAddressEncoder().encode(signer)) || isSmallOrder(signature.slice(0, POINT_BYTES))) return false;
  const key = await getPublicKeyFromAddress(signer);
  return crypto.subtle.verify('Ed25519', key, new Uint8Array(signature), new Uint8Array(bytes));
}
