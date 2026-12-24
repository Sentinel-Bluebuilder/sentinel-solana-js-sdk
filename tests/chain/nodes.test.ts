import type { Address, Instruction } from '@solana/kit';
import { expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked } from '../../src/sdk/check.js';
import { channelMessage, sign } from '../../src/voucher/voucher.js';
import { describeChain, SETTINGS } from '../support/chain.js';
import { AT, idOf, Market, NODE, sameInEveryWay, textOf } from '../support/market.js';

const LONGEST_URI = 128;

/** Lets the user pay a node, so that it has a revenue of 9,500 and fees of 500. */
async function earn(market: Market, node: Address): Promise<void> {
  const { chain, operator, user } = market;
  const { signer } = user;
  const key = await chain.newKey();
  const parts = {
    channelId: idOf(50),
    escrow: 10_000n,
    grant: undefined,
    node,
    owner: user.address,
    rentPayer: signer,
    signer,
  };
  const terms = { __kind: 'Voucher', voucherSigner: key.address } as const;
  await market.send(await chain.sdk.user.openChannel(new Checked({ ...parts, terms })), user);
  const channel = await market.channelOf(user.address, 50);
  const voucher = await sign(key, channelMessage(channel, chain.now, 10_000n));
  const redeem = { node, signer: operator.signer, subjects: [channel], vouchers: [voucher] };
  await market.send(await chain.sdk.operator.redeemChannelVouchers(redeem), operator);
}

async function nodeLifeCycle(market: Market): Promise<readonly unknown[]> {
  const states: unknown[] = [];
  const { chain, operator, user } = market;
  const { operator: sdk } = chain.sdk;
  const { address: owner, signer } = operator;
  const [node] = await dvpn.findNodePda({ nodeId: idOf(1), owner }, AT);
  const [unbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(1), owner }, AT);
  const [config] = await dvpn.findConfigPda(AT);
  const treasury = chain.authority.token;
  const capture = (): void => {
    states.push(chain.capture([node, unbonding, config, operator.token, treasury, chain.vault]));
  };

  const open = await sdk.openNode({ ...NODE, nodeId: idOf(1), owner, signer });
  expect((await market.send(open, operator)).events).toMatchObject([
    { data: { bond: SETTINGS.minNodeBond, ...NODE.prices, node, owner, protocols: 1 }, name: 'NodeOpened' },
  ]);
  expect((await market.send(await sdk.listNode({ node, signer }), operator)).events).toMatchObject([
    { data: { listedAt: chain.now, node }, name: 'NodeListed' },
  ]);
  const none = { country: null, node, prices: null, protocols: null, signer, uri: null };
  const update = await sdk.updateNode({ ...none, country: textOf('NL'), uri: textOf('https://b.example.invalid') });
  const [updated] = (await market.send(update, operator)).events;
  expect(updated).toMatchObject({ data: { ...NODE.prices, node, protocols: 1 }, name: 'NodeUpdated' });
  const { country, uri, uriLen } = (await chain.client.nodes.fetch(node)).value;
  expect([...country]).toEqual([...textOf('NL')]);
  expect(new TextDecoder().decode(uri.slice(0, uriLen))).toBe('https://b.example.invalid');
  capture();

  await earn(market, node);
  const take = await sdk.withdrawNodeRevenue({ amount: 9_000n, node, owner, signer });
  expect((await market.send(take, operator)).events).toMatchObject([
    { data: { amount: 9_000n, destination: operator.token, nodeRevenue: 500n }, name: 'NodeRevenueWithdrawn' },
  ]);
  const sweep = await sdk.sweepNodeFees({ signer: user.signer, subjects: [node], treasury });
  expect((await market.send(sweep, user)).events).toMatchObject([
    { data: { amount: 500n, node, treasury }, name: 'NodeFeesSwept' },
  ]);
  capture();

  expect((await market.send(await sdk.delistNode({ node, signer }), operator)).events).toMatchObject([
    { data: { node }, name: 'NodeDelisted' },
  ]);
  expect((await market.closeNode(node)).events).toMatchObject([
    { data: { bond: SETTINGS.minNodeBond, closedAt: chain.now, revenuePaid: 500n, unbonding }, name: 'NodeClosed' },
  ]);
  capture();
  chain.wait(SETTINGS.unbondingSeconds);
  expect((await market.withdrawNodeBond()).events).toMatchObject([
    { data: { bond: SETTINGS.minNodeBond, destination: operator.token, unbonding }, name: 'NodeBondWithdrawn' },
  ]);
  // The bond is back, and what the user paid is here without the fee.
  expect(chain.balanceOf(operator.token)).toBe(1_000_000_000n + 9_500n);
  capture();
  return states;
}

async function providerLifeCycle(market: Market): Promise<readonly unknown[]> {
  const states: unknown[] = [];
  const { chain, operator } = market;
  const { operator: sdk } = chain.sdk;
  const { address: owner, signer } = operator;
  const provider = await market.providerOf(owner);
  const [unbonding] = await dvpn.findProviderUnbondingPda({ owner, providerId: idOf(1) }, AT);
  const bond = SETTINGS.minProviderBond;
  const capture = (): void => {
    states.push(chain.capture([provider, unbonding, operator.token, chain.vault]));
  };

  const open = await sdk.openProvider({ bond, owner, providerId: idOf(1), signer, uri: textOf('a') });
  expect((await market.send(open, operator)).events).toMatchObject([
    { data: { bond, owner, provider }, name: 'ProviderOpened' },
  ]);
  const list = await sdk.listProvider({ provider, signer });
  expect((await market.send(list, operator)).events).toMatchObject([{ data: { provider }, name: 'ProviderListed' }]);
  const update = await sdk.updateProvider({ provider, signer, uri: textOf('https://p.example.invalid') });
  expect((await market.send(update, operator)).events).toMatchObject([{ data: { provider }, name: 'ProviderUpdated' }]);
  const delist = await sdk.delistProvider({ provider, signer });
  expect((await market.send(delist, operator)).events).toMatchObject([
    { data: { provider }, name: 'ProviderDelisted' },
  ]);
  capture();

  const closing = { owner, provider, providerUnbonding: unbonding, rentRecipient: owner, signer };
  expect((await market.send(await sdk.closeProvider(closing), operator)).events).toMatchObject([
    { data: { balancePaid: 0n, bond, closedAt: chain.now, provider, unbonding }, name: 'ProviderClosed' },
  ]);
  capture();

  const withdrawal = { owner, providerUnbonding: unbonding, rentRecipient: owner, signer };
  const withdraw = await sdk.withdrawProviderBond(withdrawal);
  chain.wait(SETTINGS.unbondingSeconds - 1);
  await market.refused(withdraw, operator, dvpn.DVPN_ERROR__UNBONDING_NOT_ELAPSED);
  await market.refused(open, operator, dvpn.DVPN_ERROR__BOND_PENDING);
  chain.wait(1);
  expect((await market.send(withdraw, operator)).events).toMatchObject([
    { data: { bond, destination: operator.token, unbonding }, name: 'ProviderBondWithdrawn' },
  ]);
  expect(chain.balanceOf(operator.token)).toBe(1_000_000_000n);
  capture();
  return states;
}

describeChain('T3/dvpn/node-life-cycle', () => {
  it('opens, changes, earns, closes and gives the bond back; the same state in every way', async () => {
    await sameInEveryWay(nodeLifeCycle, 4);
  });
});

describeChain('T3/dvpn/provider-life-cycle', () => {
  it('opens, changes, closes and gives the bond back; the same state in every way', async () => {
    await sameInEveryWay(providerLifeCycle, 3);
  });
});

describeChain('T3/dvpn/node-and-provider-errors', () => {
  it('open and update: paused, too small a bond, too long an address', async () => {
    const market = await Market.start();
    const { chain, operator } = market;
    const { operator: sdk } = chain.sdk;
    const { address: owner, signer } = operator;
    const node = (input: object = {}): Promise<Instruction> =>
      sdk.openNode({ ...NODE, nodeId: idOf(1), owner, signer, ...input });
    const provider = (input: object = {}): Promise<Instruction> =>
      sdk.openProvider({
        bond: SETTINGS.minProviderBond,
        owner,
        providerId: idOf(1),
        signer,
        uri: textOf('a'),
        ...input,
      });

    await market.pause(dvpn.PAUSE_NODE_OPENS);
    await market.refused(await node(), operator, dvpn.DVPN_ERROR__OPERATION_PAUSED);
    await market.pause(dvpn.PAUSE_PROVIDER_OPENS);
    await market.refused(await provider(), operator, dvpn.DVPN_ERROR__OPERATION_PAUSED);
    await market.pause(dvpn.PAUSE_MASK & ~dvpn.PAUSE_NODE_OPENS & ~dvpn.PAUSE_PROVIDER_OPENS);

    const lowNode = { bond: SETTINGS.minNodeBond - 1n };
    const lowProvider = { bond: SETTINGS.minProviderBond - 1n };
    await market.refused(await node(lowNode), operator, dvpn.DVPN_ERROR__BOND_BELOW_MINIMUM);
    await market.refused(await provider(lowProvider), operator, dvpn.DVPN_ERROR__BOND_BELOW_MINIMUM);
    const tooLong = { uri: textOf('u'.repeat(LONGEST_URI + 1)) };
    await market.refused(await node(tooLong), operator, dvpn.DVPN_ERROR__URI_TOO_LONG);
    await market.refused(await provider(tooLong), operator, dvpn.DVPN_ERROR__URI_TOO_LONG);
    const longest = { uri: textOf('u'.repeat(LONGEST_URI)) };
    await market.send([await node(longest), await provider(longest)], operator);
    const [address] = await dvpn.findNodePda({ nodeId: idOf(1), owner }, AT);
    expect((await chain.client.nodes.fetch(address)).value.uriLen).toBe(LONGEST_URI);
  });

  it('money: only the owner, only what is there, and the bond only after the wait', async () => {
    const market = await Market.start();
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const { address: owner, signer } = operator;
    const node = await market.openNode();
    const treasury = chain.authority.token;
    const sweep = await sdk.sweepNodeFees({ signer, subjects: [node], treasury });
    await market.refused(sweep, operator, dvpn.DVPN_ERROR__FEES_ZERO);
    await earn(market, node);

    const take = (amount: bigint, by = signer): Promise<Instruction> =>
      sdk.withdrawNodeRevenue({ amount, node, owner, signer: by });
    await market.refused(await take(9_501n), operator, dvpn.DVPN_ERROR__INSUFFICIENT_REVENUE);
    await market.refused(await take(0n), operator, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE);
    await market.refused(await take(1n, user.signer), user, dvpn.DVPN_ERROR__UNAUTHORIZED);
    // Anchor: the treasury is the one of the settings, and no other account.
    const stolen = await sdk.sweepNodeFees({ signer: user.signer, subjects: [node], treasury: user.token });
    await market.refused(stolen, user, { code: 2012 });

    await market.closeNode(node);
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(1), owner }, AT);
    const withdraw = await sdk.withdrawNodeBond({ nodeUnbonding, owner, rentRecipient: owner, signer });
    await market.refused(
      await sdk.openNode({ ...NODE, nodeId: idOf(1), owner, signer }),
      operator,
      dvpn.DVPN_ERROR__BOND_PENDING,
    );
    chain.wait(SETTINGS.unbondingSeconds - 1);
    await market.refused(withdraw, operator, dvpn.DVPN_ERROR__UNBONDING_NOT_ELAPSED);
    chain.wait(1);
    await market.send(withdraw, operator);
  });
});

describeChain('T3/dvpn/rent-payer', () => {
  it('lets somebody else pay the rent, who gets it back', async () => {
    const market = await Market.start();
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const { address: owner, signer } = operator;
    const [node] = await dvpn.findNodePda({ nodeId: idOf(1), owner }, AT);
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(1), owner }, AT);
    const shared = { owner, rentPayer: user.signer, signer };
    const both = { payer: chain.authority.signer, signers: [user.signer, signer] };
    const before = chain.lamportsOf(user.address);

    await chain.send([await sdk.openNode({ ...NODE, ...shared, nodeId: idOf(1) })], both);
    expect((await chain.client.nodes.fetch(node)).value.rentRecipient).toBe(user.address);
    expect(chain.lamportsOf(user.address)).toBeLessThan(before);

    const close = await sdk.closeNode({ ...shared, node, nodeUnbonding, rentRecipient: user.address });
    await chain.send([close], both);
    chain.wait(SETTINGS.unbondingSeconds);
    const withdraw = await sdk.withdrawNodeBond({ nodeUnbonding, owner, rentRecipient: user.address, signer });
    await chain.send([withdraw], { payer: chain.authority.signer, signers: [signer] });
    expect(chain.lamportsOf(user.address)).toBe(before);
  });
});
