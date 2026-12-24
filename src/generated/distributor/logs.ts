// Written by tools/generate.mjs. Do not edit.
import { containsBytes, type ReadonlyUint8Array } from '@solana/kit';

import {
  LEAF_CLAIMED_EVENT_DISCRIMINATOR,
  getLeafClaimedEventDecoder,
  type LeafClaimedEvent,
  VESTED_WITHDRAWN_EVENT_DISCRIMINATOR,
  getVestedWithdrawnEventDecoder,
  type VestedWithdrawnEvent,
} from './events/index.js';

/** An event of the program, with its name. */
export type ParsedDistributorEvent =
  | { readonly data: LeafClaimedEvent; readonly name: 'LeafClaimed' }
  | { readonly data: VestedWithdrawnEvent; readonly name: 'VestedWithdrawn' };

/** Decodes the bytes of any event; undefined for one that this version does not know. */
export function parseDistributorEvent(data: ReadonlyUint8Array): ParsedDistributorEvent | undefined {
  if (containsBytes(data, LEAF_CLAIMED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeafClaimedEventDecoder().decode(data), name: 'LeafClaimed' };
  }
  if (containsBytes(data, VESTED_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getVestedWithdrawnEventDecoder().decode(data), name: 'VestedWithdrawn' };
  }
  return undefined;
}
