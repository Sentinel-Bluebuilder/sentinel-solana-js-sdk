// Finds a channel that was paid for, when its address was lost before anybody could keep it.
import type { Address } from '@solana/kit';
import type { Client, Keyed } from 'sentinel-solana-js-sdk';
import type { Channel } from 'sentinel-solana-js-sdk/dvpn';
import { channelEscrowFilter, channelNodeFilter, channelOwnerFilter } from 'sentinel-solana-js-sdk/dvpn/filters';

const CLOCK = 'SysvarC1ock11111111111111111111111111111111' as Address;
const CLOCK_TIME_OFFSET = 32;

/** What is known about the payment. */
export interface LostChannel {
  /** Exactly what was paid in. */
  readonly escrow: bigint;
  readonly node: Address;
  readonly owner: Address;
  /** What `chainTime` gave before the payment. The clock of this computer can be off, and would hide the channel. */
  readonly startedAt: bigint;
}

/** The time of the chain, in Unix seconds: the one that is written into a channel. Keep it before you pay. */
export async function chainTime(read: Client): Promise<bigint> {
  const [clock] = await read.accountInfos([CLOCK]);
  if (clock?.data === undefined) throw new Error('the server has no clock account');
  return new DataView(Uint8Array.from(clock.data).buffer).getBigInt64(CLOCK_TIME_OFFSET, true);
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
