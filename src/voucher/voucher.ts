import {
  getAddressEncoder,
  getBase16Encoder,
  getI64Encoder,
  getU64Decoder,
  getU64Encoder,
  type Address,
  type MessagePartialSigner,
  type ReadonlyUint8Array,
} from '@solana/kit';

import type { Domain } from '../auth/auth.js';
import { SIGNATURE_BYTES, signBytes, verifyBytes } from '../auth/ed25519.js';
import type { Voucher } from '../generated/dvpn/types/voucher.js';

const CUMULATIVE_OFFSET = 72;
const OPENED_AT_OFFSET = 64;
const SUBJECT_OFFSET = 32;

/** The length of a voucher message. */
export const MESSAGE_BYTES = 80;

// The SHA-256 of the name after each one.
/** sentinel-dvpn/channel-voucher/v1 */
export const DOMAIN_CHANNEL: Domain = getBase16Encoder().encode(
  '0a34aa1e233037f6558a364baf39c430236bdfc99943bdeec1bae0ee7222b354',
);
/** sentinel-dvpn/lease-voucher/v1 */
export const DOMAIN_LEASE: Domain = getBase16Encoder().encode(
  '98a66b3e1f237c2e538a89bff2833c604b340b70023ec1403659ae9eb559d1c3',
);

/** The signature does not belong to the signer and the voucher. */
export class InvalidVoucherSignatureError extends Error {
  override readonly name = 'InvalidVoucherSignatureError';

  constructor(detail?: string, options?: ErrorOptions) {
    super(`invalid voucher signature${detail === undefined ? '' : `: ${detail}`}`, options);
  }
}

/** The 80 bytes of a voucher: domain, channel or lease, opening time, amount. They are signed as they are. */
export type Message = ReadonlyUint8Array;

/** The voucher message of a channel. `cumulative` is everything paid since it was opened, in base units. */
export function channelMessage(subject: Address, openedAt: bigint, cumulative: bigint): Message {
  return build(DOMAIN_CHANNEL, [subject, openedAt, cumulative]);
}

/** The voucher message of a lease. `cumulative` is everything paid since it was opened, in base units. */
export function leaseMessage(subject: Address, openedAt: bigint, cumulative: bigint): Message {
  return build(DOMAIN_LEASE, [subject, openedAt, cumulative]);
}

/** Signs a voucher: whoever holds it can redeem the amount in it. */
export async function sign(signer: MessagePartialSigner, message: Message): Promise<Voucher> {
  if (message.length !== MESSAGE_BYTES) {
    throw new RangeError(`signing voucher: message is ${String(message.length)} bytes`);
  }
  const cumulativeAmount = getU64Decoder().decode(message, CUMULATIVE_OFFSET);
  return { cumulativeAmount, signature: await signBytes(signer, message) };
}

/** Throws unless the signature is good for this signer and message. */
export async function verify(signer: Address, message: Message, signature: ReadonlyUint8Array): Promise<void> {
  if (signature.length !== SIGNATURE_BYTES) {
    throw new InvalidVoucherSignatureError(`signature is ${String(signature.length)} bytes`);
  }
  if (!(await verifyBytes(signer, message, signature))) throw new InvalidVoucherSignatureError();
}

function build(domain: Domain, [subject, openedAt, cumulative]: readonly [Address, bigint, bigint]): Message {
  const message = new Uint8Array(MESSAGE_BYTES);
  message.set(domain);
  getAddressEncoder().write(subject, message, SUBJECT_OFFSET);
  getI64Encoder().write(openedAt, message, OPENED_AT_OFFSET);
  getU64Encoder().write(cumulative, message, CUMULATIVE_OFFSET);
  return message;
}
