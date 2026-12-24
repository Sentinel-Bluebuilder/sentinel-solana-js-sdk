// The account that the server of T8/compressed-answers holds and that the check reads.
import { getAddressDecoder } from '@solana/kit';
import { findChannelPda } from 'sentinel-solana-js-sdk/dvpn';

export const LARGEST_U64 = 2n ** 64n - 1n;

const addressOf = (byte) => getAddressDecoder().decode(new Uint8Array(32).fill(byte));

export const CHANNEL = {
  bump: 255,
  channelId: new Uint8Array(32).fill(1),
  closeStartedAt: 0n,
  // A number of JavaScript would round these two.
  escrow: LARGEST_U64,
  mode: 0,
  node: addressOf(2),
  nodeOpenedAt: 0n,
  openedAt: 2n ** 53n + 1n,
  opener: addressOf(3),
  owner: addressOf(4),
  ratePerHour: 0n,
  redeemed: 1n,
  rentRecipient: addressOf(5),
  reserved: new Uint8Array(32),
  status: 0,
  streamBase: 0n,
  streamStartedAt: 0n,
  voucherSigner: addressOf(6),
};

/** Every runtime has to derive the same address, or the account is not found. */
export async function channelAddress() {
  const [address] = await findChannelPda({ channelId: CHANNEL.channelId, owner: CHANNEL.owner });
  return address;
}
