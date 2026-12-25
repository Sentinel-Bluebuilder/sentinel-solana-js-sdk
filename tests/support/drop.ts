// The distributor program on a test chain: who sets it up, the list of claims, and the claims.
import type { Address, Instruction, KeyPairSigner, ReadonlyUint8Array } from '@solana/kit';
import { describe, expect } from 'vitest';

import { TxError } from '../../src/core/tx-error.js';
import * as distributor from '../../src/generated/distributor/index.js';
import { Chain, readProgram, type Landed, type SendOptions } from './chain.js';
import { DISTRIBUTOR_PARSERS, readTwice } from './events.js';
import {
  buildLedger,
  claimantOf,
  rootsCommitment,
  signClaim,
  type Claimant,
  type Entry,
  type Leaf,
  type Ledger,
} from './ledger.js';
import { createTokenAccount, mintTo, sealMint, type MintKind } from './token.js';

const FIXTURE = 'distributor.so';
// More would not fit in one transaction.
// As many as fit into the 1232 bytes that every server takes.
const BITMAPS_AT_ONCE = 12;
const ROOTS_AT_ONCE = 24;

const isWindows = process.platform === 'win32';
/** Why these tests cannot run here. */
export const MISSING = isWindows ? 'LiteSVM has no build for Windows' : undefined;

export type ClaimInput = Parameters<typeof distributor.getClaimInstructionAsync>[0];
type Schedule = distributor.ScheduleArgs;

/** What a claim adds to its leaf. */
export interface ClaimOptions {
  readonly beneficiary: Address;
  /** Signs; without it the owner of the leaf. */
  readonly by?: Claimant;
  readonly change?: Partial<ClaimInput>;
  readonly rentPayer?: KeyPairSigner;
  readonly schedule?: Schedule;
}

/** What the distributor needs of a chain. */
export interface DropChain extends Pick<Chain, 'authority' | 'client' | 'fail' | 'mint'> {
  send(instructions: readonly Instruction[], options: SendOptions): Promise<Logged>;
}

type Logged = Pick<Landed, 'logs'>;

export class Drop<TChain extends DropChain = Chain> {
  readonly chain: TChain;
  readonly programData: Address;
  readonly vault: Address;
  commitment: Uint8Array = new Uint8Array(32);

  private constructor(chain: TChain, programData: Address, vault: Address) {
    this.chain = chain;
    this.programData = programData;
    this.vault = vault;
  }

  /** A chain with the program, a mint that is not sealed, and an empty vault. */
  static async prepare(kind: MintKind = {}): Promise<Drop> {
    const chain = await Chain.prepare({ ...kind, isSealed: false });
    const programData = await chain.deploy(distributor.DISTRIBUTOR_PROGRAM_ADDRESS, readProgram(FIXTURE));
    return Drop.on(chain, programData);
  }

  /** The same on a chain that has the program and the mint. */
  static async on<TChain extends DropChain>(chain: TChain, programData: Address): Promise<Drop<TChain>> {
    const [vaultAuthority] = await distributor.findVaultAuthorityPda();
    const { signer } = chain.authority;
    await chain.send([await createTokenAccount(signer, vaultAuthority, chain.mint)], { payer: signer });
    return new Drop(chain, programData, await chain.client.associatedTokenAddress(vaultAuthority));
  }

  /** A chain where these entries can be claimed. */
  static async open(entries: readonly Entry[], total: bigint, leafCounts?: readonly number[]): Promise<Drop> {
    const drop = await Drop.prepare();
    await drop.setUp(drop.ledger(entries), total, leafCounts);
    await drop.send(await drop.finalize());
    return drop;
  }

  #ledger: Ledger | undefined;

  /** The account of the one who sets the program up. */
  get authority(): {
    readonly program: Address;
    readonly programData: Address;
    readonly upgradeAuthority: KeyPairSigner;
  } {
    const { chain, programData } = this;
    const { signer } = chain.authority;
    return { program: distributor.DISTRIBUTOR_PROGRAM_ADDRESS, programData, upgradeAuthority: signer };
  }

  get treasury(): Address {
    return this.chain.authority.token;
  }

  async bitmapOf(shardId: number): Promise<Address> {
    return (await distributor.findBitmapPda({ shardId }))[0];
  }

  /** The instructions that make the bitmaps of some shards. */
  bitmaps(from: number, leafCounts: readonly number[]): Promise<Instruction[]> {
    return Promise.all(
      leafCounts.map((leafCount, i) =>
        distributor.getInitializeBitmapInstructionAsync({ ...this.authority, leafCount, shardId: from + i }),
      ),
    );
  }

  /** A claim of what a leaf gives. */
  async claim(leaf: Leaf, { beneficiary, by, change, rentPayer, schedule }: ClaimOptions): Promise<Instruction> {
    const { address, leafIndex, liquid, locked, proof, scheduleHash, shardId } = leaf;
    const signature = by && signClaim(by, { address, beneficiary, commitment: this.commitment });
    return distributor.getClaimInstructionAsync({
      bech32Address: address,
      beneficiary,
      bitmap: await this.bitmapOf(shardId),
      leafIndex,
      liquidAmount: liquid,
      lockedAmount: locked,
      mint: this.chain.mint,
      proof: [...proof],
      // The program tries the other one too.
      recoveryId: 0,
      rentPayer: rentPayer ?? this.chain.authority.signer,
      schedule: schedule ?? null,
      shardId,
      signature: signature ?? new Uint8Array(64),
      vault: this.vault,
      vestingScheduleHash: scheduleHash,
      vestingState: await this.vestingOf(leaf),
      ...change,
    });
  }

  config(): Promise<distributor.Config> {
    return distributor.findConfigPda().then(([address]) => this.read(address, distributor.getConfigDecoder()));
  }

  events({ logs }: Logged): readonly distributor.ParsedDistributorEvent[] {
    const { DISTRIBUTOR_PROGRAM_ADDRESS: programId } = distributor;
    const parse = (data: ReadonlyUint8Array): distributor.ParsedDistributorEvent | undefined =>
      distributor.parseDistributorEvent(data);
    return readTwice(logs, { own: DISTRIBUTOR_PARSERS, parse, programId });
  }

  finalize(expectedRootsCommitment: ReadonlyUint8Array = this.commitment): Promise<Instruction> {
    const { chain, treasury, vault } = this;
    return distributor.getFinalizeGenesisInstructionAsync({
      ...this.authority,
      expectedRootsCommitment,
      mint: chain.mint,
      treasury,
      vault,
    });
  }

  initializeConfig(totalClaimable: bigint, change: object = {}): Promise<Instruction> {
    const { chain, treasury, vault } = this;
    return distributor.getInitializeConfigInstructionAsync({
      ...this.authority,
      mint: chain.mint,
      totalClaimable,
      treasury,
      vault,
      ...change,
    });
  }

  ledger(entries: readonly Entry[]): Ledger {
    this.#ledger = buildLedger(entries);
    return this.#ledger;
  }

  leaf(index: number): Leaf {
    const leaf = this.#ledger?.leaves[index];
    if (!leaf) throw new Error(`there is no leaf ${String(index)}`);
    return leaf;
  }

  async read<T>(address: Address, decoder: { readonly decode: (data: ReadonlyUint8Array) => T }): Promise<T> {
    const [info] = await this.chain.client.accountInfos([address]);
    if (info?.data === undefined) throw new Error(`there is no account ${address}`);
    return decoder.decode(info.data);
  }

  /** Sends what the program must refuse with this error. */
  async refused(
    instructions: Instruction | readonly Instruction[],
    code: number,
    signers: readonly KeyPairSigner[] = [this.chain.authority.signer],
  ): Promise<void> {
    const [payer = this.chain.authority.signer] = signers;
    const error = await this.chain.fail([instructions].flat(), { payer, signers: signers.slice(1) });
    // As in Go, an error that Anchor names in the logs stays a TxError with that name; it is no ProgramError.
    expect(error).toBeInstanceOf(TxError);
    expect(error).toMatchObject({ code, program: distributor.DISTRIBUTOR_PROGRAM_ADDRESS });
  }

  /** Writes all roots. */
  async roots(roots: readonly ReadonlyUint8Array[]): Promise<void> {
    for (let start = 0; start < roots.length; start += ROOTS_AT_ONCE) {
      const chunk = roots.slice(start, start + ROOTS_AT_ONCE);
      const input = { ...this.authority, chunk, startIndex: start };
      await this.send(await distributor.getWriteRootsChunkInstructionAsync(input));
    }
  }

  send(
    instructions: Instruction | readonly Instruction[],
    signers: readonly KeyPairSigner[] = [this.chain.authority.signer],
  ): Promise<Logged> {
    const [payer = this.chain.authority.signer] = signers;
    return this.chain.send([instructions].flat(), { payer, signers: signers.slice(1) });
  }

  /** Does everything but the last step, for a list of claims and tokens in the vault. */
  async setUp({ leafCounts: counted, roots }: Ledger, total: bigint, leafCounts = counted): Promise<void> {
    const { chain, vault } = this;
    const { signer } = chain.authority;
    this.commitment = rootsCommitment(roots, leafCounts, total);
    await this.send([
      mintTo(chain.mint, vault, { amount: total, authority: signer }),
      sealMint(chain.mint, signer),
      await this.initializeConfig(total),
      await distributor.getInitializeRootsInstructionAsync(this.authority),
    ]);
    await this.roots(roots);
    for (let from = 0; from < leafCounts.length; from += BITMAPS_AT_ONCE) {
      await this.send(await this.bitmaps(from, leafCounts.slice(from, from + BITMAPS_AT_ONCE)));
    }
  }

  async vestingOf({ leafIndex, shardId }: Pick<Leaf, 'leafIndex' | 'shardId'>): Promise<Address> {
    return (await distributor.findVestingStatePda({ leafIndex, shardId }))[0];
  }
}

/** Tests on the distributor. The name of skipped ones says why they do not run. */
export function describeDrop(name: string, tests: () => void): void {
  describe.skipIf(MISSING !== undefined)(MISSING === undefined ? name : `${name} (skipped: ${MISSING})`, tests);
}

/** An entry for the person with this number. */
export function entryOf(seed: number, change: Partial<Entry> = {}): Entry {
  const { address, publicKey } = claimantOf(seed);
  return { address, publicKey, ...change };
}

/** Numbers of people whose addresses are in one shard. */
export function neighbours(shardOf: (address: string) => number): readonly [number, number] {
  const seen = new Map<number, number>();
  for (let seed = 1; seed < 256; seed += 1) {
    const shard = shardOf(claimantOf(seed).address);
    const first = seen.get(shard);
    if (first !== undefined) return [first, seed];
    seen.set(shard, seed);
  }
  throw new Error('255 people in 128 shards, and no two in the same one');
}
