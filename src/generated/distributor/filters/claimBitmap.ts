// Made by tools/generate-filters.mjs from the program interface. Do not edit.

import { getU16Encoder } from '@solana/kit';

import type { Memcmp } from '../../../core/fetch.js';

/** Finds accounts by `shardId`. */
export function claimBitmapShardIdFilter(shardId: number): Memcmp {
  return { bytes: getU16Encoder().encode(shardId), offset: 8 };
}
