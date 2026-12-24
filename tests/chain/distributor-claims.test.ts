// Claiming from the distributor: at once, over time, and with a schedule that is written beforehand.
import type { Address, Instruction, KeyPairSigner } from '@solana/kit';
import { expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import { describeDrop, Drop, entryOf, neighbours, type ClaimOptions } from '../support/drop.js';
import {
  claimantOf,
  keccak,
  otherSignature,
  scheduleBytes,
  shardOf,
  signClaim,
  UNREVEALED,
  type Entry,
} from '../support/ledger.js';

const { Continuous, Delayed, Periodic } = distributor.ScheduleKind;
const U64_MAX = 2n ** 64n - 1n;
// The time when every test chain starts.
const NOW = 1_800_000_000n;
const TOTAL = 1_000_000n;
/** A thousand over three seconds, so nothing divides evenly. */
const SCHEDULE = { endAt: NOW + 13n, kind: Continuous, periods: [], startAt: NOW + 10n, total: 1_000n };
const MATURE = { endAt: NOW, kind: Delayed, periods: [], startAt: NOW - 5n, total: 1_000n };

type Schedule = distributor.ScheduleArgs;

let drop: Drop;

const lockedEntry = (seed: number, schedule: Schedule, liquid = 0n): Entry =>
  entryOf(seed, { liquid, locked: BigInt(schedule.total), scheduleHash: keccak(scheduleBytes(schedule)) });

const tokensOf = async (owner: Address): Promise<bigint> =>
  drop.chain.balanceOf(await drop.chain.client.associatedTokenAddress(owner));

/** The claim of a leaf by its owner, for a new key without a token account. */
async function claimOf(seed: number, options: Partial<ClaimOptions> = {}, index = 0): Promise<Claim> {
  const { address: beneficiary } = await drop.chain.newKey();
  const claim = await drop.claim(drop.leaf(index), { beneficiary, by: claimantOf(seed), ...options });
  return { beneficiary, claim };
}

interface Claim {
  readonly beneficiary: Address;
  readonly claim: Instruction;
}

describeDrop('T3/distributor/claim', () => {
  it('pays at once what is not locked, to whom the owner names', async () => {
    drop = await Drop.open([entryOf(1, { liquid: 700n })], TOTAL);
    const { leafIndex, shardId } = drop.leaf(0);
    const { beneficiary, claim } = await claimOf(1);
    const landed = await drop.send(claim);
    const data = { beneficiary, folded: false, leafIndex, liquidAmount: 700n, lockedAmount: 0n, shardId };
    expect(drop.events(landed)).toMatchObject([{ data, name: 'LeafClaimed' }]);
    expect([await tokensOf(beneficiary), drop.chain.balanceOf(drop.vault)]).toEqual([700n, TOTAL - 700n]);
    const { bits } = await drop.read(await drop.bitmapOf(shardId), distributor.getClaimBitmapDecoder());
    expect(bits).toEqual(Uint8Array.of(1));
  });

  it('pays each leaf once, and does not touch the one next to it', async () => {
    const [first, second] = neighbours(shardOf);
    drop = await Drop.open([entryOf(first, { liquid: 100n }), entryOf(second, { liquid: 200n })], TOTAL);
    expect(drop.leaf(0).shardId).toBe(drop.leaf(1).shardId);
    await drop.send((await claimOf(first)).claim);
    // Also for somebody else, with a signature that is right.
    await drop.refused((await claimOf(first)).claim, distributor.DISTRIBUTOR_ERROR__LEAF_ALREADY_CLAIMED);
    const { beneficiary, claim } = await claimOf(second, {}, 1);
    await drop.send(claim);
    expect(await tokensOf(beneficiary)).toBe(200n);
    expect(drop.chain.balanceOf(drop.vault)).toBe(TOTAL - 300n);
  });

  it('takes the key of the address when the list has none, and no other key', async () => {
    drop = await Drop.open([entryOf(1, { liquid: 700n, publicKey: UNREVEALED })], TOTAL);
    await drop.refused((await claimOf(2)).claim, distributor.DISTRIBUTOR_ERROR__INVALID_PROOF);
    const { beneficiary, claim } = await claimOf(1);
    await drop.send(claim);
    expect(await tokensOf(beneficiary)).toBe(700n);
  });

  it('refuses a key in the list that is not that of the address', async () => {
    const { publicKey } = claimantOf(2);
    drop = await Drop.open([entryOf(1, { liquid: 700n, publicKey })], TOTAL);
    await drop.refused((await claimOf(2)).claim, distributor.DISTRIBUTOR_ERROR__IDENTITY_MISMATCH);
  });

  it('waits for the last step of the set-up', async () => {
    drop = await Drop.prepare();
    await drop.setUp(drop.ledger([entryOf(1, { liquid: 700n })]), TOTAL);
    const { claim } = await claimOf(1);
    await drop.refused(claim, distributor.DISTRIBUTOR_ERROR__CONFIG_NOT_FINALIZED);
    await drop.send(await drop.finalize());
    await drop.send(claim);
  });
});

describeDrop('T3/distributor/claim-that-is-wrong', () => {
  it('is refused, and the right one still works afterwards', async () => {
    drop = await Drop.open([entryOf(1, { liquid: 700n })], TOTAL);
    const leaf = drop.leaf(0);
    const { shardId } = leaf;
    const refuse = async (options: Partial<ClaimOptions>, code: number): Promise<void> => {
      await drop.refused((await claimOf(1, options)).claim, code);
    };

    await refuse({ change: { liquidAmount: 701n } }, distributor.DISTRIBUTOR_ERROR__INVALID_PROOF);
    await refuse({ change: { proof: [new Uint8Array(32)] } }, distributor.DISTRIBUTOR_ERROR__INVALID_PROOF);
    await refuse(
      { change: { bech32Address: leaf.address.toUpperCase() } },
      distributor.DISTRIBUTOR_ERROR__INVALID_BECH32_ADDRESS,
    );
    const zero = '11111111111111111111111111111111' as Address;
    await refuse({ beneficiary: zero }, distributor.DISTRIBUTOR_ERROR__INVALID_BENEFICIARY);
    const other = (shardId + 1) % 128;
    const change = { bitmap: await drop.bitmapOf(other), shardId: other };
    const vestingState = await drop.vestingOf({ ...leaf, shardId: other });
    await refuse({ change: { ...change, vestingState } }, distributor.DISTRIBUTOR_ERROR__SHARD_ID_MISMATCH);
    await refuse({ schedule: MATURE }, distributor.DISTRIBUTOR_ERROR__UNEXPECTED_SCHEDULE);

    // The signature names who gets the tokens, so nobody can take it for themselves.
    const { address: thief } = await drop.chain.newKey();
    const { beneficiary, claim } = await claimOf(1);
    const { address } = leaf;
    const signature = signClaim(claimantOf(1), { address, beneficiary, commitment: drop.commitment });
    const stolen = await drop.claim(leaf, { beneficiary: thief, change: { signature } });
    await drop.refused(stolen, distributor.DISTRIBUTOR_ERROR__INVALID_PROOF);
    const twin = await drop.claim(leaf, { beneficiary, change: { signature: otherSignature(signature) } });
    await drop.refused(twin, distributor.DISTRIBUTOR_ERROR__INVALID_SIGNATURE);

    await drop.send(claim);
    expect(await tokensOf(beneficiary)).toBe(700n);
  });

  it('is refused when the list has more leaves than the bitmap has room for', async () => {
    const entry = entryOf(1, { leafIndex: 8, liquid: 700n });
    const counts = Array.from({ length: 128 }, (_, shard) => (shard === shardOf(entry.address) ? 1 : 0));
    drop = await Drop.open([entry], TOTAL, counts);
    await drop.refused((await claimOf(1)).claim, distributor.DISTRIBUTOR_ERROR__LEAF_INDEX_OUT_OF_RANGE);
  });

  it('is refused when both parts together are more than a u64', async () => {
    const entry = { ...lockedEntry(1, MATURE), liquid: U64_MAX };
    drop = await Drop.open([entry], TOTAL);
    const { claim } = await claimOf(1, { schedule: MATURE });
    await drop.refused(claim, distributor.DISTRIBUTOR_ERROR__ARITHMETIC_OVERFLOW);
  });
});

describeDrop('T3/distributor/vesting', () => {
  it('pays the locked part second by second, and the last payment closes the account', async () => {
    drop = await Drop.open([lockedEntry(1, SCHEDULE, 50n)], TOTAL);
    const { chain } = drop;
    const leaf = drop.leaf(0);
    const { leafIndex, shardId } = leaf;
    const { signer: rentPayer } = await chain.newWallet(0n);
    const { beneficiary, claim } = await claimOf(1, { rentPayer, schedule: SCHEDULE });
    const landed = await drop.send(claim, [chain.authority.signer, rentPayer]);
    const claimed = { beneficiary, folded: false, leafIndex, liquidAmount: 50n, lockedAmount: 1_000n, shardId };
    expect(drop.events(landed)).toMatchObject([{ data: claimed, name: 'LeafClaimed' }]);
    expect(await tokensOf(beneficiary)).toBe(50n);

    const vesting = await drop.vestingOf(leaf);
    const { address: bech32Address, publicKey: compressedPublicKey } = leaf;
    const state = {
      bech32Address,
      beneficiary,
      compressedPublicKey,
      rentPayer: rentPayer.address,
      schedule: SCHEDULE,
      total: 1_000n,
      withdrawn: 0n,
    };
    expect(await drop.read(vesting, distributor.getVestingStateDecoder())).toMatchObject(state);

    const withdraw = await withdrawal(beneficiary, rentPayer.address);
    await drop.refused(withdraw, distributor.DISTRIBUTOR_ERROR__WITHDRAWABLE_ZERO);
    const rent = chain.lamportsOf(vesting);
    const before = chain.lamportsOf(rentPayer.address);
    chain.wait(10);
    // 1,000 over three seconds, rounded: 333, 667 and 1,000 in all.
    for (const [amount, withdrawn] of [
      [333n, 333n],
      [334n, 667n],
    ] as const) {
      chain.wait(1);
      const data = { amount, beneficiary, closed: false, leafIndex, shardId };
      expect(drop.events(await drop.send(withdraw))).toMatchObject([{ data, name: 'VestedWithdrawn' }]);
      expect(await drop.read(vesting, distributor.getVestingStateDecoder())).toMatchObject({ ...state, withdrawn });
      await drop.refused(withdraw, distributor.DISTRIBUTOR_ERROR__WITHDRAWABLE_ZERO);
    }
    chain.wait(1);
    const data = { amount: 333n, beneficiary, closed: true, leafIndex, shardId };
    expect(drop.events(await drop.send(withdraw))).toMatchObject([{ data, name: 'VestedWithdrawn' }]);
    expect(await tokensOf(beneficiary)).toBe(1_050n);
    expect(chain.capture([vesting])).toEqual([null]);
    expect(chain.lamportsOf(rentPayer.address) - before).toBe(rent);
  });

  it('pays everything at once when the time is over', async () => {
    drop = await Drop.open([lockedEntry(1, MATURE, 50n)], TOTAL);
    const { beneficiary, claim } = await claimOf(1, { schedule: MATURE });
    const landed = await drop.send(claim);
    expect(drop.events(landed)).toMatchObject([{ data: { folded: true, lockedAmount: 1_000n }, name: 'LeafClaimed' }]);
    expect(await tokensOf(beneficiary)).toBe(1_050n);
    expect(drop.chain.capture([await drop.vestingOf(drop.leaf(0))])).toEqual([null]);
  });

  it('needs the schedule that the list names, and one that makes sense', async () => {
    const senseless = { ...SCHEDULE, endAt: SCHEDULE.startAt };
    drop = await Drop.open([lockedEntry(1, SCHEDULE), lockedEntry(2, senseless)], TOTAL);
    const seedOf = (index: number): number => (drop.leaf(index).address === claimantOf(1).address ? 1 : 2);
    const [right, wrong] = seedOf(0) === 1 ? [0, 1] : [1, 0];
    const without = await claimOf(1, {}, right);
    await drop.refused(without.claim, distributor.DISTRIBUTOR_ERROR__MISSING_SCHEDULE);
    const another = await claimOf(1, { schedule: { ...SCHEDULE, endAt: NOW + 14n } }, right);
    await drop.refused(another.claim, distributor.DISTRIBUTOR_ERROR__SCHEDULE_HASH_MISMATCH);
    const invalid = await claimOf(2, { schedule: senseless }, wrong);
    await drop.refused(invalid.claim, distributor.DISTRIBUTOR_ERROR__INVALID_SCHEDULE);
  });
});

describeDrop('T3/distributor/schedule-buffer', () => {
  const PERIODS = Array.from({ length: 200 }, (_, i) => ({ amount: BigInt(i + 1), lengthSeconds: 10n }));
  const LONG = {
    endAt: NOW + 2_001n,
    kind: Periodic,
    periods: PERIODS,
    startAt: NOW + 1n,
    total: PERIODS.reduce((sum, { amount }) => sum + amount, 0n),
  };

  it('takes a schedule that is too long for one transaction, and is closed by the claim', async () => {
    const { bytes, signer } = await begin(LONG);
    const { chain } = drop;
    const leaf = drop.leaf(0);
    const address = await bufferOf(signer.address);
    const read = (): Promise<distributor.ScheduleBuffer> => drop.read(address, distributor.getScheduleBufferDecoder());

    await drop.send(await stage(signer).init(bytes.length));
    const empty = { finalized: false, rentPayer: signer.address, scheduleBytes: new Uint8Array(bytes.length) };
    expect(await read()).toMatchObject(empty);
    for (let offset = 0; offset < bytes.length; offset += 3_000) {
      await drop.send(await stage(signer).write(offset, bytes.slice(offset, offset + 3_000)));
    }
    expect(await read()).toMatchObject({ ...empty, scheduleBytes: bytes });
    const claimIt = (): Promise<Claim> => claimOf(1, { change: { scheduleBuffer: address }, rentPayer: signer });
    await drop.refused((await claimIt()).claim, distributor.DISTRIBUTOR_ERROR__BUFFER_NOT_FINALIZED);

    await drop.send(await stage(signer).finalize(keccak(bytes)));
    expect(await read()).toMatchObject({ finalized: true });
    const { beneficiary, claim } = await claimIt();
    await drop.send(claim);
    expect(chain.capture([address])).toEqual([null]);
    const vesting = await drop.read(await drop.vestingOf(leaf), distributor.getVestingStateDecoder());
    expect(vesting).toMatchObject({ beneficiary, schedule: LONG });

    // The first two periods of ten seconds are over: 1 + 2.
    chain.wait(22);
    await drop.send(await withdrawal(beneficiary, signer.address));
    expect(await tokensOf(beneficiary)).toBe(3n);
  });

  it('gives the rent back when it is given up', async () => {
    const { signer } = await begin(LONG);
    const { chain } = drop;
    const address = await bufferOf(signer.address);
    const [other] = [await chain.newWallet(0n)];
    await drop.send(await stage(signer).init(100));
    const rent = chain.lamportsOf(address);
    const before = chain.lamportsOf(signer.address);
    await drop.send(await stage(signer).abandon(), [other.signer, signer]);
    expect(chain.capture([address])).toEqual([null]);
    expect(chain.lamportsOf(signer.address) - before).toBe(rent);
  });

  it('refuses bytes outside, a wrong hash, and any change after the last step', async () => {
    const { bytes, signer } = await begin(SCHEDULE);
    const { finalize, init, write } = stage(signer);
    await drop.refused(await init(29 + 512 * 16 + 1), distributor.DISTRIBUTOR_ERROR__BUFFER_TOO_LARGE);
    await drop.send(await init(bytes.length));
    await drop.refused(await write(1, bytes), distributor.DISTRIBUTOR_ERROR__BUFFER_OUT_OF_RANGE);
    await drop.refused(await finalize(keccak(bytes)), distributor.DISTRIBUTOR_ERROR__BUFFER_DIGEST_MISMATCH);
    await drop.send([await write(0, bytes), await finalize(keccak(bytes))]);
    await drop.refused(await write(0, bytes), distributor.DISTRIBUTOR_ERROR__BUFFER_ALREADY_FINALIZED);
    await drop.refused(await finalize(keccak(bytes)), distributor.DISTRIBUTOR_ERROR__BUFFER_ALREADY_FINALIZED);

    const both = await claimOf(1, {
      change: { scheduleBuffer: await bufferOf(signer.address) },
      rentPayer: signer,
      schedule: SCHEDULE,
    });
    await drop.refused(both.claim, distributor.DISTRIBUTOR_ERROR__UNEXPECTED_SCHEDULE);
  });

  it('refuses the buffer of another leaf, and bytes that are no schedule', async () => {
    const garbage = new Uint8Array(29).fill(255);
    drop = await Drop.open([entryOf(1, { locked: 1_000n, scheduleHash: keccak(garbage) })], TOTAL);
    const { signer } = drop.chain.authority;
    const { leafIndex, shardId } = drop.leaf(0);
    const steps = async (leaf: { leafIndex: number; shardId: number }): Promise<Address> => {
      const { finalize, init, write } = stage(signer, leaf);
      await drop.send([await init(garbage.length), await write(0, garbage), await finalize(keccak(garbage))]);
      return (await distributor.findScheduleBufferPda({ ...leaf, rentPayer: signer.address }))[0];
    };
    const foreign = await claimOf(1, { change: { scheduleBuffer: await steps({ leafIndex: 9, shardId }) } });
    await drop.refused(foreign.claim, distributor.DISTRIBUTOR_ERROR__BUFFER_SEEDS_MISMATCH);
    const senseless = await claimOf(1, { change: { scheduleBuffer: await steps({ leafIndex, shardId }) } });
    await drop.refused(senseless.claim, distributor.DISTRIBUTOR_ERROR__INVALID_SCHEDULE_BYTES);
  });
});

/** A chain with one claim that is locked, and who pays for the buffer. */
async function begin(schedule: Schedule): Promise<{ readonly bytes: Uint8Array; readonly signer: KeyPairSigner }> {
  drop = await Drop.open([lockedEntry(1, schedule)], TOTAL);
  return { bytes: scheduleBytes(schedule), signer: drop.chain.authority.signer };
}

async function bufferOf(rentPayer: Address): Promise<Address> {
  const { leafIndex, shardId } = drop.leaf(0);
  return (await distributor.findScheduleBufferPda({ leafIndex, rentPayer, shardId }))[0];
}

/** The steps that write a schedule beforehand. */
function stage(
  rentPayer: KeyPairSigner,
  { leafIndex, shardId }: { readonly leafIndex: number; readonly shardId: number } = drop.leaf(0),
): {
  readonly abandon: () => Promise<Instruction>;
  readonly finalize: (digest: Uint8Array) => Promise<Instruction>;
  readonly init: (scheduleLen: number) => Promise<Instruction>;
  readonly write: (offset: number, bytes: Uint8Array) => Promise<Instruction>;
} {
  const leaf = { leafIndex, rentPayer, shardId };
  return {
    abandon: () => distributor.getStageAbandonInstructionAsync(leaf),
    finalize: (digest) => distributor.getStageFinalizeInstructionAsync({ ...leaf, digest }),
    init: (scheduleLen) => distributor.getStageInitInstructionAsync({ ...leaf, scheduleLen }),
    write: (offset, bytes) => distributor.getStageWriteInstructionAsync({ ...leaf, bytes, offset }),
  };
}

/** Anybody may send it: the tokens go to whom the claim named. */
function withdrawal(beneficiary: Address, rentRecipient: Address): Promise<Instruction> {
  const { chain, vault } = drop;
  const { leafIndex, shardId } = drop.leaf(0);
  return distributor.getWithdrawVestedInstructionAsync({
    beneficiary,
    leafIndex,
    mint: chain.mint,
    payer: chain.authority.signer,
    rentRecipient,
    shardId,
    vault,
  });
}
