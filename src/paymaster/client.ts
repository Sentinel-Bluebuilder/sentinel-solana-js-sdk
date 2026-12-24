import { address, getBase64EncodedWireTransaction, getBase64Encoder, getTransactionDecoder } from '@solana/kit';
import type { Address, Transaction } from '@solana/kit';
import { parseJsonWithBigInts, stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { UnexpectedRedirectError, UnexpectedStatusError } from '../api/transport.js';
import { inStep, wrapError } from '../core/wrap-error.js';
import { addressOf, cleaner } from '../door/rpc-attempt.js';
import type { Clean } from '../door/rpc-attempt.js';
import { checkTime } from '../validate/validate.js';

const FREE = 'free';
const HTTP_FIRST_ERROR = 300;
const HTTP_OK = 200;
const MAX_RESPONSE_BYTES = 1_048_576;
const MAX_U64 = 0xffff_ffff_ffff_ffffn;
const REQUEST_TIMEOUT_MS = 10_000;

/** The server refused, in its own words. */
export class KoraError extends Error {
  readonly code: number;
  override readonly name = 'KoraError';

  constructor(message: string, code: number) {
    super(`${message} (code ${code.toString()})`);
    this.code = code;
  }
}

/** How to reach the server of a paymaster. */
export interface ClientOptions {
  /** Sent as `X-Api-Key`. */
  readonly apiKey?: string | undefined;
  readonly timeoutMs?: number | undefined;
}

/** What a transaction costs. */
export interface Estimate {
  /** Undefined when the server did not name a price in the token. */
  readonly feeBaseUnits: bigint | undefined;
  /** Undefined when the server did not name it. */
  readonly feeLamports: bigint | undefined;
  readonly paymentAddress: Address;
  readonly signer: Address;
}

/** Who signs for the server, and who is paid. */
export interface PayerSigner {
  readonly paymentAddress: Address;
  readonly signer: Address;
}

/** How the server sets its price. */
export interface Price {
  readonly type: string;
}

interface Call {
  readonly method: string;
  /** Made inside the call, so that its errors name the method too. */
  readonly params: () => object;
  readonly signal: AbortSignal | undefined;
}

type JsonObject = Readonly<Record<string, unknown>>;

/** Talks to a Kora server. */
export class Client {
  readonly #address: string;
  /** A server may repeat the request in its error, with the key. */
  readonly #clean: Clean;
  readonly #headers: Readonly<Record<string, string>>;
  readonly #timeoutMs: number;

  constructor(endpoint: string, { apiKey, timeoutMs = REQUEST_TIMEOUT_MS }: ClientOptions = {}) {
    checkTime('timeoutMs', timeoutMs);
    const { address: target, headers } = addressOf(endpoint);
    this.#address = target;
    this.#clean = cleaner(endpoint, apiKey === undefined ? [] : [apiKey.trim()]);
    this.#headers = { ...headers, ...(apiKey !== undefined && apiKey !== '' && { 'x-api-key': apiKey }) };
    this.#timeoutMs = timeoutMs;
  }

  /** Asks what a transaction costs in the fee token. */
  async estimateTransactionFee(
    transaction: Transaction,
    { feePayer, feeToken }: { readonly feePayer: Address; readonly feeToken: Address },
    signal?: AbortSignal,
  ): Promise<Estimate> {
    const params = (): object => ({
      fee_token: feeToken,
      sig_verify: false,
      signer_key: feePayer,
      transaction: encodeTransaction(transaction),
    });
    return this.#call({ method: 'estimateTransactionFee', params, signal }, (result) => ({
      feeBaseUnits: optionalU64(result, 'fee_in_token'),
      feeLamports: optionalU64(result, 'fee_in_lamports'),
      paymentAddress: readAddress(result, 'payment_address'),
      signer: readAddress(result, 'signer_pubkey'),
    }));
  }

  /** Asks who signs as the fee payer, and where the fee token goes. */
  async payerSigner(signal?: AbortSignal): Promise<PayerSigner> {
    return this.#call({ method: 'getPayerSigner', params: () => ({}), signal }, (result) => ({
      paymentAddress: readAddress(result, 'payment_address'),
      signer: readAddress(result, 'signer_address'),
    }));
  }

  /** Asks how the server sets its price. */
  async price(signal?: AbortSignal): Promise<Price> {
    return this.#call({ method: 'getConfig', params: () => ({}), signal }, (result) => {
      const type = objectOf(objectOf(result['validation_config'])['price'])['type'];
      if (typeof type !== 'string') throw new TypeError('decoding result: no price type');
      return { type };
    });
  }

  /** Lets the server sign as the fee payer. The answer is not checked here: the sender does that. */
  async signTransaction(transaction: Transaction, feePayer: Address, signal?: AbortSignal): Promise<Transaction> {
    const params = (): object => ({
      sig_verify: false,
      signer_key: feePayer,
      transaction: encodeTransaction(transaction),
    });
    return this.#call({ method: 'signTransaction', params, signal }, (result) => {
      if (result['lighthouse_assertion_added'] === true) {
        throw new Error("lighthouse assertion added, disable kora's lighthouse");
      }
      return readTransaction(result['signed_transaction']);
    });
  }

  async #call<T>(call: Call, read: (result: JsonObject) => T): Promise<T> {
    try {
      const { body, status } = await this.#post(call);
      const { answer, unread } = parse(body);
      const { error, result } = objectOf(answer);

      if (error !== undefined && error !== null) throw koraError(objectOf(error), this.#clean);
      if (status < HTTP_OK || status >= HTTP_FIRST_ERROR) throw new UnexpectedStatusError(status);
      if (unread) throw unread;
      return read(resultOf(result));
    } catch (error) {
      throw wrapError(`paymaster ${call.method}`, error);
    }
  }

  async #post({ method, params, signal }: Call): Promise<{ readonly body: string; readonly status: number }> {
    const given = params();
    const request = await inStep('encoding request', () =>
      stringifyJsonWithBigInts({ id: 1, jsonrpc: '2.0', method, params: given }),
    );
    const limit = AbortSignal.timeout(this.#timeoutMs);
    let response: Response;
    try {
      response = await fetch(this.#address, {
        body: request,
        headers: this.#headers,
        method: 'POST',
        redirect: 'manual', // the key and the transaction are for this server only
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
      });
    } catch (error) {
      throw wrapError('sending request', error);
    }

    // A browser does not show where a redirect goes, only that there is one.
    if (response.type === 'opaqueredirect' || response.headers.has('location')) {
      await response.body?.cancel();
      throw new UnexpectedRedirectError();
    }
    return { body: await readText(response), status: response.status };
  }
}

/** Tells whether the server asks for nothing. */
export function isFree({ type }: Price): boolean {
  return type === FREE;
}

function encodeTransaction(transaction: Transaction): string {
  try {
    return getBase64EncodedWireTransaction(transaction);
  } catch (error) {
    throw wrapError('encoding transaction', error);
  }
}

function koraError({ code, message }: JsonObject, clean: Clean): KoraError {
  return new KoraError(typeof message === 'string' ? clean(message) : 'no message', Number(code ?? 0));
}

function objectOf(value: unknown): JsonObject {
  return typeof value === 'object' && value !== null ? (value as JsonObject) : {};
}

function optionalU64(result: JsonObject, name: string): bigint | undefined {
  const value = result[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'bigint' || value < 0n || value > MAX_U64) {
    throw new TypeError(`decoding result: ${name} is not a u64`);
  }
  return value;
}

/**
 * Every integer stays exact. An error is given back, whatever its class, because a refusal without good JSON is told by
 * its status.
 */
function parse(body: string): { readonly answer?: unknown; readonly unread?: Error } {
  try {
    return { answer: parseJsonWithBigInts(body) };
  } catch (error) {
    // Its text can show a piece of the answer, and the answer may repeat the key.
    return { unread: new Error(`decoding response: ${(error as Error).name}`) };
  }
}

function readAddress(result: JsonObject, name: string): Address {
  const value = result[name];
  try {
    return address(typeof value === 'string' ? value : '');
  } catch (error) {
    throw wrapError(`parsing ${name}`, error);
  }
}

async function readText(response: Response): Promise<string> {
  const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  for (;;) {
    let part: { readonly value?: Uint8Array | undefined } | undefined;
    try {
      part = await reader?.read();
    } catch (error) {
      throw wrapError('reading response', error);
    }
    if (part?.value === undefined) return text + decoder.decode();

    bytes += part.value.length;
    if (bytes > MAX_RESPONSE_BYTES) {
      await reader?.cancel();
      throw new Error(`response exceeds ${MAX_RESPONSE_BYTES.toString()} bytes`);
    }
    text += decoder.decode(part.value, { stream: true });
  }
}

function readTransaction(encoded: unknown): Transaction {
  try {
    if (typeof encoded !== 'string') throw new TypeError('not a text');
    return getTransactionDecoder().decode(getBase64Encoder().encode(encoded));
  } catch (error) {
    throw wrapError('decoding signed_transaction', error);
  }
}

/** As in Go, null is a result without members, and no result at all is an error. */
function resultOf(value: unknown): JsonObject {
  if (value === undefined || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('decoding result: not an object');
  }
  return objectOf(value);
}
