// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `leaseId`. */
export function leaseIdFilter(leaseId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(leaseId, 32), offset: 8 };
}

/** Finds accounts by `provider`. */
export function leaseProviderFilter(provider: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(provider), offset: 40 };
}

/** Finds accounts by `node`. */
export function leaseNodeFilter(node: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(node), offset: 72 };
}

/** Finds accounts by `owner`. */
export function leaseOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 104 };
}

/** Finds accounts by `opener`. */
export function leaseOpenerFilter(opener: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(opener), offset: 136 };
}

/** Finds accounts by `mode`. */
export function leaseModeFilter(mode: number): Memcmp {
  return { bytes: getU8Encoder().encode(mode), offset: 168 };
}

/** Finds accounts by `voucherSigner`. */
export function leaseVoucherSignerFilter(voucherSigner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(voucherSigner), offset: 169 };
}

/** Finds accounts by `ratePerHour`. */
export function leaseRatePerHourFilter(ratePerHour: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(ratePerHour), offset: 201 };
}

/** Finds accounts by `streamBase`. */
export function leaseStreamBaseFilter(streamBase: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(streamBase), offset: 209 };
}

/** Finds accounts by `streamStartedAt`. */
export function leaseStreamStartedAtFilter(streamStartedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(streamStartedAt), offset: 217 };
}

/** Finds accounts by `escrow`. */
export function leaseEscrowFilter(escrow: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(escrow), offset: 225 };
}

/** Finds accounts by `redeemed`. */
export function leaseRedeemedFilter(redeemed: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(redeemed), offset: 233 };
}

/** Finds accounts by `openedAt`. */
export function leaseOpenedAtFilter(openedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(openedAt), offset: 241 };
}

/** Finds accounts by `closeStartedAt`. */
export function leaseCloseStartedAtFilter(closeStartedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(closeStartedAt), offset: 249 };
}

/** Finds accounts by `status`. */
export function leaseStatusFilter(status: number): Memcmp {
  return { bytes: getU8Encoder().encode(status), offset: 257 };
}

/** Finds accounts by `rentRecipient`. */
export function leaseRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 258 };
}

/** Finds accounts by `nodeOpenedAt`. */
export function leaseNodeOpenedAtFilter(nodeOpenedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(nodeOpenedAt), offset: 290 };
}

/** Finds accounts by `bump`. */
export function leaseBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 298 };
}

/** Finds accounts by `reserved`. */
export function leaseReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 299 };
}
