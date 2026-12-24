import {
  createSignableMessage,
  getPublicKeyFromAddress,
  type Address,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';

const SIGNATURE_BYTES = 64;

/** The signer answered, but without a signature of its own. */
export class SignatureMissingError extends Error {
  override readonly name = 'SignatureMissingError';

  constructor(signer: Address, options?: ErrorOptions) {
    super(`signing: ${signer} gave no signature`, options);
  }
}

/** Signs the bytes as they are. */
export async function signBytes(signer: MessagePartialSigner, bytes: ReadonlyUint8Array): Promise<Uint8Array> {
  const [signatures] = await signer.signMessages([createSignableMessage(new Uint8Array(bytes))]);
  const signature = signatures?.[signer.address];
  if (signature === undefined) throw new SignatureMissingError(signer.address);
  return new Uint8Array(signature);
}

/** Tells whether the signature is good, with the same answer as Go for odd signatures and signers. */
export async function verifyBytes(
  signer: Address,
  bytes: ReadonlyUint8Array,
  signature: ReadonlyUint8Array,
): Promise<boolean> {
  if (signature.length !== SIGNATURE_BYTES) return false;
  // Not Kit's verifySignature: it refuses points of small order, which Go accepts.
  const key = await getPublicKeyFromAddress(signer);
  return crypto.subtle.verify('Ed25519', key, new Uint8Array(signature), new Uint8Array(bytes));
}
