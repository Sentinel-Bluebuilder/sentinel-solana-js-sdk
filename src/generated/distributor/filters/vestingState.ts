// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getAddressEncoder } from '@solana/kit';
import type { Address } from '@solana/kit';

import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `beneficiary`. */
export function vestingStateBeneficiaryFilter(beneficiary: Address): Memcmp {
  return { bytes: getAddressEncoder().encode(beneficiary), offset: 8 };
}
