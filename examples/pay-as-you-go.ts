// Pays for a session while it runs: signs the next voucher when it is due, and nothing for a node that wants too much.
import type { Address, MessagePartialSigner } from '@solana/kit';
import { type session, voucher } from 'sentinel-solana-js-sdk';
import { ApiError, type NodeApi } from 'sentinel-solana-js-sdk/nodeapi';
import type { Payer } from 'sentinel-solana-js-sdk/payer';

const ASK_NODE_MS = 10_000;
const LAST_TRIES = 3;
const TICK_MS = 200;
const WAIT_AFTER_REFUSAL_MS = 1_000;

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

/**
 * Pays until `stop` is aborted, then signs what was really used and closes the session. It throws when the node wants more
 * than it may, or has ended the session. A voucher says what the channel pays in all, so one that got lost is paid by the
 * next one, and never twice.
 */
export async function payAsYouGo(open: OpenSession, stop: AbortSignal): Promise<void> {
  const { api, payer, sessionId, usage } = open;
  let { usage: counted } = await askNode(open);
  let askedAt = performance.now();
  while (!stop.aborted) {
    const now = performance.now();
    if (now - askedAt >= ASK_NODE_MS) {
      ({ usage: counted } = await askNode(open));
      askedAt = now;
    }
    const { cumulative, issue } = payer.nextAt(usage(), counted, now);
    if (issue) await sendVoucher(open, cumulative);
    await wait(TICK_MS);
  }

  // Up to here the vouchers were a little ahead of the usage. The last one takes that back.
  const last = payer.closing(usage(), counted);
  if (last.issue) await sendLast(open, last.cumulative);
  await api.closeSession(sessionId);
}

/** What the node says, compared with the own count. */
async function askNode({ api, payer, sessionId, usage }: OpenSession): Promise<{ readonly usage: session.Usage }> {
  const { closeReason, consumption, status } = await api.getSession(sessionId);
  if (status !== 'active') throw new Error(`the node has ended the session: ${closeReason ?? status}`);
  payer.audit(usage(), {
    owed: consumption.owedBaseUnits,
    settled: consumption.settledBaseUnits,
    usage: consumption.usage,
  });
  return consumption;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** No later voucher makes up for this one, so it is sent again. That is safe: the amount stays the same. */
async function sendLast(open: OpenSession, cumulative: bigint): Promise<void> {
  let reason: unknown = 'the node is busy';
  for (let tries = 0; tries < LAST_TRIES; tries += 1) {
    try {
      if (await sendVoucher(open, cumulative)) return;
    } catch (error) {
      reason = error;
      await wait(WAIT_AFTER_REFUSAL_MS);
    }
  }
  console.warn('the last voucher was not taken', reason); // the session has to end all the same
}

/** Whether the node took it. Not when it is too busy; any other refusal is an error. */
async function sendVoucher(
  { api, channel, openedAt, payer, signer }: OpenSession,
  cumulative: bigint,
): Promise<boolean> {
  const { signature } = await voucher.sign(signer, voucher.channelMessage(channel, openedAt, cumulative));
  const sentAt = performance.now();
  try {
    await api.sendChannelVoucher(channel, { voucher: { cumulative, signature } });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'rate_limited') throw error;
    // The next voucher is for more, and pays this one too.
    await wait(WAIT_AFTER_REFUSAL_MS);
    return false;
  }
  payer.observeVoucherRtt(performance.now() - sentAt);
  payer.recordIssued(cumulative);
  return true;
}
