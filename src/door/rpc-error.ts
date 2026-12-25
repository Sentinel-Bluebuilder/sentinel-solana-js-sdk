// The error types that the Go SDK takes from its JSON-RPC library.

const CODE_REFUSED = 429;
const RPC_INVALID_PARAMS = -32602;
const RPC_INVALID_REQUEST = -32600;
export const RPC_METHOD_NOT_FOUND = -32601;
const RPC_SIGNATURE_VERIFICATION = -32003;

/** With one of these codes the server has forwarded nothing; `isRefused` in tx/ gives the reasons. */
export const REFUSED_CODES: readonly number[] = [
  CODE_REFUSED,
  RPC_INVALID_PARAMS,
  RPC_INVALID_REQUEST,
  RPC_METHOD_NOT_FOUND,
  RPC_SIGNATURE_VERIFICATION,
];

const REFUSALS = {
  cancelled: 'the caller stopped waiting before the call went out',
  credit: 'the chain server wants to be paid first (HTTP 402)',
  queue: 'too many calls (429) wait for the public chain server',
  resting: 'the chain server refuses calls (429) and is not asked for a moment',
} as const;

/** The chain server said no. `code` is the JSON-RPC code, `status` the HTTP status; at least one of them is set. */
export class RpcError extends Error {
  override readonly name: string = 'RpcError';
  readonly code: number | undefined;
  readonly data: unknown;
  /** What the server asked for in its Retry-After header. */
  readonly retryAfterMs: number | undefined;
  readonly status: number | undefined;

  constructor(message: string, details: RpcErrorDetails) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.code = details.code;
    this.data = details.data;
    // The transport of an app can give anything. With NaN the door would rest for ever.
    this.retryAfterMs = (details.retryAfterMs ?? -1) >= 0 ? details.retryAfterMs : undefined;
    this.status = details.status;
  }
}

/** No usable answer: the server may have done what was asked, unless `neverConnected` is true. */
export class RpcLostError extends Error {
  override readonly name = 'RpcLostError';
  /** No connection was made, so no byte of the request left this computer. A browser never says so. */
  readonly neverConnected: boolean;
  readonly status: number | undefined;
  /** The time for one request was up. */
  readonly timedOut: boolean;

  constructor(message: string, details: RpcLostErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.neverConnected = details.neverConnected ?? false;
    this.status = details.status;
    this.timedOut = details.timedOut ?? false;
  }
}

/** The door's own refusal: this call did not go out, or the server would not look at it. Its code is 429. */
export class RpcRefusedError extends RpcError {
  override readonly name = 'RpcRefusedError';
  readonly reason: RefusalReason;

  constructor(reason: RefusalReason, cause?: unknown) {
    super(REFUSALS[reason], { cause, code: CODE_REFUSED });
    this.reason = reason;
  }
}

/**
 * - `cancelled`: the caller stopped first.
 * - `credit`: the server wants to be paid.
 * - `queue`: no turn came under the limits.
 * - `resting`: the server refuses calls.
 */
export type RefusalReason = keyof typeof REFUSALS;

/** What is known about a refusal. */
export interface RpcErrorDetails {
  readonly cause?: unknown;
  readonly code?: number | undefined;
  readonly data?: unknown;
  readonly retryAfterMs?: number | undefined;
  readonly status?: number | undefined;
}

/** What is known about a lost answer. */
export interface RpcLostErrorDetails {
  readonly cause?: unknown;
  readonly neverConnected?: boolean;
  readonly status?: number | undefined;
  readonly timedOut?: boolean;
}
