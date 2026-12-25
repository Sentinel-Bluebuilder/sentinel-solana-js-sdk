// Everything that only the authority of the program may do, and the end of a node, on a real RPC server: a new local chain
// with the program as it runs on devnet. All money is play money. Each test leaves the settings as it found them.
import { randomBytes } from 'node:crypto';

import { generateKeyPairSigner, type Address, type Instruction, type KeyPairSigner } from '@solana/kit';
import { beforeAll, describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { Sender } from '../../src/index.js';
import { live } from '../../src/program/program.js';
import { Checked } from '../../src/sdk/check.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { SETTINGS } from '../support/chain.js';
import { HAS_CHAIN, openLocalChain, until, type LocalChain } from '../support/local-lab.js';
import { AT, NODE, textOf } from '../support/market.js';
import { createTokenAccount, sendSol } from '../support/token.js';

const ESCROW = 10_000n;
/** A thousand base units for each second. */
const FAST_PER_HOUR = 3_600_000n;
const SOL = 1_000_000_000n;

let chain: LocalChain;
let friend: KeyPairSigner;
let friendToken: Address;

const newId = (): Uint8Array => Uint8Array.from(randomBytes(32));

/** The code with which the program refuses. */
async function refusal(by: KeyPairSigner, instruction: Instruction): Promise<number | undefined> {
  const { client, network } = chain;
  const error: unknown = await new Sender({ client, network }).send(by, [instruction]).then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return findCause(error, ProgramError)?.code;
}

async function tokensOf(account: Address): Promise<bigint> {
  return BigInt((await chain.client.rpc.getTokenAccountBalance(account).send()).value.amount);
}

describe.skipIf(!HAS_CHAIN)('T5/local-admin', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    chain = await openLocalChain();
    const { owner, sdk, send } = chain;
    friend = await generateKeyPairSigner();
    friendToken = await sdk.read.associatedTokenAddress(friend.address);
    await send(
      sendSol(owner, friend.address, SOL),
      await createTokenAccount(owner, friend.address, chain.network.mint),
    );
  }, 120_000);

  it('has set the program up', async () => {
    const { network, owner, sdk, treasury } = chain;
    const { mint } = network;
    const config = await sdk.read.config();
    expect(config).toMatchObject({ ...SETTINGS, authority: owner.address, mint, treasury });
    await sdk.read.checkMint();
  });

  it('changes only the setting that is given', async () => {
    const { owner: authority, sdk, send } = chain;
    const before = await sdk.read.config();
    await send(await sdk.admin.setParams({ authority, feeBps: 700, minNodeBond: 5n }));
    expect(await sdk.read.config()).toEqual({ ...before, feeBps: 700, minNodeBond: 5n });
    const { feeBps, minNodeBond } = SETTINGS;
    await send(await sdk.admin.setParams({ authority, feeBps, minNodeBond }));
    expect(await sdk.read.config()).toEqual(before);
    const { DVPN_ERROR__UNAUTHORIZED: unauthorized } = dvpn;
    expect(await refusal(friend, await sdk.admin.setParams({ authority: friend, feeBps: 0 }))).toBe(unauthorized);
  });

  it('pauses the program, and lets it go on', async () => {
    const { owner: authority, sdk, send } = chain;
    const open = await sdk.operator.openProvider({
      bond: SETTINGS.minProviderBond,
      owner: authority.address,
      providerId: newId(),
      signer: authority,
      uri: textOf('https://provider.example.invalid'),
    });
    await send(await sdk.admin.setPausedMask({ authority, pausedMask: dvpn.PAUSE_MASK }));
    expect((await sdk.read.config()).pausedMask).toBe(dvpn.PAUSE_MASK);
    expect(await refusal(authority, open)).toBe(dvpn.DVPN_ERROR__OPERATION_PAUSED);
    await send(await sdk.admin.setPausedMask({ authority, pausedMask: 0 }));
    expect((await sdk.read.config()).pausedMask).toBe(0);
    await send(open);
  });

  it('sends the fees to another treasury', async () => {
    const { owner: authority, sdk, send, treasury } = chain;
    await send(await sdk.admin.setTreasury({ authority, treasury: friendToken }));
    expect((await sdk.read.config()).treasury).toBe(friendToken);
    await send(await sdk.admin.setTreasury({ authority, treasury }));
    expect((await sdk.read.config()).treasury).toBe(treasury);
  });

  it('gives the program away in two steps, and gets it back', async () => {
    const { client, network, owner, sdk, send } = chain;
    const sender = new Sender({ client, network });
    const byFriend = (instruction: Instruction): Promise<unknown> => sender.send(friend, [instruction]);

    await send(await sdk.admin.proposeAuthority({ authority: owner, newAuthority: friend.address }));
    expect(await sdk.read.config()).toMatchObject({ authority: owner.address, pendingAuthority: friend.address });
    await byFriend(await sdk.admin.acceptAuthority({ authority: friend }));
    expect((await sdk.read.config()).authority).toBe(friend.address);
    const mine = await sdk.admin.setPausedMask({ authority: owner, pausedMask: 0 });
    expect(await refusal(owner, mine)).toBe(dvpn.DVPN_ERROR__UNAUTHORIZED);

    await byFriend(await sdk.admin.proposeAuthority({ authority: friend, newAuthority: owner.address }));
    await send(await sdk.admin.acceptAuthority({ authority: owner }));
    expect((await sdk.read.config()).authority).toBe(owner.address);
  });

  it('T1/go/program/integration/TestClient_OpenNodeAndDiscover: finds a node once it is listed, closes it, and brings its fees to the treasury', async () => {
    const { owner: signer, sdk, send, treasury } = chain;
    const { address: owner } = signer;
    const nodeId = newId();
    const [node] = await dvpn.findNodePda({ nodeId, owner }, AT);
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId, owner }, AT);
    const listed = async (): Promise<readonly Address[]> =>
      (await sdk.read.nodes.find())
        .filter(({ value }) => value.status === dvpn.LISTING_STATUS_LISTED)
        .map(({ address }) => address);
    const prices = { ...NODE.prices, channelPricePerHour: FAST_PER_HOUR };
    await send(await sdk.operator.openNode({ ...NODE, nodeId, owner, prices, signer }));
    expect(await listed()).not.toContain(node);
    await send(await sdk.operator.listNode({ node, signer }));
    expect(await listed()).toContain(node);
    const { value } = await sdk.read.nodes.fetch(node);
    expect(value.owner).toBe(owner);
    expect(live(value, await sdk.read.config(), await sdk.read.chainTime())).toBe(true);

    const channelId = newId();
    const terms = { __kind: 'Stream', expectedRatePerHour: FAST_PER_HOUR } as const;
    const plan = { channelId, escrow: ESCROW, grant: undefined, node, owner, rentPayer: signer, signer, terms };
    await send(await sdk.user.openChannel(new Checked(plan)));
    const [channel] = await dvpn.findChannelPda({ channelId, owner }, AT);
    const { value: opened } = await sdk.read.channels.fetch(channel);
    await until('two seconds of use', async () => (await sdk.read.chainTime()) >= opened.openedAt + 2n);
    await send(await sdk.operator.redeemChannelStreams({ node, signer, subjects: [channel] }));

    await send(await sdk.operator.delistNode({ node, signer }));
    expect(await listed()).not.toContain(node);
    const { feesAccrued: feesBefore } = await sdk.read.config();
    await send(await sdk.operator.closeNode({ node, nodeUnbonding, owner, rentRecipient: owner, signer }));
    await expect(sdk.read.nodes.fetch(node)).rejects.toThrow();
    expect((await sdk.read.nodeUnbondings.fetch(nodeUnbonding)).value.bond).toBe(NODE.bond);
    const early = await sdk.operator.withdrawNodeBond({ nodeUnbonding, owner, rentRecipient: owner, signer });
    expect(await refusal(signer, early)).toBe(dvpn.DVPN_ERROR__UNBONDING_NOT_ELAPSED);

    const { feesAccrued } = await sdk.read.config();
    expect(feesAccrued).toBeGreaterThan(feesBefore);
    const tokens = await tokensOf(treasury);
    await send(await sdk.admin.sweepConfigFees({ signer, treasury }));
    expect(await tokensOf(treasury)).toBe(tokens + feesAccrued);
    expect((await sdk.read.config()).feesAccrued).toBe(0n);
  });
});
