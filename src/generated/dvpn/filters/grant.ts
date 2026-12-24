// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder, getI64Encoder, getU64Encoder, getU8Encoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { exactBytes } from '../../../core/fetch.js';
import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `granter`. */
export function grantGranterFilter(granter: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(granter), offset: 8 };
}

/** Finds accounts by `grantee`. */
export function grantGranteeFilter(grantee: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(grantee), offset: 40 };
}

/** Finds accounts by `target`. */
export function grantTargetFilter(target: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(target), offset: 72 };
}

/** Finds accounts by `permissions`. */
export function grantPermissionsFilter(permissions: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(permissions), offset: 104 };
}

/** Finds accounts by `expiresAt`. */
export function grantExpiresAtFilter(expiresAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(expiresAt), offset: 112 };
}

/** Finds accounts by `allowance`. */
export function grantAllowanceFilter(allowance: bigint): Memcmp {
  return { bytes: getU64Encoder().encode(allowance), offset: 120 };
}

/** Finds accounts by `rentRecipient`. */
export function grantRentRecipientFilter(rentRecipient: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(rentRecipient), offset: 128 };
}

/** Finds accounts by `createdAt`. */
export function grantCreatedAtFilter(createdAt: bigint): Memcmp {
  return { bytes: getI64Encoder().encode(createdAt), offset: 160 };
}

/** Finds accounts by `bump`. */
export function grantBumpFilter(bump: number): Memcmp {
  return { bytes: getU8Encoder().encode(bump), offset: 168 };
}

/** Finds accounts by `reserved`. */
export function grantReservedFilter(reserved: ReadonlyUint8Array): Memcmp {
  return { bytes: exactBytes(reserved, 32), offset: 169 };
}
