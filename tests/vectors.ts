import { readFileSync } from 'node:fs';

import { createKeyPairSignerFromPrivateKeyBytes, getBase16Codec, type KeyPairSigner } from '@solana/kit';

/** The Go vectors of `vectors/<name>.json`. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- names the type at the place of use
export function readVectors<T>(name: string): readonly T[] {
  return (JSON.parse(readFileSync(`vectors/${name}.json`, 'utf8')) as { readonly vectors: readonly T[] }).vectors;
}

export function fromHex(hex: string): Uint8Array {
  return new Uint8Array(getBase16Codec().encode(hex));
}

export function toHex(bytes: Parameters<ReturnType<typeof getBase16Codec>['decode']>[0]): string {
  return getBase16Codec().decode(bytes);
}

export function signerOf(seed: string): Promise<KeyPairSigner> {
  return createKeyPairSignerFromPrivateKeyBytes(fromHex(seed));
}
