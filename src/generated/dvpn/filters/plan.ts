// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `planId`. */
export function planIdFilter(planId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(planId, 32), offset: 8 };
}

/** Finds accounts by `provider`. */
export function planProviderFilter(provider: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(provider), offset: 40 };
}

/** Finds accounts by `price`. */
export function planPriceFilter(price: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(price), offset: 72 };
}

/** Finds accounts by `durationSeconds`. */
export function planDurationSecondsFilter(durationSeconds: number): Memcmp {
  return { bytes: getU32Encoder().encode(durationSeconds), offset: 80 };
}

/** Finds accounts by `dataCapGb`. */
export function planDataCapGbFilter(dataCapGb: number): Memcmp {
  return { bytes: getU32Encoder().encode(dataCapGb), offset: 84 };
}

/** Finds accounts by `maxConnections`. */
export function planMaxConnectionsFilter(maxConnections: number): Memcmp {
  return { bytes: getU8Encoder().encode(maxConnections), offset: 88 };
}

/** Finds accounts by `status`. */
export function planStatusFilter(status: number): Memcmp {
  return { bytes: getU8Encoder().encode(status), offset: 89 };
}

/** Finds accounts by `rentRecipient`. */
export function planRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 90 };
}

/** Finds accounts by `bump`. */
export function planBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 122 };
}

/** Finds accounts by `reserved`. */
export function planReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 123 };
}
