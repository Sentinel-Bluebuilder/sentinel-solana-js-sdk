import {
  addSignersToTransactionMessage,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64Decoder,
  getBase64EncodedWireTransaction,
  getCompiledTransactionMessageDecoder,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  getTransactionMessageSize,
  getTransactionMessageSizeLimit,
  isWritableRole,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageComputeUnitPrice,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLoadedAccountsDataSizeLimit,
  setTransactionMessagePriorityFeeLamports,
  verifySignature,
} from '@solana/kit';
import type {
  Address,
  Blockhash,
  Instruction,
  SignatureBytes,
  Transaction,
  TransactionMessage,
  TransactionMessageWithBlockhashLifetime,
  TransactionMessageWithFeePayer,
  TransactionSigner,
} from '@solana/kit';

import { decodeTxError } from '../core/tx-error.js';
import { abortable, sleep, untilAborted } from '../core/wait.js';
import { inStep, messageOf, wrapError } from '../core/wrap-error.js';
import type { NetworkName } from '../version/version.js';
import { isAboveZero, present } from './confirm.js';
import type { SendContext, SignedTransaction } from './confirm.js';
import {
  BlockhashExpiredError,
  EmptyAnswerError,
  TooManyAccountsError,
  TransactionTooLargeError,
  TransientRpcError,
} from './errors.js';
import {
  askPaymaster,
  blamesPaymaster,
  FeeTransferMismatchError,
  markOversizeFailed,
  markPaymasterFailed,
  NotHandedOverError,
  PaymasterFailedError,
  PaymasterMessageChangedError,
  PaymasterSignatureError,
  resolveFeeTransfer,
  resolvePayer,
} from './paymaster.js';
import type { FeeTransfer, Paymaster, TokenFee } from './paymaster.js';
import { estimatePriorityFee, MICRO_LAMPORTS_PER_LAMPORT } from './priority-fee.js';
import type { PriorityFeeSample } from './priority-fee.js';
import { programError } from './program-error.js';
import { isTransient, namesBlockhash } from './rpc-failure.js';
import { claimMessage, forgetExpired } from './used-messages.js';

const FRESH_BLOCKHASH_ATTEMPTS = 20;
const FRESH_BLOCKHASH_INTERVAL_MS = 500;
const MAX_ACCOUNTS_V1 = 64;
const MAX_COMPUTE_UNITS = 1_400_000;
const MIN_COMPUTE_UNITS = 5_000;
// Fits a signed column of 64 bits, where an app may keep its records.
const NEVER_REACHED = 0x7fff_ffff_ffff_ffffn;
const PERCENT = 100;

// Stands in for a blockhash while the transaction is only simulated: the server puts its own there.
const NO_BLOCKHASH = { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 0n };

/**
 * The paymaster has what the user signed and could send it; the cause says what went wrong then. It has a class of its
 * own, which no app can get at: an error of the app may be an `IndeterminateError` too, about another payment.
 */
export class HandedOverError extends Error {
  override readonly name = 'HandedOverError';

  constructor(cause: unknown) {
    super(`the paymaster has the transaction: ${messageOf(cause)}`, { cause });
  }
}

/**
 * A read before the send failed. Only `prepare` makes it, and it comes out of `prepare` as it is, so what it says about
 * another try is about this send: an error of the app, whatever its class, is never at this place.
 */
export class ReadFailedError extends Error {
  override readonly name = 'ReadFailedError';
  /** Another try with a new blockhash, or a little later, may work. */
  readonly again: boolean;

  constructor(doing: string, error: unknown) {
    const cause = classifyPreparation(error);
    super(`${doing}: ${messageOf(cause)}`, { cause });
    this.again = cause !== error;
  }
}

/** Everything that stays the same between the tries of one send. */
export interface Job {
  readonly computeUnitLimit: number | undefined;
  readonly context: SendContext;
  /** Names this send among all of the process. */
  readonly id: symbol;
  readonly instructions: readonly Instruction[];
  readonly network: NetworkName;
  readonly paymaster: Paymaster | undefined;
  readonly readFees: (accounts: readonly Address[]) => Promise<readonly PriorityFeeSample[]>;
  readonly rentPayer: Address | undefined;
  readonly signers: readonly [TransactionSigner, ...TransactionSigner[]];
  readonly version: 0 | 1;
}

/** A signed transaction, and what its receipt says about it. */
export interface PreparedTransaction extends SignedTransaction {
  readonly computeUnitLimit: number;
  readonly feePayer: Address;
  readonly simulatedLogs: readonly string[];
  readonly tokenFee: TokenFee | undefined;
}

/** A transaction before its limits are known. */
export interface Draft {
  readonly instructions: readonly Instruction[];
  readonly job: Job;
  readonly payer: Address;
}

/** What a transaction needs, from a simulation of it. */
export interface Estimate {
  readonly draft: Draft;
  /** The priority fee, in lamports. */
  readonly fee: bigint;
  readonly feeTransfer: FeeTransfer | undefined;
  readonly simulation: Simulation;
  readonly units: number;
}

/** What the server says about a transaction that it only ran. Any server may leave the numbers out. */
export interface Simulation {
  /** In the order of the balances. */
  readonly accounts: readonly Address[];
  readonly fee: bigint | null | undefined;
  readonly logs: readonly string[];
  readonly postBalances: readonly bigint[] | null | undefined;
  readonly preBalances: readonly bigint[] | null | undefined;
  readonly unitsConsumed: bigint | undefined;
}

interface Limits {
  readonly fee: bigint;
  readonly lifetime: TransactionMessageWithBlockhashLifetime['lifetimeConstraint'];
  readonly units: number;
}

type Message = TransactionMessage & TransactionMessageWithBlockhashLifetime & TransactionMessageWithFeePayer;

/** Finds out who pays, how many compute units it takes and what priority fee to offer. Nothing is signed. */
export async function estimate(job: Job): Promise<Estimate> {
  const { context, paymaster } = job;
  const { config, signal } = context;
  signal?.throwIfAborted();

  const [signer] = job.signers;
  const payer = await resolvePayer(paymaster, signer.address, signal);
  const feeTransfer = await resolveFeeTransfer(paymaster, signer.address, signal);
  const draft: Draft = { instructions: [...job.instructions, ...(feeTransfer?.instructions ?? [])], job, payer };

  const simulation = await simulate(draft, { fee: 0n, units: MAX_COMPUTE_UNITS });
  const consumed = Math.max(MIN_COMPUTE_UNITS, Number(simulation.unitsConsumed ?? 0n));
  const withMargin = consumed + Math.floor((consumed * config.computeUnitMarginPercent) / PERCENT);
  const units = job.computeUnitLimit ?? Math.min(withMargin, MAX_COMPUTE_UNITS);
  return { draft, fee: await resolvePriorityFee(draft, units), feeTransfer, simulation, units };
}

/** Simulates, prices, builds and signs a transaction. We send nothing; a `HandedOverError` says that others could. */
export async function prepare(job: Job): Promise<PreparedTransaction> {
  const { draft, fee, feeTransfer, simulation, units } = await estimate(job);
  const { message, tokenFee } = await buildFresh(draft, { fee, units }, feeTransfer);
  const transaction = await sign(message, draft);

  return {
    computeUnitLimit: units,
    feePayer: draft.payer,
    lastValidBlockHeight: lastValidHeight(transaction, message),
    programs: readPrograms(transaction),
    raw: getBase64EncodedWireTransaction(transaction),
    signature: getSignatureFromTransaction(transaction),
    simulatedLogs: simulation.logs,
    tokenFee,
  };
}

/** Lets the server run the transaction without a signature and without a trace. A refusal is an error. */
export async function simulate(draft: Draft, limits: Omit<Limits, 'lifetime'>): Promise<Simulation> {
  const { job } = draft;
  const { config, programIds, rpc, signal } = job.context;

  let probe: Message;
  try {
    probe = build(draft, { ...limits, lifetime: NO_BLOCKHASH });
  } catch (error) {
    throw markOversizeFailed(job.paymaster, error);
  }
  const transaction = compileTransaction(probe);
  const result = await read('simulating', async () => {
    const options = { commitment: config.commitment, encoding: 'base64', replaceRecentBlockhash: true } as const;
    const raw = getBase64EncodedWireTransaction(transaction);
    return present(present(await rpc.simulateTransaction(raw, options).send(abortable(signal))).value);
  });

  const logs = result.logs ?? [];
  const txError: unknown = result.err;
  if (txError !== null && txError !== undefined) {
    const decoded = decodeTxError(txError, logs, readPrograms(transaction));
    const failed = wrapError('simulation failed', programError(decoded, programIds));
    // Version 0 puts its limits in front, as instructions of their own.
    const added = probe.instructions.length - draft.instructions.length;
    const blamed = blamesPaymaster(txError, {
      firstFeeTransfer: added + job.instructions.length,
      instructions: probe.instructions,
      payer: draft.payer,
      rentPayer: job.rentPayer,
    });
    throw blamed ? markPaymasterFailed(job.paymaster, failed) : failed;
  }

  const { fee, postBalances, preBalances, unitsConsumed } = result;
  const { staticAccounts } = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  return { accounts: staticAccounts, fee, logs, postBalances, preBalances, unitsConsumed };
}

/** The accounts whose fees count: the payer first, then every written account once. */
export function writableAccounts(instructions: readonly Instruction[], payer: Address): readonly Address[] {
  const accounts = new Set<Address>([payer]);
  for (const instruction of instructions) {
    for (const { address, role } of instruction.accounts ?? []) {
      if (isWritableRole(role)) accounts.add(address);
    }
  }
  return [...accounts];
}

function build({ instructions, job, payer }: Draft, { fee, lifetime, units }: Limits): Message {
  const { config } = job.context;
  const limited = <T extends TransactionMessage>(message: T): T =>
    setTransactionMessageLoadedAccountsDataSizeLimit(
      config.loadedDataLimitBytes,
      setTransactionMessageComputeUnitLimit(units, message),
    );
  const filled = (empty: TransactionMessage): Message => {
    const message = pipe(
      empty,
      (message) => setTransactionMessageFeePayer(payer, message),
      (message) => setTransactionMessageLifetimeUsingBlockhash(lifetime, message),
      (message) => appendTransactionMessageInstructions(instructions, message),
    );
    return addSignersToTransactionMessage([...job.signers], message);
  };

  let message: Message;
  if (job.version === 1) {
    const empty = limited(createTransactionMessage({ version: 1 }));
    message = filled(fee === 0n ? empty : setTransactionMessagePriorityFeeLamports(fee, empty));
    checkAccounts(instructions, payer);
  } else {
    const empty = limited(createTransactionMessage({ version: 0 }));
    // Version 0 names a price per unit. Rounded down, so the fee never passes the cap.
    const price = (fee * MICRO_LAMPORTS_PER_LAMPORT) / BigInt(units);
    message = filled(price === 0n ? empty : setTransactionMessageComputeUnitPrice(price, empty));
  }

  const bytes = getTransactionMessageSize(message);
  const limit = Math.min(config.maxTransactionBytes, getTransactionMessageSizeLimit(message));
  if (bytes > limit) throw new TransactionTooLargeError(bytes, limit);
  return message;
}

/**
 * Builds with a new blockhash, read just before the signature so the transaction can live as long as possible. When
 * another send has used exactly the same message, it waits for the next blockhash: the chain takes a signature once.
 */
async function buildFresh(
  draft: Draft,
  limits: Omit<Limits, 'lifetime'>,
  feeTransfer: FeeTransfer | undefined,
): Promise<{ readonly message: Message; readonly tokenFee: TokenFee | undefined }> {
  const { context, id, network, paymaster } = draft.job;
  const { config, rpc, signal } = context;

  for (let attempt = 1; attempt <= FRESH_BLOCKHASH_ATTEMPTS; attempt += 1) {
    signal?.throwIfAborted();
    const lifetime = await read('fetching latest blockhash', async () => {
      const answer = await rpc.getLatestBlockhash({ commitment: config.commitment }).send(abortable(signal));
      return present(present(answer).value);
    });
    const { lastValidBlockHeight } = lifetime;
    // Without the height nobody could prove later that the payment has expired, or it would look so at once.
    if (!isAboveZero(lastValidBlockHeight)) throw new EmptyAnswerError();
    forgetExpired(network, lastValidBlockHeight);
    const built = await buildWithFeeTransfer(draft, { ...limits, lifetime }, feeTransfer).catch((error: unknown) => {
      throw markOversizeFailed(paymaster, error);
    });
    const message = getBase64Decoder().decode(compileTransaction(built.message).messageBytes);
    if (claimMessage({ id, lastValidBlockHeight, message, network })) return built;

    context.log('an equal transaction was sent with this blockhash; waiting for the next one');
    await sleep(FRESH_BLOCKHASH_INTERVAL_MS, signal);
  }
  throw new Error('an equal transaction was sent before, and the rpc server gives no newer blockhash');
}

async function buildWithFeeTransfer(
  draft: Draft,
  limits: Limits,
  feeTransfer: FeeTransfer | undefined,
): Promise<{ readonly message: Message; readonly tokenFee: TokenFee | undefined }> {
  const message = build(draft, limits);
  if (feeTransfer === undefined) return { message, tokenFee: undefined };

  const { signal } = draft.job.context;
  const placeholders = feeTransfer.instructions.length;
  const quote = await askPaymaster(signal, 'quoting fee transfer', () =>
    feeTransfer.quote(compileTransaction(message), signal),
  );
  if (quote.instructions.length !== placeholders) {
    throw new PaymasterFailedError(new FeeTransferMismatchError(quote.instructions.length, placeholders));
  }

  const instructions = [...draft.job.instructions, ...quote.instructions];
  return { message: build({ ...draft, instructions }, limits), tokenFee: quote.fee };
}

function checkAccounts(instructions: readonly Instruction[], payer: Address): void {
  const accounts = new Set<Address>([payer]);
  for (const { accounts: named = [], programAddress } of instructions) {
    accounts.add(programAddress);
    for (const { address } of named) accounts.add(address);
  }
  if (accounts.size > MAX_ACCOUNTS_V1) throw new TooManyAccountsError(accounts.size, MAX_ACCOUNTS_V1);
}

/**
 * Names a failed read before a send. Only here may the text of an error say that the blockhash is gone, because nothing
 * is in flight and a new one costs nothing.
 */
function classifyPreparation(error: unknown): unknown {
  if (namesBlockhash(error)) return new BlockhashExpiredError({ cause: error });
  return isTransient(error) ? new TransientRpcError(error) : error;
}

/**
 * Until when the signed bytes can land. A wallet may have put in another blockhash, and what it says about that one is no
 * proof: such a transaction never counts as expired, so nobody pays a second time because of it.
 */
function lastValidHeight({ messageBytes }: Transaction, { lifetimeConstraint }: Message): bigint {
  const { lifetimeToken } = getCompiledTransactionMessageDecoder().decode(messageBytes);
  return lifetimeToken === lifetimeConstraint.blockhash ? lifetimeConstraint.lastValidBlockHeight : NEVER_REACHED;
}

/**
 * The signatures in the order of the message, one for each account that has to sign, and no other. A wallet or a
 * paymaster may give them in any order, but on the wire only the place tells whose signature it is, and the first one
 * names the transaction.
 */
function orderSignatures({ messageBytes, signatures }: Transaction): Transaction['signatures'] {
  const { header, staticAccounts } = getCompiledTransactionMessageDecoder().decode(messageBytes);
  const addresses = staticAccounts.slice(0, header.numSignerAccounts);
  const given: Readonly<Record<Address, SignatureBytes | null | undefined>> = signatures;
  return Object.fromEntries<SignatureBytes | null>(addresses.map((address) => [address, given[address] ?? null]));
}

/** Runs a read before the send; an error says what was being read and whether it may work later. */
async function read<T>(doing: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new ReadFailedError(doing, error);
  }
}

/** The program of each instruction, from the signed bytes, as a wallet may have added some. */
function readPrograms({ messageBytes }: Transaction): readonly Address[] {
  const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  const indexes =
    message.version === 1
      ? message.instructionHeaders.map(({ programAccountIndex }) => programAccountIndex)
      : message.instructions.map(({ programAddressIndex }) => programAddressIndex);
  return indexes.map((index) => message.staticAccounts[index]).filter((program) => program !== undefined);
}

/** A failed read of the fees gives 0: nothing is signed yet, and the transaction can land without a priority fee. */
async function resolvePriorityFee({ instructions, job, payer }: Draft, units: number): Promise<bigint> {
  const { config, log } = job.context;
  switch (config.priorityFeeMode) {
    case 'auto':
      try {
        const samples = await job.readFees(writableAccounts(instructions, payer));
        return estimatePriorityFee(samples, units, config.maxPriorityFeeLamports);
      } catch (error) {
        log(`no priority fee, as the recent ones cannot be read: ${messageOf(error)}`);
        return 0n;
      }
    case 'fixed':
      return config.priorityFeeLamports;
    case 'never':
      return 0n;
  }
}

async function sign(message: Message, draft: Draft): Promise<Transaction> {
  const { context, id, network, paymaster, rentPayer } = draft.job;
  const { signal } = context;
  const signed = await inStep('signing', async () => {
    const given = await untilAborted(signal, () =>
      partiallySignTransactionMessageWithSigners(message, abortable(signal)),
    );
    return { ...given, signatures: orderSignatures(given) };
  });

  for (const [address, signature] of Object.entries(signed.signatures)) {
    if (signature !== null || (paymaster !== undefined && address === draft.payer)) continue;
    const missing = new Error(`signing: signer key ${address} not found`);
    throw address === rentPayer ? markPaymasterFailed(paymaster, missing) : missing;
  }
  // A wallet may have put the same blockhash into two equal payments, or give the signature of the one before: the end of
  // that one would be told as the end of this one. The signatures beside a paymaster are checked below.
  const lastValidBlockHeight = lastValidHeight(signed, message);
  const texts = [getBase64Decoder().decode(signed.messageBytes)];
  if (paymaster === undefined) texts.push(getSignatureFromTransaction(signed));
  if (!texts.every((message) => claimMessage({ id, lastValidBlockHeight, message, network }))) {
    throw new Error('signing: the wallet gave back a transaction that another send has used');
  }
  if (paymaster === undefined) return signed;

  signal?.throwIfAborted();
  return signWithPaymaster(signed, paymaster, signal);
}

async function signWithPaymaster(
  transaction: Transaction,
  paymaster: Paymaster,
  signal: AbortSignal | undefined,
): Promise<Transaction> {
  // A copy: whom we check below must not depend on what the paymaster does to the object that it gets.
  const { messageBytes, signatures } = transaction;
  const handed = { ...transaction, messageBytes: new Uint8Array(messageBytes), signatures: { ...signatures } };
  let signed: Transaction;
  try {
    signed = await untilAborted(signal, () => paymaster.sign(handed as unknown as Transaction, signal));
  } catch (error) {
    const named = wrapError('signing', error);
    // The paymaster could have sent what the user signed. We do not judge its error, as a failed connection can be that
    // of a second request: only its own promise counts, and after a stop the error can be that of the app.
    const hasNothing = signal?.aborted !== true && error instanceof NotHandedOverError;
    throw hasNothing ? new PaymasterFailedError(named) : new HandedOverError(named);
  }
  try {
    return await verifySigned(transaction, signed);
  } catch (error) {
    throw new HandedOverError(error);
  }
}

/** Takes only the signatures from the paymaster, and only good ones. */
async function verifySigned(transaction: Transaction, signed: Transaction): Promise<Transaction> {
  const decoder = getBase64Decoder();
  if (decoder.decode(signed.messageBytes) !== decoder.decode(transaction.messageBytes)) {
    throw new PaymasterMessageChangedError();
  }
  // A copy: the paymaster may use its buffers again while we wait for a check.
  const signatures = structuredClone(signed.signatures);
  for (const address of Object.keys(transaction.signatures) as Address[]) {
    const signature = signatures[address];
    const valid =
      signature !== undefined &&
      signature !== null &&
      (await verifySignature(await getPublicKeyFromAddress(address), signature, transaction.messageBytes));
    if (!valid) throw new PaymasterSignatureError(address);
  }
  return { ...transaction, signatures: orderSignatures({ ...transaction, signatures }) };
}
