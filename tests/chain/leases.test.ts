import type { Address, Instruction, KeyPairSigner } from '@solana/kit';
import { beforeEach, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked } from '../../src/sdk/check.js';
import { leaseMessage, sign } from '../../src/voucher/voucher.js';
import { describeChain, SETTINGS, type Wallet } from '../support/chain.js';
import { AT, idOf, Market, RATE_PER_HOUR, sameInEveryWay, TOO_FEW_TOKENS } from '../support/market.js';

const LEASE_RATE = 2n * RATE_PER_HOUR;
const STREAM = { __kind: 'Stream', expectedRatePerHour: LEASE_RATE } as const;
const PRICE = 10_000n;

/** A provider that is the `user` of the market, and rents from its operator. */
interface Tenant {
  readonly market: Market;
  readonly node: Address;
  readonly provider: Address;
  readonly tenant: Wallet;
}

async function newTenant(market: Market): Promise<Tenant> {
  const tenant = market.user;
  return { market, node: await market.openNode(), provider: await market.openProvider(tenant), tenant };
}

async function redeemVoucher(
  { market, node }: Tenant,
  { by, cumulative, lease }: { by: KeyPairSigner; cumulative: bigint; lease: Address },
): Promise<Instruction> {
  const { openedAt } = (await market.chain.client.leases.fetch(lease)).value;
  const voucher = await sign(by, leaseMessage(lease, openedAt, cumulative));
  const { signer } = market.operator;
  return market.chain.sdk.operator.redeemLeaseVouchers({ node, signer, subjects: [lease], vouchers: [voucher] });
}

/** Two leases: by voucher, paid from the revenue of the provider first, then by time, paid from its balance first. */
async function lifeCycle(market: Market): Promise<readonly unknown[]> {
  const states: unknown[] = [];
  const at = await newTenant(market);
  const { node, provider, tenant } = at;
  const { chain, operator } = market;
  const { operator: sdk, user: users } = chain.sdk;
  const { address: owner, signer } = tenant;
  const leases = [await market.leaseOf(provider, 1), await market.leaseOf(provider, 2)] as const;
  const capture = (): void => {
    states.push(chain.capture([node, provider, ...leases, tenant.token, chain.vault]));
  };

  // A subscription gives the provider a revenue of 9,500.
  const plan = await market.openPlan(PRICE, 1, tenant);
  const customer = operator.signer;
  const known = await chain.client.plans.fetch(plan);
  const checked = { grant: undefined, owner: operator.address, plan: known, rentPayer: customer, signer: customer };
  await market.send(await users.openSubscription(new Checked(checked)), operator);

  const key = await chain.newKey();
  const terms = { __kind: 'Voucher', voucherSigner: key.address } as const;
  const shared = { node, owner, provider, signer };
  const open = await sdk.openLease({ ...shared, escrow: 10_000n, leaseId: idOf(1), terms });
  const [lease, second] = leases;
  expect((await market.send(open, tenant)).events).toMatchObject([
    {
      data: { fromBalance: 0n, fromRevenue: 9_500n, lease, mode: 0, providerRevenue: 0n, voucherSigner: key.address },
      name: 'LeaseOpened',
    },
  ]);
  const fund = await sdk.fundLeases({ amounts: [1_000n], owner, provider, signer, subjects: [lease] });
  expect((await market.send(fund, tenant)).events).toMatchObject([
    { data: { amount: 1_000n, escrow: 11_000n, fromBalance: 0n, fromRevenue: 0n, lease }, name: 'LeaseFunded' },
  ]);
  const paid = await market.send(await redeemVoucher(at, { by: key, cumulative: 4_000n, lease }), operator);
  expect(paid.events).toMatchObject([
    { data: { fee: 200n, grossAmount: 4_000n, lease, nodeRevenue: 3_800n }, name: 'LeaseVoucherRedeemed' },
  ]);
  capture();

  const started = await market.send(await sdk.startCloseLease({ lease, provider, signer }), tenant);
  expect(started.events).toMatchObject([{ data: { closeStartedAt: chain.now, lease }, name: 'LeaseCloseStarted' }]);
  const close = await sdk.closeLease({ lease, provider, rentRecipient: owner, signer });
  chain.wait(SETTINGS.leaseCloseGraceSeconds - 1);
  await market.refused(close, tenant, dvpn.DVPN_ERROR__GRACE_NOT_ELAPSED);
  chain.wait(1);
  expect((await market.send(close, tenant)).events).toMatchObject([
    { data: { forfeited: 0n, providerBalance: 7_000n, redeemed: 4_000n, returned: 7_000n }, name: 'LeaseClosed' },
  ]);
  capture();

  const openSecond = await sdk.openLease({ ...shared, escrow: 8_000n, leaseId: idOf(2), terms: STREAM });
  expect((await market.send(openSecond, tenant)).events).toMatchObject([
    {
      data: { fromBalance: 7_000n, fromRevenue: 0n, providerBalance: 0n, ratePerHour: LEASE_RATE },
      name: 'LeaseOpened',
    },
  ]);
  chain.wait(100);
  const redeem = await sdk.redeemLeaseStreams({ node, signer: operator.signer, subjects: [second] });
  expect((await market.send(redeem, operator)).events).toMatchObject([
    { data: { fee: 10n, grossAmount: 200n, lease: second, redeemedTotal: 200n }, name: 'LeaseStreamRedeemed' },
  ]);
  chain.wait(50);
  const closing = { lease: second, provider, rentRecipient: owner, signer };
  await market.refused(await sdk.closeLease(closing), tenant, { code: 2020 });
  expect((await market.send(await sdk.closeLease({ ...closing, node }), tenant)).events).toMatchObject([
    { data: { grossAmount: 100n, redeemedTotal: 300n }, name: 'LeaseStreamRedeemed' },
    { data: { forfeited: 0n, providerBalance: 7_700n, returned: 7_700n }, name: 'LeaseClosed' },
  ]);
  capture();

  const before = chain.balanceOf(tenant.token);
  const withdrawn = await market.send(await sdk.withdrawProviderBalance({ owner, provider, signer }), tenant);
  expect(withdrawn.events).toMatchObject([
    { data: { amount: 7_700n, destination: tenant.token, provider }, name: 'ProviderBalanceWithdrawn' },
  ]);
  expect(chain.balanceOf(tenant.token) - before).toBe(7_700n);
  await market.refused(
    await sdk.withdrawProviderBalance({ owner, provider, signer }),
    tenant,
    dvpn.DVPN_ERROR__BALANCE_ZERO,
  );
  capture();
  return states;
}

describeChain('T3/dvpn/lease-life-cycle', () => {
  it('pays by voucher and by time from revenue, balance and wallet; the same state in every way', async () => {
    await sameInEveryWay(lifeCycle, 4);
  });
});

describeChain('T3/dvpn/lease-errors', () => {
  let at: Tenant;
  let lease: Address;
  let market: Market;

  beforeEach(async () => {
    market = await Market.start();
    at = await newTenant(market);
    lease = await market.leaseOf(at.provider, 1);
  });

  const opening = (id = 1, input: object = {}): Promise<Instruction> => {
    const { node, provider, tenant } = at;
    const shared = { node, owner: tenant.address, provider, signer: tenant.signer };
    return market.chain.sdk.operator.openLease({
      ...shared,
      escrow: 1_000n,
      leaseId: idOf(id),
      terms: STREAM,
      ...input,
    });
  };

  it('open: paused, nothing listed, another price, a bad key, nobody to give the rent to', async () => {
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const { node, provider } = at;
    await market.pause(dvpn.PAUSE_LEASE_OPENS);
    await market.refused(await opening(), user, dvpn.DVPN_ERROR__OPERATION_PAUSED);
    await market.pause(dvpn.PAUSE_MASK & ~dvpn.PAUSE_LEASE_OPENS);

    const cheap = { terms: { __kind: 'Stream', expectedRatePerHour: LEASE_RATE - 1n } };
    await market.refused(await opening(1, cheap), user, dvpn.DVPN_ERROR__NODE_PRICE_CHANGED);
    const weak = { terms: { __kind: 'Voucher', voucherSigner: node } };
    await market.refused(await opening(1, weak), user, dvpn.DVPN_ERROR__INVALID_VOUCHER_SIGNER);
    await market.refused(await opening(1, { leaseRentRecipient: node }), user, dvpn.DVPN_ERROR__INVALID_RENT_RECIPIENT);
    await market.refused(await opening(1, { escrow: 1_000_000_000n }), user, TOO_FEW_TOKENS);
    await market.refused(await opening(1, { signer: operator.signer }), operator, dvpn.DVPN_ERROR__UNAUTHORIZED);

    await market.send(await sdk.delistProvider({ provider, signer: user.signer }), user);
    await market.refused(await opening(), user, dvpn.DVPN_ERROR__PROVIDER_NOT_LISTED);
    await market.send(await sdk.listProvider({ provider, signer: user.signer }), user);
    await market.send(await sdk.delistNode({ node, signer: operator.signer }), operator);
    await market.refused(await opening(), user, dvpn.DVPN_ERROR__NODE_NOT_LISTED);
    await market.send(await sdk.listNode({ node, signer: operator.signer }), operator);
    chain.wait(SETTINGS.nodeListingTtlSeconds);
    await market.refused(await opening(), user, dvpn.DVPN_ERROR__NODE_NOT_LIVE);
  });

  it('fund, redeem and close: the right kind, order, signature and amount', async () => {
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const { node, provider } = at;
    const { address: owner, signer } = user;
    const key = await chain.newKey();
    const terms = { __kind: 'Voucher', voucherSigner: key.address };
    await market.send([await opening(1, { terms }), await opening(2)], user);
    const stream = await market.leaseOf(provider, 2);
    chain.wait(10);

    const fund = { amounts: [1n], owner, provider, subjects: [lease] };
    await market.refused(
      await sdk.fundLeases({ ...fund, signer: operator.signer }),
      operator,
      dvpn.DVPN_ERROR__UNAUTHORIZED,
    );
    const short = await sdk.fundLeases({ ...fund, amounts: [], signer });
    await market.refused(short, user, dvpn.DVPN_ERROR__BATCH_LENGTH_MISMATCH);

    const redeem = (by: KeyPairSigner, cumulative: bigint, of = lease): Promise<Instruction> =>
      redeemVoucher(at, { by, cumulative, lease: of });
    await market.refused(await redeem(key, 1n, stream), operator, dvpn.DVPN_ERROR__MODE_NOT_VOUCHER);
    await market.refused(await redeem(signer, 1n), operator, dvpn.DVPN_ERROR__INVALID_VOUCHER_SIGNATURE);
    await market.refused(await redeem(key, 1_001n), operator, dvpn.DVPN_ERROR__VOUCHER_EXCEEDS_ESCROW);
    await market.refused(await redeem(key, 0n), operator, dvpn.DVPN_ERROR__REDEEMABLE_ZERO);
    const wrong = await sdk.redeemLeaseStreams({ node, signer: operator.signer, subjects: [lease] });
    await market.refused(wrong, operator, dvpn.DVPN_ERROR__MODE_NOT_STREAM);

    const closing = { lease, provider, rentRecipient: owner, signer };
    await market.refused(await sdk.closeLease(closing), user, dvpn.DVPN_ERROR__LEASE_NOT_CLOSING);
    const startStream = await sdk.startCloseLease({ lease: stream, provider, signer });
    await market.refused(startStream, user, dvpn.DVPN_ERROR__MODE_NOT_VOUCHER);
    const start = await sdk.startCloseLease({ lease, provider, signer });
    await market.send(start, user);
    await market.refused(start, user, dvpn.DVPN_ERROR__LEASE_NOT_OPEN);
    await market.refused(await sdk.fundLeases({ ...fund, signer }), user, dvpn.DVPN_ERROR__LEASE_NOT_OPEN);
    // The money that a node is owed does not end with the start of a close.
    await market.send(await redeem(key, 1_000n), operator);
  });

  it('pays nothing to a node that was closed and opened again', async () => {
    const { chain, operator, user } = market;
    const { operator: sdk } = chain.sdk;
    const { node, provider } = at;
    await market.send(await opening(), user);
    chain.wait(100);
    await market.closeNode(node);
    chain.wait(SETTINGS.unbondingSeconds);
    await market.withdrawNodeBond();
    expect(await market.openNode()).toBe(node);

    const redeem = await sdk.redeemLeaseStreams({ node, signer: operator.signer, subjects: [lease] });
    await market.refused(redeem, operator, dvpn.DVPN_ERROR__NODE_REOPENED);
    const closing = { lease, node, provider, rentRecipient: user.address, signer: user.signer };
    expect((await market.send(await sdk.closeLease(closing), user)).events).toMatchObject([
      { data: { forfeited: 1_000n, redeemed: 0n, returned: 1_000n }, name: 'LeaseClosed' },
    ]);
  });

  it('a provider with an open lease cannot be closed', async () => {
    const { user } = market;
    await market.send(await opening(), user);
    const [providerUnbonding] = await dvpn.findProviderUnbondingPda({ owner: user.address, providerId: idOf(1) }, AT);
    const input = { owner: user.address, provider: at.provider, providerUnbonding, rentRecipient: user.address };
    const close = await market.chain.sdk.operator.closeProvider({ ...input, signer: user.signer });
    await market.refused(close, user, dvpn.DVPN_ERROR__OPEN_LEASES_REMAIN);
  });
});
