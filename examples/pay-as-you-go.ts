// Pays for a session while it runs: signs the next voucher when it is due, and nothing for a node that wants too much.
import type { Address, MessagePartialSigner } from '@solana/kit';
import { type session, voucher } from 'sentinel-solana-js-sdk';
import { ApiError, type CallOptions, type NodeApi } from 'sentinel-solana-js-sdk/nodeapi';
import {
  OwedMismatchError,
  type Payer,
  SettledChangedError,
  UsageMismatchError,
  type VoucherDecision,
} from 'sentinel-solana-js-sdk/payer';

/** No voucher goes out while a call waits, so it does not wait long. */
const ANSWER_MS = 5_000;
const ASK_NODE_MS = 10_000;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const LAST_TRIES = 3;
/** How long a node may be silent: when all that was signed is used, and when some of it is left. */
const SILENT_SPENT_MS = 30_000;
const SILENT_MS = 300_000;
const TICK_MS = 200;
const WAIT_AFTER_FAILURE_MS = 1_000;

/** The node wants more than it may. */
const OVERCHARGES = [OwedMismatchError, SettledChangedError, UsageMismatchError];

export interface OpenSession {
  readonly api: NodeApi;
  readonly channel: Address;
  /** `openedAt` of the channel, as the chain says. */
  readonly openedAt: bigint;
  /** After `recordIssued` with the voucher that opened the session. */
  readonly payer: Payer;
  readonly sessionId: string;
  readonly signer: MessagePartialSigner;
  /** What this computer counts since the session began: the bytes of the tunnel, or the seconds. Never ask the node. */
  readonly usage: () => session.Usage;
}

/** A session with what is known of its node. */
interface Running extends OpenSession {
  answeredAt: number;
  counted: session.Usage;
}

/** Nobody knows whether the node did what was asked, or it was too busy. The next try can go well. */
class NoAnswerError extends Error {
  override readonly name = 'NoAnswerError';
}

/**
 * Pays until `stop` is aborted, then signs what was really used and closes the session. It throws when the node wants more
 * than it may, has ended the session, refuses for good, or is silent for too long. A lost answer ends nothing: a voucher
 * says what the channel pays in all, so one that got lost is paid by the next one, and never twice.
 */
export async function payAsYouGo(open: OpenSession, stop: AbortSignal): Promise<void> {
  const running: Running = { ...open, answeredAt: performance.now(), counted: open.usage() };
  let isHonest = true;
  try {
    await payWhileOpen(running, stop);
  } catch (error) {
    isHonest = !OVERCHARGES.some((Overcharge) => error instanceof Overcharge);
    throw error;
  } finally {
    if (isHonest) await endSession(running);
  }
}

/** Asks what the node says, and compares it with the own count. */
async function askNode(running: Running): Promise<void> {
  const { api, payer, sessionId, usage } = running;
  const { closeReason, consumption, status } = await call(running, (options) => api.getSession(sessionId, options));
  if (status !== 'active') throw new Error(`the node has ended the session: ${closeReason ?? status}`);
  payer.audit(usage(), {
    owed: consumption.owedBaseUnits,
    settled: consumption.settledBaseUnits,
    usage: consumption.usage,
  });
  running.counted = consumption.usage;
}

/** Makes one call. Only a refusal that will be the same next time comes out as it is. */
async function call<T>(running: Running, ask: (options: CallOptions) => Promise<T>): Promise<T> {
  try {
    const answer = await ask({ signal: AbortSignal.timeout(ANSWER_MS) });
    running.answeredAt = performance.now();
    return answer;
  } catch (error) {
    const isRefusal = error instanceof ApiError && error.httpStatus < HTTP_INTERNAL_SERVER_ERROR;
    if (isRefusal && error.code !== 'rate_limited') throw error;
    throw new NoAnswerError('no answer from the node', { cause: error });
  }
}

/** Up to here the vouchers were a little ahead of the usage, or behind it when some got lost. The last one is exact. */
async function endSession(running: Running): Promise<void> {
  const { api, payer, sessionId, usage } = running;
  let last: VoucherDecision | undefined;
  await tryLast('the last voucher was not taken', async () => {
    last ??= payer.closing(usage(), running.counted); // once: each try is for the same amount
    if (last.issue || last.cumulative > payer.paid) await sendVoucher(running, last.cumulative);
  });
  await tryLast('the session was not closed', () => call(running, (options) => api.closeSession(sessionId, options)));
}

async function payWhileOpen(running: Running, stop: AbortSignal): Promise<void> {
  const { payer, usage } = running;
  let askedAt = -Infinity;
  while (!stop.aborted) {
    try {
      if (performance.now() - askedAt >= ASK_NODE_MS) {
        askedAt = performance.now(); // also when it fails: the vouchers must not wait for this answer
        await askNode(running);
      }
      const { cumulative, issue } = payer.nextAt(usage(), running.counted, performance.now());
      if (issue) await sendVoucher(running, cumulative);
      await wait(TICK_MS);
    } catch (error) {
      if (!(error instanceof NoAnswerError)) throw error;
      const silentMs = performance.now() - running.answeredAt;
      if (silentMs > (payer.spentPaid(usage()) ? SILENT_SPENT_MS : SILENT_MS)) {
        throw new Error(`the node has not answered for ${(silentMs / 1_000).toFixed()} s`, { cause: error });
      }
      await wait(WAIT_AFTER_FAILURE_MS);
    }
  }
}

async function sendVoucher(running: Running, cumulative: bigint): Promise<void> {
  const { api, channel, openedAt, payer, signer } = running;
  const { signature } = await voucher.sign(signer, voucher.channelMessage(channel, openedAt, cumulative));
  const sentAt = performance.now();
  await call(running, (options) => api.sendChannelVoucher(channel, { voucher: { cumulative, signature } }, options));
  payer.observeVoucherRtt(performance.now() - sentAt);
  payer.recordIssued(cumulative);
}

/** Nothing later makes up for this step, so it is tried again. It never throws: the session is over all the same. */
async function tryLast(failure: string, step: () => Promise<void>): Promise<void> {
  let reason: unknown;
  for (let tries = 0; tries < LAST_TRIES; tries += 1) {
    if (tries > 0) await wait(WAIT_AFTER_FAILURE_MS);
    try {
      await step();
      return;
    } catch (error) {
      reason = error;
    }
  }
  console.warn(failure, reason);
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
