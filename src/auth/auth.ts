import {
  getBase16Encoder,
  getUtf8Encoder,
  type Address,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';
import { parseJsonWithBigInts } from '@solana/rpc-spec-types';

import { concatBytes } from '../core/bytes.js';
import { inStep } from '../core/wrap-error.js';
import { signBytes, verifyBytes } from './ed25519.js';
import { MAX_REQUEST_SKEW_SECONDS } from './request.js';

const HEXADECIMAL = 16;
const MS_PER_SECOND = 1000;

/** How long metadata may be valid at most. */
export const METADATA_TTL_SECONDS = 3600n;
/** The version of the metadata that this SDK reads. */
export const METADATA_VERSION = 1;

// The SHA-256 of the name after each one. Written out, because hashing is asynchronous here and messages are not.
/** sentinel-dvpn/api-request/v1 */
export const DOMAIN_API_REQUEST = domain('cfc919d8360f88cf73f2e6a91518f7e8f8a66e03a020845563025b6dce83a900');
/** sentinel-dvpn/node-metadata/v1 */
export const DOMAIN_NODE_METADATA = domain('e4eed6ca3784edda0b55fbb42ccdd1a5dd06b50ea110ee01bb9f5c92c833a674');
/** sentinel-dvpn/provider-metadata/v1 */
export const DOMAIN_PROVIDER_METADATA = domain('2bce94881b8ab3f48e22a9b9ea2686c0106d14f9a964936a303fbb08d915b522');
/** sentinel-dvpn/ticket/v1 */
export const DOMAIN_TICKET = domain('3a5f7e2cb0f906a5ed2ba06b99bc65e4d1eb4d6e071db5088d97945436ff4a21');
/** sentinel-dvpn/ticket-request/v1 */
export const DOMAIN_TICKET_REQUEST = domain('bc99294877b5f8f0c778d6d2046b49f2267402be23bf87052e639ff5db97acaa');

/**
 * The grant could not be read, so nothing is known about the signer. It is neither a refusal nor a fault of whoever
 * signed.
 */
export class GrantUnreadError extends Error {
  override readonly name = 'GrantUnreadError';

  constructor(options?: ErrorOptions) {
    super(`checking grant: grant could not be read${causeText(options)}`, options);
  }
}

/** The signature does not belong to the signer and the message. */
export class InvalidSignatureError extends Error {
  override readonly name = 'InvalidSignatureError';

  constructor(options?: ErrorOptions) {
    super('invalid signature', options);
  }
}

/** The metadata is too old. */
export class MetadataExpiredError extends Error {
  override readonly name = 'MetadataExpiredError';

  constructor(options?: ErrorOptions) {
    super('metadata expired', options);
  }
}

/** The metadata speaks of another subject, owner, operator, program or version. */
export class MetadataMismatchError extends Error {
  override readonly name = 'MetadataMismatchError';

  constructor(detail?: string, options?: ErrorOptions) {
    super(`metadata does not match the on-chain subject${detail === undefined ? '' : `: ${detail}`}`, options);
  }
}

/** The metadata was issued in the future. */
export class MetadataNotYetValidError extends Error {
  override readonly name = 'MetadataNotYetValidError';

  constructor(options?: ErrorOptions) {
    super('metadata issued in the future', options);
  }
}

/** The metadata claims to be valid for longer than allowed. */
export class MetadataWindowTooLongError extends Error {
  override readonly name = 'MetadataWindowTooLongError';

  constructor(options?: ErrorOptions) {
    super('metadata validity window exceeds the ttl', options);
  }
}

/** The payload of a signed message cannot be read. */
export class PayloadDecodeError extends Error {
  override readonly name = 'PayloadDecodeError';

  constructor(options?: ErrorOptions) {
    super(`decoding payload${causeText(options)}`, options);
  }
}

/** The signer is not the owner and holds no grant. */
export class UnauthorizedError extends Error {
  override readonly name = 'UnauthorizedError';

  constructor(detail?: string, options?: ErrorOptions) {
    const text = 'signer is not the owner and holds no grant';
    super(detail === undefined ? text : `${text}: ${detail}`, options);
  }
}

/** The 32 bytes that keep a signature for one purpose from counting for another. */
export type Domain = ReadonlyUint8Array;

/** One question to the chain: may `signer` do this for `owner`? */
export interface GrantQuery {
  readonly owner: Address;
  readonly permission: bigint;
  readonly signal?: AbortSignal | undefined;
  readonly signer: Address;
  readonly subjects: readonly Address[];
}

/** Whoever can read grants, normally the program client. */
export interface GrantSource {
  /** Throws when the grant cannot be read; `false` means that there is none. */
  hasGrant(query: GrantQuery): Promise<boolean>;
}

/** What metadata must say, and by when. */
export interface MetadataCheck {
  readonly domain: Domain;
  readonly expected: Omit<MetadataClaims, 'expiresUnix' | 'issuedUnix'>;
  /** The caller may pass the time of the chain. */
  readonly now: Date;
  readonly permission: bigint;
  readonly ttlSeconds: bigint;
}

/** The fields that node and provider metadata have in common. */
export interface MetadataClaims {
  readonly expiresUnix: bigint;
  readonly issuedUnix: bigint;
  readonly operator: Address;
  readonly owner: Address;
  readonly programId: Address;
  readonly subject: Address;
  readonly version: number;
}

/** A payload with a signature over its bytes exactly as received. */
export interface SignedMessage {
  /** JSON as it came. Written again it may have other bytes, and then the signature no longer fits. */
  readonly payload: ReadonlyUint8Array;
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
}

/** How signed metadata is read and what it is checked against. */
export interface VerifyMetadataOptions<M> {
  readonly check: MetadataCheck;
  readonly claims: (metadata: M) => MetadataClaims;
  /** Checks the parsed payload and gives it its type. Integers arrive as bigint. */
  readonly decode: (value: unknown) => M;
  /** Without it only the owner's own signature counts. */
  readonly grants?: GrantSource | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** Passes when the signer is the owner or holds a grant with the permission. */
export async function authorize(grants: GrantSource | undefined, query: GrantQuery): Promise<void> {
  const { owner, permission, signer } = query;
  if (signer === owner) return;
  if (grants === undefined) throw new UnauthorizedError();

  let granted: boolean;
  try {
    granted = await grants.hasGrant(query);
  } catch (error) {
    throw new GrantUnreadError({ cause: error });
  }
  if (!granted) {
    throw new UnauthorizedError(`${signer} for ${owner} with permission 0x${permission.toString(HEXADECIMAL)}`);
  }
}

/** Parses the payload; `decode` checks it and gives it its type. */
export function decodeSignedMessage<T>(message: SignedMessage, decode: (value: unknown) => T): T {
  try {
    // A byte order mark stays, so that it is an error as in Go.
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(new Uint8Array(message.payload));
    return decode(parseJsonWithBigInts(text));
  } catch (error) {
    throw new PayloadDecodeError({ cause: error });
  }
}

/** The domain with this name. It is `NewDomain` of the Go SDK; nothing here needs it, as the domains are written out. */
export async function newDomain(text: string): Promise<Domain> {
  return sha256(getUtf8Encoder().encode(text));
}

/** The SHA-256 of the bytes. */
export async function sha256(bytes: ReadonlyUint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)));
}

/** Signs a message for one purpose. */
export function sign(signer: MessagePartialSigner, purpose: Domain, message: ReadonlyUint8Array): Promise<Uint8Array> {
  return signBytes(signer, concatBytes([purpose, message]));
}

/** Seconds since 1970, rounded down. */
export function unixSeconds(time: Date): bigint {
  return BigInt(Math.floor(time.getTime() / MS_PER_SECOND));
}

/** Throws unless the signature is good for this signer, purpose and message. */
export async function verify(
  signer: Address,
  purpose: Domain,
  signed: { readonly message: ReadonlyUint8Array; readonly signature: ReadonlyUint8Array },
): Promise<void> {
  if (!(await verifyBytes(signer, concatBytes([purpose, signed.message]), signed.signature)))
    throw new InvalidSignatureError();
}

/** Checks signature, content, time and signer of node or provider metadata, and gives the metadata back. */
export async function verifyMetadata<M>(signed: SignedMessage, options: VerifyMetadataOptions<M>): Promise<M> {
  const { check, claims, decode, grants, signal } = options;
  await inStep('verifying metadata signature', () => verifySignedMessage(signed, check.domain));
  const metadata = await inStep('decoding metadata', () => decodeSignedMessage(signed, decode));
  checkClaims(claims(metadata), check);

  const { owner, subject } = check.expected;
  const query = { owner, permission: check.permission, signal, signer: signed.signer, subjects: [subject] };
  await inStep('authorizing metadata signer', () => authorize(grants, query));
  return metadata;
}

/** Throws unless the signature is good for the payload as received. */
export async function verifySignedMessage(message: SignedMessage, purpose: Domain): Promise<void> {
  await verify(message.signer, purpose, { message: await sha256(message.payload), signature: message.signature });
}

function causeText(options: ErrorOptions | undefined): string {
  return options?.cause instanceof Error ? `: ${options.cause.message}` : '';
}

function checkClaims(got: MetadataClaims, { expected, now, ttlSeconds }: MetadataCheck): void {
  if (got.version !== expected.version) throw new MetadataMismatchError(`version ${String(got.version)}`);
  if (
    got.subject !== expected.subject ||
    got.owner !== expected.owner ||
    got.programId !== expected.programId ||
    got.operator !== expected.operator
  ) {
    throw new MetadataMismatchError();
  }

  const nowUnix = unixSeconds(now);
  if (nowUnix >= got.expiresUnix) throw new MetadataExpiredError();
  if (got.issuedUnix > nowUnix + MAX_REQUEST_SKEW_SECONDS) throw new MetadataNotYetValidError();
  if (got.expiresUnix - got.issuedUnix > ttlSeconds) throw new MetadataWindowTooLongError();
}

function domain(hex: string): Domain {
  return getBase16Encoder().encode(hex);
}
