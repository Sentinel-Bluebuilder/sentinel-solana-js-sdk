// Setting the distributor up: every step, its state afterwards, and what the program refuses.
import type { Address, Instruction } from '@solana/kit';
import { beforeEach, expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import { describeDrop, Drop, entryOf } from '../support/drop.js';
import { rootsCommitment, SHARD_COUNT } from '../support/ledger.js';
import {
  approve,
  CLASSIC_TOKEN,
  createLooseTokenAccount,
  LOOSE_ACCOUNT_BYTES,
  mintTo,
  sealMint,
  setAccountAuthority,
  transferTokens,
  type MintKind,
} from '../support/token.js';

const TOTAL = 5_000n;
const NO_CLAIMS = Array.from({ length: SHARD_COUNT }, () => 0);

let drop: Drop;

/** Does everything but the last step, with one claim. */
async function setUp(kind?: MintKind): Promise<void> {
  drop = await Drop.prepare(kind);
  await drop.setUp(drop.ledger([entryOf(1, { liquid: TOTAL })]), TOTAL);
}

const stranger = async (): Promise<Awaited<ReturnType<Drop['chain']['newWallet']>>> => drop.chain.newWallet(0n);

describeDrop('T3/distributor/genesis', () => {
  beforeEach(async () => {
    drop = await Drop.prepare();
  });

  it('writes the settings, the roots and the bitmaps, and then they are final', async () => {
    const { chain, treasury, vault } = drop;
    const { leafCounts, leaves, roots } = drop.ledger([1, 2, 3].map((seed) => entryOf(seed, { liquid: 1_000n })));
    await drop.send(await drop.initializeConfig(3_000n));
    const [, bump] = await distributor.findConfigPda();
    const [, vaultAuthorityBump] = await distributor.findVaultAuthorityPda();
    const settings = {
      bitmapCount: 0,
      bump,
      finalized: false,
      leafCounts: NO_CLAIMS,
      mint: chain.mint,
      rootsCommitment: new Uint8Array(32),
      totalClaimable: 3_000n,
      treasury,
      upgradeAuthority: chain.authority.address,
      vault,
      vaultAuthorityBump,
    };
    expect(await drop.config()).toMatchObject(settings);

    await drop.send(await distributor.getInitializeRootsInstructionAsync(drop.authority));
    const [rootsAddress] = await distributor.findRootsPda();
    const readRoots = async (): Promise<readonly unknown[]> =>
      (await drop.read(rootsAddress, distributor.getRootsDecoder())).shardRoots;
    expect(await readRoots()).toEqual(NO_CLAIMS.map(() => new Uint8Array(32)));
    await drop.roots(roots);
    expect(await readRoots()).toEqual(roots);

    for (let from = 0; from < SHARD_COUNT; from += 32) {
      await drop.send(await drop.bitmaps(from, leafCounts.slice(from, from + 32)));
    }
    expect(await drop.config()).toMatchObject({ ...settings, bitmapCount: SHARD_COUNT, leafCounts });
    const { shardId = 0 } = leaves[0] ?? {};
    const bitmap = await drop.read(await drop.bitmapOf(shardId), distributor.getClaimBitmapDecoder());
    expect(bitmap).toMatchObject({ bits: new Uint8Array(1), shardId });

    const { signer } = chain.authority;
    await drop.send([mintTo(chain.mint, vault, { amount: 3_000n, authority: signer }), sealMint(chain.mint, signer)]);
    const commitment = rootsCommitment(roots, leafCounts, 3_000n);
    await drop.send(await drop.finalize(commitment));
    const final = { ...settings, bitmapCount: SHARD_COUNT, finalized: true, leafCounts, rootsCommitment: commitment };
    expect(await drop.config()).toMatchObject(final);
  });

  it('writes roots from any place, and no further than the last', async () => {
    await drop.send([
      await drop.initializeConfig(0n),
      await distributor.getInitializeRootsInstructionAsync(drop.authority),
    ]);
    const root = new Uint8Array(32).fill(7);
    const write = (startIndex: number, count: number): Promise<Instruction> =>
      distributor.getWriteRootsChunkInstructionAsync({
        ...drop.authority,
        chunk: Array.from({ length: count }, () => root),
        startIndex,
      });
    await drop.send(await write(126, 2));
    const [address] = await distributor.findRootsPda();
    const { shardRoots } = await drop.read(address, distributor.getRootsDecoder());
    expect(shardRoots.map((bytes) => bytes[0])).toEqual([...NO_CLAIMS.slice(2), 7, 7]);
    await drop.refused(await write(127, 2), distributor.DISTRIBUTOR_ERROR__CHUNK_OUT_OF_RANGE);
  });

  it('makes a bitmap only for a shard that exists, with room for what fits', async () => {
    await drop.send(await drop.initializeConfig(0n));
    await drop.refused(await drop.bitmaps(SHARD_COUNT, [1]), distributor.DISTRIBUTOR_ERROR__SHARD_ID_OUT_OF_RANGE);
    await drop.refused(await drop.bitmaps(0, [65_537]), distributor.DISTRIBUTOR_ERROR__SHARD_LEAF_COUNT_TOO_LARGE);
    await drop.send(await drop.bitmaps(0, [65_536, 9]));
    const sizeOf = async (shardId: number): Promise<number> =>
      (await drop.read(await drop.bitmapOf(shardId), distributor.getClaimBitmapDecoder())).bits.length;
    expect([await sizeOf(0), await sizeOf(1)]).toEqual([8_192, 2]);
  });

  it('closes a bitmap that was made with the wrong size, and gives the rent back', async () => {
    const { chain } = drop;
    const [other] = [await stranger()];
    await drop.send(await drop.initializeConfig(0n));
    await drop.send(await drop.bitmaps(4, [100]));
    const address = await drop.bitmapOf(4);
    const rent = chain.lamportsOf(address);
    const before = chain.lamportsOf(chain.authority.address);
    const close = await distributor.getCloseBitmapInstructionAsync({ ...drop.authority, shardId: 4 });
    // Somebody else pays the fee, so the authority gets exactly the rent.
    await drop.send(close, [other.signer, chain.authority.signer]);
    expect(chain.capture([address])).toEqual([null]);
    expect(chain.lamportsOf(chain.authority.address) - before).toBe(rent);
    expect(await drop.config()).toMatchObject({ bitmapCount: 0, leafCounts: NO_CLAIMS });
  });

  it('changes the total, and takes out of the vault what is more than that', async () => {
    const { chain, treasury, vault } = drop;
    await drop.send([
      await drop.initializeConfig(1_000n),
      mintTo(chain.mint, vault, { amount: 1_500n, authority: chain.authority.signer }),
    ]);
    await drop.send(await setTotal(1_200n));
    expect(await drop.config()).toMatchObject({ totalClaimable: 1_200n });

    const before = chain.balanceOf(treasury);
    await drop.send(await sweep());
    expect([chain.balanceOf(vault), chain.balanceOf(treasury) - before]).toEqual([1_200n, 300n]);
    await drop.refused(await sweep(), distributor.DISTRIBUTOR_ERROR__VAULT_EXCESS_ZERO);
    await drop.send(await setTotal(1_201n));
    await drop.refused(await sweep(), distributor.DISTRIBUTOR_ERROR__VAULT_EXCESS_ZERO);
  });

  it('takes no other token program, and no vault for a treasury', async () => {
    const { vault } = drop;
    await drop.refused(
      await drop.initializeConfig(0n, { tokenProgram: CLASSIC_TOKEN }),
      distributor.DISTRIBUTOR_ERROR__TOKEN_PROGRAM_MISMATCH,
    );
    await drop.refused(
      await drop.initializeConfig(0n, { treasury: vault }),
      distributor.DISTRIBUTOR_ERROR__INVALID_TREASURY,
    );
  });
});

describeDrop('T3/distributor/only-the-authority', () => {
  it('lets nobody else set the program up', async () => {
    drop = await Drop.prepare();
    const { signer } = await stranger();
    const authority = { ...drop.authority, upgradeAuthority: signer };
    const refuse = async (instruction: Promise<Instruction>): Promise<void> => {
      await drop.refused(await instruction, distributor.DISTRIBUTOR_ERROR__UNAUTHORIZED, [signer]);
    };
    const { chain, commitment, treasury, vault } = drop;
    await refuse(drop.initializeConfig(0n, { upgradeAuthority: signer }));

    await drop.send(await drop.initializeConfig(0n));
    await refuse(distributor.getInitializeRootsInstructionAsync(authority));
    await refuse(distributor.getInitializeBitmapInstructionAsync({ ...authority, leafCount: 1, shardId: 0 }));

    await drop.send(await distributor.getInitializeRootsInstructionAsync(drop.authority));
    await drop.send(await drop.bitmaps(0, [1]));
    const accounts = { mint: chain.mint, treasury, vault };
    await refuse(distributor.getWriteRootsChunkInstructionAsync({ ...authority, chunk: [], startIndex: 0 }));
    await refuse(distributor.getSetTotalClaimableInstructionAsync({ ...authority, totalClaimable: 1n }));
    await refuse(distributor.getCloseBitmapInstructionAsync({ ...authority, shardId: 0 }));
    await refuse(distributor.getSweepVaultExcessInstructionAsync({ ...authority, ...accounts }));
    const last = { ...authority, ...accounts, expectedRootsCommitment: commitment };
    await refuse(distributor.getFinalizeGenesisInstructionAsync(last));
  });

  it('lets nobody change anything once it is final', async () => {
    await setUp();
    await drop.send(await drop.finalize());
    const instructions = [
      distributor.getWriteRootsChunkInstructionAsync({ ...drop.authority, chunk: [], startIndex: 0 }),
      distributor.getCloseBitmapInstructionAsync({ ...drop.authority, shardId: 0 }),
      drop.finalize(),
      setTotal(1n),
      sweep(),
    ];
    for (const instruction of await Promise.all(instructions)) {
      await drop.refused(instruction, distributor.DISTRIBUTOR_ERROR__CONFIG_ALREADY_FINALIZED);
    }
  });
});

describeDrop('T3/distributor/last-step', () => {
  it('needs the commitment of exactly this list', async () => {
    await setUp();
    const wrong = await drop.finalize(new Uint8Array(32));
    await drop.refused(wrong, distributor.DISTRIBUTOR_ERROR__ROOTS_COMMITMENT_MISMATCH);
    expect(await drop.config()).toMatchObject({ finalized: false });
    await drop.send(await drop.finalize());
  });

  it('needs the total in the vault', async () => {
    await setUp();
    await drop.send(await setTotal(TOTAL - 1n));
    const { leafCounts, roots } = drop.ledger([entryOf(1, { liquid: TOTAL })]);
    const commitment = rootsCommitment(roots, leafCounts, TOTAL - 1n);
    await drop.refused(await drop.finalize(commitment), distributor.DISTRIBUTOR_ERROR__VAULT_BALANCE_MISMATCH);
  });

  it('needs every token in the vault or the treasury', async () => {
    await setUp();
    // A wallet with one token of the treasury.
    await drop.chain.newWallet(1n);
    await drop.refused(await drop.finalize(), distributor.DISTRIBUTOR_ERROR__SUPPLY_MISMATCH);
  });

  it('needs a mint that makes no more tokens and cannot freeze any', async () => {
    drop = await Drop.prepare();
    const { chain, vault } = drop;
    const { signer } = chain.authority;
    await drop.send([await drop.initializeConfig(1n), mintTo(chain.mint, vault, { amount: 1n, authority: signer })]);
    await drop.send(await distributor.getInitializeRootsInstructionAsync(drop.authority));
    const commitment = rootsCommitment(
      NO_CLAIMS.map(() => new Uint8Array(32)),
      NO_CLAIMS,
      1n,
    );
    await drop.refused(await drop.finalize(commitment), distributor.DISTRIBUTOR_ERROR__MINT_NOT_SEALED);

    await setUp({ canFreeze: true });
    await drop.refused(await drop.finalize(), distributor.DISTRIBUTOR_ERROR__MINT_NOT_SEALED);
  });

  it.each<[MintKind, number]>([
    [{ decimals: 9 }, distributor.DISTRIBUTOR_ERROR__MINT_DECIMALS_MISMATCH],
    [{ isNonTransferable: true }, distributor.DISTRIBUTOR_ERROR__MINT_EXTENSION_FORBIDDEN],
  ])('refuses a mint with %o', async (kind, code) => {
    await setUp(kind);
    await drop.refused(await drop.finalize(), code);
  });

  it('needs the bitmap of every shard', async () => {
    drop = await Drop.prepare();
    const { chain } = drop;
    await drop.send([
      sealMint(chain.mint, chain.authority.signer),
      await drop.initializeConfig(0n),
      await distributor.getInitializeRootsInstructionAsync(drop.authority),
    ]);
    const empty = NO_CLAIMS.map(() => new Uint8Array(32));
    const last = await drop.finalize(rootsCommitment(empty, NO_CLAIMS, 0n));
    await drop.send(await drop.bitmaps(0, NO_CLAIMS.slice(0, 32)));
    await drop.refused(last, distributor.DISTRIBUTOR_ERROR__BITMAP_COUNT_MISMATCH);
    for (const from of [32, 64, 96]) await drop.send(await drop.bitmaps(from, NO_CLAIMS.slice(0, 32)));
    await drop.send(last);
  });

  it('refuses a vault that somebody else may close', async () => {
    const vault = await looseVault('close');
    await drop.refused(await finalizeWith(vault), distributor.DISTRIBUTOR_ERROR__VAULT_NOT_CLEAN);
  });

  it('takes the same vault without that', async () => {
    const vault = await looseVault('nothing');
    await drop.send(await finalizeWith(vault));
    expect(await drop.config()).toMatchObject({ finalized: true, vault });
  });
});

async function finalizeWith(vault: Address): Promise<Instruction> {
  const { chain, commitment: expectedRootsCommitment, treasury } = drop;
  const input = { ...drop.authority, expectedRootsCommitment, mint: chain.mint, treasury, vault };
  return distributor.getFinalizeGenesisInstructionAsync(input);
}

/** Sets everything up with a vault that belonged to somebody before, who may have kept a right to it. */
async function looseVault(kept: 'close' | 'nothing'): Promise<Address> {
  drop = await Drop.prepare();
  const { chain } = drop;
  const { signer } = chain.authority;
  const account = await chain.newKey();
  const [vaultAuthority] = await distributor.findVaultAuthorityPda();
  const rent = chain.rentOf(BigInt(LOOSE_ACCOUNT_BYTES));
  const vault = account.address;
  await drop.send(createLooseTokenAccount(account, signer, { mint: chain.mint, rent }), [signer, account]);
  await drop.send([
    approve(chain.mint, { account: vault, amount: 1n, delegate: signer.address, owner: signer }),
    ...(kept === 'close' ? [setAccountAuthority(vault, signer, { authority: signer.address, kind: 3 })] : []),
    // A new owner: the delegate is gone then, the right to close is not.
    setAccountAuthority(vault, signer, { authority: vaultAuthority, kind: 2 }),
    transferTokens(chain.mint, { amount: TOTAL, from: drop.treasury, owner: signer, to: vault }),
    sealMint(chain.mint, signer),
    await drop.initializeConfig(TOTAL, { vault }),
    await distributor.getInitializeRootsInstructionAsync(drop.authority),
  ]);
  for (const from of [0, 32, 64, 96]) await drop.send(await drop.bitmaps(from, NO_CLAIMS.slice(0, 32)));
  const empty = NO_CLAIMS.map(() => new Uint8Array(32));
  drop.commitment = rootsCommitment(empty, NO_CLAIMS, TOTAL);
  return vault;
}

function setTotal(totalClaimable: bigint): Promise<Instruction> {
  return distributor.getSetTotalClaimableInstructionAsync({ ...drop.authority, totalClaimable });
}

function sweep(): Promise<Instruction> {
  const { chain, treasury, vault } = drop;
  return distributor.getSweepVaultExcessInstructionAsync({ ...drop.authority, mint: chain.mint, treasury, vault });
}
