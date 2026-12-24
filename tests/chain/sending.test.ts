// What the SDK adds for a send: the token account of a receiver, the rent, and the cost before anything is signed.
import type { Address, Instruction, KeyPairSigner } from '@solana/kit';
import { beforeEach, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { newAdmin } from '../../src/sdk/admin.js';
import { newOperator } from '../../src/sdk/operator.js';
import { newUser } from '../../src/sdk/user.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { describeChain, type Chain } from '../support/chain.js';
import { AT, idOf, Market, NODE } from '../support/market.js';
import { transferTokens } from '../support/token.js';

const TOKEN_ACCOUNT_BYTES = 170n;

let chain: Chain;
let market: Market;

beforeEach(async () => {
  market = await Market.start();
  ({ chain } = market);
});

describeChain('T3/receiver-without-token-account', () => {
  const pay = async (to: Address): Promise<readonly Instruction[]> => {
    const { address: owner, signer, token: from } = market.user;
    expect(owner).not.toBe(to);
    const token = await chain.client.associatedTokenAddress(to);
    return [
      await chain.client.createTokenAccount(to, signer),
      transferTokens(chain.mint, { amount: 700n, from, owner: signer, to: token }),
    ];
  };

  it('is paid in the same transaction, and again by the same instructions', async () => {
    const { address: to } = await chain.newKey();
    const token = await chain.client.associatedTokenAddress(to);
    const { signer } = market.user;
    expect(chain.capture([token])).toEqual([null]);
    // Without the first instruction there is nowhere to pay to.
    const [, transfer] = await pay(to);
    if (transfer === undefined) throw new Error('two instructions');
    await expect(chain.newSender().send(signer, [transfer])).rejects.toThrow();

    await chain.newSender().send(signer, await pay(to));
    expect(chain.balanceOf(token)).toBe(700n);
    const rent = chain.lamportsOf(token);

    await chain.newSender().send(signer, await pay(to));
    expect(chain.balanceOf(token)).toBe(1_400n);
    expect(chain.lamportsOf(token)).toBe(rent);
  });
});

describeChain('T3/one-part-alone', () => {
  it('newAdmin, newOperator and newUser each make what the program takes', async () => {
    const { client } = chain;
    const { address: owner, signer } = market.operator;

    const { signer: authority } = chain.authority;
    const paused = await newAdmin(client).setPausedMask({ authority, pausedMask: 1 });
    expect((await market.send(paused, chain.authority)).events).toMatchObject([{ name: 'PausedMaskSet' }]);
    const running = await newAdmin(client).setPausedMask({ authority, pausedMask: 0 });
    await market.send(running, chain.authority);

    const [node] = await dvpn.findNodePda({ nodeId: idOf(9), owner }, AT);
    const opened = await newOperator(client).openNode({ ...NODE, nodeId: idOf(9), owner, signer });
    expect((await market.send(opened, market.operator)).events).toMatchObject([{ data: { node }, name: 'NodeOpened' }]);

    const { user } = market;
    const rights = { allowance: 0n, expiresAt: 0n, permissions: dvpn.PERM_LIST_NODE, target: node };
    const granted = await newUser(client).openGrant({ ...rights, grantee: owner, granter: user.signer });
    expect((await market.send(granted, user)).events).toMatchObject([
      { data: { grantee: owner, granter: user.address }, name: 'GrantOpened' },
    ]);
  });
});

describeChain('T3/rent-from-chain', () => {
  it('is what a new token account gets', async () => {
    const { address: to } = await chain.newKey();
    const { signer } = market.user;
    await chain.newSender().send(signer, [await chain.client.createTokenAccount(to, signer)]);
    const token = await chain.client.associatedTokenAddress(to);
    expect(await chain.client.rentOf(TOKEN_ACCOUNT_BYTES)).toBe(chain.lamportsOf(token));
  });

  it('is what the accounts of the program get', async () => {
    const node = await market.openNode();
    const channel = await openChannel();
    const user = await market.userOf(market.user.address);
    for (const [address, size] of [
      [node, dvpn.getNodeSize()],
      [channel, dvpn.getChannelSize()],
      [user, dvpn.getUserSize()],
    ] as const) {
      expect(await chain.client.rentOf(BigInt(size))).toBe(chain.lamportsOf(address));
    }
  });
});

describeChain('T3/cost-preview', () => {
  const ways = [0, 1].flatMap((version) => [
    { config: { priorityFeeMode: 'never' }, version } as const,
    // Not a whole price for each unit, so version 0 has to round.
    { config: { priorityFeeLamports: 12_345n, priorityFeeMode: 'fixed' }, version } as const,
  ]) as readonly { readonly config: { readonly priorityFeeMode: 'fixed' | 'never' }; readonly version: 0 | 1 }[];

  it.each(ways)('is what the transaction takes, in version $version with $config.priorityFeeMode', async (way) => {
    await market.openNode();
    const { signer } = market.user;
    const sender = chain.newSender(way.config);
    const { version } = way;
    const channel = await market.channelOf(signer.address, 5);
    const user = await market.userOf(signer.address);

    const open = [await chain.sdk.user.openChannel(market.stream(await nodeOf(), 5))];
    const opened = await expectExact(sender, { instructions: open, signer, version });
    expect(opened.feePayer).toBe(signer.address);
    const rent = (await chain.client.rentOf(BigInt(dvpn.getChannelSize()))) + chain.lamportsOf(user);
    expect(opened.changes).toEqual([
      { address: signer.address, lamports: -(rent + opened.feeLamports) },
      ...[channel, user]
        .map((address) => ({ address, lamports: chain.lamportsOf(address) }))
        .sort((a, b) => indexIn(opened, a.address) - indexIn(opened, b.address)),
    ]);

    // Closing gives the rent of the channel back.
    const input = { channel, node: await nodeOf(), rentRecipient: signer.address, signer, user };
    const close = [await chain.sdk.user.closeChannel(input)];
    const closed = await expectExact(sender, { instructions: close, signer, version });
    expect(closed.changes).toContainEqual({
      address: channel,
      lamports: -(await chain.client.rentOf(BigInt(dvpn.getChannelSize()))),
    });
  });

  it('tells apart who pays the fee and who pays the rent', async () => {
    const { signer } = market.user;
    const { signer: other } = market.operator;
    const { address: to } = await chain.newKey();
    const token = await chain.client.associatedTokenAddress(to);
    const instructions = [await chain.client.createTokenAccount(to, other)];
    const cost = await expectExact(chain.newSender({ priorityFeeMode: 'never' }), { instructions, signer, version: 1 });
    const rent = await chain.client.rentOf(TOKEN_ACCOUNT_BYTES);
    // Two signatures.
    expect(cost.feeLamports).toBe(10_000n);
    expect(cost.changes).toHaveLength(3);
    expect(cost.changes).toEqual(
      expect.arrayContaining([
        { address: signer.address, lamports: -10_000n },
        { address: other.address, lamports: -rent },
        { address: token, lamports: rent },
      ]),
    );
  });

  it('is the error of the send when the program refuses, and changes nothing', async () => {
    const node = await market.openNode();
    const { signer } = market.user;
    await market.pause(dvpn.PAUSE_CHANNEL_OPENS);
    const instructions = [await chain.sdk.user.openChannel(market.stream(node, 5))];
    const before = chain.capture([signer.address, node, market.user.token]);
    const asked: unknown = await chain
      .newSender()
      .preview(signer, instructions)
      .catch((error: unknown) => error);
    const sent: unknown = await chain
      .newSender()
      .send(signer, instructions)
      .catch((error: unknown) => error);
    expect(findCause(asked, ProgramError)).toMatchObject({ code: dvpn.DVPN_ERROR__OPERATION_PAUSED, program: 'dvpn' });
    expect((asked as Error).message).toBe((sent as Error).message);
    expect(chain.capture([signer.address, node, market.user.token])).toEqual(before);
  });
});

type Cost = Awaited<ReturnType<ReturnType<Chain['newSender']>['preview']>>;

interface Order {
  readonly instructions: readonly Instruction[];
  readonly signer: KeyPairSigner;
  readonly version: 0 | 1;
}

/** Asks for the cost, sends, and compares the balance of every account that the transaction names. */
async function expectExact(
  sender: ReturnType<Chain['newSender']>,
  { instructions, signer, version }: Order,
): Promise<Cost> {
  const named = instructions.flatMap(({ accounts = [], programAddress }) => [
    programAddress,
    ...accounts.map(({ address }) => address),
  ]);
  const accounts = [...new Set([signer.address, ...named])];
  const balances = (): readonly bigint[] =>
    chain.capture(accounts).map((account) => (account as { readonly lamports: bigint } | null)?.lamports ?? 0n);

  const before = balances();
  const cost = await sender.preview(signer, instructions, { version });
  expect(balances()).toEqual(before);
  await sender.send(signer, instructions, { version });
  const after = balances();

  const taken = accounts.map((address, i) => ({ address, lamports: (after[i] ?? 0n) - (before[i] ?? 0n) }));
  const byAddress = (a: { address: Address }, b: { address: Address }): number => (a.address < b.address ? -1 : 1);
  expect([...cost.changes].sort(byAddress)).toEqual(taken.filter(({ lamports }) => lamports !== 0n).sort(byAddress));
  return cost;
}

function indexIn({ changes }: Cost, address: Address): number {
  return changes.findIndex((change) => change.address === address);
}

async function nodeOf(): Promise<Address> {
  const [node] = await dvpn.findNodePda(
    { nodeId: idOf(1), owner: market.operator.address },
    { programAddress: chain.client.network.programId },
  );
  return node;
}

async function openChannel(): Promise<Address> {
  const { signer } = market.user;
  await market.send(await chain.sdk.user.openChannel(market.stream(await nodeOf(), 5)), market.user);
  return market.channelOf(signer.address, 5);
}
