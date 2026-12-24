// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `channelId`. */
export function channelIdFilter(channelId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(channelId, 32), offset: 8 };
}

/** Finds accounts by `owner`. */
export function channelOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 40 };
}

/** Finds accounts by `node`. */
export function channelNodeFilter(node: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(node), offset: 72 };
}

/** Finds accounts by `opener`. */
export function channelOpenerFilter(opener: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(opener), offset: 104 };
}

/** Finds accounts by `mode`. */
export function channelModeFilter(mode: number): Memcmp {
  return { bytes: getU8Encoder().encode(mode), offset: 136 };
}

/** Finds accounts by `voucherSigner`. */
export function channelVoucherSignerFilter(voucherSigner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(voucherSigner), offset: 137 };
}

/** Finds accounts by `ratePerHour`. */
export function channelRatePerHourFilter(ratePerHour: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(ratePerHour), offset: 169 };
}

/** Finds accounts by `streamBase`. */
export function channelStreamBaseFilter(streamBase: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(streamBase), offset: 177 };
}

/** Finds accounts by `streamStartedAt`. */
export function channelStreamStartedAtFilter(streamStartedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(streamStartedAt), offset: 185 };
}

/** Finds accounts by `escrow`. */
export function channelEscrowFilter(escrow: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(escrow), offset: 193 };
}

/** Finds accounts by `redeemed`. */
export function channelRedeemedFilter(redeemed: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(redeemed), offset: 201 };
}

/** Finds accounts by `openedAt`. */
export function channelOpenedAtFilter(openedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(openedAt), offset: 209 };
}

/** Finds accounts by `closeStartedAt`. */
export function channelCloseStartedAtFilter(closeStartedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(closeStartedAt), offset: 217 };
}

/** Finds accounts by `status`. */
export function channelStatusFilter(status: number): Memcmp {
  return { bytes: getU8Encoder().encode(status), offset: 225 };
}

/** Finds accounts by `rentRecipient`. */
export function channelRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 226 };
}

/** Finds accounts by `nodeOpenedAt`. */
export function channelNodeOpenedAtFilter(nodeOpenedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(nodeOpenedAt), offset: 258 };
}

/** Finds accounts by `bump`. */
export function channelBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 266 };
}

/** Finds accounts by `reserved`. */
export function channelReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 267 };
}
