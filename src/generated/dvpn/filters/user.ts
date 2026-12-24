// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `owner`. */
export function userOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 8 };
}

/** Finds accounts by `balance`. */
export function userBalanceFilter(balance: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(balance), offset: 40 };
}

/** Finds accounts by `openChannels`. */
export function userOpenChannelsFilter(openChannels: number): Memcmp {
  return { bytes: getU32Encoder().encode(openChannels), offset: 48 };
}

/** Finds accounts by `rentRecipient`. */
export function userRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 52 };
}

/** Finds accounts by `bump`. */
export function userBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 84 };
}

/** Finds accounts by `reserved`. */
export function userReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 85 };
}
