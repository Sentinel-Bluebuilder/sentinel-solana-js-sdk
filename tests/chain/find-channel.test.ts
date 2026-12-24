// The example that finds a paid channel whose address was lost.
import type { Address } from '@solana/kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { chainTime, findLostChannels, type LostChannel } from '../../examples/find-channel.js';
import { describeChain } from '../support/chain.js';
import { Market } from '../support/market.js';

vi.mock('sentinel-solana-js-sdk/dvpn/filters', () => import('../../src/generated/dvpn/filters/index.js'));

const ESCROW = 1_000n;

let market: Market;
let node: Address;

beforeEach(async () => {
  market = await Market.start();
  node = await market.openNode();
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function pay(escrow: bigint, to = node): Promise<void> {
  const { user } = market.chain.sdk;
  const voucherSigner = (await market.chain.newKey()).address;
  const { signer } = market.user;
  vi.setSystemTime(Number(market.chain.now) * 1000);
  const checked = await user.checkChannel({ escrow, node: to, signer, terms: { kind: 'voucher', voucherSigner } });
  await market.send(await user.openChannel(checked), market.user);
}

describeChain('T12/find-lost-channel', () => {
  it('finds it by owner, node, exact escrow and the time of the chain', async () => {
    const { client } = market.chain;
    await pay(ESCROW);
    market.chain.wait(1);

    const startedAt = await chainTime(client);
    expect(startedAt).toBe(market.chain.now);
    const lost: LostChannel = { escrow: ESCROW, node, owner: market.user.address, startedAt };
    // A clock that is a day ahead changes nothing: only the one of the chain is asked.
    vi.setSystemTime(Number(startedAt + 86_400n) * 1000);
    expect(await findLostChannels(client, lost)).toEqual([]);

    // Opened in the very second that was kept.
    await pay(ESCROW);
    await pay(ESCROW + 1n);
    await pay(ESCROW, await market.openNode(2));
    const [found, ...more] = await findLostChannels(client, lost);
    expect(more).toEqual([]);
    expect(found?.value).toMatchObject({ escrow: ESCROW, node, openedAt: startedAt, owner: market.user.address });

    await pay(ESCROW);
    expect(await findLostChannels(client, lost)).toHaveLength(2);
    expect(await findLostChannels(client, { ...lost, owner: market.operator.address })).toEqual([]);
  });
});
