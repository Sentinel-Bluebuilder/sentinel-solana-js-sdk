// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `providerId`. */
export function providerUnbondingProviderIdFilter(providerId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(providerId, 32), offset: 8 };
}

/** Finds accounts by `owner`. */
export function providerUnbondingOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 40 };
}

/** Finds accounts by `bond`. */
export function providerUnbondingBondFilter(bond: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(bond), offset: 72 };
}

/** Finds accounts by `closedAt`. */
export function providerUnbondingClosedAtFilter(closedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(closedAt), offset: 80 };
}

/** Finds accounts by `rentRecipient`. */
export function providerUnbondingRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 88 };
}

/** Finds accounts by `bump`. */
export function providerUnbondingBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 120 };
}

/** Finds accounts by `reserved`. */
export function providerUnbondingReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 121 };
}
