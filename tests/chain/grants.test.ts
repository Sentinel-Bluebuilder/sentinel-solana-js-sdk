import type { Address, Instruction } from '@solana/kit';
import { expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked } from '../../src/sdk/check.js';
import { describeChain, SETTINGS, type Wallet } from '../support/chain.js';
import { AT, idOf, Market, NODE, RATE_PER_HOUR, textOf } from '../support/market.js';

type Step = readonly [name: keyof typeof dvpn, make: () => Promise<Instruction>, waitBefore?: number];

/** One step for each right, in an order in which all can land. The owner of everything is the `user`. */
async function steps(market: Market, friend: Wallet, grant: Address): Promise<readonly Step[]> {
  const { chain, operator, user } = market;
  const { client, sdk } = chain;
  const { operator: seller, user: buyer } = sdk;
  const { address: owner } = user;
  const { signer } = friend;
  const as = { grant, signer };
  const early = { ...as, evenIfRunning: true };
  const rentRecipient = friend.address;
  const node = (await dvpn.findNodePda({ nodeId: idOf(1), owner }, AT))[0];
  const nodeUnbonding = (await dvpn.findNodeUnbondingPda({ nodeId: idOf(1), owner }, AT))[0];
  const provider = await market.providerOf(owner);
  const plan = (await dvpn.findPlanPda({ planId: idOf(1), provider }, AT))[0];
  const [lease, voucherLease] = [await market.leaseOf(provider, 1), await market.leaseOf(provider, 2)];
  const [channel, voucherChannel] = [await market.channelOf(owner, 1), await market.channelOf(owner, 2)];
  const userAccount = await market.userOf(owner);
  // Things of the operator, who sells to the owner.
  const shop = await market.openPlan(5_000n);
  const [bought] = await dvpn.findSubscriptionPda({ owner, plan: shop }, AT);
  const [given] = await dvpn.findSubscriptionPda({ owner: operator.address, plan }, AT);

  const voucherSigner = (await chain.newKey()).address;
  const voucher = { __kind: 'Voucher', voucherSigner } as const;
  const stream = (expectedRatePerHour: bigint): dvpn.PositionTermsArgs => ({ __kind: 'Stream', expectedRatePerHour });
  const noPlan = { dataCapGb: null, durationSeconds: null, maxConnections: null, price: null };
  const planTerms = { dataCapGb: 1, durationSeconds: 60, maxConnections: 1, planId: idOf(1), price: 0n };
  const channelParts = { escrow: 1_000n, grant, node, owner, rentPayer: signer, signer };
  const leaseParts = { ...as, escrow: 1_000n, node, owner, provider };
  const subscribe = async (of: Address, to: Address): Promise<Instruction> =>
    buyer.openSubscription(
      new Checked({ grant, owner: to, plan: await client.plans.fetch(of), rentPayer: signer, signer }),
    );
  const openNode = { ...as, ...NODE, nodeId: idOf(1), owner };
  const openProvider = { ...as, bond: SETTINGS.minProviderBond, owner, providerId: idOf(1), uri: textOf('a') };
  const noNode = { country: null, prices: null, protocols: null, uri: null };

  /** Somebody pays for a second plan, which then goes away again. */
  const takeRevenue = async (): Promise<Instruction> => {
    const paid = await market.openPlan(5_000n, 2, user);
    const parts = { grant: undefined, owner: operator.address, rentPayer: operator.signer, signer: operator.signer };
    await market.send(
      await buyer.openSubscription(new Checked({ ...parts, plan: await client.plans.fetch(paid) })),
      operator,
    );
    const own = { plan: paid, provider, signer: user.signer };
    await market.send([await seller.delistPlan(own), await seller.closePlan({ ...own, rentRecipient: owner })], user);
    return seller.withdrawProviderRevenue({ ...as, amount: 4_750n, owner, provider });
  };

  return [
    ['PERM_OPEN_NODE', () => seller.openNode(openNode)],
    ['PERM_UPDATE_NODE', () => seller.updateNode({ ...as, ...noNode, node })],
    ['PERM_LIST_NODE', () => seller.listNode({ ...as, node })],
    ['PERM_OPEN_PROVIDER', () => seller.openProvider(openProvider)],
    ['PERM_UPDATE_PROVIDER', () => seller.updateProvider({ ...as, provider, uri: null })],
    ['PERM_LIST_PROVIDER', () => seller.listProvider({ ...as, provider })],
    ['PERM_OPEN_PLAN', () => seller.openPlan({ ...as, ...planTerms, provider })],
    ['PERM_UPDATE_PLAN', () => seller.updatePlan({ ...as, ...noPlan, plan, provider })],
    ['PERM_LIST_PLAN', () => seller.listPlan({ ...as, plan, provider })],
    ['PERM_WITHDRAW_PROVIDER_REVENUE', takeRevenue],
    ['PERM_OPEN_FREE_SUBSCRIPTION', () => subscribe(plan, operator.address)],
    [
      'PERM_CLOSE_FREE_SUBSCRIPTION',
      () => buyer.closeSubscription({ ...early, provider, rentRecipient, subscription: given }),
    ],
    ['PERM_OPEN_SUBSCRIPTION', () => subscribe(shop, owner)],
    ['PERM_CLOSE_SUBSCRIPTION', () => buyer.closeSubscription({ ...early, rentRecipient, subscription: bought })],
    ['PERM_OPEN_LEASE', () => seller.openLease({ ...leaseParts, leaseId: idOf(1), terms: stream(2n * RATE_PER_HOUR) })],
    ['PERM_FUND_LEASES', () => seller.fundLeases({ ...as, amounts: [1n], owner, provider, subjects: [lease] })],
    ['PERM_OPEN_LEASE', () => seller.openLease({ ...leaseParts, leaseId: idOf(2), terms: voucher })],
    ['PERM_START_CLOSE_LEASE', () => seller.startCloseLease({ ...as, lease: voucherLease, provider })],
    [
      'PERM_OPEN_CHANNEL',
      () => buyer.openChannel(new Checked({ ...channelParts, channelId: idOf(1), terms: stream(RATE_PER_HOUR) })),
    ],
    ['PERM_FUND_CHANNELS', () => buyer.fundChannels({ ...as, amounts: [1n], owner, subjects: [channel] })],
    [
      'PERM_OPEN_CHANNEL',
      () => buyer.openChannel(new Checked({ ...channelParts, channelId: idOf(2), terms: voucher })),
    ],
    ['PERM_START_CLOSE_CHANNEL', () => buyer.startCloseChannel({ ...as, channel: voucherChannel })],
    ['PERM_CLOSE_CHANNEL', () => buyer.closeChannel({ ...as, channel, node, rentRecipient, user: userAccount }), 100],
    ['PERM_WITHDRAW_USER_BALANCE', () => buyer.withdrawBalance({ ...as, owner, rentRecipient })],
    ['PERM_CLOSE_LEASE', () => seller.closeLease({ ...as, lease, node, provider, rentRecipient })],
    ['PERM_WITHDRAW_PROVIDER_BALANCE', () => seller.withdrawProviderBalance({ ...as, owner, provider })],
    ['PERM_WITHDRAW_NODE_REVENUE', () => seller.withdrawNodeRevenue({ ...as, amount: 1n, node, owner })],
    ['PERM_DELIST_NODE', () => seller.delistNode({ ...as, node })],
    ['PERM_CLOSE_NODE', () => seller.closeNode({ ...as, node, nodeUnbonding, owner, rentRecipient })],
    [
      'PERM_WITHDRAW_NODE_BOND',
      () => seller.withdrawNodeBond({ ...as, nodeUnbonding, owner, rentRecipient }),
      SETTINGS.unbondingSeconds,
    ],
    ['PERM_DELIST_PLAN', () => seller.delistPlan({ ...as, plan, provider })],
    ['PERM_CLOSE_PLAN', () => seller.closePlan({ ...as, plan, provider, rentRecipient })],
    ['PERM_DELIST_PROVIDER', () => seller.delistProvider({ ...as, provider })],
  ];
}

describeChain('T3/dvpn/grants', () => {
  it('opens, changes and closes', async () => {
    const market = await Market.start();
    const { chain, operator, user } = market;
    const friend = await chain.newWallet();
    const { user: sdk } = chain.sdk;
    const shared = { allowance: 5n, grantee: friend.address, granter: user.signer, target: operator.address };
    const expiresAt = chain.now + 100n;
    const input = { ...shared, expiresAt, permissions: dvpn.PERM_LIST_NODE };
    const names = { grantee: friend.address, granter: user.address, target: operator.address };
    const [grant] = await dvpn.findGrantPda(names, AT);
    const open = await sdk.openGrant(input);
    expect((await market.send(open, user)).events).toMatchObject([
      { data: { ...names, allowance: 5n, expiresAt, grant, permissions: dvpn.PERM_LIST_NODE }, name: 'GrantOpened' },
    ]);

    const none = { allowance: null, expiresAt: null, permissions: null };
    const update = await sdk.updateGrant({ ...none, allowance: 6n, grant, signer: user.signer });
    expect((await market.send(update, user)).events).toMatchObject([
      { data: { ...names, allowance: 6n, expiresAt, permissions: dvpn.PERM_LIST_NODE }, name: 'GrantUpdated' },
    ]);
    const own = await sdk.updateGrant({ ...none, allowance: 7n, grant, signer: friend.signer });
    await market.refused(own, friend, dvpn.DVPN_ERROR__UNAUTHORIZED);

    // A stranger may clean up from the second in which the grant ends, and the rent goes to who paid it.
    const close = (by: Wallet): Promise<Instruction> =>
      sdk.closeGrant({ grant, rentRecipient: user.address, signer: by.signer });
    chain.wait(99);
    await market.refused(await close(operator), operator, dvpn.DVPN_ERROR__UNAUTHORIZED);
    chain.wait(1);
    expect((await market.send(await close(operator), operator)).events).toMatchObject([
      { data: { ...names, closer: operator.address, grant }, name: 'GrantClosed' },
    ]);
    for (const by of [user, friend]) {
      await market.send(await sdk.openGrant({ ...input, expiresAt: 0n }), user);
      await market.send(await close(by), by);
    }
  });

  it('refuses a grant for oneself or nobody, without rights, with unknown rights, or in the past', async () => {
    const market = await Market.start();
    const { chain, operator, user } = market;
    const input = { allowance: 0n, expiresAt: 0n, granter: user.signer, permissions: 1n, target: operator.address };
    const nobody = '11111111111111111111111111111111' as Address;
    const bad = [
      { grantee: user.address },
      { grantee: nobody },
      { permissions: 0n },
      { permissions: dvpn.PERM_ALL + 1n },
      { expiresAt: chain.now },
    ];
    for (const part of bad) {
      const open = await chain.sdk.user.openGrant({ ...input, grantee: operator.address, ...part });
      await market.refused(open, user, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE);
    }
  });

  it('needs exactly its own right for each of the 33 things that can be delegated', async () => {
    const market = await Market.start();
    const { chain, user } = market;
    const friend = await chain.newWallet();
    const grant = await market.grant(user, friend.address);
    await market.approve(user, 1_000_000n);
    const allow = async (permissions: bigint): Promise<void> => {
      const update = { allowance: null, expiresAt: null, grant, permissions, signer: user.signer };
      await market.send(await chain.sdk.user.updateGrant(update), user);
    };
    const seen = new Set<string>();
    const run = async ([name, make, waitBefore = 0]: Step): Promise<void> => {
      const permission = dvpn[name] as bigint;
      chain.wait(waitBefore);
      const instruction = await make();
      await allow(dvpn.PERM_ALL & ~permission);
      await market.refused(instruction, friend, dvpn.DVPN_ERROR__PERMISSION_NOT_GRANTED);
      await allow(permission);
      const used = { data: { grant, grantee: friend.address, granter: user.address, permission }, name: 'GrantUsed' };
      const { events } = await market.send(instruction, friend);
      expect(events[0], name).toMatchObject(used);
      seen.add(name);
    };
    for (const step of await steps(market, friend, grant)) await run(step);

    // The provider goes last: it has a lease that has to be closed first.
    const { operator: seller } = chain.sdk;
    const { address: owner } = user;
    const provider = await market.providerOf(owner);
    const [providerUnbonding] = await dvpn.findProviderUnbondingPda({ owner, providerId: idOf(1) }, AT);
    const lease = await market.leaseOf(provider, 2);
    const rentRecipient = friend.address;
    await market.send(await seller.closeLease({ lease, provider, rentRecipient, signer: friend.signer }), friend);
    const as = { grant, owner, providerUnbonding, rentRecipient, signer: friend.signer };
    await run(['PERM_CLOSE_PROVIDER', () => seller.closeProvider({ ...as, provider })]);
    await run(['PERM_WITHDRAW_PROVIDER_BOND', () => seller.withdrawProviderBond(as), SETTINGS.unbondingSeconds]);
    const all = Object.keys(dvpn).filter((name) => name.startsWith('PERM_') && name !== 'PERM_ALL');
    expect(all).toHaveLength(33);
    expect(all.filter((name) => !seen.has(name))).toEqual([]);
  });
});
