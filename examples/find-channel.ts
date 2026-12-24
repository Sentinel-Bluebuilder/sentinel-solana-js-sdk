// Finds a channel that was paid for, when its address was lost before anybody could keep it.
import type { Address } from '@solana/kit';
import type { Client, Keyed } from 'sentinel-solana-js-sdk';
import type { Channel } from 'sentinel-solana-js-sdk/dvpn';
import { channelEscrowFilter, channelNodeFilter, channelOwnerFilter } from 'sentinel-solana-js-sdk/dvpn/filters';

/** What is known about the payment. */
export interface LostChannel {
  /** Exactly what was paid in. */
  readonly escrow: bigint;
  readonly node: Address;
  readonly owner: Address;
  /** Keep `await read.chainTime()` before you pay. The clock of this computer can be off, and would hide the channel. */
  readonly startedAt: bigint;
}

/**
 * Every channel that fits. With one, that is it. With more than one, equal payments were made, and all of them are yours.
 * None is no proof that nothing was paid: the server can be behind, and a channel that got more money since has another
 * escrow. Ask `sender.settle` before you pay again.
 */
export async function findLostChannels(read: Client, lost: LostChannel): Promise<readonly Keyed<Channel>[]> {
  const { escrow, node, owner, startedAt } = lost;
  const filters = [channelOwnerFilter(owner), channelNodeFilter(node), channelEscrowFilter(escrow)];
  const found = await read.channels.find(filters);
  return found.filter(({ value }) => value.openedAt >= startedAt);
}
