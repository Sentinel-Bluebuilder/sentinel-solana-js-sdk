import type { ReadonlyUint8Array } from '@solana/kit';

/** Base64 in its usual form: with its padding, and without anything in between. Kit's own decoder is laxer. */
export const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** All parts in one new array. */
export function concatBytes(parts: readonly (ReadonlyUint8Array | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
