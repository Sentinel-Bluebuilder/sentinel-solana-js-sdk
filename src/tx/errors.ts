import type { Signature } from '@solana/kit';

import { messageOf } from '../core/wrap-error.js';
import type { InFlight } from './inflight.js';

/** A send that did not end with a receipt. Its class says what happened to the money. */
export abstract class SendError extends Error {
  /** The name that the caller gave the transaction. */
  readonly label: string | undefined;

  constructor(message: string, { cause, label }: SendErrorOptions = {}) {
    super(label === undefined ? message : `${label}: ${message}`, cause === undefined ? undefined : { cause });
    this.label = label;
  }
}

/**
 * Nothing was sent, so nothing can be paid. Drop what `beforeSend` recorded before you send again: `settle` would send
 * it, and both could be paid.
 */
export class UnsentError extends SendError {
  override readonly name = 'UnsentError';

  constructor(cause: unknown, label?: string) {
    super(messageOf(cause), { cause, label });
  }
}

/**
 * The transaction can never land any more, with proof: nothing was paid. Drop what `beforeSend` recorded before you send
 * again: `settle` goes on calling it `expired`, also when the new payment has landed.
 */
export class BlockhashExpiredError extends SendError {
  override readonly name = 'BlockhashExpiredError';

  constructor(options?: SendErrorOptions) {
    super('blockhash expired', options);
  }
}

/**
 * An earlier try was sent and has expired; the next one was not sent. Nothing was paid. Drop what `beforeSend` recorded
 * before you send again: `settle` would send it, and both could be paid.
 */
export class RetryFailedError extends SendError {
  override readonly name = 'RetryFailedError';

  constructor(cause: unknown, label?: string) {
    super(`an earlier try expired, and the next one was not sent: ${messageOf(cause)}`, { cause, label });
  }
}

/** The transaction landed and failed: it changed nothing, but its fee was paid. */
export class FailedOnChainError extends SendError {
  override readonly name = 'FailedOnChainError';
  /** An earlier try of the same send had expired before. */
  readonly priorIndeterminate: boolean;
  readonly signature: Signature;

  constructor(cause: unknown, details: FailedOnChainDetails) {
    const what = details.priorIndeterminate
      ? 'landed and failed, its fee was paid; an earlier try had expired'
      : 'landed and failed, only its fee was paid';
    super(`${what}: ${messageOf(cause)}`, { cause, label: details.label });
    this.priorIndeterminate = details.priorIndeterminate;
    this.signature = details.signature;
  }
}

/** The transaction may have landed or may still land. Before paying again, give `inFlight` to `Sender.settle`. */
export class IndeterminateError extends SendError {
  override readonly name = 'IndeterminateError';
  /**
   * Undefined when a paymaster got the transaction and gave no signature back: it could have sent it. Look then at what
   * the payment changes.
   */
  readonly signature: Signature | undefined;
  readonly #inFlight: InFlight | undefined;

  constructor(inFlight: InFlight | undefined, label?: string, cause?: unknown) {
    const signature = inFlight?.signature;
    const text = `transaction ${signature ?? 'at the paymaster'} outcome is indeterminate`;
    super(cause === undefined ? text : `${text}: ${messageOf(cause)}`, { cause, label });
    this.signature = signature;
    this.#inFlight = inFlight;
  }

  /** What `beforeSend` got, also without a `beforeSend`. It is there whenever the signature is, and no log shows it. */
  get inFlight(): InFlight | undefined {
    return this.#inFlight;
  }
}

/** The server answered with nothing where the answer belongs. */
export class EmptyAnswerError extends Error {
  override readonly name = 'EmptyAnswerError';

  constructor() {
    super('the rpc server gave an empty answer');
  }
}

/** There is nothing to send. */
export class MissingInstructionsError extends Error {
  override readonly name = 'MissingInstructionsError';

  constructor() {
    super('missing instructions');
  }
}

/** The transaction names more accounts than its version allows. */
export class TooManyAccountsError extends Error {
  override readonly name = 'TooManyAccountsError';

  constructor(count: number, limit: number) {
    super(`too many accounts: ${count.toString()} exceed ${limit.toString()}`);
  }
}

/** The transaction has more bytes than allowed. */
export class TransactionTooLargeError extends Error {
  override readonly name = 'TransactionTooLargeError';

  constructor(bytes: number, limit: number) {
    super(`transaction too large: ${bytes.toString()} bytes exceed ${limit.toString()}`);
  }
}

/** The server cannot answer now; the same call may work a little later. */
export class TransientRpcError extends Error {
  override readonly name = 'TransientRpcError';

  constructor(cause: unknown) {
    super(`transient rpc error: ${messageOf(cause)}`, { cause });
  }
}

/** What is known about a transaction that landed and failed. */
export interface FailedOnChainDetails {
  readonly label?: string | undefined;
  readonly priorIndeterminate: boolean;
  readonly signature: Signature;
}

/** The cause of a failed send, and the label that the caller gave it. */
export interface SendErrorOptions extends ErrorOptions {
  readonly label?: string | undefined;
}
