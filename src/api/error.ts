import { parseJsonWithBigInts } from '@solana/rpc-spec-types';

import { HTTP_PAYMENT_REQUIRED, HTTP_TOO_MANY_REQUESTS } from '../core/http-status.js';
import { UnexpectedStatusError } from './transport.js';

const HTTP_BAD_GATEWAY = 502;
const HTTP_BAD_REQUEST = 400;
const HTTP_CLIENT_CLOSED_REQUEST = 499;
const HTTP_CONFLICT = 409;
const HTTP_FORBIDDEN = 403;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_NOT_FOUND = 404;
const HTTP_REQUEST_ENTITY_TOO_LARGE = 413;
const HTTP_UNAUTHORIZED = 401;

/** Bounds an error code that a client reads but does not know: a newer peer may add codes. */
export const CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
/** A longer message is not taken for one of the API. */
export const MAX_ERROR_MESSAGE_BYTES = 256;
const MESSAGE_PATTERN = /^[\x20-\x7e]*$/;

/** What a node or a provider answers for each code: the HTTP status, and the message in plain words. */
export const API_ERRORS = {
  bad_request: { httpStatus: HTTP_BAD_REQUEST, message: 'bad request' },
  channel_node_stale: {
    httpStatus: HTTP_CONFLICT,
    message: 'channel was opened against a previous node incarnation',
  },
  channel_not_open: { httpStatus: HTTP_NOT_FOUND, message: 'channel is not open' },
  client_closed_request: { httpStatus: HTTP_CLIENT_CLOSED_REQUEST, message: 'client closed request' },
  conflict: { httpStatus: HTTP_CONFLICT, message: 'resource conflict' },
  internal: { httpStatus: HTTP_INTERNAL_SERVER_ERROR, message: 'internal error' },
  invalid_subscription: { httpStatus: HTTP_FORBIDDEN, message: 'subscription is not valid for this node' },
  invalid_ticket: { httpStatus: HTTP_FORBIDDEN, message: 'ticket is not valid' },
  invalid_voucher_signature: { httpStatus: HTTP_BAD_REQUEST, message: 'voucher signature is invalid' },
  lease_not_funded: { httpStatus: HTTP_PAYMENT_REQUIRED, message: 'lease is not funded for this session' },
  method_not_allowed: { httpStatus: HTTP_METHOD_NOT_ALLOWED, message: 'method not allowed' },
  mode_not_stream: { httpStatus: HTTP_BAD_REQUEST, message: 'channel is not in stream mode' },
  mode_not_voucher: { httpStatus: HTTP_BAD_REQUEST, message: 'channel is not in voucher mode' },
  not_found: { httpStatus: HTTP_NOT_FOUND, message: 'resource not found' },
  peer_limit_reached: { httpStatus: HTTP_CONFLICT, message: 'peer limit reached' },
  prepay_below_minimum: { httpStatus: HTTP_PAYMENT_REQUIRED, message: 'prepay below node minimum' },
  /** The node could not reach the provider of the plan to exchange a ticket request. */
  provider_unreachable: { httpStatus: HTTP_BAD_GATEWAY, message: 'plan provider did not answer' },
  rate_limited: { httpStatus: HTTP_TOO_MANY_REQUESTS, message: 'rate limited' },
  request_too_large: { httpStatus: HTTP_REQUEST_ENTITY_TOO_LARGE, message: 'request too large' },
  session_not_found: { httpStatus: HTTP_NOT_FOUND, message: 'session not found' },
  terms_rejected: { httpStatus: HTTP_BAD_REQUEST, message: 'terms rejected' },
  /** Almost always a wrong clock on the device that signed the ticket request. */
  ticket_request_stale: {
    httpStatus: HTTP_FORBIDDEN,
    message: 'ticket request is stale: check the device clock',
  },
  unauthorized: { httpStatus: HTTP_UNAUTHORIZED, message: 'unauthorized' },
  voucher_exceeds_escrow: { httpStatus: HTTP_BAD_REQUEST, message: 'voucher exceeds escrow' },
} as const satisfies Readonly<Record<string, ApiErrorInfo>>;

/** The node could not read the chain for now. It shares the code of a rate limit, so the call is repeated like one. */
export const CHAIN_BUSY = {
  code: 'rate_limited',
  httpStatus: HTTP_TOO_MANY_REQUESTS,
  message: "the node's network service is busy, try again",
} as const;
/** Earlier tickets hold all the data of the subscription. It shares the code of a ticket that is not valid. */
export const PLAN_DATA_RESERVED = {
  code: 'invalid_ticket',
  httpStatus: HTTP_FORBIDDEN,
  message: 'the data of this plan is used up or held by earlier tickets',
} as const;
/** The data of this ticket is used up. It shares the code of a ticket that is not valid, so a new one is asked for. */
export const TICKET_USED_UP = {
  code: 'invalid_ticket',
  httpStatus: HTTP_FORBIDDEN,
  message: 'the data of this ticket is used up',
} as const;

/** These travel as `invalid_ticket`, because a client may refuse a code that it does not know. */
const FINER_TICKET_CODES = ['provider_unreachable', 'ticket_request_stale'] as const;

/** A node or a provider refused. Decide on `code`; the message is for people. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  /** One of `ApiErrorCode`, or a code that this version does not know. */
  readonly code: string;
  readonly httpStatus: number;
  /** The message alone, as the server sent it. */
  readonly detail: string;

  constructor({ code, httpStatus, message }: ApiErrorInfo & { readonly code: string }) {
    super(`${code}: ${message}`);
    this.code = code;
    this.detail = message;
    this.httpStatus = httpStatus;
  }
}

/** The codes that a node or a provider can answer with. */
export type ApiErrorCode = keyof typeof API_ERRORS;

/** What stands for one code. */
export interface ApiErrorInfo {
  readonly httpStatus: number;
  readonly message: string;
}

/** Reads the body of an error answer. */
export function parseError(httpStatus: number, body: Uint8Array): ApiError | UnexpectedStatusError {
  const { code, message } = readError(body);
  if (typeof code !== 'string' || !CODE_PATTERN.test(code) || typeof message !== 'string' || !isMessage(message)) {
    return new UnexpectedStatusError(httpStatus);
  }

  const finer = FINER_TICKET_CODES.find((name) => code === 'invalid_ticket' && message === API_ERRORS[name].message);
  return new ApiError({ code: finer ?? code, httpStatus, message });
}

function isMessage(text: string): boolean {
  return text.length <= MAX_ERROR_MESSAGE_BYTES && MESSAGE_PATTERN.test(text);
}

function readError(body: Uint8Array): { readonly code?: unknown; readonly message?: unknown } {
  let parsed: unknown;
  try {
    parsed = parseJsonWithBigInts(new TextDecoder('utf-8', { ignoreBOM: true }).decode(body));
  } catch {
    return {}; // no JSON: the caller reports the status
  }
  if (typeof parsed !== 'object' || parsed === null || !('error' in parsed)) return {};
  return typeof parsed.error === 'object' && parsed.error !== null ? parsed.error : {};
}
