// Devnet: one wallet sells and buys. A node and a provider open, a plan is sold, channels and leases are paid.
// Bonds and what is paid by voucher come back after a wait; the next run collects them.
import { randomBytes } from 'node:crypto';

import { AccountRole, generateKeyPairSigner, type Address } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { computeUnits, splitBatches, splitPairs, voucher, watch } from '../../src/index.js';
import { AT, KEY_FILE, Live, PROGRAM } from '../support/live.js';
import { closeTokenAccount } from '../support/token.js';

const ESCROW = 20_000n;
const PRICE = 10_000n;
const RATE_PER_HOUR = 3_600n;
/** Room for one stream and no more. */
const ONE_STREAM_BYTES = 300;
const TOP_UP = 5_000n;
const WATCH_MS = 60_000;

let live: Live;
let node: Address;
let provider: Address;
let treasury: Address;

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

describe.skipIf(KEY_FILE === undefined)('T5/dvpn/market', { timeout: 240_000 }, () => {
  beforeAll(async () => {
    live = await Live.start();
    ({ treasury } = await live.sdk.read.config());
    await live.sweep();
  }, 300_000);

  afterAll(() => live.sweep(), 300_000);

  it('tells the cost of a token account before, and the chain takes just that', async () => {
    const { client, owner, sdk, sender, signer } = live;
    const stranger = await generateKeyPairSigner();
    const account = await sdk.read.associatedTokenAddress(stranger.address);
    expect(await sender.rentPayer(owner)).toBe(owner);

    const create = await sdk.read.createTokenAccount(stranger.address, signer);
    const { changes, feeLamports, feePayer } = await sender.preview(signer, [create]);
    const rent = changes.find(({ address }) => address === account)?.lamports ?? 0n;
    expect(feePayer).toBe(owner);
    expect(rent).toBeGreaterThan(0n);
    expect(changes.find(({ address }) => address === owner)?.lamports).toBe(-rent - feeLamports);

    const { slot } = await live.sendWith({ label: 'create a token account' }, Promise.resolve(create));
    const { value } = await client.rpc.getBalance(account, { minContextSlot: slot }).send();
    expect(value).toBe(rent);
    // Once more does nothing: it may stand in front of any payment.
    await live.sendWith({ label: 'create the same token account' }, Promise.resolve(create));

    const close = closeTokenAccount(account, stranger);
    const [closed, , authority] = close.accounts ?? [];
    if (closed === undefined || authority === undefined) throw new Error('the instruction names no accounts');
    const accounts = [closed, { address: owner, role: AccountRole.WRITABLE }, authority];
    await live.sendWith({ label: 'close the token account' }, Promise.resolve({ ...close, accounts }));
  });

  it('T5/dvpn/open_node, T5/dvpn/list_node, T5/dvpn/update_node, T5/dvpn/open_provider, T5/dvpn/list_provider, T5/dvpn/update_provider: opens a node and a provider, and changes them', async () => {
    const { owner, sdk, signer } = live;
    const { minNodeBond, minProviderBond } = await sdk.read.config();
    const nodeId = randomBytes(32);
    const providerId = randomBytes(32);
    [node] = await dvpn.findNodePda({ nodeId, owner }, AT);
    [provider] = await dvpn.findProviderPda({ owner, providerId }, AT);

    const prices = { channelPricePerGb: 1_000n, channelPricePerHour: RATE_PER_HOUR, leasePricePerHour: RATE_PER_HOUR };
    const uri = text('https://test.example.invalid');
    const about = { bond: minNodeBond, country: text('DE'), nodeId, owner, prices, protocols: 1, uri };
    await live.send(
      'open_node, list_node',
      sdk.operator.openNode({ ...about, signer }),
      sdk.operator.listNode({ node, signer }),
    );
    const same = { country: null, prices: null, protocols: null, uri: null };
    const { slot } = await live.send(
      'update_node',
      sdk.operator.updateNode({ ...same, country: text('NL'), node, signer }),
    );
    const { value } = await sdk.read.nodes.fetch(node, { minContextSlot: slot });
    expect(value).toMatchObject({ ...prices, owner, status: dvpn.LISTING_STATUS_LISTED });
    expect([...value.country]).toEqual([...text('NL')]);

    const bond = minProviderBond;
    await live.send(
      'open_provider, list_provider',
      sdk.operator.openProvider({ bond, owner, providerId, signer, uri: text('https://a.example.invalid') }),
      sdk.operator.listProvider({ provider, signer }),
    );
    await live.send('update_provider', sdk.operator.updateProvider({ provider, signer, uri }));
  });

  it('T5/dvpn/open_plan, T5/dvpn/list_plan, T5/dvpn/update_plan, T5/dvpn/open_subscription, T5/dvpn/withdraw_provider_revenue, T5/dvpn/sweep_provider_fees: sells a plan, and takes what it earned', async () => {
    const { owner, sdk, signer } = live;
    const planId = randomBytes(32);
    const [plan] = await dvpn.findPlanPda({ planId, provider }, AT);
    const terms = { dataCapGb: 1, durationSeconds: 3_600, maxConnections: 1, planId, price: PRICE + 1n };
    await live.send(
      'open_plan, list_plan',
      sdk.operator.openPlan({ ...terms, provider, signer }),
      sdk.operator.listPlan({ plan, provider, signer }),
    );
    const same = { dataCapGb: null, durationSeconds: null, maxConnections: null };
    await live.send('update_plan', sdk.operator.updatePlan({ ...same, plan, price: PRICE, provider, signer }));

    await expect(sdk.user.checkSubscription({ maxPrice: PRICE - 1n, plan, signer })).rejects.toMatchObject({
      reason: 'priceTooHigh',
    });
    const checked = await sdk.user.checkSubscription({ maxPrice: PRICE, plan, signer });
    const { slot } = await live.send('open_subscription', sdk.user.openSubscription(checked));
    const { feesAccrued, revenue } = (await sdk.read.providers.fetch(provider, { minContextSlot: slot })).value;
    expect(feesAccrued + revenue).toBe(PRICE);

    const take = { amount: revenue / 2n, owner, provider, signer };
    await live.send('withdraw_provider_revenue', sdk.operator.withdrawProviderRevenue(take));
    await live.send('sweep_provider_fees', sdk.operator.sweepProviderFees({ signer, subjects: [provider], treasury }));
  });

  it('T5/dvpn/open_channel, T5/dvpn/fund_channels, T5/dvpn/redeem_channel_vouchers, T5/dvpn/start_close_channel, T5/dvpn/redeem_channel_streams: pays a node by voucher and by time', async () => {
    const { owner, sdk, signer } = live;
    const query = { escrow: ESCROW, node, signer };
    const byVoucher = await sdk.user.checkChannel({ ...query, terms: { kind: 'voucher', voucherSigner: owner } });
    const { slot } = await live.send('open_channel', sdk.user.openChannel(byVoucher));
    const [channel] = await dvpn.findChannelPda({ channelId: byVoucher.plan.channelId, owner }, AT);
    const { openedAt } = (await sdk.read.channels.fetch(channel, { minContextSlot: slot })).value;
    const one = { signer, subjects: [channel] };
    const seen = sees(channel, ESCROW + TOP_UP);
    // It is enough to add the batches up as the program needs them: no simulation, no margin.
    const batches = splitPairs('fund', new Map([[channel, TOP_UP]]));
    expect(batches).toEqual([{ subjects: [channel], values: [TOP_UP] }]);
    for (const { subjects, values: amounts } of batches) {
      await live.sendWith(
        { computeUnitLimit: computeUnits('fund', subjects.length), label: 'fund_channels' },
        sdk.user.fundChannels({ amounts, owner, signer, subjects }),
      );
    }
    expect(await seen).toBe(true);
    const paid = await voucher.sign(signer, voucher.channelMessage(channel, openedAt, ESCROW + TOP_UP));
    await live.send('redeem_channel_vouchers', sdk.operator.redeemChannelVouchers({ ...one, node, vouchers: [paid] }));
    await live.send('start_close_channel', sdk.user.startCloseChannel({ channel, signer }));

    const byTime = await sdk.user.checkChannel({ ...query, terms: { kind: 'stream', maxRatePerHour: RATE_PER_HOUR } });
    await live.send('open_channel', sdk.user.openChannel(byTime));
    const [stream] = await dvpn.findChannelPda({ channelId: byTime.plan.channelId, owner }, AT);
    const streams = splitBatches('redeemStreams', [stream, stream], ONE_STREAM_BYTES);
    expect(streams).toEqual([[stream]]);
    for (const subjects of streams) {
      await live.sendWith(
        { computeUnitLimit: computeUnits('redeemStreams', subjects.length), label: 'redeem_channel_streams' },
        sdk.operator.redeemChannelStreams({ node, signer, subjects }),
      );
    }
  });

  it('T5/dvpn/open_lease, T5/dvpn/fund_leases, T5/dvpn/redeem_lease_vouchers, T5/dvpn/redeem_lease_streams, T5/dvpn/close_lease, T5/dvpn/withdraw_provider_balance: leases a node by voucher and by time', async () => {
    const { owner, sdk, signer } = live;
    const ids = [randomBytes(32), randomBytes(32)] as const;
    const [lease] = await dvpn.findLeasePda({ leaseId: ids[0], provider }, AT);
    const [stream] = await dvpn.findLeasePda({ leaseId: ids[1], provider }, AT);
    const shared = { escrow: ESCROW, node, owner, provider, signer };
    const byVoucher = { __kind: 'Voucher', voucherSigner: owner } as const;
    const opened = await live.send(
      'open_lease',
      sdk.operator.openLease({ ...shared, leaseId: ids[0], terms: byVoucher }),
    );
    const { openedAt } = (await sdk.read.leases.fetch(lease, { minContextSlot: opened.slot })).value;
    const one = { signer, subjects: [lease] };
    await live.send('fund_leases', sdk.operator.fundLeases({ ...one, amounts: [TOP_UP], owner, provider }));
    const paid = await voucher.sign(signer, voucher.leaseMessage(lease, openedAt, ESCROW));
    await live.send('redeem_lease_vouchers', sdk.operator.redeemLeaseVouchers({ ...one, node, vouchers: [paid] }));

    const byTime = { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR } as const;
    await live.send('open_lease', sdk.operator.openLease({ ...shared, leaseId: ids[1], terms: byTime }));
    await live.send('redeem_lease_streams', sdk.operator.redeemLeaseStreams({ node, signer, subjects: [stream] }));
    await live.send(
      'close_lease',
      sdk.operator.closeLease({ lease: stream, node, provider, rentRecipient: owner, signer }),
    );
    await live.send('withdraw_provider_balance', sdk.operator.withdrawProviderBalance({ owner, provider, signer }));
  });

  it('T5/dvpn/withdraw_node_revenue, T5/dvpn/sweep_node_fees: takes what the node earned', async () => {
    const { owner, sdk, signer } = live;
    const { feesAccrued, revenue } = (await sdk.read.nodes.fetch(node)).value;
    expect(feesAccrued).toBeGreaterThan(0n);
    await live.send(
      'withdraw_node_revenue',
      sdk.operator.withdrawNodeRevenue({ amount: revenue, node, owner, signer }),
    );
    const { slot } = await live.send(
      'sweep_node_fees',
      sdk.operator.sweepNodeFees({ signer, subjects: [node], treasury }),
    );
    const { value } = await sdk.read.nodes.fetch(node, { minContextSlot: slot });
    expect(value).toMatchObject({ feesAccrued: 0n, revenue: 0n });
  });
});

/** Tells whether the server reports a channel with this escrow by itself, within a minute. */
async function sees(channel: Address, escrow: bigint): Promise<boolean> {
  const type = {
    decoder: dvpn.getChannelDecoder(),
    discriminator: dvpn.CHANNEL_DISCRIMINATOR,
    name: 'channel',
    size: dvpn.getChannelSize(),
  };
  const target = { address: channel, programId: PROGRAM, type };
  const signal = AbortSignal.timeout(WATCH_MS);
  for await (const { value } of watch(live.client.rpcSubscriptions, target, { signal })) {
    if (value.escrow === escrow) return true;
  }
  return false;
}
