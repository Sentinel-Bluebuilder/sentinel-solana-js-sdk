// Plays one situation with this SDK or with the program of vectors/side, and compares the two ends.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  appendTransactionMessageInstruction,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  getAddressDecoder,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit';
import type { Address, Base64EncodedWireTransaction, Blockhash, KeyPairSigner, Signature } from '@solana/kit';

import { findCause } from '../../src/core/wrap-error.js';
import { TxError } from '../../src/core/tx-error.js';
import { newClient } from '../../src/door/rpc.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { Kora } from '../../src/paymaster/kora.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  RetryFailedError,
  TransientRpcError,
  UnsentError,
} from '../../src/tx/errors.js';
import { WrongNetworkError } from '../../src/tx/network.js';
import { isTransient, readRpcFailure } from '../../src/tx/rpc-failure.js';
import { Sender } from '../../src/tx/tx.js';
import type { NetworkName } from '../../src/version/version.js';
import { SYSTEM, transfer } from '../support/sender.js';
import { ScriptedServer } from './scripted-server.js';
import type { Script, Seen } from './scripted-server.js';

const FEE_TOKEN_SEED = 5;
/** Ten thousand results of a random input. */
const GO_OUTPUT_LIMIT_BYTES = 67_108_864;
const GO_TIME_LIMIT_MS = 60_000;
const KEY_BYTES = 32;
/** The server begins at the height 800. */
const LAST_VALID_HEIGHT = 950;
const RECEIVER_SEED = 6;

/** One situation, as a case file has it. */
export interface Case {
  /**
   * What this SDK does in another way on purpose, by name, each with the fields that it changes. A field that differs
   * without a name is a fault, and so is a name that changes nothing.
   */
  readonly differs?: Readonly<Record<string, readonly string[]>>;
  /** How this SDK has to end. The other one is only compared with it. */
  readonly end: End;
  readonly name: string;
  /** With a record this SDK is asked what became of a payment; without one it sends a payment. */
  readonly record?: RecordOfCase;
  /** How many different payments may leave this SDK, and how often each comes to the server. */
  readonly sends: readonly number[];
  readonly server?: Script;
  readonly settings?: Partial<Settings>;
}

/**
 * How a send ended: with a receipt; with nothing sent; expired; landed and failed; nobody knows; or an earlier try had
 * expired and the last one was not sent. `untyped` is an error without a class of its own. A question about a recorded
 * payment ends with what became of it, with `unknown`, or with an `error`.
 */
export type End =
  'error' | 'expired' | 'failed' | 'landed' | 'retry-failed' | 'unclear' | 'unknown' | 'unsent' | 'untyped';

/** Everything that is known about one side in the end. */
export type Outcome = Seen & Told;

/** The record of a payment that an earlier process has signed. */
interface RecordOfCase {
  /** How often the side asks; the last answer counts. */
  readonly asks?: number;
  /** The chain has never seen it. */
  readonly known?: false;
  readonly lastValidBlockHeight?: number;
  /** The store has lost the signed bytes. */
  readonly raw?: false;
}

/** What both sides are given. Both read the same numbers, so no default of either plays a part. */
interface Settings {
  readonly commitment: 'confirmed' | 'finalized';
  readonly confirmTimeoutMs: number;
  /** Nobody listens at the address. */
  readonly down: boolean;
  readonly maxPriorityFeeLamports: number;
  readonly network: NetworkName;
  readonly paymaster?: { readonly fallback: boolean; readonly maxFeeBaseUnits: number };
  readonly priorityFeeMode: 'auto' | 'never';
  readonly retries: number;
  readonly retryDelayMs: number;
  readonly stopAfterMs?: number;
  /** For one request. */
  readonly timeoutMs: number;
}

/** What a side says itself. Fields that say nothing are left out. */
interface Told {
  readonly code?: number;
  readonly computeUnitLimit?: number;
  readonly end: End;
  readonly feePayer?: string;
  readonly logs?: readonly string[];
  readonly logsSimulated?: boolean;
  /** An earlier try of the same send had expired. */
  readonly prior?: boolean;
  readonly reason?: 'busy' | 'expired' | 'network' | 'other' | 'simulation';
  /** Different signatures that were recorded before a send. */
  readonly signed: number;
  readonly slot?: number;
  readonly status?: number;
  readonly tokenFee?: number;
}

interface Job extends Settings {
  readonly feeToken: string;
  readonly record?: {
    readonly asks: number;
    readonly lastValidBlockHeight: number;
    readonly raw: string;
    readonly signature: string;
  };
  readonly receiver: string;
  /** 32 bytes in hex, another one for each situation, made from its name. */
  readonly seed: string;
  readonly url: string;
}

const DEFAULTS: Settings = {
  commitment: 'confirmed',
  confirmTimeoutMs: 3_500,
  down: false,
  maxPriorityFeeLamports: 100_000,
  network: 'localnet',
  priorityFeeMode: 'never',
  retries: 1,
  retryDelayMs: 10,
  timeoutMs: 1_000,
};

/** What is wrong between the two ends of one situation; nothing when they are equal or explained. */
export function compare({ differs = {} }: Pick<Case, 'differs'>, js: Outcome, go: Outcome): readonly string[] {
  return differences(differs, flat(js), flat(go));
}

/** The same for any two sides whose fields are given as text. */
export function differences(
  differs: NonNullable<Case['differs']>,
  ours: ReadonlyMap<string, string>,
  theirs: ReadonlyMap<string, string>,
): readonly string[] {
  const fields = [...new Set([...ours.keys(), ...theirs.keys()])].sort();
  const different = fields.filter((field) => ours.get(field) !== theirs.get(field));
  const explained = new Set(Object.values(differs).flat());
  return [
    ...different
      .filter((field) => !explained.has(field))
      .map((field) => `${field}: JS ${ours.get(field) ?? 'nothing'}, Go ${theirs.get(field) ?? 'nothing'}`),
    ...Object.entries(differs).flatMap(([row, named]) =>
      named.filter((field) => !different.includes(field)).map((field) => `${row} is not needed for ${field}`),
    ),
  ];
}

/** Every situation of the case files whose name begins and ends with the given words. */
export function readCases(area: string, ending = ''): readonly Case[] {
  const folder = join(import.meta.dirname, 'cases');
  const files = readdirSync(folder).filter((file) => file.startsWith(area) && file.endsWith(`${ending}.json`));
  return files.flatMap((file) => JSON.parse(readFileSync(join(folder, file), 'utf8')) as readonly Case[]);
}

export async function playGo(one: Case, program: string): Promise<Outcome> {
  return play(one, async (job) => (await askGo(program, job)) as Told);
}

export async function playJs(one: Case): Promise<Outcome> {
  return play(one, async (job) => (job.record === undefined ? sendWithJs(job) : settleWithJs(job, job.record)));
}

/** Runs the tasks with a limit, as a computer with too much to do would change the times. */
export function pool(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

/** Gives the program of vectors/side one job, and reads the line that it prints. */
export async function askGo(program: string, job: object): Promise<unknown> {
  const line = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      program,
      { maxBuffer: GO_OUTPUT_LIMIT_BYTES, timeout: GO_TIME_LIMIT_MS },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout);
        else reject(new Error(`the Go side ended without an answer: ${stderr}`, { cause: error }));
      },
    );
    child.stdin?.end(JSON.stringify(job));
  });
  return JSON.parse(line) as unknown;
}

function addressOf(seed: number): Address {
  return getAddressDecoder().decode(new Uint8Array(KEY_BYTES).fill(seed));
}

/** Each field as text; the calls one by one, so that a row can name a single method. */
function flat({ calls, ...rest }: Outcome): ReadonlyMap<string, string> {
  const named = Object.entries(calls).map(([method, count]) => [`calls.${method}`, count] as const);
  return new Map([...Object.entries(rest), ...named].map(([field, value]) => [field, JSON.stringify(value)]));
}

async function play(one: Case, side: (job: Job) => Promise<Told>): Promise<Outcome> {
  const server = await ScriptedServer.start(one.server ?? {});
  try {
    const settings = { ...DEFAULTS, ...one.settings };
    if (settings.down) server.close();
    const seed = createHash('sha256').update(one.name).digest('hex');
    const names = { feeToken: addressOf(FEE_TOKEN_SEED), receiver: addressOf(RECEIVER_SEED) };
    const job = { ...settings, ...names, seed, url: server.url };
    if (one.record === undefined) return { ...(await side(job)), ...server.seen(false) };

    const { asks = 1, known, lastValidBlockHeight = LAST_VALID_HEIGHT, raw } = one.record;
    const signed = await signRecord(job);
    if (known !== false) server.remember(signed.raw);
    const record = { asks, lastValidBlockHeight, ...signed, ...(raw === false && { raw: '' }) };
    return { ...(await side({ ...job, record })), ...server.seen(true) };
  } finally {
    server.close();
  }
}

function readError(error: unknown): Omit<Told, 'signed'> {
  if (error instanceof FailedOnChainError) {
    return { code: findCause(error, TxError)?.code ?? 0, end: 'failed', prior: error.priorIndeterminate };
  }
  if (error instanceof BlockhashExpiredError) return { end: 'expired' };
  if (error instanceof IndeterminateError) return { end: 'unclear' };

  const end = error instanceof UnsentError ? 'unsent' : error instanceof RetryFailedError ? 'retry-failed' : 'untyped';
  const simulated = findCause(error, TxError);
  if (simulated !== undefined) return { code: simulated.code ?? 0, end, reason: 'simulation' };
  const { httpStatus, rpcCode } = readRpcFailure(error);
  return {
    ...(rpcCode !== undefined && { code: rpcCode }),
    end,
    reason: reasonOf(error),
    ...(httpStatus !== undefined && { status: httpStatus }),
  };
}

function reasonOf(error: unknown): NonNullable<Told['reason']> {
  if (findCause(error, WrongNetworkError) !== undefined) return 'network';
  if (findCause(error, BlockhashExpiredError) !== undefined) return 'expired';
  return findCause(error, TransientRpcError) !== undefined || isTransient(error) ? 'busy' : 'other';
}

function newSender(job: Job): Sender {
  const { commitment, confirmTimeoutMs, network, paymaster, priorityFeeMode, retries, retryDelayMs, timeoutMs, url } =
    job;
  const client = newClient({ commitment, timeoutMs, url, wsUrl: url.replace('http', 'ws') });
  const kora = paymaster && {
    paymaster: new Kora(client.rpc, {
      endpoint: url,
      fallback: paymaster.fallback,
      feeToken: job.feeToken,
      maxFeeBaseUnits: BigInt(paymaster.maxFeeBaseUnits),
    }),
  };
  const maxPriorityFeeLamports = BigInt(job.maxPriorityFeeLamports);
  return new Sender({
    client,
    config: { commitment, confirmTimeoutMs, maxPriorityFeeLamports, priorityFeeMode, retries, retryDelayMs },
    network: { mint: SYSTEM, name: network, programId: DVPN_PROGRAM_ADDRESS },
    ...kora,
  });
}

/** The same transaction for both sides: whoever is asked about it did not sign it. */
async function signRecord(job: Job): Promise<{ readonly raw: string; readonly signature: string }> {
  const signer = await signerOf(job);
  const blockhash = addressOf(1) as string as Blockhash;
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (empty) => setTransactionMessageFeePayerSigner(signer, empty),
    (paid) => setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight: 0n }, paid),
    (timed) => appendTransactionMessageInstruction(transfer(signer.address, job.receiver as Address), timed),
  );
  const transaction = await signTransactionMessageWithSigners(message);
  return { raw: getBase64EncodedWireTransaction(transaction), signature: getSignatureFromTransaction(transaction) };
}

async function signerOf({ seed }: Job): Promise<KeyPairSigner> {
  return createKeyPairSignerFromPrivateKeyBytes(Buffer.from(seed, 'hex'));
}

async function sendWithJs(job: Job): Promise<Told> {
  const signer = await signerOf(job);
  const instructions = [transfer(signer.address, job.receiver as Address)];
  const signed = new Set<string>();
  const beforeSend = ({ signature }: { readonly signature: string }): void => {
    signed.add(signature);
  };
  // The app stops. AbortSignal.timeout would be a time limit, after which the same call may work.
  const app = new AbortController();
  const stop =
    job.stopAfterMs === undefined
      ? undefined
      : setTimeout(() => {
          app.abort();
        }, job.stopAfterMs);
  try {
    const receipt = await newSender(job).send(signer, instructions, { beforeSend, signal: app.signal });
    const { computeUnitLimit, feePayer, logs, logsSimulated, slot, tokenFee } = receipt;
    return {
      computeUnitLimit,
      end: 'landed',
      feePayer,
      logs,
      logsSimulated,
      signed: signed.size,
      slot: Number(slot),
      ...(tokenFee !== undefined && { tokenFee: Number(tokenFee.baseUnits) }),
    };
  } catch (error) {
    return { ...readError(error), signed: signed.size };
  } finally {
    clearTimeout(stop);
  }
}

async function settleWithJs(job: Job, record: NonNullable<Job['record']>): Promise<Told> {
  const sent = {
    lastValidBlockHeight: BigInt(record.lastValidBlockHeight),
    signature: record.signature as Signature,
    ...(record.raw !== '' && { raw: record.raw as Base64EncodedWireTransaction }),
  };
  const sender = newSender(job);
  try {
    let outcome = await sender.settle(sent);
    for (let ask = 1; ask < record.asks; ask += 1) outcome = await sender.settle(sent);
    return { end: outcome.state, signed: 0, ...(outcome.state !== 'unknown' && { slot: Number(outcome.slot) }) };
  } catch (error) {
    return { ...readError(error), end: 'error', signed: 0 };
  }
}
