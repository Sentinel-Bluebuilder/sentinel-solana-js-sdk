// The distributor from its first setting to a claim, on a real RPC server: a new local chain with the program of the public
// source. It can be set up once only on a chain, so this file runs once on each.
import { generateKeyPairSigner, type Instruction } from '@solana/kit';
import { beforeAll, describe, expect, it } from 'vitest';

import { findProgramDataAddress } from '../../src/core/pda.js';
import * as distributor from '../../src/generated/distributor/index.js';
import { Sender } from '../../src/index.js';
import { newSentinel } from '../../src/sdk/sdk.js';
import type { SendOptions } from '../support/chain.js';
import { Drop, entryOf, type DropChain } from '../support/drop.js';
import { claimantOf } from '../support/ledger.js';
import { HAS_CHAIN, openLocalChain } from '../support/local-lab.js';
import { createMint, createTokenAccount } from '../support/token.js';

const LIQUID = 700n;
const MINT_BYTES = 82n;
const TOTAL = 1_000_000n;

let drop: Drop<DropChain>;

describe.skipIf(!HAS_CHAIN)('T5/local-distributor', { timeout: 180_000 }, () => {
  beforeAll(async () => {
    const { client, network: first, owner } = await openLocalChain();
    const mint = await generateKeyPairSigner();
    const network = { ...first, mint: mint.address };
    const { read } = newSentinel({ network, rpc: client.rpc });
    const sender = new Sender({ client, network });
    const send = (instructions: readonly Instruction[], { payer, signers = [] }: SendOptions): Promise<Sent> =>
      sender.send(payer, instructions, { signers });
    const rent = await client.rpc.getMinimumBalanceForRentExemption(MINT_BYTES).send();
    await send([...createMint(mint, owner, () => rent), await createTokenAccount(owner, owner.address, mint.address)], {
      payer: owner,
    });
    const chain: DropChain = {
      authority: { address: owner.address, signer: owner, token: await read.associatedTokenAddress(owner.address) },
      client: read,
      fail: async (instructions, options) => {
        const error: unknown = await send(instructions, options).then(
          () => undefined,
          (reason: unknown) => reason,
        );
        if (error instanceof Error) return error;
        throw new Error('the transaction landed');
      },
      mint: mint.address,
      send,
    };
    drop = await Drop.on(chain, await findProgramDataAddress(distributor.DISTRIBUTOR_PROGRAM_ADDRESS));
  }, 120_000);

  it('is set up in many transactions, becomes final, and pays a claim once', async () => {
    const { chain } = drop;
    await drop.setUp(drop.ledger([entryOf(1, { liquid: LIQUID })]), TOTAL);
    expect(await drop.config()).toMatchObject({ finalized: false, mint: chain.mint, totalClaimable: TOTAL });
    await drop.send(await drop.finalize());
    expect(await drop.config()).toMatchObject({ finalized: true, rootsCommitment: drop.commitment });

    const { address: beneficiary } = await generateKeyPairSigner();
    const claim = await drop.claim(drop.leaf(0), { beneficiary, by: claimantOf(1) });
    const landed = await drop.send(claim);
    expect(drop.events(landed)).toMatchObject([{ data: { beneficiary, liquidAmount: LIQUID }, name: 'LeafClaimed' }]);
    const [info] = await chain.client.accountInfos([await chain.client.associatedTokenAddress(beneficiary)]);
    const data = Uint8Array.from(info?.data ?? []);
    expect(new DataView(data.buffer).getBigUint64(64, true)).toBe(LIQUID);

    const again = await chain.fail([claim], { payer: chain.authority.signer });
    const code = distributor.DISTRIBUTOR_ERROR__LEAF_ALREADY_CLAIMED;
    expect(codesOf(again)).toContain(code);
  });
});

type Sent = Awaited<ReturnType<Sender['send']>>;

/** The codes of an error and of everything that caused it. */
function codesOf(error: unknown): readonly unknown[] {
  const codes: unknown[] = [];
  for (let one = error; one instanceof Error; one = one.cause) if ('code' in one) codes.push(one.code);
  return codes;
}
