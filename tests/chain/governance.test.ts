import { expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { Chain, describeChain, SETTINGS } from '../support/chain.js';
import { Market } from '../support/market.js';
import { CLASSIC_TOKEN, createMint, freezeForever } from '../support/token.js';

const DAY = 86_400;
const NOTHING_NEW = {
  channelCloseGraceSeconds: null,
  feeBps: null,
  leaseCloseGraceSeconds: null,
  minNodeBond: null,
  minProviderBond: null,
  nodeListingTtlSeconds: null,
  unbondingSeconds: null,
};
/** The smallest and the largest value that the program takes. */
const LIMITS = [
  ['channelCloseGraceSeconds', 300, 90 * DAY],
  ['leaseCloseGraceSeconds', 300, 90 * DAY],
  ['nodeListingTtlSeconds', 300, 90 * DAY],
  ['unbondingSeconds', 3_600, 90 * DAY],
] as const;

async function initRefused(chain: Chain, code: number, input: object = {}): Promise<void> {
  const { signer } = chain.authority;
  const instruction = await chain.sdk.admin.initializeConfig({ ...chain.settings(), ...input });
  const error = await chain.fail([instruction], { payer: signer });
  expect(error).toBeInstanceOf(ProgramError);
  expect(error).toMatchObject({ code });
}

describeChain('T3/dvpn/initialize-config', () => {
  it('sets the program up once', async () => {
    const chain = await Chain.prepare();
    const { signer, token } = chain.authority;
    const instruction = await chain.sdk.admin.initializeConfig(chain.settings());
    const { events } = await chain.send([instruction], { payer: signer });
    expect(events).toMatchObject([
      {
        data: { ...SETTINGS, authority: signer.address, mint: chain.mint, treasury: token, vault: chain.vault },
        name: 'ConfigInitialized',
      },
    ]);
    expect(await chain.client.config()).toMatchObject({ ...SETTINGS, decimals: 6, feesAccrued: 0n });
    expect(await chain.fail([instruction], { payer: signer })).toMatchObject({ code: 0, program: 'system' });
  });

  it('refuses settings outside the limits', async () => {
    const chain = await Chain.prepare();
    await initRefused(chain, dvpn.DVPN_ERROR__FEE_BPS_OUT_OF_RANGE, { feeBps: 1_001 });
    await initRefused(chain, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE, { pausedMask: dvpn.PAUSE_MASK + 1 });
    for (const [name, least, most] of LIMITS) {
      await initRefused(chain, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE, { [name]: least - 1 });
      await initRefused(chain, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE, { [name]: most + 1 });
    }
  });

  it('refuses anybody who may not upgrade the program, and a treasury that is the vault', async () => {
    const chain = await Chain.prepare();
    const stranger = await chain.newWallet();
    const input = { ...chain.settings(), authority: stranger.signer };
    const instruction = await chain.sdk.admin.initializeConfig(input);
    const error = await chain.fail([instruction], { payer: stranger.signer });
    expect(error).toMatchObject({ code: dvpn.DVPN_ERROR__UNAUTHORIZED });
    await initRefused(chain, dvpn.DVPN_ERROR__INVALID_TREASURY, { treasury: chain.vault });
  });

  it('refuses another vault, or one that is frozen', async () => {
    const chain = await Chain.prepare({ canFreeze: true });
    const { signer, token } = chain.authority;
    // The SDK always names the right vault, so this one takes the generated builder.
    const wrong = await dvpn.getInitializeConfigInstructionAsync(
      { ...chain.settings(), mint: chain.mint, rentPayer: signer, vault: token },
      { programAddress: chain.client.network.programId },
    );
    const error = await chain.fail([wrong], { payer: signer });
    expect(error).toMatchObject({ code: dvpn.DVPN_ERROR__VAULT_NOT_ASSOCIATED });
    await chain.send(freezeForever(chain.mint, chain.vault, signer), { payer: signer });
    await initRefused(chain, dvpn.DVPN_ERROR__VAULT_FROZEN);
  });

  it('refuses a mint that can still change, that has a forbidden extension, or that is no Token-2022 mint', async () => {
    await initRefused(await Chain.prepare({ isSealed: false }), dvpn.DVPN_ERROR__MINT_NOT_SEALED);
    await initRefused(await Chain.prepare({ canFreeze: true }), dvpn.DVPN_ERROR__MINT_NOT_SEALED);
    await initRefused(await Chain.prepare({ isNonTransferable: true }), dvpn.DVPN_ERROR__MINT_EXTENSION_FORBIDDEN);

    const chain = await Chain.prepare();
    const { signer } = chain.authority;
    const old = await chain.newKey();
    const kind = { program: CLASSIC_TOKEN };
    await chain.send(
      createMint(old, signer, (space) => chain.rentOf(space), kind),
      { payer: signer, signers: [old] },
    );
    const instruction = await dvpn.getInitializeConfigInstructionAsync(
      { ...chain.settings(), mint: old.address, rentPayer: signer, vault: chain.vault },
      { programAddress: chain.client.network.programId },
    );
    const error = await chain.fail([instruction], { payer: signer });
    expect(error).toMatchObject({ code: dvpn.DVPN_ERROR__INVALID_MINT });
  });
});

describeChain('T3/dvpn/governance', () => {
  it('changes the settings inside the limits, and only what is given', async () => {
    const { chain } = await Market.start();
    const { signer: authority } = chain.authority;
    const { admin } = chain.sdk;
    const { pausedMask, ...before } = SETTINGS;
    expect(pausedMask).toBe(0);
    const set = async (input: object): Promise<unknown> =>
      (await chain.send([await admin.setParams({ ...NOTHING_NEW, ...input, authority })], { payer: authority })).events;
    expect(await set({})).toMatchObject([{ data: before, name: 'ParamsSet' }]);
    expect(await set({ feeBps: 1_000, minNodeBond: 0n, minProviderBond: 7n })).toMatchObject([
      { data: { ...before, feeBps: 1_000, minNodeBond: 0n, minProviderBond: 7n }, name: 'ParamsSet' },
    ]);
    await expect(set({ feeBps: 1_001 })).rejects.toMatchObject({ code: dvpn.DVPN_ERROR__FEE_BPS_OUT_OF_RANGE });
    for (const [name, least, most] of LIMITS) {
      const outside = { code: dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE };
      await expect(set({ [name]: least - 1 })).rejects.toMatchObject(outside);
      await expect(set({ [name]: most + 1 })).rejects.toMatchObject(outside);
      expect(await set({ [name]: most })).toMatchObject([{ data: { [name]: most } }]);
      expect(await set({ [name]: least })).toMatchObject([{ data: { [name]: least } }]);
    }
  });

  it('pauses, and gives the treasury and itself away in two steps', async () => {
    const market = await Market.start();
    const { chain, user } = market;
    const { authority } = chain;
    const { admin } = chain.sdk;
    const paused = await admin.setPausedMask({ authority: authority.signer, pausedMask: dvpn.PAUSE_MASK });
    expect((await market.send(paused, authority)).events).toMatchObject([
      { data: { pausedMask: dvpn.PAUSE_MASK }, name: 'PausedMaskSet' },
    ]);
    const tooMuch = await admin.setPausedMask({ authority: authority.signer, pausedMask: dvpn.PAUSE_MASK + 1 });
    await market.refused(tooMuch, authority, dvpn.DVPN_ERROR__PARAM_OUT_OF_RANGE);

    const treasury = await admin.setTreasury({ authority: authority.signer, treasury: user.token });
    expect((await market.send(treasury, authority)).events).toMatchObject([
      { data: { treasury: user.token }, name: 'TreasurySet' },
    ]);
    const vault = await admin.setTreasury({ authority: authority.signer, treasury: chain.vault });
    await market.refused(vault, authority, dvpn.DVPN_ERROR__INVALID_TREASURY);

    const accept = await admin.acceptAuthority({ authority: user.signer });
    await market.refused(accept, user, dvpn.DVPN_ERROR__MISSING_PENDING_AUTHORITY);
    const propose = await admin.proposeAuthority({ authority: authority.signer, newAuthority: user.address });
    expect((await market.send(propose, authority)).events).toMatchObject([
      { data: { pendingAuthority: user.address }, name: 'AuthorityProposed' },
    ]);
    const early = await admin.acceptAuthority({ authority: market.operator.signer });
    await market.refused(early, market.operator, dvpn.DVPN_ERROR__UNAUTHORIZED);
    expect((await market.send(accept, user)).events).toMatchObject([
      { data: { authority: user.address }, name: 'AuthorityAccepted' },
    ]);
    await market.refused(paused, authority, dvpn.DVPN_ERROR__UNAUTHORIZED);
    expect((await chain.client.config()).authority).toBe(user.address);
  });

  it('listens to nobody else', async () => {
    const market = await Market.start();
    const { chain, user } = market;
    const { admin } = chain.sdk;
    const { signer: authority } = user;
    const orders = [
      admin.setParams({ ...NOTHING_NEW, authority, feeBps: 0 }),
      admin.setPausedMask({ authority, pausedMask: 0 }),
      admin.setTreasury({ authority, treasury: user.token }),
      admin.proposeAuthority({ authority, newAuthority: user.address }),
    ];
    for (const order of orders) await market.refused(await order, user, dvpn.DVPN_ERROR__UNAUTHORIZED);
  });

  it('brings the fees of nodes that closed to the treasury', async () => {
    const market = await Market.start();
    const { chain, user } = market;
    const treasury = chain.authority.token;
    const sweep = await chain.sdk.admin.sweepConfigFees({ signer: user.signer, treasury });
    await market.refused(sweep, user, dvpn.DVPN_ERROR__FEES_ZERO);

    const node = await market.openNode();
    await market.send(await chain.sdk.user.openChannel(market.stream(node, 1)), user);
    chain.wait(1_000);
    const channel = await market.channelOf(user.address, 1);
    const { signer } = market.operator;
    const redeem = await chain.sdk.operator.redeemChannelStreams({ node, signer, subjects: [channel] });
    await market.send(redeem, market.operator);
    expect((await market.closeNode(node)).events).toMatchObject([{ data: { feesAccrued: 50n, revenuePaid: 950n } }]);
    const before = chain.balanceOf(treasury);
    expect((await market.send(sweep, user)).events).toMatchObject([
      { data: { amount: 50n, treasury }, name: 'ConfigFeesSwept' },
    ]);
    expect(chain.balanceOf(treasury) - before).toBe(50n);
  });
});
