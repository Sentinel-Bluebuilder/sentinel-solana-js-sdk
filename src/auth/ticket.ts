import {
  fixCodecSize,
  getAddressCodec,
  getBase64Decoder,
  getBase64Encoder,
  getBytesCodec,
  getI64Codec,
  getStructCodec,
  getU64Codec,
  getU8Codec,
  transformCodec,
  type Address,
  type FixedSizeCodec,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';

import { BASE64 } from '../core/bytes.js';
import { exactBytes } from '../core/fetch.js';
import { PERM_ISSUE_TICKETS } from '../program/program.js';
import {
  authorize,
  DOMAIN_TICKET,
  DOMAIN_TICKET_REQUEST,
  sha256,
  sign,
  unixSeconds,
  verify,
  type GrantSource,
} from './auth.js';
import { SIGNATURE_BYTES } from './ed25519.js';
import { NONCE_BYTES, type Nonce } from './request.js';

/** The version of the tickets that this SDK reads and writes. */
export const TICKET_VERSION = 1;

/** The text is not what a ticket looks like. */
export class InvalidEncodingError extends Error {
  override readonly name = 'InvalidEncodingError';

  constructor(detail: string, options?: ErrorOptions) {
    super(`invalid encoding: ${detail}`, options);
  }
}

/** The ticket is no longer valid. */
export class TicketExpiredError extends Error {
  override readonly name = 'TicketExpiredError';

  constructor(options?: ErrorOptions) {
    super('ticket expired', options);
  }
}

/** The ticket is for another node. */
export class TicketNodeMismatchError extends Error {
  override readonly name = 'TicketNodeMismatchError';

  constructor(options?: ErrorOptions) {
    super('ticket is for a different node', options);
  }
}

/** The ticket has a version that this SDK does not know. */
export class UnsupportedTicketVersionError extends Error {
  override readonly name = 'UnsupportedTicketVersionError';

  constructor(version: number, options?: ErrorOptions) {
    super(`unsupported ticket version: ${String(version)}`, options);
  }
}

/** A ticket with the signature of its provider or of a key that the provider allowed. */
export interface SignedTicket {
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
  readonly ticket: Ticket;
}

/** A ticket request with the signature of the subscriber or of a key that the subscriber allowed. */
export interface SignedTicketRequest {
  readonly request: TicketRequest;
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
}

/** What a provider allows a user on one node. */
export interface Ticket {
  /** In bytes. */
  readonly dataCapBytes: bigint;
  readonly expiresUnix: bigint;
  readonly issuedUnix: bigint;
  readonly maxConnections: number;
  readonly node: Address;
  readonly nonce: Nonce;
  readonly provider: Address;
  readonly subscription: Address;
  readonly user: Address;
  readonly version: number;
}

/** Asks a provider for a ticket. */
export interface TicketRequest {
  readonly node: Address;
  readonly nonce: Nonce;
  readonly provider: Address;
  readonly requestedUnix: bigint;
  readonly subscription: Address;
  readonly version: number;
}

/** What a ticket is checked against. */
export interface VerifyTicketOptions {
  /** Without it only the provider owner's own signature counts. */
  readonly grants?: GrantSource | undefined;
  readonly node: Address;
  /** The caller may pass the time of the chain. */
  readonly now: Date;
  readonly providerOwner: Address;
  readonly signal?: AbortSignal | undefined;
}

/** Reads a ticket. It says nothing about the signature: that is `verifyTicket`. */
export function decodeTicket(encoded: string): SignedTicket {
  const signed = signedTicketCodec().decode(decodeBase64(encoded, signedTicketCodec().fixedSize));
  if (signed.ticket.version !== TICKET_VERSION) throw new UnsupportedTicketVersionError(signed.ticket.version);
  return signed;
}

/** The ticket as text, as a node expects it. */
export function encodeSignedTicket(signed: SignedTicket): string {
  return getBase64Decoder().decode(signedTicketCodec().encode(signed));
}

/** The ticket request as text, as a provider expects it. */
export function encodeSignedTicketRequest(signed: SignedTicketRequest): string {
  return getBase64Decoder().decode(signedTicketRequestCodec().encode(signed));
}

/** The bytes that the signature of a ticket covers. */
export function encodeTicket(ticket: Ticket): ReadonlyUint8Array {
  return ticketCodec().encode(ticket);
}

/** The bytes that the signature of a ticket request covers. */
export function encodeTicketRequest(request: TicketRequest): ReadonlyUint8Array {
  return ticketRequestCodec().encode(request);
}

/** The SHA-256 of the ticket without its signature. */
export function hashTicket(ticket: Ticket): Promise<Uint8Array> {
  return sha256(encodeTicket(ticket));
}

/** Signs a ticket request. */
export async function signTicketRequest(
  signer: MessagePartialSigner,
  request: TicketRequest,
): Promise<SignedTicketRequest> {
  const signature = await sign(signer, DOMAIN_TICKET_REQUEST, encodeTicketRequest(request));
  return { request, signature, signer: signer.address };
}

/** Checks signature, signer, node and time of a ticket, in this order. */
export async function verifyTicket(signed: SignedTicket, options: VerifyTicketOptions): Promise<void> {
  const { grants, node, now, providerOwner, signal } = options;
  const { signature, signer, ticket } = signed;
  await verify(signer, DOMAIN_TICKET, { message: encodeTicket(ticket), signature });
  await authorize(grants, {
    owner: providerOwner,
    permission: PERM_ISSUE_TICKETS,
    signal,
    signer,
    subjects: [ticket.provider, node],
  });
  if (ticket.node !== node) throw new TicketNodeMismatchError();
  if (unixSeconds(now) >= ticket.expiresUnix) throw new TicketExpiredError();
}

/** Kit alone fills up what is too short and cuts what is too long, and then the text is of another ticket. */
function bytesCodec(size: number): FixedSizeCodec<ReadonlyUint8Array> {
  return transformCodec(fixCodecSize(getBytesCodec(), size), (bytes: ReadonlyUint8Array) => exactBytes(bytes, size));
}

function decodeBase64(encoded: string, size: number): ReadonlyUint8Array {
  // As in Go: line breaks are skipped, anything else that is not Base64 is an error. Kit's own decoder is laxer.
  const text = encoded.replace(/[\r\n]/g, '');
  if (!BASE64.test(text)) throw new InvalidEncodingError('decoding ticket: decoding base64: not base64');
  const bytes = getBase64Encoder().encode(text);
  if (bytes.length < size) {
    throw new InvalidEncodingError(
      `decoding ticket: decoding borsh: ${String(bytes.length)} bytes instead of ${String(size)}`,
    );
  }
  if (bytes.length > size) {
    throw new InvalidEncodingError(`decoding ticket: ${String(bytes.length - size)} trailing bytes`);
  }
  return bytes;
}

// The codecs are Borsh. Their field order is the order on the wire.
function signedTicketCodec(): FixedSizeCodec<SignedTicket> {
  return getStructCodec([
    ['ticket', ticketCodec()],
    ['signer', getAddressCodec()],
    ['signature', bytesCodec(SIGNATURE_BYTES)],
  ]);
}

function signedTicketRequestCodec(): FixedSizeCodec<SignedTicketRequest> {
  return getStructCodec([
    ['request', ticketRequestCodec()],
    ['signer', getAddressCodec()],
    ['signature', bytesCodec(SIGNATURE_BYTES)],
  ]);
}

function ticketCodec(): FixedSizeCodec<Ticket> {
  return getStructCodec([
    ['version', getU8Codec()],
    ['provider', getAddressCodec()],
    ['node', getAddressCodec()],
    ['user', getAddressCodec()],
    ['subscription', getAddressCodec()],
    ['issuedUnix', getI64Codec()],
    ['expiresUnix', getI64Codec()],
    ['dataCapBytes', getU64Codec()],
    ['maxConnections', getU8Codec()],
    ['nonce', bytesCodec(NONCE_BYTES)],
  ]);
}

function ticketRequestCodec(): FixedSizeCodec<TicketRequest> {
  return getStructCodec([
    ['version', getU8Codec()],
    ['subscription', getAddressCodec()],
    ['node', getAddressCodec()],
    ['provider', getAddressCodec()],
    ['requestedUnix', getI64Codec()],
    ['nonce', bytesCodec(NONCE_BYTES)],
  ]);
}
