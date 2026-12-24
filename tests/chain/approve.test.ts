// The example that lets the program take tokens for somebody else, and takes that back.
import type { Address } from '@solana/kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { approve, revoke } from '../../examples/approve.js';
import type { ChannelQuery } from '../../src/sdk/check.js';
import { describeChain, type Landed, type Wallet } from '../support/chain.js';
import { Market } from '../support/market.js';

vi.mock('sentinel-solana-js-sdk/dvpn', () => import('../../src/generated/dvpn/index.js'));

let friend: Wallet;
let market: Market;
let node: Address;
let voucherSigner: Address;

beforeEach(async () => {
  market = await Market.start();
  friend = await market.chain.newWallet();
  node = await market.openNode();
  voucherSigner = (await market.chain.newKey()).address;
  await market.grant(market.user, friend.address);
  vi.useFakeTimers({ now: Number(market.chain.now) * 1000, toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

/** The friend pays with the tokens of the user. */
async function pay(escrow: bigint): Promise<Landed> {
  const { user } = market.chain.sdk;
  const query: ChannelQuery = {
    allowAnother: true,
    escrow,
    node,
    owner: market.user.address,
    signer: friend.signer,
    terms: { kind: 'voucher', voucherSigner },
  };
  return market.send(await user.openChannel(await user.checkChannel(query)), friend);
}

const tooLow = (text: string): object => ({ message: text, reason: 'delegationTooLow' });

describeChain('T12/approve-and-revoke', () => {
  it('is a limit that payments use up, a new one replaces it, and it can be taken back', async () => {
    const { client } = market.chain;
    const { signer, token } = market.user;
    const before = market.chain.balanceOf(token);
    await expect(pay(1n)).rejects.toMatchObject(tooLow('the owner lets the program take 0 of 1'));

    await market.send(await approve(client, signer, 4_000n), market.user);
    expect(market.chain.balanceOf(token)).toBe(before);
    await pay(3_000n);
    expect(market.chain.balanceOf(token)).toBe(before - 3_000n);
    await expect(pay(1_001n)).rejects.toMatchObject(tooLow('the owner lets the program take 1000 of 1001'));

    // 500 in place of the 1,000 that were left, not on top of them.
    await market.send(await approve(client, signer, 500n), market.user);
    await expect(pay(501n)).rejects.toMatchObject(tooLow('the owner lets the program take 500 of 501'));
    await pay(100n);

    await market.send(await revoke(client, signer), market.user);
    await expect(pay(1n)).rejects.toMatchObject(tooLow('the owner lets the program take 0 of 1'));
    expect(market.chain.balanceOf(token)).toBe(before - 3_100n);
  });
});
