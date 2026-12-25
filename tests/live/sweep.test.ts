// Devnet: collects what earlier runs had to leave, because the program makes deposits and bonds wait.
import { getU64Decoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as filters from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { KEY_FILE, Live } from '../support/live.js';

const TOKEN_AMOUNT_OFFSET = 64;

const say = (message: string): void => {
  process.stdout.write(`${message}\n`);
};

async function sayBalance(live: Live, when: string): Promise<void> {
  const { client, owner, sdk } = live;
  const { value: lamports } = await client.rpc.getBalance(owner, { commitment: 'confirmed' }).send();
  const [account] = await sdk.read.accountInfos([await sdk.read.associatedTokenAddress(owner)]);
  const tokens = account?.data === undefined ? 0n : getU64Decoder().decode(account.data, TOKEN_AMOUNT_OFFSET);
  say(`${when}: ${lamports.toString()} lamports, ${tokens.toString()} base units of the token`);
}

/** What still waits, and until when. */
async function sayWaiting({ owner, sdk }: Live): Promise<void> {
  const { channelCloseGraceSeconds, leaseCloseGraceSeconds, unbondingSeconds } = await sdk.read.config();
  const { read } = sdk;
  const list = (kind: string, address: string, since: bigint, seconds: bigint | number, amount: bigint): void => {
    const due = new Date(Number(since + BigInt(seconds)) * 1_000).toISOString();
    say(`waits: ${kind} ${address}, ${amount.toString()} base units, due ${due}`);
  };
  for (const { address, value } of await read.channels.find([filters.channelOwnerFilter(owner)])) {
    list('channel', address, value.closeStartedAt, channelCloseGraceSeconds, value.escrow - value.redeemed);
  }
  for (const { address, value } of await read.leases.find([filters.leaseOwnerFilter(owner)])) {
    list('lease', address, value.closeStartedAt, leaseCloseGraceSeconds, value.escrow - value.redeemed);
  }
  for (const { address, value } of await read.nodeUnbondings.find([filters.nodeUnbondingOwnerFilter(owner)])) {
    list('node bond', address, value.closedAt, unbondingSeconds, value.bond);
  }
  for (const { address, value } of await read.providerUnbondings.find([filters.providerUnbondingOwnerFilter(owner)])) {
    list('provider bond', address, value.closedAt, unbondingSeconds, value.bond);
  }
}

describe.skipIf(KEY_FILE === undefined)('T5/sweep', { timeout: 300_000 }, () => {
  // These it sends for what it finds. A bond comes back only when its wait is over.
  it('T5/dvpn/close_channel, T5/dvpn/start_close_channel, T5/dvpn/withdraw_user_balance, T5/dvpn/close_lease, T5/dvpn/start_close_lease, T5/dvpn/delist_node, T5/dvpn/close_node, T5/dvpn/delist_plan, T5/dvpn/close_plan, T5/dvpn/delist_provider, T5/dvpn/close_provider, T5/dvpn/close_subscription, T5/dvpn/withdraw_node_bond, T5/dvpn/withdraw_provider_bond: leaves nothing open', async () => {
    const live = await Live.start();
    await sayBalance(live, 'before');
    await live.sweep();
    const { read } = live.sdk;
    const channels = await read.channels.find([filters.channelOwnerFilter(live.owner)]);
    const leases = await read.leases.find([filters.leaseOwnerFilter(live.owner)]);
    const isOpen = ({ value }: { readonly value: { readonly status: number } }): boolean =>
      value.status === dvpn.POSITION_STATUS_OPEN;
    await sayWaiting(live);
    await sayBalance(live, 'after');
    expect([...channels, ...leases].filter(isOpen)).toEqual([]);
  });
});
