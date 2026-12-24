// Lets the program take tokens of an owner, up to a limit, and takes that back.
//
// It is needed when somebody else pays with the tokens of an owner, for example a second device with a key of its own.
// The owner then does two things: `user.openGrant` says who may do what, and the approval here says how much the program
// may take from the wallet for all of them together. An owner who signs for himself needs neither.
import { AccountRole, getU64Encoder } from '@solana/kit';
import type { AccountSignerMeta, Address, Instruction, TransactionSigner } from '@solana/kit';
import type { Client } from 'sentinel-solana-js-sdk';
import { findConfigPda } from 'sentinel-solana-js-sdk/dvpn';

const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' as Address;
// The numbers of these instructions in the token program.
const APPROVE = 4;
const REVOKE = 5;

/**
 * Lets the program take at most `limit`, in base units. It is a limit and no payment: the tokens stay in the wallet, and
 * each payment by somebody else makes the limit smaller.
 *
 * A token account has one approval only. A new one takes the place of the old one and is not added to it, also when the
 * old one was for another program.
 */
export async function approve(read: Client, owner: TransactionSigner, limit: bigint): Promise<Instruction> {
  const [config] = await findConfigPda({ programAddress: read.network.programId });
  return {
    accounts: [
      { address: await read.associatedTokenAddress(owner.address), role: AccountRole.WRITABLE },
      { address: config, role: AccountRole.READONLY },
      signerOf(owner),
    ],
    data: Uint8Array.of(APPROVE, ...getU64Encoder().encode(limit)),
    programAddress: TOKEN_2022_PROGRAM,
  };
}

/**
 * Takes the approval back, whoever it was for. What was paid before stays paid, and the grants stay: until they are
 * closed or changed, they can still use what the program holds for the owner.
 */
export async function revoke(read: Client, owner: TransactionSigner): Promise<Instruction> {
  return {
    accounts: [
      { address: await read.associatedTokenAddress(owner.address), role: AccountRole.WRITABLE },
      signerOf(owner),
    ],
    data: Uint8Array.of(REVOKE),
    programAddress: TOKEN_2022_PROGRAM,
  };
}

function signerOf(owner: TransactionSigner): AccountSignerMeta {
  return { address: owner.address, role: AccountRole.READONLY_SIGNER, signer: owner };
}
