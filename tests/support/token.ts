// The few Token-2022 instructions that a test chain needs to have a token and wallets with some of it.
import {
  AccountRole,
  getAddressEncoder,
  getStructEncoder,
  getU32Encoder,
  getU64Encoder,
  type Address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit';

import { findAssociatedTokenAddress } from '../../src/core/pda.js';

// eslint-disable-next-line sentinel/no-address -- the same on every network
const ASSOCIATED_TOKEN_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL' as Address;
const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address;
// eslint-disable-next-line sentinel/no-address -- the same on every network
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' as Address;
// The token program before that.
// eslint-disable-next-line sentinel/no-address -- the same on every network
export const CLASSIC_TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as Address;
export const DECIMALS = 6;
export const LOOSE_ACCOUNT_BYTES = 165;
const MINT_BYTES = 82;
// With one extension that has no content.
const NON_TRANSFERABLE_MINT_BYTES = 170;

export interface MintKind {
  readonly canFreeze?: boolean;
  readonly decimals?: number;
  /** An extension that the program does not allow. */
  readonly isNonTransferable?: boolean;
  /** The program that owns the mint. */
  readonly program?: Address;
}

/** Lets somebody take tokens from the account of the signer. */
export function approve(
  mint: Address,
  {
    account,
    amount,
    delegate,
    owner,
  }: { account: Address; amount: bigint; delegate: Address; owner: TransactionSigner },
): Instruction {
  return {
    accounts: [
      { address: account, role: AccountRole.WRITABLE },
      { address: mint, role: AccountRole.READONLY },
      { address: delegate, role: AccountRole.READONLY },
      signer(owner, false),
    ],
    data: Uint8Array.of(13, ...getU64Encoder().encode(amount), DECIMALS),
    programAddress: TOKEN_2022,
  } as Instruction;
}

/** Closes an empty token account. */
export function closeTokenAccount(account: Address, owner: TransactionSigner): Instruction {
  return {
    accounts: [
      { address: account, role: AccountRole.WRITABLE },
      { address: owner.address, role: AccountRole.WRITABLE },
      signer(owner, false),
    ],
    data: Uint8Array.of(9),
    programAddress: TOKEN_2022,
  } as Instruction;
}

/** Makes a mint whose authority may still make tokens. */
export function createMint(
  mint: TransactionSigner,
  authority: TransactionSigner,
  rentOf: (space: bigint) => bigint,
  { canFreeze = false, decimals = DECIMALS, isNonTransferable = false, program = TOKEN_2022 }: MintKind = {},
): Instruction[] {
  const space = isNonTransferable ? NON_TRANSFERABLE_MINT_BYTES : MINT_BYTES;
  const account = getStructEncoder([
    ['kind', getU32Encoder()],
    ['lamports', getU64Encoder()],
    ['space', getU64Encoder()],
    ['owner', getAddressEncoder()],
  ]).encode({ kind: 0, lamports: rentOf(BigInt(space)), owner: program, space });
  const key = getAddressEncoder().encode(authority.address);
  const rules = Uint8Array.of(20, decimals, ...key, ...(canFreeze ? [1, ...key] : [0]));
  const accounts = [{ address: mint.address, role: AccountRole.WRITABLE }];
  return [
    {
      accounts: [signer(authority, true), signer(mint, true)],
      data: account,
      programAddress: SYSTEM_PROGRAM,
    } as Instruction,
    ...(isNonTransferable ? [{ accounts, data: Uint8Array.of(32), programAddress: program }] : []),
    { accounts, data: rules, programAddress: program },
  ];
}

/** Makes a token account at an address of its own. Unlike the usual ones, it can get another owner. */
export function createLooseTokenAccount(
  account: TransactionSigner,
  owner: TransactionSigner,
  { mint, rent }: { mint: Address; rent: bigint },
): Instruction[] {
  const create = getStructEncoder([
    ['kind', getU32Encoder()],
    ['lamports', getU64Encoder()],
    ['space', getU64Encoder()],
    ['owner', getAddressEncoder()],
  ]).encode({ kind: 0, lamports: rent, owner: TOKEN_2022, space: LOOSE_ACCOUNT_BYTES });
  return [
    {
      accounts: [signer(owner, true), signer(account, true)],
      data: create,
      programAddress: SYSTEM_PROGRAM,
    } as Instruction,
    {
      accounts: [
        { address: account.address, role: AccountRole.WRITABLE },
        { address: mint, role: AccountRole.READONLY },
      ],
      data: Uint8Array.of(18, ...getAddressEncoder().encode(owner.address)),
      programAddress: TOKEN_2022,
    },
  ];
}

/** Freezes a token account, and gives up the right to. */
export function freezeForever(mint: Address, account: Address, authority: TransactionSigner): Instruction[] {
  return [
    {
      accounts: [
        { address: account, role: AccountRole.WRITABLE },
        { address: mint, role: AccountRole.READONLY },
        signer(authority, false),
      ],
      data: Uint8Array.of(10),
      programAddress: TOKEN_2022,
    } as Instruction,
    {
      accounts: [{ address: mint, role: AccountRole.WRITABLE }, signer(authority, false)],
      data: Uint8Array.of(6, 1, 0),
      programAddress: TOKEN_2022,
    } as Instruction,
  ];
}
/** Makes the token account of an owner. */
export async function createTokenAccount(
  payer: TransactionSigner,
  owner: Address,
  mint: Address,
): Promise<Instruction> {
  const [account] = await findAssociatedTokenAddress({ mint, owner, tokenProgram: TOKEN_2022 });
  return {
    accounts: [
      signer(payer, true),
      { address: account, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_2022, role: AccountRole.READONLY },
    ],
    data: Uint8Array.of(1),
    programAddress: ASSOCIATED_TOKEN_PROGRAM,
  } as Instruction;
}

/** Makes tokens. */
export function mintTo(
  mint: Address,
  account: Address,
  by: { amount: bigint; authority: TransactionSigner },
): Instruction {
  return {
    accounts: [
      { address: mint, role: AccountRole.WRITABLE },
      { address: account, role: AccountRole.WRITABLE },
      signer(by.authority, false),
    ],
    data: Uint8Array.of(7, ...getU64Encoder().encode(by.amount)),
    programAddress: TOKEN_2022,
  } as Instruction;
}

/** Gives up the right to make tokens. */
export function sealMint(mint: Address, authority: TransactionSigner): Instruction {
  return {
    accounts: [{ address: mint, role: AccountRole.WRITABLE }, signer(authority, false)],
    data: Uint8Array.of(6, 0, 0),
    programAddress: TOKEN_2022,
  } as Instruction;
}

/** Sends SOL to any address. */
export function sendSol(from: TransactionSigner, to: Address, amount: bigint): Instruction {
  return {
    accounts: [signer(from, true), { address: to, role: AccountRole.WRITABLE }],
    data: Uint8Array.of(2, 0, 0, 0, ...getU64Encoder().encode(amount)),
    programAddress: SYSTEM_PROGRAM,
  } as Instruction;
}
/** Changes who may close a token account (3), or who owns it (2). */
export function setAccountAuthority(
  account: Address,
  owner: TransactionSigner,
  { authority, kind }: { authority: Address; kind: 2 | 3 },
): Instruction {
  return {
    accounts: [{ address: account, role: AccountRole.WRITABLE }, signer(owner, false)],
    data: Uint8Array.of(6, kind, 1, ...getAddressEncoder().encode(authority)),
    programAddress: TOKEN_2022,
  } as Instruction;
}

/** Moves tokens from the account of the signer. */
export function transferTokens(
  mint: Address,
  { amount, from, owner, to }: { amount: bigint; from: Address; owner: TransactionSigner; to: Address },
): Instruction {
  return {
    accounts: [
      { address: from, role: AccountRole.WRITABLE },
      { address: mint, role: AccountRole.READONLY },
      { address: to, role: AccountRole.WRITABLE },
      signer(owner, false),
    ],
    data: Uint8Array.of(12, ...getU64Encoder().encode(amount), DECIMALS),
    programAddress: TOKEN_2022,
  } as Instruction;
}

function signer(of: TransactionSigner, isWritable: boolean): object {
  const role = isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER;
  return { address: of.address, role, signer: of };
}
