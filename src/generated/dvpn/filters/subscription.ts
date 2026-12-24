// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `owner`. */
export function subscriptionOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 8 };
}

/** Finds accounts by `plan`. */
export function subscriptionPlanFilter(plan: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(plan), offset: 40 };
}

/** Finds accounts by `provider`. */
export function subscriptionProviderFilter(provider: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(provider), offset: 72 };
}

/** Finds accounts by `rentRecipient`. */
export function subscriptionRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 104 };
}

/** Finds accounts by `price`. */
export function subscriptionPriceFilter(price: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(price), offset: 136 };
}

/** Finds accounts by `openedAt`. */
export function subscriptionOpenedAtFilter(openedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(openedAt), offset: 144 };
}

/** Finds accounts by `expiresAt`. */
export function subscriptionExpiresAtFilter(expiresAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(expiresAt), offset: 152 };
}

/** Finds accounts by `dataCapGb`. */
export function subscriptionDataCapGbFilter(dataCapGb: number): Memcmp {
  return { bytes: getU32Encoder().encode(dataCapGb), offset: 160 };
}

/** Finds accounts by `maxConnections`. */
export function subscriptionMaxConnectionsFilter(maxConnections: number): Memcmp {
  return { bytes: getU8Encoder().encode(maxConnections), offset: 164 };
}

/** Finds accounts by `bump`. */
export function subscriptionBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 165 };
}

/** Finds accounts by `reserved`. */
export function subscriptionReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 166 };
}
