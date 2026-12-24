// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `nodeId`. */
export function nodeIdFilter(nodeId: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(nodeId, 32), offset: 8 };
}

/** Finds accounts by `owner`. */
export function nodeOwnerFilter(owner: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(owner), offset: 40 };
}

/** Finds accounts by `status`. */
export function nodeStatusFilter(status: number): Memcmp {
  return { bytes: getU8Encoder().encode(status), offset: 72 };
}

/** Finds accounts by `listedAt`. */
export function nodeListedAtFilter(listedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(listedAt), offset: 73 };
}

/** Finds accounts by `channelPricePerGb`. */
export function nodeChannelPricePerGbFilter(channelPricePerGb: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(channelPricePerGb), offset: 81 };
}

/** Finds accounts by `channelPricePerHour`. */
export function nodeChannelPricePerHourFilter(channelPricePerHour: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(channelPricePerHour), offset: 89 };
}

/** Finds accounts by `leasePricePerHour`. */
export function nodeLeasePricePerHourFilter(leasePricePerHour: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(leasePricePerHour), offset: 97 };
}

/** Finds accounts by `protocols`. */
export function nodeProtocolsFilter(protocols: number): Memcmp {
  return { bytes: getU32Encoder().encode(protocols), offset: 105 };
}

/** Finds accounts by `country`. */
export function nodeCountryFilter(country: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(country, 2), offset: 109 };
}

/** Finds accounts by `uriLen`. */
export function nodeUriLenFilter(uriLen: number): Memcmp {
  return { bytes: getU8Encoder().encode(uriLen), offset: 111 };
}

/** Finds accounts by `uri`. */
export function nodeUriFilter(uri: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(uri, 128), offset: 112 };
}

/** Finds accounts by `bond`. */
export function nodeBondFilter(bond: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(bond), offset: 240 };
}

/** Finds accounts by `revenue`. */
export function nodeRevenueFilter(revenue: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(revenue), offset: 248 };
}

/** Finds accounts by `feesAccrued`. */
export function nodeFeesAccruedFilter(feesAccrued: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(feesAccrued), offset: 256 };
}

/** Finds accounts by `rentRecipient`. */
export function nodeRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 264 };
}

/** Finds accounts by `openedAt`. */
export function nodeOpenedAtFilter(openedAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(openedAt), offset: 296 };
}

/** Finds accounts by `bump`. */
export function nodeBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 304 };
}

/** Finds accounts by `reserved`. */
export function nodeReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 305 };
}
