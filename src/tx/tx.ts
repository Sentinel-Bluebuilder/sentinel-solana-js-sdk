import { createSolanaRpcFromTransport } from '@solana/kit';
import type {
  Address,
  Instruction,
  RpcSubscriptions,
  Signature,
  SignatureNotificationsApi,
  TransactionSigner,
} from '@solana/kit';

import { guardLog, type Log } from '../core/guard-log.js';
import { abortable, sleep } from '../core/wait.js';
import { inStep, messageOf, wrapError } from '../core/wrap-error.js';
import type { DoorTransport } from '../door/door.js';
import { ownTransports } from '../door/rpc-attempt.js';
import { RpcRefusedError } from '../door/rpc-error.js';
import { DISTRIBUTOR_PROGRAM_ADDRESS } from '../generated/distributor/index.js';
import { withLane } from '../lane/lane.js';
import { DEFAULT_MAX_TRANSACTION_BYTES } from '../program/batch.js';
import { isAmount } from '../session/amounts.js';
import { checkAddress, checkNames, checkTime, InvalidConfigError, MAX_TIMER_MS } from '../validate/validate.js';
import { validateNetwork, type Network } from '../version/version.js';
import { confirm, fetchLandedLogs, inFlightOf, limitedRpc, present } from './confirm.js';
import type { SendContext } from './confirm.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  MissingInstructionsError,
  RetryFailedError,
  TransientRpcError,
  UnsentError,
} from './errors.js';
import type { SendError } from './errors.js';
import { checkedInFlight, settle } from './inflight.js';
import type { InFlight, Outcome } from './inflight.js';
import { checkNetwork } from './network.js';
import { resolvePayer, shouldFallBack, toSelfPaid } from './paymaster.js';
import type { Paymaster, TokenFee } from './paymaster.js';
import { HandedOverError, prepare, ReadFailedError } from './prepare.js';
import type { Job, PreparedTransaction } from './prepare.js';
import { preview, type CostPreview } from './preview.js';
import type { PriorityFeeSample } from './priority-fee.js';
import type { ProgramIds } from './program-error.js';
import { isRefused, isTransient } from './rpc-failure.js';

const BACKOFF_FACTOR = 2;
const FEE_CACHE_MS = 60_000;
const MAX_CACHED_FEES = 100;
const MAX_PERCENT = 100;
const RETRY_JITTER = 0.2;

const PREVIEW_NAMES: Readonly<Record<keyof PreviewOptions, true>> = {
  computeUnitLimit: true,
  signal: true,
  signers: true,
  version: true,
};

const SENDER_NAMES: Readonly<Record<keyof SenderOptions, true>> = {
  client: true,
  config: true,
  distributorId: true,
  log: true,
  network: true,
  paymaster: true,
  rpcSubscriptions: true,
};

const SEND_NAMES: Readonly<Record<keyof SendOptions, true>> = {
  beforeSend: true,
  computeUnitLimit: true,
  label: true,
  signal: true,
  signers: true,
  version: true,
};

/** Works for every Sentinel instruction. Give single fields to the `Sender` to change them. */
export const DEFAULT_TX_CONFIG: TxConfig = {
  commitment: 'confirmed',
  computeUnitMarginPercent: 20,
  confirmTimeoutMs: 90_000,
  loadedDataLimitBytes: 8_388_608,
  maxPriorityFeeLamports: 100_000n,
  maxTransactionBytes: DEFAULT_MAX_TRANSACTION_BYTES,
  priorityFeeLamports: 0n,
  priorityFeeMode: 'auto',
  retries: 3,
  retryDelayMs: 2_000,
};

/** The options that change what a transaction costs, and the signal that gives up. */
export type PreviewOptions = Pick<SendOptions, 'computeUnitLimit' | 'signal' | 'signers' | 'version'>;

/** A transaction that landed and did what it should. */
export interface Receipt {
  readonly computeUnitLimit: number;
  readonly feePayer: Address;
  readonly logs: readonly string[];
  /** The server did not give the logs of the landed transaction, so these are from the simulation. */
  readonly logsSimulated: boolean;
  readonly signature: Signature;
  readonly slot: bigint;
  /** What the paymaster took. */
  readonly tokenFee: TokenFee | undefined;
}

/** What a single send can be given. */
export interface SendOptions {
  /**
   * Called with every signed transaction just before it is sent. When it fails, we send nothing. A later call in the
   * same send means that the transaction before it was refused or has expired, both with proof: its record must be
   * replaced, as `settle` would send a refused one. For the same reason drop the record after an `UnsentError` or a
   * `RetryFailedError`, before you send again. Where several tabs or processes share the records, hold one lock per
   * payment until the send has ended. Two senders pay once only when the store refuses the second record.
   * We wait until this function ends, also after a stop, so that no record is written after the end of the send. When it
   * looks at the `signal` itself, it may end only after its write has ended or was taken back. With a paymaster the
   * transaction is already signed in full when this function is called: a send that has not ended is then unclear, not
   * unsent.
   */
  readonly beforeSend?: (sent: InFlight) => Promise<void> | void;
  /** In place of the simulated use with its margin. */
  readonly computeUnitLimit?: number;
  /** Names the transaction in errors and in the log. */
  readonly label?: string;
  /** Gives up. After the transaction was sent the outcome is then unclear, never "failed". */
  readonly signal?: AbortSignal;
  /** Sign too, next to the signers that the instructions carry. */
  readonly signers?: readonly TransactionSigner[];
  /** 0 is for a wallet that cannot sign version 1 yet. */
  readonly version?: 0 | 1;
}

/** What a sender works with. */
export interface SenderOptions {
  /**
   * The client of `newClient` or `connect`. With any other, also one that asks two such clients, no failed send counts as
   * never sent: its signature is followed.
   */
  readonly client: { readonly transport: DoorTransport };
  readonly config?: Partial<TxConfig>;
  readonly distributorId?: Address;
  /** When it throws, the payment goes on, and the runtime gives one warning. */
  readonly log?: Log;
  /** The network that the server has to be on: asked once, before the first signature. */
  readonly network: Network;
  readonly paymaster?: Paymaster;
  /** Shows a landed transaction a little earlier; without it the status is asked for every second. */
  readonly rpcSubscriptions?: RpcSubscriptions<SignatureNotificationsApi>;
}

/** How long a sender waits, how often it tries, and what priority fee it offers. */
export interface TxConfig {
  readonly commitment: 'confirmed' | 'finalized';
  readonly computeUnitMarginPercent: number;
  /**
   * How long to follow a transaction that was sent. That it has expired can be proven only when its last valid height is
   * final, about 75 seconds after the signature; with less time, one that was dropped ends as unclear.
   */
  readonly confirmTimeoutMs: number;
  readonly loadedDataLimitBytes: number;
  /** The most that one transaction may pay on top of the base fee in the mode `auto`; `fixed` does not look at it. */
  readonly maxPriorityFeeLamports: bigint;
  readonly maxTransactionBytes: number;
  /** For the mode `fixed`. */
  readonly priorityFeeLamports: bigint;
  readonly priorityFeeMode: 'auto' | 'fixed' | 'never';
  readonly retries: number;
  readonly retryDelayMs: number;
}

/** Not sent: the error can come from outside, and be of any class. Sent: the error is ours, about this transaction. */
type Failure =
  | { readonly error: SendError; readonly sent: true }
  /** `again` is what this send has found out itself. The causes of the error say nothing: an app can throw any class. */
  | { readonly again: boolean; readonly error: unknown; readonly sent: false };

type Result = Failure | { readonly receipt: Receipt };

/**
 * Sends transactions, one receipt or one `SendError` for each. Keep one sender for as long as the app runs: it knows
 * the network, the recent fees and the transactions that it has sent.
 */
export class Sender {
  readonly config: TxConfig;
  readonly #fees = new Map<string, { readonly samples: readonly PriorityFeeSample[]; readonly until: number }>();
  readonly #log: Log;
  #networkChecked = false;
  readonly #options: SenderOptions;
  readonly #programIds: ProgramIds;
  #rentPayer: Address | undefined;
  readonly #transport: DoorTransport;

  constructor({ ...options }: SenderOptions) {
    checkNames(options, SENDER_NAMES);
    const network = { ...options.network };
    validateNetwork(network);
    if (options.distributorId !== undefined) checkAddress('distributorId', options.distributorId);
    this.config = Object.freeze({ ...DEFAULT_TX_CONFIG, ...options.config });
    validateTxConfig(this.config);
    this.#log = guardLog(options.log ?? ((): void => undefined));
    this.#options = { ...options, network };
    this.#programIds = {
      distributor: options.distributorId ?? DISTRIBUTOR_PROGRAM_ADDRESS,
      dvpn: network.programId,
    };
    this.#transport = withLane(options.client.transport, 'money');
  }

  /**
   * Tells who would pay how much SOL for a transaction, without a signature and without sending it. The priority fee
   * follows the recent ones, so with the mode `auto` it can be another one by the time of the send. What a paymaster asks
   * for in tokens is not part of it.
   */
  async preview(
    signer: TransactionSigner,
    instructions: readonly Instruction[],
    options: PreviewOptions = {},
  ): Promise<CostPreview> {
    const { signal } = options;
    try {
      checkNames(options, PREVIEW_NAMES);
      checkSendOptions(options);
      if (instructions.length === 0) throw new MissingInstructionsError();
      const context = this.#context(undefined, signal);
      const job = this.#job(signer, instructions, { context, options });
      await this.#checkNetwork(context);
      return await preview(job);
    } catch (error) {
      throw new UnsentError(error);
    }
  }

  /** Gives the address that pays the rent of new accounts: the paymaster, or else the signer. */
  async rentPayer(signer: Address, signal?: AbortSignal): Promise<Address> {
    const { paymaster } = this.#options;
    try {
      const payer = await resolvePayer(paymaster, signer, signal);
      if (paymaster !== undefined) this.#rentPayer = payer;
      return payer;
    } catch (error) {
      if (!shouldFallBack(paymaster, error, signal)) throw error;
      this.#log(`paying rent with the signer: ${messageOf(error)}`);
      return signer;
    }
  }

  /** Signs and sends the instructions as one transaction and waits until it has landed. */
  async send(
    signer: TransactionSigner,
    instructions: readonly Instruction[],
    options: SendOptions = {},
  ): Promise<Receipt> {
    const { beforeSend, label, signal } = options;
    checkLabel(label);
    if (instructions.length === 0) throw new UnsentError(new MissingInstructionsError(), label);

    const context = this.#context(label, signal);
    let job: Job;
    try {
      checkNames(options, SEND_NAMES);
      checkSendOptions(options);
      // Before the first wait: what the app changes after the call belongs to its next payment.
      job = this.#job(signer, instructions, { context, options });
      await this.#checkNetwork(context);
    } catch (error) {
      throw new UnsentError(error, label);
    }

    const receipt = await sendWithRetries(job, beforeSend);
    context.log(`transaction confirmed: ${receipt.signature} in slot ${String(receipt.slot)}`);
    return receipt;
  }

  /**
   * Asks once what became of a transaction that was recorded with `beforeSend`. Only for a record whose send has ended or
   * whose process is gone: this may send the bytes again, and a send that still runs could then sign a second payment.
   * A record that a store has changed is refused with an `InvalidConfigError`, before anything is asked. It has to be a
   * record of this network: on another one the payment is unknown and can look expired.
   */
  async settle(sent: InFlight, signal?: AbortSignal): Promise<Outcome> {
    const copy = checkedInFlight(sent);
    const context = this.#context(undefined, signal);
    // Another network does not know the signature either, which would look like an expired payment.
    await this.#checkNetwork(context);
    return settle(context, copy);
  }

  /** Asks once: after a good answer the server is trusted for as long as the sender lives. */
  async #checkNetwork(context: SendContext): Promise<void> {
    if (this.#networkChecked) return;
    await checkNetwork(context.rpc, this.#options.network.name, context.signal);
    this.#networkChecked = true;
  }

  #context(label: string | undefined, signal: AbortSignal | undefined): SendContext {
    return {
      config: this.config,
      label,
      log:
        label === undefined
          ? this.#log
          : (message): void => {
              this.#log(`${label}: ${message}`);
            },
      programIds: this.#programIds,
      rpc: createSolanaRpcFromTransport(this.#transport),
      rpcSubscriptions: this.#options.rpcSubscriptions,
      signal,
      transport: this.#transport,
    };
  }

  #job(
    signer: TransactionSigner,
    instructions: readonly Instruction[],
    { context, options }: { readonly context: SendContext; readonly options: PreviewOptions },
  ): Job {
    return {
      computeUnitLimit: options.computeUnitLimit,
      context,
      id: Symbol('send'),
      instructions: instructions.map(copyOf),
      network: this.#options.network.name,
      paymaster: this.#options.paymaster,
      readFees: (accounts) => this.#readFees(context, accounts),
      rentPayer: this.#rentPayer,
      signers: [signer, ...(options.signers ?? [])],
      version: options.version ?? 1,
    };
  }

  /** Recent fees change slowly, so one answer serves a minute. A failed read is not kept. */
  async #readFees({ rpc, signal }: SendContext, accounts: readonly Address[]): Promise<readonly PriorityFeeSample[]> {
    const key = [...accounts].sort().join();
    const now = performance.now();
    const known = this.#fees.get(key);
    if (known !== undefined && known.until > now) return known.samples;

    const samples = present(await rpc.getRecentPrioritizationFees(accounts).send(abortable(signal)));
    if (this.#fees.size >= MAX_CACHED_FEES) this.#fees.clear();
    this.#fees.set(key, { samples, until: now + FEE_CACHE_MS });
    return samples;
  }
}

/** Refuses a configuration that cannot work, with the name of the field. */
export function validateTxConfig(config: TxConfig): void {
  checkNames(config, DEFAULT_TX_CONFIG);
  const rules: readonly (readonly [boolean, string])[] = [
    [['confirmed', 'finalized'].includes(config.commitment), 'commitment oneof=confirmed finalized'],
    [isWithin(config.computeUnitMarginPercent, 0, MAX_PERCENT), 'computeUnitMarginPercent max=100'],
    [isWithin(config.loadedDataLimitBytes, 1), 'loadedDataLimitBytes gt=0'],
    [isAmount(config.maxPriorityFeeLamports), 'maxPriorityFeeLamports gte=0'],
    [isWithin(config.maxTransactionBytes, 1), 'maxTransactionBytes gt=0'],
    [isAmount(config.priorityFeeLamports), 'priorityFeeLamports gte=0'],
    [['auto', 'fixed', 'never'].includes(config.priorityFeeMode), 'priorityFeeMode oneof=auto fixed never'],
    [isWithin(config.retries, 0), 'retries gte=0'],
  ];
  for (const [holds, rule] of rules) if (!holds) throw new InvalidConfigError(rule);
  checkTime('confirmTimeoutMs', config.confirmTimeoutMs);
  checkTime('retryDelayMs', config.retryDelayMs, { mayBeZero: true });
}

/** Refuses a label without a text before anything is signed. In the message of a later error it could throw. */
function checkLabel(label: unknown): void {
  if (label !== undefined && typeof label !== 'string') {
    throw new UnsentError(new InvalidConfigError('label is not a text'));
  }
}

/** With a paymaster a wrong `beforeSend` would be noticed only after the paymaster has the transaction. */
function checkSendOptions({ beforeSend, computeUnitLimit, version }: SendOptions): void {
  if (beforeSend !== undefined && typeof beforeSend !== 'function') {
    throw new InvalidConfigError('beforeSend is not a function');
  }
  if (computeUnitLimit !== undefined && !isWithin(computeUnitLimit, 1)) {
    throw new InvalidConfigError('computeUnitLimit gt=0');
  }
  if (![undefined, 0, 1].includes(version)) throw new InvalidConfigError('version oneof=0 1');
}

/** The same instruction in objects of its own. A signer stays the one that it is. */
function copyOf({ accounts, data, programAddress }: Instruction): Instruction {
  // Of a text or a number the copy would be empty, or zeros, without a word.
  if (data !== undefined && !ArrayBuffer.isView(data)) throw new InvalidConfigError('instruction data is not bytes');
  return {
    programAddress,
    ...(accounts && { accounts: accounts.map((account) => ({ ...account })) }),
    ...(data && { data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice() }),
  };
}

/** Gives the last try the class that says what happened to the money. `everSent` is about the tries before it. */
function finalError({ error, sent }: Failure, everSent: boolean, label: string | undefined): SendError {
  if (!sent) return unsentError(error, everSent, label);
  if (!everSent || !(error instanceof FailedOnChainError)) return error;
  return new FailedOnChainError(error.cause, { label, priorIndeterminate: true, signature: error.signature });
}

/**
 * Tells whether a failed send proves that nothing was forwarded. With a transport of the app nothing proves it. After a
 * stop by the app the error can be the one that the app gave to `abort`, so only the door is believed: it alone knows that
 * the call never went out.
 */
function isNeverSent(error: unknown, { signal, transport }: SendContext): boolean {
  if (!ownTransports.has(transport)) return false;
  if (signal?.aborted !== true) return isRefused(error);
  return error instanceof RpcRefusedError && error.reason === 'cancelled' && error !== signal.reason;
}

function isWithin(value: number, least: number, most = Number.MAX_SAFE_INTEGER): boolean {
  return Number.isSafeInteger(value) && value >= least && value <= most;
}

function mayRetry(failure: Failure): boolean {
  return failure.sent ? failure.error instanceof BlockhashExpiredError : failure.again;
}

async function record(beforeSend: SendOptions['beforeSend'], sent: InFlight): Promise<void> {
  // No race with the signal: a write that outlives the send would bring back a record that the caller has dropped.
  await inStep('recording the transaction before the send', () => beforeSend?.(sent));
}

async function sendOnce(job: Job, beforeSend: SendOptions['beforeSend']): Promise<Result> {
  const { context, paymaster } = job;
  const { config, label, log, signal } = context;

  let prepared: PreparedTransaction;
  try {
    prepared = await prepare(job);
  } catch (error) {
    if (!(error instanceof HandedOverError)) {
      return { again: error instanceof ReadFailedError && error.again, error, sent: false };
    }
    return { error: new IndeterminateError(undefined, label, error.cause), sent: true };
  }

  const { raw, signature } = prepared;
  try {
    signal?.throwIfAborted();
    await record(beforeSend, inFlightOf(prepared));
    signal?.throwIfAborted();
  } catch (error) {
    // A paymaster has the whole transaction by now and could send it. The record is a new one, as `beforeSend` may have
    // changed the one that it was given.
    if (paymaster !== undefined) {
      return { error: new IndeterminateError(inFlightOf(prepared), label, error), sent: true };
    }
    return { again: false, error, sent: false };
  }

  const options = { encoding: 'base64', preflightCommitment: config.commitment, skipPreflight: true } as const;
  try {
    await limitedRpc(context).sendTransaction(raw, options).send(abortable(signal));
  } catch (error) {
    // Refused: nothing was forwarded, so the transaction cannot land, unless a paymaster has it too.
    if (isNeverSent(error, context) && paymaster === undefined) {
      const again = isTransient(error);
      const cause = again ? new TransientRpcError(error) : error;
      return { again, error: wrapError('sending transaction', cause), sent: false };
    }
    // A lost answer is not a no: the transaction may be on its way, so its signature is followed.
    log(`no clear answer to the send; following the signature ${signature}: ${messageOf(error)}`);
  }

  let slot: bigint;
  try {
    slot = await confirm(context, prepared);
  } catch (error) {
    // `confirm` throws nothing else, and nothing that came from outside.
    return { error: error as SendError, sent: true };
  }
  const logs = await fetchLandedLogs(context, signature);
  const { computeUnitLimit, feePayer, simulatedLogs, tokenFee } = prepared;
  const receipt = {
    computeUnitLimit,
    feePayer,
    logs: logs ?? simulatedLogs,
    logsSimulated: logs === undefined,
    signature,
    slot,
    tokenFee,
  };
  return { receipt };
}

async function sendSelfPaid(job: Job, beforeSend: SendOptions['beforeSend'], paymasterError: unknown): Promise<Result> {
  const { log } = job.context;
  let instructions: readonly Instruction[];
  try {
    instructions = toSelfPaid(job.instructions, job.signers, job.rentPayer);
  } catch (error) {
    log(`not falling back to the signer: ${messageOf(error)}`);
    const text = `not falling back: ${messageOf(error)}: ${messageOf(paymasterError)}`;
    return { again: false, error: new AggregateError([error, paymasterError], text), sent: false };
  }

  log(`paying fees and rent with the signer: ${messageOf(paymasterError)}`);
  const result = await sendOnce({ ...job, instructions, paymaster: undefined }, beforeSend);
  if ('receipt' in result || result.sent) return result;
  const text = `${messageOf(paymasterError)}; then: ${messageOf(result.error)}`;
  return { again: result.again, error: new AggregateError([result.error, paymasterError], text), sent: false };
}

/**
 * A new try is made only after proof that the one before cannot land: it was never sent, or it has expired. Every other
 * end is final, because a second signature could pay twice.
 */
async function sendWithRetries(job: Job, beforeSend: SendOptions['beforeSend']): Promise<Receipt> {
  const { config, label, signal } = job.context;
  let everSent = false;

  for (let attempt = 0; ; attempt += 1) {
    let result = await sendOnce(job, beforeSend);
    if (!('receipt' in result) && !everSent && !result.sent && shouldFallBack(job.paymaster, result.error, signal)) {
      result = await sendSelfPaid(job, beforeSend, result.error);
    }
    if ('receipt' in result) return result.receipt;

    if (attempt >= config.retries || !mayRetry(result)) throw finalError(result, everSent, label);
    everSent ||= result.sent;

    const delayMs = config.retryDelayMs * BACKOFF_FACTOR ** attempt * (1 + Math.random() * RETRY_JITTER);
    // After a stop in the pause the next try ends before it asks anything.
    await sleep(Math.min(delayMs, MAX_TIMER_MS), signal);
  }
}

/**
 * The end of a send of which nothing is on its way. The error can come from outside and be one of our own classes, about
 * another payment, so it is only ever the cause.
 */
function unsentError(error: unknown, everSent: boolean, label: string | undefined): SendError {
  return everSent ? new RetryFailedError(error, label) : new UnsentError(error, label);
}
