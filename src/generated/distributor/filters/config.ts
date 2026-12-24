// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getBooleanEncoder, getU16Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `upgradeAuthority`. */
export function configUpgradeAuthorityFilter(upgradeAuthority: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(upgradeAuthority), offset: 8 };
}

/** Finds accounts by `mint`. */
export function configMintFilter(mint: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(mint), offset: 40 };
}

/** Finds accounts by `treasury`. */
export function configTreasuryFilter(treasury: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(treasury), offset: 72 };
}

/** Finds accounts by `vault`. */
export function configVaultFilter(vault: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(vault), offset: 104 };
}

/** Finds accounts by `vaultAuthorityBump`. */
export function configVaultAuthorityBumpFilter(vaultAuthorityBump: number): Memcmp {
  return { bytes: getU8Encoder().encode(vaultAuthorityBump), offset: 136 };
}

/** Finds accounts by `rootsCommitment`. */
export function configRootsCommitmentFilter(rootsCommitment: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(rootsCommitment, 32), offset: 137 };
}

/** Finds accounts by `totalClaimable`. */
export function configTotalClaimableFilter(totalClaimable: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(totalClaimable), offset: 169 };
}

/** Finds accounts by `bitmapCount`. */
export function configBitmapCountFilter(bitmapCount: number): Memcmp {
  return { bytes: getU16Encoder().encode(bitmapCount), offset: 177 };
}

/** Finds accounts by `finalized`. */
export function configFinalizedFilter(finalized: boolean): Memcmp {
  return { bytes: getBooleanEncoder().encode(finalized), offset: 179 };
}

/** Finds accounts by `bump`. */
export function configBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 692 };
}

/** Finds accounts by `tokenProgram`. */
export function configTokenProgramFilter(tokenProgram: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(tokenProgram), offset: 693 };
}
