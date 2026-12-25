import { getAddressEncoder, isSignerRole } from '@solana/kit';
import type {
  AccountMeta,
  AccountSignerMeta,
  Address,
  Instruction,
  ReadonlyUint8Array,
  Transaction,
  TransactionSigner,
} from '@solana/kit';

import { untilAborted } from '../core/wait.js';
import { findCause, messageOf, wrapError } from '../core/wrap-error.js';
import { TransactionTooLargeError } from './errors.js';

const FEE_PAYER_ERRORS: readonly unknown[] = ['AccountNotFound', 'InsufficientFundsForFee', 'InvalidAccountForFee'];

/** The paymaster quoted another number of instructions than it had announced. */
export class FeeTransferMismatchError extends Error {
  override readonly name = 'FeeTransferMismatchError';

  constructor(quoted: number, placeholders: number) {
    super(
      `fee transfer instruction count mismatch: quoted ${quoted.toString()} for ${placeholders.toString()} placeholders`,
    );
  }
}

/**
 * The promise of a paymaster that nobody has the transaction, for example because its only request never reached a
 * server. `sign` throws it, and only then may the user pay instead. It counts only when it is the error itself, not a
 * cause of one. Never throw it after any request with the transaction has left: the user could pay twice. A paymaster
 * that puts others together must not pass on the one of a later paymaster when it has asked an earlier one to sign.
 */
export class NotHandedOverError extends Error {
  override readonly name = 'NotHandedOverError';

  constructor(cause: unknown) {
    super(`nobody has the transaction: ${messageOf(cause)}`, { cause });
  }
}

/** The paymaster could not do its part. Nothing was sent. */
export class PaymasterFailedError extends Error {
  override readonly name = 'PaymasterFailedError';

  constructor(cause: unknown) {
    super(`paymaster failed: ${messageOf(cause)}`, { cause });
  }
}

/** The paymaster gave back another transaction than the one that the user signed. */
export class PaymasterMessageChangedError extends Error {
  override readonly name = 'PaymasterMessageChangedError';

  constructor() {
    super('paymaster message changed');
  }
}

/** A signature is missing or wrong after the paymaster signed. */
export class PaymasterSignatureError extends Error {
  override readonly name = 'PaymasterSignatureError';

  constructor(address: Address) {
    super(`paymaster signature mismatch: ${address}`);
  }
}

/** An instruction needs the signature of a key that nobody here has. */
export class UnknownSignerError extends Error {
  override readonly name = 'UnknownSignerError';

  constructor(address: Address) {
    super(`unknown signer ${address}`);
  }
}

/** How a paymaster is paid back in tokens. */
export interface FeeTransfer {
  /** Stand in for the real transfer until it is quoted. */
  readonly instructions: readonly Instruction[];
  quote(transaction: Transaction, signal?: AbortSignal): Promise<FeeQuote>;
}

/** What a paymaster asks for one transaction. */
export interface FeeQuote {
  readonly fee: TokenFee;
  readonly instructions: readonly Instruction[];
}

/** Pays the network fee, and the rent of new accounts, in place of the user. */
export interface Paymaster {
  /** The user pays when the paymaster fails. */
  readonly fallsBack: boolean;
  address(signal?: AbortSignal): Promise<Address>;
  /** Undefined when the paymaster asks for nothing. */
  feeTransfer(signer: Address, signal?: AbortSignal): Promise<FeeTransfer | undefined>;
  /**
   * The user has signed already, so a failure of this call leaves the outcome open. Only a `NotHandedOverError` says
   * that nobody has the transaction. A wrong one can make two payments.
   *
   * It is best to sign only. If you also send the transaction yourself, give back the very signature that you sent: one
   * key can make many good signatures for a message, and a payment under another one looks as if it had expired.
   */
  sign(transaction: Transaction, signal?: AbortSignal): Promise<Transaction>;
}

/** What a paymaster takes, and in which token. */
export interface TokenFee {
  readonly baseUnits: bigint;
  readonly feeToken: Address;
}

/** What `blamesPaymaster` has to know about the simulated transaction. */
export interface ProbedInstructions {
  /** The first instruction that pays the paymaster back. */
  readonly firstFeeTransfer: number;
  readonly instructions: readonly Instruction[];
  readonly payer: Address;
  readonly rentPayer: Address | undefined;
}

type SignerMeta = AccountMeta | AccountSignerMeta;

/** Asks the paymaster while it has no signature of the user, so after every failure the user may pay instead. */
export async function askPaymaster<T>(
  signal: AbortSignal | undefined,
  doing: string,
  ask: () => Promise<T> | T,
): Promise<T> {
  try {
    return await untilAborted(signal, ask);
  } catch (error) {
    throw new PaymasterFailedError(wrapError(doing, error));
  }
}

/** Tells whether the paymaster is the reason why a simulation failed. */
export function blamesPaymaster(txError: unknown, probe: ProbedInstructions): boolean {
  if (FEE_PAYER_ERRORS.includes(txError)) return true;
  if (typeof txError !== 'object' || txError === null) return false;

  if ('InsufficientFundsForRent' in txError) {
    const rent = txError.InsufficientFundsForRent as { readonly account_index?: unknown } | null;
    return Number(rent?.account_index ?? -1) === 0;
  }
  if (!('InstructionError' in txError) || !Array.isArray(txError.InstructionError)) return false;

  const index = Number(txError.InstructionError[0]);
  const instruction = probe.instructions[index];
  if (instruction === undefined) return false;
  return index >= probe.firstFeeTransfer || isSignedBy(probe, instruction);
}

/** Marks an error as the paymaster's when its part made the transaction too large. */
export function markOversizeFailed(paymaster: Paymaster | undefined, error: unknown): unknown {
  return findCause(error, TransactionTooLargeError) === undefined ? error : markPaymasterFailed(paymaster, error);
}

/** Marks an error as the paymaster's, when there is one. */
export function markPaymasterFailed(paymaster: Paymaster | undefined, error: unknown): unknown {
  return paymaster === undefined ? error : new PaymasterFailedError(error);
}

/** Asks how the paymaster wants to be paid back. */
export async function resolveFeeTransfer(
  paymaster: Paymaster | undefined,
  signer: Address,
  signal?: AbortSignal,
): Promise<FeeTransfer | undefined> {
  return askPaymaster(signal, 'fetching fee transfer', () => paymaster?.feeTransfer(signer, signal));
}

/** Gives the address that pays the network fee. */
export async function resolvePayer(
  paymaster: Paymaster | undefined,
  signer: Address,
  signal?: AbortSignal,
): Promise<Address> {
  if (paymaster === undefined) return signer;
  return askPaymaster(signal, 'fetching address', () => paymaster.address(signal));
}

/**
 * Tells whether the user may pay instead. After an abort nobody pays. Only the error itself counts and not its causes:
 * we put our own on the outside, and what a wallet or a server throws, whatever its class, stands behind another one.
 */
export function shouldFallBack(paymaster: Paymaster | undefined, error: unknown, signal?: AbortSignal): boolean {
  return paymaster?.fallsBack === true && signal?.aborted !== true && error instanceof PaymasterFailedError;
}

/**
 * The same instructions with the user in the place of the paymaster. An instruction that opens an account also names in
 * its data who gets the rent back: that has to be the one who pays it.
 */
export function toSelfPaid(
  instructions: readonly Instruction[],
  signers: readonly [TransactionSigner, ...TransactionSigner[]],
  rentPayer: Address | undefined,
): readonly Instruction[] {
  const [signer] = signers;
  const held = new Set<Address>(signers.map(({ address }) => address));

  const isRentPayer = ({ address, role }: AccountMeta): boolean =>
    address === rentPayer && isSignerRole(role) && !held.has(address);
  const replace = (account: SignerMeta): SignerMeta => {
    if (isRentPayer(account)) return { address: signer.address, role: account.role };
    if (!isSignerRole(account.role) || held.has(account.address) || 'signer' in account) return account;
    throw new UnknownSignerError(account.address);
  };
  return instructions.map((instruction) => {
    const { accounts, data } = instruction;
    if (accounts === undefined) return instruction;
    const replaced = accounts.map((account) => ('lookupTableAddress' in account ? account : replace(account)));
    const paysRent = accounts.some((account) => !('lookupTableAddress' in account) && isRentPayer(account));
    if (data === undefined || rentPayer === undefined || !paysRent) return { ...instruction, accounts: replaced };
    return { ...instruction, accounts: replaced, data: replaceAddress(data, rentPayer, signer.address) };
  });
}

/** The paymaster signs the whole transaction, so a failure of any instruction that names it is its failure. */
function isSignedBy({ instructions, payer, rentPayer }: ProbedInstructions, instruction: Instruction): boolean {
  if (rentPayer === undefined) return false;
  const names = instruction.accounts?.some(({ address }) => address === rentPayer) === true;
  const signs = instructions.some(({ accounts }) =>
    accounts?.some(({ address, role }) => address === rentPayer && isSignerRole(role)),
  );
  return names && (signs || payer === rentPayer);
}

/** Puts one address in the place of another, wherever it is. No other 32 bytes are equal to an address by chance. */
function replaceAddress(data: ReadonlyUint8Array, from: Address, to: Address): Uint8Array {
  const encoder = getAddressEncoder();
  const [wanted, other] = [encoder.encode(from), encoder.encode(to)];
  const changed = new Uint8Array(data);
  for (let at = 0; at + wanted.length <= changed.length; at += 1) {
    if (wanted.every((byte, i) => changed[at + i] === byte)) changed.set(other, at);
  }
  return changed;
}
