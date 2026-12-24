// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU16Encoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `providerId`. */
export function providerIdFilter(providerId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(providerId, 32), offset: 8 };
}

/** Finds accounts by `owner`. */
export function providerOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 40 };
}

/** Finds accounts by `status`. */
export function providerStatusFilter(status: number): Memcmp {
  return { bytes: getU8Encoder().encode(status), offset: 72 };
}

/** Finds accounts by `uriLen`. */
export function providerUriLenFilter(uriLen: number): Memcmp {
  return { bytes: getU8Encoder().encode(uriLen), offset: 73 };
}

/** Finds accounts by `uri`. */
export function providerUriFilter(uri: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(uri, 128), offset: 74 };
}

/** Finds accounts by `bond`. */
export function providerBondFilter(bond: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(bond), offset: 202 };
}

/** Finds accounts by `revenue`. */
export function providerRevenueFilter(revenue: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(revenue), offset: 210 };
}

/** Finds accounts by `feesAccrued`. */
export function providerFeesAccruedFilter(feesAccrued: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(feesAccrued), offset: 218 };
}

/** Finds accounts by `balance`. */
export function providerBalanceFilter(balance: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(balance), offset: 226 };
}

/** Finds accounts by `openPlans`. */
export function providerOpenPlansFilter(openPlans: number): Memcmp {
  return { bytes: getU16Encoder().encode(openPlans), offset: 234 };
}

/** Finds accounts by `openLeases`. */
export function providerOpenLeasesFilter(openLeases: number): Memcmp {
  return { bytes: getU32Encoder().encode(openLeases), offset: 236 };
}

/** Finds accounts by `rentRecipient`. */
export function providerRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 240 };
}

/** Finds accounts by `openedAt`. */
export function providerOpenedAtFilter(openedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(openedAt), offset: 272 };
}

/** Finds accounts by `bump`. */
export function providerBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 280 };
}

/** Finds accounts by `reserved`. */
export function providerReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 281 };
}
