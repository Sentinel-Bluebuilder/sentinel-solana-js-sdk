import type { Address, Instruction, KeyPairSigner } from '@solana/kit';
import { beforeAll, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { sortedUniqueSubjects } from '../../src/program/batch.js';
import { remainingAccounts } from '../../src/program/client.js';
import { streamAccrued } from '../../src/program/program.js';
import { Checked } from '../../src/sdk/check.js';
import type { ChannelPlan } from '../../src/sdk/check.js';
import { channelMessage, sign } from '../../src/voucher/voucher.js';
import { describeChain, SETTINGS, type Chain, type Wallet } from '../support/chain.js';
import {
  AT,
  idOf,
  Market,
  RATE_PER_HOUR,
  sameInEveryWay,
  TOO_FEW_TOKENS,
  type GrantOptions,
} from '../support/market.js';

const at = AT;

let chain: Chain;
let market: Market;
let operator: Wallet;
let user: Wallet;

async function begin(): Promise<void> {
  use(await Market.start());
}

function use(on: Market): void {
  market = on;
  ({ chain, operator, user } = market);
}

describeChain('T3/dvpn/voucher-channel-life-cycle', () => {
  it('opens, funds, pays by voucher, closes, and gives back what is left', async () => {
    await voucherLifeCycle(await Market.start());
  });

  it('leaves the same state in both message versions, also when Go asks to write to an account left out', async () => {
    await sameInEveryWay(voucherLifeCycle, 6);
  });
});

/** Gives the state after each step. */
async function voucherLifeCycle(on: Market): Promise<readonly unknown[]> {
  use(on);
  const states: unknown[] = [];
  const node = await market.openNode();
  const { openedAt: nodeOpenedAt } = (await chain.client.nodes.fetch(node)).value;
  const voucherKey = await chain.newKey();
  const [channel] = await dvpn.findChannelPda({ channelId: idOf(2), owner: user.address }, at);
  const [userAccount] = await dvpn.findUserPda({ owner: user.address }, at);
  const capture = (): void => {
    states.push(chain.capture([node, channel, userAccount, user.token, chain.vault]));
  };
  const asUser = { payer: user.signer };
  const query = { node, nodeOpenedAt, owner: user.address, voucherSigner: voucherKey.address };
  expect(await chain.client.findOpenChannels(query)).toEqual([]);

  // Open.
  const shared = { mint: chain.mint, owner: user.address, ownerToken: user.token, vault: chain.vault };
  const open = await dvpn.getOpenChannelInstructionAsync(
    {
      ...shared,
      channelId: idOf(2),
      channelRentRecipient: user.address,
      escrow: 10_000n,
      node,
      rentPayer: user.signer,
      signer: user.signer,
      terms: { __kind: 'Voucher', voucherSigner: voucherKey.address },
      userRentRecipient: user.address,
    },
    at,
  );
  const opened = await chain.send([open], asUser);
  expect(opened.events).toMatchObject([
    { data: { owner: user.address, user: userAccount }, name: 'UserCreated' },
    {
      data: { allowance: dvpn.ALLOWANCE_UNLIMITED, channel, escrow: 10_000n, fromBalance: 0n, node, userBalance: 0n },
      name: 'ChannelOpened',
    },
  ]);
  expect(await chain.client.findOpenChannels(query)).toMatchObject([{ address: channel, value: { redeemed: 0n } }]);
  expect(chain.balanceOf(user.token)).toBe(1_000_000_000n - 10_000n);

  capture();

  // Fund.
  const fund = await dvpn.getFundChannelsInstructionAsync({ ...shared, amounts: [5_000n], signer: user.signer }, at);
  const funded = await chain.send([withAccounts(fund, channel)], asUser);
  expect(funded.events).toMatchObject([{ data: { amount: 5_000n, channel, escrow: 15_000n }, name: 'ChannelFunded' }]);

  capture();

  // Pay.
  const { openedAt } = (await chain.client.channels.fetch(channel)).value;
  const redeem = async (cumulative: bigint): Promise<Instruction> => {
    const voucher = await sign(voucherKey, channelMessage(channel, openedAt, cumulative));
    const input = { node, signer: operator.signer, vouchers: [voucher] };
    return withAccounts(await dvpn.getRedeemChannelVouchersInstructionAsync(input, at), channel);
  };
  const asOperator = { payer: operator.signer };
  const paid = await chain.send([await redeem(8_000n)], asOperator);
  expect(paid.events).toMatchObject([
    {
      data: { fee: 400n, grossAmount: 8_000n, nodeRevenue: 7_600n, redeemedTotal: 8_000n },
      name: 'ChannelVoucherRedeemed',
    },
  ]);
  // The same voucher pays nothing again, and one above the escrow pays nothing at all.
  await market.refused(await redeem(8_000n), operator, dvpn.DVPN_ERROR__REDEEMABLE_ZERO);
  await market.refused(await redeem(15_001n), operator, dvpn.DVPN_ERROR__VOUCHER_EXCEEDS_ESCROW);
  expect(await chain.client.findOpenChannels({ ...query, minRoom: 7_000n })).toHaveLength(1);
  expect(await chain.client.findOpenChannels({ ...query, minRoom: 7_001n })).toHaveLength(0);

  capture();

  // Close.
  const start = await dvpn.getStartCloseChannelInstructionAsync({ channel, signer: user.signer }, at);
  const started = await chain.send([start], asUser);
  expect(started.events).toMatchObject([{ data: { channel, closeStartedAt: chain.now }, name: 'ChannelCloseStarted' }]);
  expect(await chain.client.findOpenChannels(query)).toEqual([]);

  capture();

  const closing = { channel, rentRecipient: user.address, signer: user.signer, user: userAccount };
  const close = await dvpn.getCloseChannelInstructionAsync(closing, at);
  chain.wait(SETTINGS.channelCloseGraceSeconds - 1);
  await market.refused(close, user, dvpn.DVPN_ERROR__GRACE_NOT_ELAPSED);
  // A node that was offline still gets what it is owed before the end.
  const last = await chain.send([await redeem(9_000n)], asOperator);
  expect(last.events).toMatchObject([{ data: { grossAmount: 1_000n, redeemedTotal: 9_000n } }]);
  chain.wait(1);
  const closed = await chain.send([close], asUser);
  expect(closed.events).toMatchObject([
    { data: { channel, escrow: 15_000n, forfeited: 0n, redeemed: 9_000n, returned: 6_000n }, name: 'ChannelClosed' },
  ]);
  expect(await chain.client.channels.fetchMaybeBatch([channel])).toEqual([null]);
  expect((await chain.client.users.fetch(userAccount)).value).toMatchObject({ balance: 6_000n, openChannels: 0 });

  capture();

  // Take the money out.
  const withdraw = await dvpn.getWithdrawUserBalanceInstructionAsync(
    { ...shared, rentRecipient: user.address, signer: user.signer },
    at,
  );
  const withdrawn = await chain.send([withdraw], asUser);
  expect(withdrawn.events).toMatchObject([
    { data: { amount: 6_000n, closed: true, destination: user.token }, name: 'UserBalanceWithdrawn' },
  ]);
  expect(await chain.client.users.fetchMaybeBatch([userAccount])).toEqual([null]);
  expect(chain.balanceOf(user.token)).toBe(1_000_000_000n - 9_000n);
  expect(chain.balanceOf(chain.vault)).toBe(SETTINGS.minNodeBond + 9_000n);
  capture();
  return states;
}

/** The instruction with the accounts of its batch. */
function withAccounts(instruction: Instruction, ...subjects: readonly Address[]): Instruction {
  return { ...instruction, accounts: [...(instruction.accounts ?? []), ...remainingAccounts(subjects)] };
}

const ESCROW = 1_000n;

interface Opening extends Partial<Omit<ChannelPlan, 'channelId' | 'rentPayer' | 'signer'>> {
  readonly by?: Wallet;
}

/** Opens a channel without the check, so that its address is known and the program can refuse it. */
async function opening(node: Address, id: number, { by = user, ...plan }: Opening = {}): Promise<Instruction> {
  return chain.sdk.user.openChannel(
    new Checked({
      channelId: idOf(id),
      escrow: ESCROW,
      grant: undefined,
      node,
      owner: by.address,
      rentPayer: by.signer,
      signer: by.signer,
      terms: { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR },
      ...plan,
    }),
  );
}

async function streamLifeCycle(on: Market): Promise<readonly unknown[]> {
  use(on);
  const states: unknown[] = [];
  const node = await market.openNode();
  const channel = await market.channelOf(user.address, 1);
  const userAccount = await market.userOf(user.address);
  const { signer } = user;
  const { operator: nodes, user: users } = chain.sdk;
  const capture = (): void => {
    states.push(chain.capture([node, channel, userAccount, user.token, chain.vault]));
  };

  await market.send(await opening(node, 1), user);
  capture();

  // Redeem what the time since then costs, and what our own calculation says.
  const redeem = await nodes.redeemChannelStreams({ node, signer: operator.signer, subjects: [channel] });
  await market.refused(redeem, operator, dvpn.DVPN_ERROR__REDEEMABLE_ZERO);
  chain.wait(100);
  const { value } = await chain.client.channels.fetch(channel);
  const { escrow, ratePerHour, streamBase, streamStartedAt: startedAt } = value;
  expect(streamAccrued({ escrow, ratePerHour, startedAt, streamBase }, chain.now)).toBe(100n);
  const paid = await market.send(redeem, operator);
  expect(paid.events).toMatchObject([
    {
      data: { channel, fee: 5n, grossAmount: 100n, nodeRevenue: 95n, redeemedTotal: 100n },
      name: 'ChannelStreamRedeemed',
    },
  ]);
  capture();

  // More money while there is still some does not start the stream again.
  const fund = await users.fundChannels({ amounts: [500n], owner: user.address, signer, subjects: [channel] });
  const more = await market.send(fund, user);
  expect(more.events).toMatchObject([{ data: { escrow: 1_500n, streamBase: 0n }, name: 'ChannelFunded' }]);

  // All is used up: the time without money costs nothing.
  chain.wait(5_000);
  const again = await market.send(fund, user);
  expect(again.events).toMatchObject([
    { data: { escrow: 2_000n, streamBase: 1_500n, streamStartedAt: chain.now }, name: 'ChannelFunded' },
  ]);
  capture();

  // Closing pays the node first. It has to be named.
  chain.wait(200);
  const closing = { channel, rentRecipient: user.address, signer, user: userAccount };
  await market.refused(await users.closeChannel(closing), user, { code: 2020 });
  const closed = await market.send(await users.closeChannel({ ...closing, node }), user);
  expect(closed.events).toMatchObject([
    { data: { grossAmount: 1_600n, redeemedTotal: 1_700n }, name: 'ChannelStreamRedeemed' },
    { data: { escrow: 2_000n, forfeited: 0n, mode: 1, redeemed: 1_700n, returned: 300n }, name: 'ChannelClosed' },
  ]);
  capture();
  return states;
}

async function delegatedLifeCycle(on: Market): Promise<readonly unknown[]> {
  use(on);
  const states: unknown[] = [];
  const node = await market.openNode();
  const friend = await chain.newWallet();
  const grant = await market.grant(user, friend.address, { allowance: 1_500n });
  await market.approve(user, 1_500n);
  const channel = await market.channelOf(user.address, 1);
  const userAccount = await market.userOf(user.address);
  const { user: users } = chain.sdk;
  const as = { grant, signer: friend.signer };
  const used = (permission: bigint): object => ({
    data: { grant, grantee: friend.address, granter: user.address, permission },
    name: 'GrantUsed',
  });
  const capture = (): void => {
    states.push(chain.capture([node, channel, userAccount, grant, user.token, friend.token, chain.vault]));
  };

  const terms = { __kind: 'Voucher', voucherSigner: (await chain.newKey()).address } as const;
  const opened = await market.send(await opening(node, 1, { by: friend, grant, owner: user.address, terms }), friend);
  expect(opened.events).toMatchObject([
    used(dvpn.PERM_OPEN_CHANNEL),
    { name: 'UserCreated' },
    { data: { allowance: 500n, opener: friend.address, owner: user.address }, name: 'ChannelOpened' },
  ]);
  capture();

  const fund = async (amount: bigint): Promise<Instruction> =>
    users.fundChannels({ ...as, amounts: [amount], owner: user.address, subjects: [channel] });
  await market.refused(await fund(501n), friend, dvpn.DVPN_ERROR__AMOUNT_EXCEEDS_ALLOWANCE);
  const funded = await market.send(await fund(500n), friend);
  expect(funded.events).toMatchObject([
    used(dvpn.PERM_FUND_CHANNELS),
    { data: { allowance: 0n, escrow: 1_500n, funder: friend.address }, name: 'ChannelFunded' },
  ]);
  capture();

  const started = await market.send(await users.startCloseChannel({ ...as, channel }), friend);
  expect(started.events).toMatchObject([used(dvpn.PERM_START_CLOSE_CHANNEL), { name: 'ChannelCloseStarted' }]);
  chain.wait(SETTINGS.channelCloseGraceSeconds);
  // Whoever paid the rent gets it back; the money goes to the owner.
  const closing = { channel, rentRecipient: friend.address, signer: friend.signer, user: userAccount };
  await market.send(await users.closeChannel(closing), friend);
  const withdraw = { ...as, owner: user.address, rentRecipient: friend.address };
  const withdrawn = await market.send(await users.withdrawBalance(withdraw), friend);
  expect(withdrawn.events).toMatchObject([
    used(dvpn.PERM_WITHDRAW_USER_BALANCE),
    { data: { amount: 1_500n, closed: true, destination: user.token }, name: 'UserBalanceWithdrawn' },
  ]);
  expect(chain.balanceOf(friend.token)).toBe(1_000_000_000n);
  capture();
  return states;
}

describeChain('T3/dvpn/stream-channel-life-cycle', () => {
  it('pays by time, starts again after it ran dry, and leaves the same state in every way', async () => {
    await sameInEveryWay(streamLifeCycle, 4);
  });

  it('pays nothing to a node that was closed, or closed and opened again', async () => {
    await begin();
    const node = await market.openNode();
    const { operator: nodes, user: users } = chain.sdk;
    const channels = [await market.channelOf(user.address, 1), await market.channelOf(user.address, 2)] as const;
    await market.send([await opening(node, 1), await opening(node, 2)], user);
    const userAccount = await market.userOf(user.address);
    const { address: owner, signer } = operator;
    const close = async (channel: Address): Promise<Instruction> =>
      users.closeChannel({ channel, node, rentRecipient: user.address, signer: user.signer, user: userAccount });
    // What the node loses goes back to the user.
    const lost = { data: { forfeited: 100n, redeemed: 0n, returned: ESCROW }, name: 'ChannelClosed' };

    chain.wait(100);
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(1), owner }, AT);
    const closeNode = await nodes.closeNode({ node, nodeUnbonding, owner, rentRecipient: owner, signer });
    await market.send(closeNode, operator);
    expect((await market.send(await close(channels[0]), user)).events).toMatchObject([lost]);

    chain.wait(SETTINGS.unbondingSeconds);
    await market.send(await nodes.withdrawNodeBond({ nodeUnbonding, owner, rentRecipient: owner, signer }), operator);
    expect(await market.openNode()).toBe(node);
    const redeem = await nodes.redeemChannelStreams({ node, signer, subjects: [channels[1]] });
    await market.refused(redeem, operator, dvpn.DVPN_ERROR__NODE_REOPENED);
    const { events } = await market.send(await close(channels[1]), user);
    expect(events).toMatchObject([{ data: { forfeited: ESCROW, returned: ESCROW }, name: 'ChannelClosed' }]);
    expect((await chain.client.nodes.fetch(node)).value.revenue).toBe(0n);
  });
});

describeChain('T3/dvpn/delegated-channel-life-cycle', () => {
  it('lets a grantee do every step, and leaves the same state in every way', async () => {
    await sameInEveryWay(delegatedLifeCycle, 3);
  });
});

describeChain('T3/dvpn/channel-errors', () => {
  let friend: Wallet;
  let node: Address;
  let stream: Address;
  let voucher: Address;
  let voucherKey: KeyPairSigner;

  // Everything here is refused, so one chain serves all.
  beforeAll(async () => {
    await begin();
    friend = await chain.newWallet();
    node = await market.openNode();
    voucherKey = await chain.newKey();
    const terms = { __kind: 'Voucher', voucherSigner: voucherKey.address } as const;
    await market.send([await opening(node, 1), await opening(node, 2, { terms })], user);
    stream = await market.channelOf(user.address, 1);
    voucher = await market.channelOf(user.address, 2);
    chain.wait(10);
  });

  it('open: what the check cannot give', async () => {
    const terms = { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR - 1n } as const;
    await market.refused(await opening(node, 3, { terms }), user, dvpn.DVPN_ERROR__NODE_PRICE_CHANGED);
    await market.refused(await opening(node, 1), user, { code: 0, program: 'system' });
    await market.refused(await opening(node, 3, { escrow: 1_000_000_000n }), user, TOO_FEW_TOKENS);
    const input = {
      channelId: idOf(3),
      escrow: 1n,
      mint: chain.mint,
      node,
      owner: user.address,
      ownerToken: user.token,
      rentPayer: user.signer,
      signer: user.signer,
      terms: { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR },
      vault: chain.vault,
    } as const;
    const nobody = '11111111111111111111111111111111' as Address;
    const open = (channelRentRecipient: Address, userRentRecipient: Address): Promise<Instruction> =>
      dvpn.getOpenChannelInstructionAsync({ ...input, channelRentRecipient, userRentRecipient }, AT);
    const { address } = user;
    await market.refused(await open(nobody, address), user, dvpn.DVPN_ERROR__MISSING_RENT_RECIPIENT);
    await market.refused(await open(address, friend.address), user, dvpn.DVPN_ERROR__INVALID_RENT_RECIPIENT);
  });

  it('fund: only the owner, sorted, one amount each, and only while open', async () => {
    const [first, second] = sortedUniqueSubjects([stream, voucher]);
    const fund = async (
      subjects: readonly (Address | undefined)[],
      amounts: bigint[],
      by = user,
    ): Promise<Instruction> => {
      const input = { amounts, mint: chain.mint, owner: user.address, ownerToken: user.token, signer: by.signer };
      const instruction = await dvpn.getFundChannelsInstructionAsync({ ...input, vault: chain.vault }, AT);
      return withAccounts(instruction, ...subjects.filter((subject) => subject !== undefined));
    };
    await market.refused(await fund([first], [1n], friend), friend, dvpn.DVPN_ERROR__UNAUTHORIZED);
    await market.refused(await fund([second, first], [1n, 1n]), user, dvpn.DVPN_ERROR__BATCH_NOT_SORTED);
    await market.refused(await fund([first, first], [1n, 1n]), user, dvpn.DVPN_ERROR__BATCH_NOT_SORTED);
    await market.refused(await fund([first, second], [1n]), user, dvpn.DVPN_ERROR__BATCH_LENGTH_MISMATCH);
    await market.refused(await fund([], []), user, dvpn.DVPN_ERROR__BATCH_LENGTH_MISMATCH);
    await market.refused(await fund([first, second], [2n ** 64n - 1n, 1n]), user, dvpn.DVPN_ERROR__ARITHMETIC_OVERFLOW);
  });

  it('redeem: the right kind, signature and amount', async () => {
    const { openedAt } = (await chain.client.channels.fetch(voucher)).value;
    const { operator: nodes } = chain.sdk;
    const { signer } = operator;
    const redeem = async (
      subject: Address,
      by: KeyPairSigner,
      amount: bigint,
      time = openedAt,
    ): Promise<Instruction> => {
      const signed = await sign(by, channelMessage(subject, time, amount));
      return nodes.redeemChannelVouchers({ node, signer, subjects: [subject], vouchers: [signed] });
    };
    const bad = dvpn.DVPN_ERROR__INVALID_VOUCHER_SIGNATURE;
    await market.refused(await redeem(stream, voucherKey, 1n), operator, dvpn.DVPN_ERROR__MODE_NOT_VOUCHER);
    await market.refused(await redeem(voucher, user.signer, 1n), operator, bad);
    await market.refused(await redeem(voucher, voucherKey, 1n, openedAt + 1n), operator, bad);
    await market.refused(
      await redeem(voucher, voucherKey, ESCROW + 1n),
      operator,
      dvpn.DVPN_ERROR__VOUCHER_EXCEEDS_ESCROW,
    );
    await market.refused(await redeem(voucher, voucherKey, 0n), operator, dvpn.DVPN_ERROR__REDEEMABLE_ZERO);
    const wrong = await nodes.redeemChannelStreams({ node, signer, subjects: [voucher] });
    await market.refused(wrong, operator, dvpn.DVPN_ERROR__MODE_NOT_STREAM);
  });

  it('close: only the owner, in the right order; withdraw: only when there is something', async () => {
    const { user: users } = chain.sdk;
    const { address: owner, signer } = user;
    const userAccount = await market.userOf(owner);
    const start = (channel: Address, by: Wallet): Promise<Instruction> =>
      users.startCloseChannel({ channel, signer: by.signer });
    const close = (channel: Address, by: Wallet): Promise<Instruction> =>
      users.closeChannel({ channel, node, rentRecipient: owner, signer: by.signer, user: userAccount });
    await market.refused(await start(stream, user), user, dvpn.DVPN_ERROR__MODE_NOT_VOUCHER);
    await market.refused(await start(voucher, friend), friend, dvpn.DVPN_ERROR__UNAUTHORIZED);
    await market.refused(await close(voucher, user), user, dvpn.DVPN_ERROR__CHANNEL_NOT_CLOSING);
    await market.refused(await close(stream, friend), friend, dvpn.DVPN_ERROR__UNAUTHORIZED);
    const withdraw = await users.withdrawBalance({ owner, rentRecipient: owner, signer });
    await market.refused(withdraw, user, dvpn.DVPN_ERROR__BALANCE_ZERO);
    const other = await users.withdrawBalance({ owner, rentRecipient: owner, signer: friend.signer });
    await market.refused(other, friend, dvpn.DVPN_ERROR__UNAUTHORIZED);
  });

  it('a grant: the right, the time and the target, for every step', async () => {
    const limits: readonly (readonly [GrantOptions, number])[] = [
      [{ permissions: dvpn.PERM_OPEN_NODE, target: node }, dvpn.DVPN_ERROR__PERMISSION_NOT_GRANTED],
      [{ target: user.address }, dvpn.DVPN_ERROR__GRANT_TARGET_MISMATCH],
      [{ expiresAt: chain.now + 5n, target: stream }, dvpn.DVPN_ERROR__GRANT_EXPIRED],
    ];
    const grants: [Address, number][] = [];
    for (const [options, code] of limits) grants.push([await market.grant(user, friend.address, options), code]);
    chain.wait(5);
    const { user: users } = chain.sdk;
    const { address: owner } = user;
    const userAccount = await market.userOf(owner);
    for (const [grant, code] of grants) {
      const as = { grant, signer: friend.signer };
      const steps = [
        users.fundChannels({ ...as, amounts: [1n], owner, subjects: [stream] }),
        users.startCloseChannel({ ...as, channel: voucher }),
        users.closeChannel({ ...as, channel: stream, node, rentRecipient: owner, user: userAccount }),
      ];
      for (const step of steps) await market.refused(await step, friend, code);
    }
  });

  it('nothing more after the close began', async () => {
    const { user: users } = chain.sdk;
    const { address: owner, signer } = user;
    const start = await users.startCloseChannel({ channel: voucher, signer });
    await market.send(start, user);
    await market.refused(start, user, dvpn.DVPN_ERROR__CHANNEL_NOT_OPEN);
    const fund = await users.fundChannels({ amounts: [1n], owner, signer, subjects: [voucher] });
    await market.refused(fund, user, dvpn.DVPN_ERROR__CHANNEL_NOT_OPEN);
  });
});

describeChain('T3/find-channels', () => {
  it('T3/find-open-channel, T3/find-skips-closing, T3/find-skips-other-signer', async () => {
    await begin();
    const node = await market.openNode();
    const [key, other] = [await chain.newKey(), await chain.newKey()];
    const by = (voucherSigner: Address): Opening => ({ terms: { __kind: 'Voucher', voucherSigner } });
    const open = [
      opening(node, 1, by(key.address)),
      opening(node, 2, by(key.address)),
      opening(node, 3, by(other.address)),
    ];
    await market.send(await Promise.all(open), user);
    // A stream pays nobody by voucher.
    await market.send(await opening(node, 4), user);
    const nodeOpenedAt = (await chain.client.nodes.fetch(node)).value.openedAt;
    const find = async (voucherSigner: Address | undefined): Promise<readonly Address[]> => {
      const same = { node, nodeOpenedAt, now: chain.now, owner: user.address };
      const found = await chain.client.findOpenChannels({ ...same, voucherSigner });
      return found.map(({ address }) => address).sort();
    };
    const [first, second, third] = [
      await market.channelOf(user.address, 1),
      await market.channelOf(user.address, 2),
      await market.channelOf(user.address, 3),
    ];
    expect(await find(key.address)).toEqual([first, second].sort());
    expect(await find(other.address)).toEqual([third]);
    expect(await find(undefined)).toEqual([await market.channelOf(user.address, 4)]);

    await market.send(await chain.sdk.user.startCloseChannel({ channel: first, signer: user.signer }), user);
    expect(await find(key.address)).toEqual([second]);
  });
});
