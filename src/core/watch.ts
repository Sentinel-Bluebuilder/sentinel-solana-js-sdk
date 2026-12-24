import { getBase64Encoder } from '@solana/kit';
import type { AccountNotificationsApi, Address, PendingRpcSubscriptionsRequest, RpcSubscriptions } from '@solana/kit';

import { decodeAccount, InvalidAccountError } from './fetch.js';
import type { AccountType, Keyed } from './fetch.js';
import { wrapError } from './wrap-error.js';
import { checkAddress, checkNames } from '../validate/validate.js';

const NAMES: Readonly<Record<keyof WatchOptions, true>> = { commitment: true, signal: true };

/** The server ended a subscription that nobody had stopped. */
export class SubscriptionEndedError extends Error {
  override readonly name = 'SubscriptionEndedError';

  constructor(options?: ErrorOptions) {
    super('the subscription ended', options);
  }
}

/** What to watch. */
export interface WatchTarget<TValue> {
  readonly address: Address;
  readonly programId: Address;
  readonly type: AccountType<TValue>;
}

/** How to watch an account. */
export interface WatchOptions {
  /** Without it `confirmed`. */
  readonly commitment?: 'confirmed' | 'finalized' | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** The notices of a subscription until the signal fires. It ends in no other way without an error. */
export async function* subscribe<TNotice>(
  pending: PendingRpcSubscriptionsRequest<TNotice>,
  doing: string,
  signal?: AbortSignal,
): AsyncGenerator<TNotice, void> {
  const left = new AbortController();
  const abortSignal = signal ? AbortSignal.any([signal, left.signal]) : left.signal;
  if (signal?.aborted === true) return;
  try {
    yield* await pending.subscribe({ abortSignal });
    if (!abortSignal.aborted) throw new SubscriptionEndedError();
  } catch (error) {
    if (abortSignal.aborted) return;
    throw wrapError(doing, error);
  } finally {
    left.abort(); // the caller may have left the loop
  }
}

/**
 * Gives an account each time it changes, until the signal fires. A lost connection is an error.
 *
 * It does not give the account as it is now: that is a read of its own. An account that was closed gives nothing,
 * because there is nothing left to decode.
 */
export async function* watch<TValue>(
  rpcSubscriptions: RpcSubscriptions<AccountNotificationsApi>,
  { address, programId, type }: WatchTarget<TValue>,
  options: WatchOptions = {},
): AsyncGenerator<Keyed<TValue>, void> {
  checkNames(options, NAMES);
  checkAddress('programId', programId); // no account has the owner undefined: every change would be left out
  const { commitment = 'confirmed', signal } = options;
  const pending = rpcSubscriptions.accountNotifications(address, { commitment, encoding: 'base64' });
  for await (const { context, value } of subscribe(pending, `watching ${type.name} account ${address}`, signal)) {
    if (value.owner !== programId) continue;
    try {
      const data = getBase64Encoder().encode(value.data[0]);
      yield { address, slot: context.slot, value: decodeAccount(type, address, data) };
    } catch (error) {
      if (!(error instanceof InvalidAccountError)) throw error;
    }
  }
}
