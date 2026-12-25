import { isSolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR } from '@solana/kit';

import { HTTP_TOO_MANY_REQUESTS } from '../core/http-status.js';
import { causesOf, messageOf } from '../core/wrap-error.js';
import { neverConnected } from '../door/rpc-attempt.js';
import { RpcError, RpcLostError } from '../door/rpc-error.js';

const HTTP_SERVER_ERROR = 500;
const RPC_INVALID_PARAMS = -32602;
const RPC_INVALID_REQUEST = -32600;
const RPC_METHOD_NOT_FOUND = -32601;
const RPC_NODE_UNHEALTHY = -32005;
const RPC_SIGNATURE_VERIFICATION = -32003;

// Kit gives its own errors the codes from 1 up and from 1,000,000 up; all others came from the server.
const FIRST_KIT_CODE = 1_000_000;
const LAST_GENERAL_KIT_CODE = 99;

const REFUSED_CODES: readonly number[] = [
  HTTP_TOO_MANY_REQUESTS,
  RPC_INVALID_PARAMS,
  RPC_INVALID_REQUEST,
  RPC_METHOD_NOT_FOUND,
  RPC_SIGNATURE_VERIFICATION,
];

/** What is known about a failed call: the HTTP status, the JSON-RPC code, or that no connection was made. */
export interface RpcFailure {
  readonly httpStatus?: number;
  readonly notConnected?: boolean;
  readonly rpcCode?: number;
}

/** Tells whether the server does not offer the method at all. */
export function isMethodNotFound(error: unknown): boolean {
  return readRpcFailure(error).rpcCode === RPC_METHOD_NOT_FOUND;
}

/**
 * Tells whether a failed send proves that nothing was forwarded to the cluster. Every other error leaves the outcome
 * open. Not proof, on purpose:
 * - -32002: the server ran its own check, and "already been processed" in it means that the transaction landed;
 * - -32429 inside a 200 answer: no standard says what the server did with the request before.
 *
 * 429 is proof, also as the code of an answer: it is the number of HTTP for a request that was not served because there
 * were too many. -32429 only looks like it. Providers chose it themselves, so it says that the server is busy, and not
 * that it left this request alone.
 */
export function isRefused(error: unknown): boolean {
  const { httpStatus, notConnected, rpcCode } = readRpcFailure(error);
  if (rpcCode !== undefined) return REFUSED_CODES.includes(rpcCode);
  return httpStatus === HTTP_TOO_MANY_REQUESTS || notConnected === true;
}

/** Tells whether the same call may work a little later. */
export function isTransient(error: unknown): boolean {
  const { httpStatus, rpcCode } = readRpcFailure(error);
  if (rpcCode === HTTP_TOO_MANY_REQUESTS || rpcCode === RPC_NODE_UNHEALTHY) return true;
  // Also the 200 of an answer that cannot be read: the door has asked twice by then, so the server is no RPC server.
  if (httpStatus !== undefined) return httpStatus === HTTP_TOO_MANY_REQUESTS || httpStatus >= HTTP_SERVER_ERROR;
  if (rpcCode !== undefined) return false;
  // fetch reports every network failure as a TypeError; a time limit is a DOMException.
  return causesOf(error).some(
    (cause) => cause instanceof RpcLostError || cause instanceof TypeError || isTimeout(cause),
  );
}

/**
 * Tells whether the server says in words that it does not know the blockhash. That proves nothing about a transaction in
 * flight, so ask it only before a send.
 */
export function namesBlockhash(error: unknown): boolean {
  if (readRpcFailure(error).rpcCode === undefined) return false;
  return causesOf(error).some((cause) => serverText(cause).toLowerCase().includes('blockhash'));
}

/** Reads the typed parts of an error; the text of an error decides nothing. The code counts before the status. */
export function readRpcFailure(error: unknown): RpcFailure {
  for (const cause of causesOf(error)) {
    if (cause instanceof RpcError) return known({ httpStatus: cause.status, rpcCode: cause.code });
    if (cause instanceof RpcLostError) return known({ httpStatus: cause.status, notConnected: cause.neverConnected });
    if (isSolanaError(cause, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) return { httpStatus: cause.context.statusCode };
    if (isSolanaError(cause)) {
      const code: number = cause.context.__code;
      if (code <= 0 || (code > LAST_GENERAL_KIT_CODE && code < FIRST_KIT_CODE)) return { rpcCode: code };
    }
  }
  return neverConnected(error) ? { notConnected: true } : {};
}

function isTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

function known({
  httpStatus,
  notConnected,
  rpcCode,
}: { [Key in keyof RpcFailure]: RpcFailure[Key] | undefined }): RpcFailure {
  return {
    ...(httpStatus !== undefined && { httpStatus }),
    ...(notConnected !== undefined && { notConnected }),
    ...(rpcCode !== undefined && { rpcCode }),
  };
}

/** Kit has a text of its own for some codes and keeps the words of the server beside it. */
function serverText(error: unknown): string {
  const context: object = isSolanaError(error) ? error.context : {};
  return '__serverMessage' in context ? String(context.__serverMessage) : messageOf(error);
}
