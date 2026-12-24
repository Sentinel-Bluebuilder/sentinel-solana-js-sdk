import {
  getBase64Decoder,
  getI64Encoder,
  getU16Encoder,
  getU8Encoder,
  getUtf8Encoder,
  type Address,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';

import { exactBytes } from '../core/fetch.js';
import { DOMAIN_API_REQUEST, sha256, sign, unixSeconds } from './auth.js';

const MAX_U16 = 0xffff;
const MAX_U8 = 0xff;
const NONCE_BYTES = 16;

export const HEADER_NONCE = 'X-Sentinel-Nonce';
export const HEADER_SIGNATURE = 'X-Sentinel-Signature';
export const HEADER_SIGNER = 'X-Sentinel-Signer';
export const HEADER_TIMESTAMP = 'X-Sentinel-Timestamp';

/** How far the clocks of a client and a server may be apart. */
export const MAX_REQUEST_SKEW_SECONDS = 60n;

/** 16 random bytes. A server refuses a nonce that it has seen before. */
export type Nonce = ReadonlyUint8Array;

/** What a request says, and what its signature covers. */
export interface Request {
  readonly body?: ReadonlyUint8Array | undefined;
  readonly method: string;
  readonly path: string;
}

/** The signature of one request, sent in its headers. */
export interface RequestSignature {
  readonly nonce: Nonce;
  readonly signature: ReadonlyUint8Array;
  readonly signedUnix: bigint;
  readonly signer: Address;
}

/** Writes the signature into the headers of the request. */
export function applyRequestSignature(signature: RequestSignature, headers: Headers): void {
  headers.set(HEADER_SIGNER, signature.signer);
  headers.set(HEADER_NONCE, getBase64Decoder().decode(signature.nonce));
  headers.set(HEADER_SIGNATURE, getBase64Decoder().decode(signature.signature));
  headers.set(HEADER_TIMESTAMP, signature.signedUnix.toString());
}

/** A new random nonce. */
export function newNonce(): Nonce {
  return crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
}

/** The bytes that the signature of a request covers. */
export async function requestMessage(request: Request, signedUnix: bigint, nonce: Nonce): Promise<Uint8Array> {
  const method = getUtf8Encoder().encode(request.method);
  const path = getUtf8Encoder().encode(request.path);
  return concat([
    // As in Go, a length stops at the largest value of its field, and the text is written in full all the same.
    getU8Encoder().encode(Math.min(method.length, MAX_U8)),
    method,
    getU16Encoder().encode(Math.min(path.length, MAX_U16)),
    path,
    getI64Encoder().encode(signedUnix),
    exactBytes(nonce, NONCE_BYTES),
    await sha256(request.body ?? new Uint8Array()),
  ]);
}

/** Signs a request with a new nonce. Every attempt needs its own signature. */
export async function signRequest(
  signer: MessagePartialSigner,
  request: Request,
  now: Date,
): Promise<RequestSignature> {
  const nonce = newNonce();
  const signedUnix = unixSeconds(now);
  const message = await requestMessage(request, signedUnix, nonce);
  return { nonce, signature: await sign(signer, DOMAIN_API_REQUEST, message), signedUnix, signer: signer.address };
}

function concat(parts: readonly ReadonlyUint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
