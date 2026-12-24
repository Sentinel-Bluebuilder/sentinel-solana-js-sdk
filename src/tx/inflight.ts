import { getBase64Encoder, getSignatureFromTransaction, getTransactionDecoder, isSignature } from '@solana/kit';
import type { Base64EncodedWireTransaction, Signature } from '@solana/kit';

import { abortable } from '../core/wait.js';
import { inStep } from '../core/wrap-error.js';
import { InvalidConfigError } from '../validate/validate.js';
import { finalHeight, isAboveZero, isExpired, signatureStatus } from './confirm.js';
import type { SendContext } from './confirm.js';

// Kit throws on any other letter, where a no is wanted.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

/**
 * A signed transaction whose outcome may be asked for later, also by another process: what a caller keeps before the
 * send, so that a crash cannot make it pay twice.
 */
export interface InFlight {
  /** 2^63 - 1 when a wallet has put in a blockhash of its own: such a payment lands, or stays unclear. */
  readonly lastValidBlockHeight: bigint;
  /** The signed bytes in base64. Without them the transaction cannot be sent again. */
  readonly raw?: Base64EncodedWireTransaction;
  readonly signature: Signature;
}

/** Outcome of a transaction. State that is read at `slot` or later shows its full effect. */
export type Outcome =
  { readonly slot: bigint; readonly state: 'expired' | 'failed' | 'landed' } | { readonly state: 'unknown' };

/**
 * - `unknown`: the transaction may still land.
 * - `landed`: it succeeded on chain.
 * - `failed`: it landed and changed nothing.
 * - `expired`: it can never land any more. A server that keeps a short history may also say this of one that landed
 *   long ago, so read the account it changes at `slot` or later before paying again.
 */
export type OutcomeState = Outcome['state'];

/**
 * Copies a record, and refuses one that a store has changed. A height that became null or '' counts as 0 in a
 * comparison, and the payment would be called expired at once; the bytes of another record would send another payment.
 * Only the copy is used after that, as the app may change its own object while the server is asked.
 */
export function checkedInFlight(sent: unknown): InFlight {
  // An `IndeterminateError` can be without one.
  if (typeof sent !== 'object' || sent === null) throw new InvalidConfigError('no record');

  const { lastValidBlockHeight, raw, signature } = sent as { readonly [Key in keyof InFlight]?: unknown };
  if (!isAboveZero(lastValidBlockHeight)) {
    throw new InvalidConfigError('lastValidBlockHeight is not a bigint above 0');
  }
  if (typeof signature !== 'string' || !BASE58.test(signature) || !isSignature(signature)) {
    throw new InvalidConfigError('signature is not a signature');
  }
  if (raw === undefined) return { lastValidBlockHeight, signature };

  if (typeof raw !== 'string') throw new InvalidConfigError('raw is not a text');
  if (signatureIn(raw) !== signature) throw new InvalidConfigError('raw has another signature');
  // The bytes were decoded just now.
  return { lastValidBlockHeight, raw: raw as Base64EncodedWireTransaction, signature };
}

/**
 * Asks once what became of a transaction. Only an answer from the chain settles it: a read that fails is an error, and
 * a server that has not seen the expiry yet leaves it unknown. While it can still land it is sent again: the same
 * signed bytes land once only, and the first copy may never have left. An expiry is told only once it is final, some
 * seconds after the last valid height, so ask again after an `unknown`.
 */
export async function settle(context: SendContext, sent: InFlight): Promise<Outcome> {
  const { rpc, signal } = context;
  const { commitment } = context.config;
  const { lastValidBlockHeight, raw, signature } = sent;

  // The height is read first: the status must come from a server at least as far as this.
  const height = await inStep(`reading the block height for ${signature}`, () => finalHeight(rpc, signal));

  const status = await inStep(`reading the status of ${signature}`, () =>
    signatureStatus(rpc, signature, { commitment, searchHistory: true, signal }),
  );

  if (status.state === 'landed' || status.state === 'failed') return { slot: status.slot, state: status.state };
  if (isExpired(height, lastValidBlockHeight, status)) return { slot: height.absoluteSlot, state: 'expired' };
  if (status.state === 'pending' || height.blockHeight > lastValidBlockHeight || raw === undefined) {
    return { state: 'unknown' };
  }

  const options = { encoding: 'base64', preflightCommitment: commitment, skipPreflight: true } as const;
  await inStep(`sending ${signature} again`, () => rpc.sendTransaction(raw, options).send(abortable(signal)));
  return { state: 'unknown' };
}

/** The signature that names the transaction in these bytes. */
function signatureIn(raw: string): Signature {
  try {
    return getSignatureFromTransaction(getTransactionDecoder().decode(getBase64Encoder().encode(raw)));
  } catch (error) {
    throw new InvalidConfigError('raw is not a signed transaction', { cause: error });
  }
}
