// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getU16Encoder, getU32Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `authority`. */
export function configAuthorityFilter(authority: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(authority), offset: 8 };
}

/** Finds accounts by `pendingAuthority`. */
export function configPendingAuthorityFilter(pendingAuthority: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(pendingAuthority), offset: 40 };
}

/** Finds accounts by `mint`. */
export function configMintFilter(mint: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(mint), offset: 72 };
}

/** Finds accounts by `decimals`. */
export function configDecimalsFilter(decimals: number): Memcmp {
  return { bytes: getU8Encoder().encode(decimals), offset: 104 };
}

/** Finds accounts by `vault`. */
export function configVaultFilter(vault: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(vault), offset: 105 };
}

/** Finds accounts by `treasury`. */
export function configTreasuryFilter(treasury: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(treasury), offset: 137 };
}

/** Finds accounts by `feeBps`. */
export function configFeeBpsFilter(feeBps: number): Memcmp {
  return { bytes: getU16Encoder().encode(feeBps), offset: 169 };
}

/** Finds accounts by `minNodeBond`. */
export function configMinNodeBondFilter(minNodeBond: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(minNodeBond), offset: 171 };
}

/** Finds accounts by `minProviderBond`. */
export function configMinProviderBondFilter(minProviderBond: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(minProviderBond), offset: 179 };
}

/** Finds accounts by `unbondingSeconds`. */
export function configUnbondingSecondsFilter(unbondingSeconds: number): Memcmp {
  return { bytes: getU32Encoder().encode(unbondingSeconds), offset: 187 };
}

/** Finds accounts by `channelCloseGraceSeconds`. */
export function configChannelCloseGraceSecondsFilter(channelCloseGraceSeconds: number): Memcmp {
  return { bytes: getU32Encoder().encode(channelCloseGraceSeconds), offset: 191 };
}

/** Finds accounts by `leaseCloseGraceSeconds`. */
export function configLeaseCloseGraceSecondsFilter(leaseCloseGraceSeconds: number): Memcmp {
  return { bytes: getU32Encoder().encode(leaseCloseGraceSeconds), offset: 195 };
}

/** Finds accounts by `nodeListingTtlSeconds`. */
export function configNodeListingTtlSecondsFilter(nodeListingTtlSeconds: number): Memcmp {
  return { bytes: getU32Encoder().encode(nodeListingTtlSeconds), offset: 199 };
}

/** Finds accounts by `pausedMask`. */
export function configPausedMaskFilter(pausedMask: number): Memcmp {
  return { bytes: getU8Encoder().encode(pausedMask), offset: 203 };
}

/** Finds accounts by `bump`. */
export function configBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 204 };
}

/** Finds accounts by `feesAccrued`. */
export function configFeesAccruedFilter(feesAccrued: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(feesAccrued), offset: 205 };
}

/** Finds accounts by `reserved`. */
export function configReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 64), offset: 213 };
}
