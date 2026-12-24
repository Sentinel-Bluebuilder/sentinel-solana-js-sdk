import { createSolanaRpcFromTransport } from '@solana/kit';
import type {
  Address,
  Base64EncodedWireTransaction,
  Commitment,
  Rpc,
  RpcSubscriptions,
  Signature,
  SignatureNotificationsApi,
  SolanaRpcApi,
} from '@solana/kit';

import type { Log } from '../core/guard-log.js';
import { decodeTxError } from '../core/tx-error.js';
import { messageOf } from '../core/wrap-error.js';
import { withDeadline } from '../door/door.js';
import type { DoorTransport } from '../door/door.js';
import { BlockhashExpiredError, EmptyAnswerError, FailedOnChainError, IndeterminateError } from './errors.js';
import { programError } from './program-error.js';
import type { ProgramIds } from './program-error.js';
import type { TxConfig } from './tx.js';

const LANDED_LOG_ATTEMPTS = 3;
const LANDED_LOG_INTERVAL_MS = 500;
const POLL_INTERVAL_MS = 1_000;
const REBROADCAST_INTERVAL_MS = 2_000;

/** What every step of a send needs. */
export interface SendContext {
  readonly config: TxConfig;
  readonly label?: string | undefined;
  /** It must not throw: half of the calls come after the send. */
  readonly log: Log;
  readonly programIds: ProgramIds;
  readonly rpc: Rpc<SolanaRpcApi>;
  readonly rpcSubscriptions?: RpcSubscriptions<SignatureNotificationsApi> | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly transport: DoorTransport;
}

export interface SignedTransaction {
  readonly lastValidBlockHeight: bigint;
  /** The program of each instruction. */
  readonly programs: readonly Address[];
  readonly raw: Base64EncodedWireTransaction;
  readonly signature: Signature;
}

/** What the server knows about a signature. `slot` is the slot of the transaction, `contextSlot` that of the server. */
export type SignatureStatus =
  | { readonly chainError: unknown; readonly contextSlot: bigint; readonly slot: bigint; readonly state: 'failed' }
  | { readonly contextSlot: bigint; readonly slot: bigint; readonly state: 'landed' }
  | { readonly contextSlot: bigint; readonly state: 'pending' | 'unknown' };

type End =
  | { readonly chainError: unknown; readonly state: 'failed' }
  | { readonly slot: bigint; readonly state: 'landed' }
  | { readonly state: 'expired' | 'unclear' };

interface Height {
  readonly absoluteSlot: bigint;
  readonly blockHeight: bigint;
}

interface Wait {
  readonly context: SendContext;
  readonly end: (end: End) => void;
  readonly rpc: Rpc<SolanaRpcApi>;
  readonly signal: AbortSignal;
  readonly signed: SignedTransaction;
}

/** Kit wants the signal left out, not undefined. */
export function abortable(signal: AbortSignal | undefined): { readonly abortSignal?: AbortSignal } {
  return signal === undefined ? {} : { abortSignal: signal };
}

/**
 * Follows a sent transaction and gives the slot it landed in. While it waits, the same signed bytes are sent again:
 * they can land once only, and the first copy may never have arrived.
 */
export async function confirm(context: SendContext, signed: SignedTransaction): Promise<bigint> {
  const { label } = context;
  const { signature } = signed;
  const end = await follow(context, signed);
  switch (end.state) {
    case 'expired':
      throw new BlockhashExpiredError({ label });
    case 'failed': {
      const cause = await fetchProgramError(context, signed, end.chainError);
      throw new FailedOnChainError(cause, { label, priorIndeterminate: false, signature });
    }
    case 'landed':
      return end.slot;
    case 'unclear':
      throw new IndeterminateError(signature, label);
  }
}

/** Reads the logs of a landed transaction, or undefined when the server does not give them. */
export async function fetchLandedLogs(
  context: SendContext,
  signature: Signature,
): Promise<readonly string[] | undefined> {
  // All of it is inside: the transaction has landed, and nothing here may take the receipt away.
  return quietly(context, 'reading the logs', async () => {
    for (let attempt = 1; ; attempt += 1) {
      const answer = await fetchTransaction(context, signature);
      if (answer !== null) return answer.meta?.logMessages ?? undefined;
      if (attempt === LANDED_LOG_ATTEMPTS || context.signal?.aborted === true) return undefined;
      await sleep(LANDED_LOG_INTERVAL_MS, context.signal);
    }
  });
}

/**
 * The proof that a transaction can never land: the chain is past its last valid height, and a server that has seen this
 * height does not know the signature.
 */
export function isExpired(height: Height, lastValidBlockHeight: bigint, status: SignatureStatus): boolean {
  return (
    height.blockHeight > lastValidBlockHeight && status.state === 'unknown' && status.contextSlot >= height.absoluteSlot
  );
}

/** Refuses an answer without content; Kit's types do not say that a server may send null. */
export function present<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined) throw new EmptyAnswerError();
  return value;
}

/** Asks what became of a signature. A failure counts only at the wanted commitment, as a fork may still drop it. */
export async function signatureStatus(
  rpc: Rpc<SolanaRpcApi>,
  signature: Signature,
  options: {
    readonly commitment: Commitment;
    readonly searchHistory: boolean;
    readonly signal?: AbortSignal | undefined;
  },
): Promise<SignatureStatus> {
  const answer = present(
    await rpc
      .getSignatureStatuses([signature], { searchTransactionHistory: options.searchHistory })
      .send(abortable(options.signal)),
  );
  const contextSlot = answer.context.slot;
  const status = answer.value[0] ?? undefined;
  if (status === undefined) return { contextSlot, state: 'unknown' };
  if (!isReached(status.confirmationStatus, options.commitment)) return { contextSlot, state: 'pending' };

  const { err: chainError, slot } = status;
  return chainError === null
    ? { contextSlot, slot, state: 'landed' }
    : { chainError, contextSlot, slot, state: 'failed' };
}

/** Waits; an abort ends the wait early and is no error. */
export async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted === true) return;
  await new Promise<void>((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}

/** Names the reason of a failure on the chain. When nothing can be read, it is what the chain said, as it came. */
async function fetchProgramError(
  context: SendContext,
  signed: SignedTransaction,
  chainError: unknown,
): Promise<unknown> {
  const answer = await quietly(context, 'reading the failed transaction', () =>
    fetchTransaction(context, signed.signature),
  );
  const meta = answer?.meta;
  const read = (error: unknown, logs: readonly string[]): Promise<Error | undefined> =>
    quietly(context, 'reading the reason of the failure', () =>
      programError(decodeTxError(error, logs, signed.programs), context.programIds),
    );
  // A server may leave the error out here, but the status has it.
  const isGiven = meta?.err !== undefined && meta.err !== null;
  const named = isGiven ? await read(meta.err, meta.logMessages ?? []) : undefined;
  return named ?? (await read(chainError, [])) ?? chainError;
}

async function fetchTransaction(
  { config, rpc, signal }: SendContext,
  signature: Signature,
): Promise<{ readonly meta: { readonly err: unknown; readonly logMessages: readonly string[] | null } | null } | null> {
  return rpc
    .getTransaction(signature, { commitment: config.commitment, encoding: 'base64', maxSupportedTransactionVersion: 1 })
    .send(abortable(signal));
}

/** Runs all watchers until one of them knows the end, the time is up or the caller gives up. */
async function follow(context: SendContext, signed: SignedTransaction): Promise<End> {
  if (context.signal?.aborted === true) return { state: 'unclear' };

  const { confirmTimeoutMs } = context.config;
  const rpc = createSolanaRpcFromTransport(withDeadline(context.transport, performance.now() + confirmTimeoutMs));
  const stop = new AbortController();
  const { signal } = stop;
  try {
    return await new Promise<End>((end) => {
      const wait: Wait = { context, end, rpc, signal, signed };
      void rebroadcast(wait);
      void watchExpiry(wait);
      void watchStatus(wait);
      void watchSubscription(wait);
      void sleep(confirmTimeoutMs, context.signal ? AbortSignal.any([context.signal, signal]) : signal).then(() => {
        end({ state: 'unclear' });
      });
    });
  } finally {
    stop.abort();
  }
}

function isReached(status: Commitment | null, wanted: Commitment): boolean {
  return status === 'finalized' || (status === 'confirmed' && wanted !== 'finalized');
}

/** Runs a read whose failure says nothing about the transaction: it is logged, and the caller goes on. */
async function quietly<T>(
  { log }: Pick<SendContext, 'log'>,
  doing: string,
  read: () => Promise<T> | T,
): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    log(`${doing}: ${messageOf(error)}`);
    return undefined;
  }
}

/**
 * Sends the same signed bytes again until the wait ends. It runs on its own: a height read that fails or hangs must not
 * stop it, because after a lost send it may be the only copy that arrives.
 */
async function rebroadcast(wait: Wait): Promise<void> {
  const { context, rpc, signal, signed } = wait;
  const options = { encoding: 'base64', preflightCommitment: context.config.commitment, skipPreflight: true } as const;
  for (;;) {
    await sleep(REBROADCAST_INTERVAL_MS, signal);
    if (signal.aborted) return;
    await unlessStopped(wait, 'sending the transaction again', () =>
      rpc.sendTransaction(signed.raw, options).send({ abortSignal: signal }),
    );
  }
}

/** The slot in a notice of success. What comes from the server is checked, as it may be anything. */
function successSlot(notice: unknown): bigint | undefined {
  const { context, value } = (notice ?? {}) as {
    context?: { slot?: unknown } | null;
    value?: { err?: unknown } | null;
  };
  return value?.err === null && typeof context?.slot === 'bigint' ? context.slot : undefined;
}

/** Like `quietly`, and says nothing about a read that was cut off because the wait is over. */
async function unlessStopped<T>(
  { context, signal }: Pick<Wait, 'context' | 'signal'>,
  doing: string,
  read: () => Promise<T>,
): Promise<T | undefined> {
  const log = (message: string): void => {
    if (!signal.aborted) context.log(message);
  };
  return quietly({ log }, doing, read);
}

async function watchExpiry(wait: Wait): Promise<void> {
  const { context, end, rpc, signal, signed } = wait;
  const { commitment } = context.config;
  const readEnd = async (): Promise<End | undefined> => {
    // The height is read first: the status must come from a server at least as far as this.
    const height = present(await rpc.getEpochInfo({ commitment }).send({ abortSignal: signal }));
    if (height.blockHeight <= signed.lastValidBlockHeight) return undefined;
    const status = await signatureStatus(rpc, signed.signature, { commitment, searchHistory: true, signal });
    if (status.state === 'landed' || status.state === 'failed') return status;
    return isExpired(height, signed.lastValidBlockHeight, status) ? { state: 'expired' } : undefined;
  };

  for (;;) {
    await sleep(POLL_INTERVAL_MS, signal);
    if (signal.aborted) return;
    const found = await unlessStopped(wait, 'reading the block height', readEnd);
    if (found !== undefined) end(found);
  }
}

async function watchStatus(wait: Wait): Promise<void> {
  const { context, end, rpc, signal, signed } = wait;
  const { commitment } = context.config;
  while (!signal.aborted) {
    const status = await unlessStopped(wait, 'reading the status', () =>
      signatureStatus(rpc, signed.signature, { commitment, searchHistory: false, signal }),
    );
    if (status?.state === 'landed' || status?.state === 'failed') end(status);
    await sleep(POLL_INTERVAL_MS, signal);
  }
}

/** Only a success ends the wait here; a failure and everything else that the server says are left to the polling. */
async function watchSubscription(wait: Wait): Promise<void> {
  const { context, end, signal, signed } = wait;
  const { config, rpcSubscriptions } = context;
  if (rpcSubscriptions === undefined) return;

  await unlessStopped(wait, 'the subscription ended, asking for the status goes on', async () => {
    const notices = await rpcSubscriptions
      .signatureNotifications(signed.signature, { commitment: config.commitment })
      .subscribe({ abortSignal: signal });
    for await (const notice of notices) {
      const slot = successSlot(notice);
      if (slot !== undefined) end({ slot, state: 'landed' });
    }
  });
}
