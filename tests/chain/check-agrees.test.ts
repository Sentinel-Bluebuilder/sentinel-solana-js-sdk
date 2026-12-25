// The checks before a payment repeat rules of the program. Here both are asked about the same payment: the check first,
// then the program with the same instruction and no check.
import { getAddressDecoder, getBase16Encoder, type Address } from '@solana/kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked } from '../../src/sdk/check.js';
import type { ChannelPlan, ChannelQuery, CheckReason, SubscriptionQuery } from '../../src/sdk/check.js';
import { describeChain, SETTINGS, type Landed, type Wallet } from '../support/chain.js';
import { AT, idOf, Market, NOT_THE_OWNER, RATE_PER_HOUR, TOO_FEW_TOKENS } from '../support/market.js';
import { closeTokenAccount, sendSol } from '../support/token.js';

const ACCOUNT_IN_USE = { code: 0, program: 'system' };
const PRICE = 10_000n;
// Every way to write a key of small order, without the sign: anybody could sign for them. The last two name the same
// points as others here, with a number that is too large.
const WEAK_KEYS = [
  '0100000000000000000000000000000000000000000000000000000000000000',
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  '0000000000000000000000000000000000000000000000000000000000000000',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  'edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  'eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
];
const withSign = (key: string): string => key.slice(0, -2) + (Number.parseInt(key.slice(-2), 16) | 0x80).toString(16);

let friend: Wallet;
let market: Market;
let node: Address;
let voucherSigner: Address;

beforeEach(async () => {
  market = await Market.start();
  friend = await market.chain.newWallet();
  voucherSigner = (await market.chain.newKey()).address;
  vi.useFakeTimers({ toFake: ['Date'] });
  wait(0);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Lets the same time pass on the chain and on this computer. */
function wait(seconds: number): void {
  market.chain.wait(seconds);
  vi.setSystemTime(Number(market.chain.now) * 1000);
}

/** What the wallet wants to pay; `for` is the owner when somebody else signs. */
interface Order {
  readonly by?: Wallet;
  readonly for?: Address;
  readonly grant?: Address;
}

function channelQuery(escrow: bigint, { by = market.user, for: owner = by.address }: Order): ChannelQuery {
  return { escrow, node, owner, signer: by.signer, terms: { kind: 'voucher', voucherSigner } };
}

/** The check lets it through, and it lands. */
async function channelLands(escrow: bigint, order: Order = {}): Promise<Landed> {
  const { by = market.user } = order;
  const { user } = market.chain.sdk;
  const checked = await user.checkChannel({ ...channelQuery(escrow, order), allowAnother: true });
  return market.send(await user.openChannel(checked), by);
}

/** The check stops it, and the program refuses it too. */
async function channelStops(
  reason: CheckReason,
  why: number | object,
  escrow: bigint,
  order: Order = {},
): Promise<void> {
  const { by = market.user, grant } = order;
  const { user } = market.chain.sdk;
  const { owner = by.address, ...query } = channelQuery(escrow, order);
  const plan: ChannelPlan = {
    channelId: idOf(77),
    escrow,
    grant,
    node,
    owner,
    rentPayer: by.signer,
    signer: by.signer,
    terms: { __kind: 'Voucher', voucherSigner },
  };
  // The program first: a refusal changes nothing, and it shows what is true when the check is wrong.
  await market.refused(await user.openChannel(new Checked(plan)), by, why);
  await expect(user.checkChannel({ ...query, owner })).rejects.toMatchObject({ name: 'CheckError', reason });
}

function subscriptionQuery(plan: Address, { by = market.user, for: owner = by.address }: Order): SubscriptionQuery {
  return { maxPrice: PRICE, owner, plan, signer: by.signer };
}

async function subscriptionLands(plan: Address, order: Order = {}): Promise<Landed> {
  const { user } = market.chain.sdk;
  const checked = await user.checkSubscription(subscriptionQuery(plan, order));
  return market.send(await user.openSubscription(checked), order.by ?? market.user);
}

async function subscriptionStops(
  reason: CheckReason,
  why: number | object,
  plan: Address,
  order: Order = {},
): Promise<void> {
  const { by = market.user, for: owner = by.address, grant } = order;
  const { client, sdk } = market.chain;
  const query = subscriptionQuery(plan, order);
  const parts = { grant, owner, plan: await client.plans.fetch(plan), rentPayer: by.signer, signer: by.signer };
  await market.refused(await sdk.user.openSubscription(new Checked(parts)), by, why);
  await expect(sdk.user.checkSubscription(query)).rejects.toMatchObject({ name: 'CheckError', reason });
}

describeChain('T3/check-agrees/channel', () => {
  beforeEach(async () => {
    node = await market.openNode();
  });

  it('paused', async () => {
    await market.pause(dvpn.PAUSE_CHANNEL_OPENS);
    await channelStops('paused', dvpn.DVPN_ERROR__OPERATION_PAUSED, 1_000n);
    await market.pause(dvpn.PAUSE_MASK & ~dvpn.PAUSE_CHANNEL_OPENS);
    await channelLands(1_000n);
  });

  it('nodeNotListed', async () => {
    const { signer } = market.operator;
    await market.send(await market.chain.sdk.operator.delistNode({ node, signer }), market.operator);
    await channelStops('nodeNotListed', dvpn.DVPN_ERROR__NODE_NOT_LISTED, 1_000n);
  });

  it('nodeNotLive: from the second in which the listing ends, not before', async () => {
    wait(SETTINGS.nodeListingTtlSeconds - 1);
    await channelLands(1_000n);
    wait(1);
    await channelStops('nodeNotLive', dvpn.DVPN_ERROR__NODE_NOT_LIVE, 1_000n);
  });

  it('balanceTooLow: one more than the wallet holds', async () => {
    await market.setTokens(market.user, 5_000n);
    await channelStops('balanceTooLow', TOO_FEW_TOKENS, 5_001n);
    await channelLands(5_000n);
    expect(market.chain.balanceOf(market.user.token)).toBe(0n);
  });

  it('balanceTooLow: one more than the credit and the wallet together', async () => {
    await market.giveCredit(market.user, 2_000n);
    await market.setTokens(market.user, 5_000n);
    await channelStops('balanceTooLow', TOO_FEW_TOKENS, 7_001n);
    const { events } = await channelLands(7_000n);
    expect(events).toMatchObject([{ data: { fromBalance: 2_000n, userBalance: 0n }, name: 'ChannelOpened' }]);
    expect(market.chain.balanceOf(market.user.token)).toBe(0n);
  });

  it('takes a credit that covers everything', async () => {
    await market.giveCredit(market.user, 2_000n);
    await market.setTokens(market.user, 0n);
    await channelStops('balanceTooLow', TOO_FEW_TOKENS, 2_001n);
    await channelLands(2_000n);
  });

  it('takes no credit without a token account: the program wants the account in every case', async () => {
    const { signer, token } = market.user;
    await market.giveCredit(market.user, 2_000n);
    await market.setTokens(market.user, 0n);
    await market.send(closeTokenAccount(token, signer), market.user);
    // Anchor: the account must be there.
    await channelStops('balanceTooLow', { code: 3012 }, 2_000n);
  });

  it.each(WEAK_KEYS.flatMap((key) => [[key], [withSign(key)]]))('voucherKeyWeak: %s', async (key) => {
    voucherSigner = getAddressDecoder().decode(getBase16Encoder().encode(key));
    await channelStops('voucherKeyWeak', dvpn.DVPN_ERROR__INVALID_VOUCHER_SIGNER, 1_000n);
  });

  it('voucherKeyWeak: an address that is no key', async () => {
    voucherSigner = node;
    await channelStops('voucherKeyWeak', dvpn.DVPN_ERROR__INVALID_VOUCHER_SIGNER, 1_000n);
  });
  it('delegationTooLow: one more than the program may take', async () => {
    const order = { by: friend, for: market.user.address, grant: await market.grant(market.user, friend.address) };
    await channelStops('delegationTooLow', NOT_THE_OWNER, 1_000n, order);
    await market.approve(market.user, 9_000n, friend.address);
    await channelStops('delegationTooLow', NOT_THE_OWNER, 1_000n, order);
    await market.approve(market.user, 4_000n);
    await channelStops('delegationTooLow', TOO_FEW_TOKENS, 4_001n, order);
    await channelLands(4_000n, order);
  });

  it('delegationTooLow: the credit needs no delegation, the rest does', async () => {
    await market.giveCredit(market.user, 2_000n);
    const order = { by: friend, for: market.user.address, grant: await market.grant(market.user, friend.address) };
    await channelStops('delegationTooLow', NOT_THE_OWNER, 2_001n, order);
    await channelLands(500n, order);
    await market.approve(market.user, 4_000n);
    await channelStops('delegationTooLow', TOO_FEW_TOKENS, 5_501n, order);
    await channelLands(5_500n, order);
  });

  it('allowanceTooLow: one more than the grant allows, also when it comes from the credit', async () => {
    await market.giveCredit(market.user, 9_000n);
    const grant = await market.grant(market.user, friend.address, { allowance: 3_000n });
    const order = { by: friend, for: market.user.address, grant };
    await channelStops('allowanceTooLow', dvpn.DVPN_ERROR__AMOUNT_EXCEEDS_ALLOWANCE, 3_001n, order);
    const { events } = await channelLands(3_000n, order);
    expect(events.at(-1)).toMatchObject({ data: { allowance: 0n }, name: 'ChannelOpened' });
    await channelStops('allowanceTooLow', dvpn.DVPN_ERROR__AMOUNT_EXCEEDS_ALLOWANCE, 1n, order);
  });

  it('grantMissing: none, without the right, for something else', async () => {
    await market.approve(market.user, 9_000n);
    const order = { by: friend, for: market.user.address };
    await channelStops('grantMissing', dvpn.DVPN_ERROR__UNAUTHORIZED, 1_000n, order);

    const permissions = dvpn.PERM_ALL & ~dvpn.PERM_OPEN_CHANNEL;
    const weak = await market.grant(market.user, friend.address, { permissions });
    await channelStops('grantMissing', dvpn.DVPN_ERROR__PERMISSION_NOT_GRANTED, 1_000n, { ...order, grant: weak });

    const other = await market.grant(market.user, friend.address, { target: friend.address });
    await channelStops('grantMissing', dvpn.DVPN_ERROR__GRANT_TARGET_MISMATCH, 1_000n, { ...order, grant: other });

    // The grant for this node is found beside the other two.
    const permission = dvpn.PERM_OPEN_CHANNEL;
    await market.grant(market.user, friend.address, { permissions: permission, target: node });
    await channelLands(1_000n, order);
  });

  it('grantMissing: from the second in which the grant ends, not before', async () => {
    await market.approve(market.user, 9_000n);
    const expiresAt = market.chain.now + 100n;
    const order = {
      by: friend,
      for: market.user.address,
      grant: await market.grant(market.user, friend.address, { expiresAt }),
    };
    wait(99);
    await channelLands(1_000n, order);
    wait(1);
    await channelStops('grantMissing', dvpn.DVPN_ERROR__GRANT_EXPIRED, 1_000n, order);
  });

  it('takes an address of the user account that only holds SOL for free: anybody can send some there', async () => {
    const [address] = await dvpn.findUserPda({ owner: market.user.address }, AT);
    const held = market.chain.balanceOf(market.user.token);
    await market.send(sendSol(friend.signer, address, market.chain.rentOf(0n)), friend);
    const { events } = await channelLands(1_000n);
    expect(events.at(-1)).toMatchObject({ name: 'ChannelOpened' });
    expect(market.chain.balanceOf(market.user.token)).toBe(held - 1_000n);
    // Now the program holds an account there, and the check reads it.
    await channelLands(1_000n);
  });

  it('lets a stream through at the price of the node', async () => {
    const { user } = market.chain.sdk;
    const { signer } = market.user;
    const terms = { kind: 'stream', maxRatePerHour: RATE_PER_HOUR } as const;
    const checked = await user.checkChannel({ escrow: 1_000n, node, signer, terms });
    const { events } = await market.send(await user.openChannel(checked), market.user);
    expect(events.at(-1)).toMatchObject({ data: { ratePerHour: RATE_PER_HOUR }, name: 'ChannelOpened' });
  });
});

describeChain('T3/check-agrees/subscription', () => {
  it('paused', async () => {
    const plan = await market.openPlan(PRICE);
    await market.pause(dvpn.PAUSE_SUBSCRIPTION_OPENS);
    await subscriptionStops('paused', dvpn.DVPN_ERROR__OPERATION_PAUSED, plan);
    await market.pause(dvpn.PAUSE_MASK & ~dvpn.PAUSE_SUBSCRIPTION_OPENS);
    await subscriptionLands(plan);
  });

  it('planNotListed', async () => {
    const plan = await market.openPlan(PRICE);
    const { address, signer } = market.operator;
    const provider = await market.providerOf(address);
    await market.send(await market.chain.sdk.operator.delistPlan({ plan, provider, signer }), market.operator);
    await subscriptionStops('planNotListed', dvpn.DVPN_ERROR__PLAN_NOT_LISTED, plan);
  });

  it('providerNotListed', async () => {
    const plan = await market.openPlan(PRICE);
    const { address, signer } = market.operator;
    const provider = await market.providerOf(address);
    await market.send(await market.chain.sdk.operator.delistProvider({ provider, signer }), market.operator);
    await subscriptionStops('providerNotListed', dvpn.DVPN_ERROR__PROVIDER_NOT_LISTED, plan);
  });

  it('subscriptionExists: also after it ran out', async () => {
    const plan = await market.openPlan(PRICE);
    await subscriptionLands(plan);
    await subscriptionStops('subscriptionExists', ACCOUNT_IN_USE, plan);
    wait(3_600);
    await subscriptionStops('subscriptionExists', ACCOUNT_IN_USE, plan);
  });

  it('takes an address that only holds SOL for free: anybody can send some there', async () => {
    const plan = await market.openPlan(PRICE);
    const [address] = await dvpn.findSubscriptionPda({ owner: market.user.address, plan }, AT);
    await market.send(sendSol(friend.signer, address, market.chain.rentOf(0n)), friend);
    await subscriptionLands(plan);
    await subscriptionStops('subscriptionExists', ACCOUNT_IN_USE, plan);
  });

  it('subscriptionRunning: closing waits for the second in which it ends, and evenIfRunning does not', async () => {
    const { client, sdk } = market.chain;
    const plan = await market.openPlan(PRICE);
    const [subscription] = await dvpn.findSubscriptionPda({ owner: market.user.address, plan }, AT);
    const { address: rentRecipient, signer } = market.user;
    const input = { rentRecipient, signer, subscription };
    const held = market.chain.balanceOf(market.user.token);

    await subscriptionLands(plan);
    wait(3_599);
    await expect(sdk.user.closeSubscription(input)).rejects.toMatchObject({ reason: 'subscriptionRunning' });
    // The program lets the owner do it, and the price is gone.
    await market.send(await sdk.user.closeSubscription({ ...input, evenIfRunning: true }), market.user);
    expect(market.chain.balanceOf(market.user.token)).toBe(held - PRICE);
    await expect(sdk.user.closeSubscription(input)).rejects.toThrow('account not found');

    await subscriptionLands(plan);
    expect((await client.subscriptions.fetch(subscription)).value.expiresAt).toBe(market.chain.now + 3_600n);
    wait(3_600);
    const { events } = await market.send(await sdk.user.closeSubscription(input), market.user);
    expect(events).toMatchObject([{ data: { early: false }, name: 'SubscriptionClosed' }]);
    await subscriptionLands(plan);
  });

  it('balanceTooLow: one less than the price; a credit does not count', async () => {
    const plan = await market.openPlan(PRICE);
    await market.giveCredit(market.user, PRICE);
    await market.setTokens(market.user, PRICE - 1n);
    await subscriptionStops('balanceTooLow', TOO_FEW_TOKENS, plan);
    const exact = await market.chain.newWallet(PRICE);
    await subscriptionLands(plan, { by: exact });
    expect(market.chain.balanceOf(exact.token)).toBe(0n);
  });

  it('delegationTooLow: one less than the price', async () => {
    const plan = await market.openPlan(PRICE);
    const order = { by: friend, for: market.user.address, grant: await market.grant(market.user, friend.address) };
    await subscriptionStops('delegationTooLow', NOT_THE_OWNER, plan, order);
    await market.approve(market.user, PRICE - 1n);
    await subscriptionStops('delegationTooLow', TOO_FEW_TOKENS, plan, order);
    await market.approve(market.user, PRICE);
    await subscriptionLands(plan, order);
  });

  it('allowanceTooLow: one less than the price', async () => {
    const plan = await market.openPlan(PRICE);
    await market.approve(market.user, 9n * PRICE);
    const low = await market.grant(market.user, friend.address, { allowance: PRICE - 1n });
    const order = { by: friend, for: market.user.address, grant: low };
    await subscriptionStops('allowanceTooLow', dvpn.DVPN_ERROR__AMOUNT_EXCEEDS_ALLOWANCE, plan, order);
    const { user } = market.chain.sdk;
    const update = { allowance: PRICE, expiresAt: null, grant: low, permissions: null, signer: market.user.signer };
    await market.send(await user.updateGrant(update), market.user);
    await subscriptionLands(plan, order);
  });

  it('grantMissing', async () => {
    const plan = await market.openPlan(PRICE);
    await market.approve(market.user, PRICE);
    const order = { by: friend, for: market.user.address };
    await subscriptionStops('grantMissing', dvpn.DVPN_ERROR__UNAUTHORIZED, plan, order);
    const permissions = dvpn.PERM_OPEN_FREE_SUBSCRIPTION;
    const weak = await market.grant(market.user, friend.address, { permissions });
    await subscriptionStops('grantMissing', dvpn.DVPN_ERROR__PERMISSION_NOT_GRANTED, plan, { ...order, grant: weak });
    await market.grant(market.user, friend.address, { target: plan });
    await subscriptionLands(plan, order);
  });

  it('opens a free plan for an owner without a token account', async () => {
    const plan = await market.openPlan(0n);
    const { address } = await market.chain.newKey();
    const { events } = await subscriptionLands(plan, { by: market.operator, for: address });
    expect(events.at(-1)).toMatchObject({ data: { fee: 0n, owner: address, price: 0n }, name: 'SubscriptionOpened' });
  });

  it('grantMissing: a free plan is only for the provider to give', async () => {
    const plan = await market.openPlan(0n);
    await subscriptionStops('grantMissing', dvpn.DVPN_ERROR__UNAUTHORIZED, plan);
  });

  it('opens a free plan for somebody with the right of the provider', async () => {
    const plan = await market.openPlan(0n);
    await market.grant(market.operator, friend.address, { permissions: dvpn.PERM_OPEN_FREE_SUBSCRIPTION });
    await subscriptionLands(plan, { by: friend, for: market.user.address });
  });
});
