import type { Address, Instruction } from '@solana/kit';
import { expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked } from '../../src/sdk/check.js';
import { describeChain, PROGRAM_ID, type Wallet } from '../support/chain.js';
import { AT, idOf, Market, sameInEveryWay } from '../support/market.js';

const PRICE = 10_000n;
const DURATION = 3_600;

async function opening(market: Market, plan: Address, by = market.user, owner = by.address): Promise<Instruction> {
  const { client, sdk } = market.chain;
  const parts = {
    grant: undefined,
    owner,
    plan: await client.plans.fetch(plan),
    rentPayer: by.signer,
    signer: by.signer,
  };
  return sdk.user.openSubscription(new Checked(parts));
}

async function subscriptionOf(owner: Address, plan: Address): Promise<Address> {
  return (await dvpn.findSubscriptionPda({ owner, plan }, AT))[0];
}

async function lifeCycle(market: Market): Promise<readonly unknown[]> {
  const states: unknown[] = [];
  const { chain, operator, user } = market;
  const { operator: nodes, user: users } = chain.sdk;
  const plan = await market.openPlan(PRICE);
  const provider = await market.providerOf(operator.address);
  const subscription = await subscriptionOf(user.address, plan);
  const { address: owner, signer } = operator;
  const capture = (): void => {
    const { authority, vault } = chain;
    states.push(chain.capture([plan, provider, subscription, user.token, operator.token, authority.token, vault]));
  };

  const opened = await market.send(await opening(market, plan), user);
  expect(opened.events).toMatchObject([
    {
      data: {
        expiresAt: chain.now + 3_600n,
        fee: 500n,
        plan,
        price: PRICE,
        providerFeesAccrued: 500n,
        providerRevenue: 9_500n,
      },
      name: 'SubscriptionOpened',
    },
  ]);
  capture();

  // The provider takes a part, and anybody brings the fees to the treasury.
  const take = (amount: bigint): Promise<Instruction> =>
    nodes.withdrawProviderRevenue({ amount, owner, provider, signer });
  await market.refused(await take(9_501n), operator, dvpn.DVPN_ERROR__INSUFFICIENT_REVENUE);
  await market.refused(await take(0n), operator, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE);
  expect((await market.send(await take(9_000n), operator)).events).toMatchObject([
    { data: { amount: 9_000n, destination: operator.token, providerRevenue: 500n }, name: 'ProviderRevenueWithdrawn' },
  ]);
  const treasury = chain.authority.token;
  const sweep = await nodes.sweepProviderFees({ signer: user.signer, subjects: [provider], treasury });
  expect((await market.send(sweep, user)).events).toMatchObject([
    { data: { amount: 500n, provider, treasury }, name: 'ProviderFeesSwept' },
  ]);
  await market.refused(sweep, user, dvpn.DVPN_ERROR__FEES_ZERO);
  capture();

  const closing = { evenIfRunning: true, rentRecipient: user.address, signer: user.signer, subscription };
  expect((await market.send(await users.closeSubscription(closing), user)).events).toMatchObject([
    {
      data: { closeReason: dvpn.SUBSCRIPTION_CLOSE_REASON_OWNER, closer: user.address, early: true, subscription },
      name: 'SubscriptionClosed',
    },
  ]);
  capture();
  return states;
}

describeChain('T3/dvpn/subscription-life-cycle', () => {
  it('pays the provider and the treasury; the same state in every way', async () => {
    await sameInEveryWay(lifeCycle, 3);
  });

  it('opens a free one, with every account of the payment left out; the same state in every way', async () => {
    await sameInEveryWay(async (market) => {
      const { chain, operator, user } = market;
      const plan = await market.openPlan(0n);
      const open = await opening(market, plan, operator, user.address);
      // The grant, the token account, the vault and the mint; the builder knows the token program itself.
      expect(open.accounts?.filter(({ address }) => address === PROGRAM_ID)).toHaveLength(4);
      await market.send(open, operator);
      const provider = await market.providerOf(operator.address);
      return [chain.capture([plan, provider, await subscriptionOf(user.address, plan), chain.vault])];
    }, 1);
  });
});

describeChain('T3/dvpn/subscription-close', () => {
  const closeBy = async (market: Market, plan: Address, by: Wallet, more: object = {}): Promise<Instruction> => {
    const subscription = await subscriptionOf(market.user.address, plan);
    const { rentRecipient } = (await market.chain.client.subscriptions.fetch(subscription)).value;
    const input = { evenIfRunning: true, rentRecipient, signer: by.signer, subscription, ...more };
    return market.chain.sdk.user.closeSubscription(input);
  };

  it('by anybody from the second in which it ends, not before', async () => {
    const market = await Market.start();
    const plan = await market.openPlan(PRICE);
    await market.send(await opening(market, plan), market.user);
    const close = await closeBy(market, plan, market.operator);
    market.chain.wait(DURATION - 1);
    await market.refused(close, market.operator, dvpn.DVPN_ERROR__SUBSCRIPTION_NOT_EXPIRED);
    market.chain.wait(1);
    expect((await market.send(close, market.operator)).events).toMatchObject([
      { data: { closeReason: dvpn.SUBSCRIPTION_CLOSE_REASON_EXPIRED, early: false }, name: 'SubscriptionClosed' },
    ]);
  });

  it('by somebody with a grant of the owner', async () => {
    const market = await Market.start();
    const friend = await market.chain.newWallet();
    const plan = await market.openPlan(PRICE);
    await market.send(await opening(market, plan), market.user);
    const grant = await market.grant(market.user, friend.address);
    expect((await market.send(await closeBy(market, plan, friend, { grant }), friend)).events).toMatchObject([
      { data: { permission: dvpn.PERM_CLOSE_SUBSCRIPTION }, name: 'GrantUsed' },
      { data: { closeReason: dvpn.SUBSCRIPTION_CLOSE_REASON_GRANTEE, early: true }, name: 'SubscriptionClosed' },
    ]);
  });

  it('by the provider only when it was free', async () => {
    const market = await Market.start();
    const { operator, user } = market;
    const provider = await market.providerOf(operator.address);
    const free = await market.openPlan(0n, 1);
    const priced = await market.openPlan(PRICE, 2);
    await market.send(await opening(market, free, operator, user.address), operator);
    await market.send(await opening(market, priced), user);
    const refused = await closeBy(market, priced, operator, { provider });
    await market.refused(refused, operator, dvpn.DVPN_ERROR__SUBSCRIPTION_PRICE_NOT_ZERO);
    expect((await market.send(await closeBy(market, free, operator, { provider }), operator)).events).toMatchObject([
      { data: { closeReason: dvpn.SUBSCRIPTION_CLOSE_REASON_PROVIDER, early: true }, name: 'SubscriptionClosed' },
    ]);
  });
});

describeChain('T3/dvpn/plans', () => {
  it('changes, leaves the list and closes; a price that changed after the check is refused', async () => {
    const market = await Market.start();
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const plan = await market.openPlan(PRICE);
    const { address: owner, signer } = operator;
    const provider = await market.providerOf(owner);
    const old = await opening(market, plan);
    const none = { dataCapGb: null, durationSeconds: null, maxConnections: null, price: null };

    const update = await sdk.updatePlan({ ...none, plan, price: PRICE + 1n, provider, signer });
    expect((await market.send(update, operator)).events).toMatchObject([
      {
        data: { dataCapGb: 100, durationSeconds: DURATION, maxConnections: 5, plan, price: PRICE + 1n },
        name: 'PlanUpdated',
      },
    ]);
    await market.refused(old, user, dvpn.DVPN_ERROR__PLAN_TERMS_CHANGED);
    const never = await sdk.updatePlan({ ...none, durationSeconds: 0, plan, provider, signer });
    await market.refused(never, operator, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE);
    const stranger = await sdk.updatePlan({ ...none, plan, provider, signer: user.signer });
    await market.refused(stranger, user, dvpn.DVPN_ERROR__UNAUTHORIZED);

    const close = await sdk.closePlan({ plan, provider, rentRecipient: owner, signer });
    await market.refused(close, operator, dvpn.DVPN_ERROR__PLAN_NOT_DELISTED);
    const [providerUnbonding] = await dvpn.findProviderUnbondingPda({ owner, providerId: idOf(1) }, AT);
    const closeProvider = await sdk.closeProvider({ owner, provider, providerUnbonding, rentRecipient: owner, signer });
    await market.refused(closeProvider, operator, dvpn.DVPN_ERROR__OPEN_PLANS_REMAIN);

    expect((await market.send(await sdk.delistPlan({ plan, provider, signer }), operator)).events).toMatchObject([
      { data: { plan }, name: 'PlanDelisted' },
    ]);
    expect((await market.send(close, operator)).events).toMatchObject([
      { data: { plan, provider }, name: 'PlanClosed' },
    ]);

    const input = { dataCapGb: 1, durationSeconds: 1, maxConnections: 1, planId: new Uint8Array(32), price: 0n };
    const open = await sdk.openPlan({ ...input, provider, signer });
    await market.pause(dvpn.PAUSE_PLAN_OPENS);
    await market.refused(open, operator, dvpn.DVPN_ERROR__OPERATION_PAUSED);
    await market.pause(dvpn.PAUSE_MASK & ~dvpn.PAUSE_PLAN_OPENS);
    const [reopened] = await dvpn.findPlanPda({ planId: input.planId, provider }, AT);
    expect(
      (await market.send([open, await sdk.listPlan({ plan: reopened, provider, signer })], operator)).events,
    ).toMatchObject([
      { data: { ...input, plan: reopened, provider }, name: 'PlanOpened' },
      { data: { plan: reopened }, name: 'PlanListed' },
    ]);
  });
});
