// A fake chain behind a real HTTP server, after the Go SDK's sdktest.FakeRPC.
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  getBase58Decoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
} from '@solana/kit';
import type { Address, CompiledTransactionMessage, Transaction } from '@solana/kit';

import type { DoorTransport } from '../../src/door/door.js';
import { createAttempt, fetchTransport, ownTransports } from '../../src/door/rpc-attempt.js';

const BLOCKHASH_BYTES = 32;
const VALID_BLOCKS = 150;

type Answer = { readonly error: object } | { readonly result: unknown };
type Params = readonly unknown[];

/** How the server answers one call wrongly. With `arrives` the fake chain gets the call and only the answer is lost. */
export interface Fault {
  readonly arrives?: boolean;
  readonly body?: string;
  readonly code?: number;
  /** Where a redirect goes. */
  readonly location?: string;
  readonly message?: string;
  readonly result?: unknown;
  readonly status?: number;
}

export interface SentTransaction {
  readonly message: CompiledTransactionMessage;
  readonly raw: string;
  readonly signature: string;
  readonly transaction: Transaction;
}

export interface SimulateResult {
  readonly err?: unknown;
  readonly fee?: number | null;
  readonly logs?: readonly string[] | null;
  /** In the order of the accounts of the message. */
  readonly postBalances?: readonly number[] | null;
  readonly preBalances?: readonly number[] | null;
  readonly unitsConsumed?: number;
}

export class FakeRpc {
  readonly accounts = new Map<string, { readonly data: Uint8Array; readonly owner: Address }>();
  blockHeight = 0;
  // eslint-disable-next-line sentinel/no-address -- any 32 bytes
  blockhash = 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N';
  /** Milliseconds before a method is answered. */
  readonly delays = new Map<string, number>();
  /** Sees each call with its number, from 1, for its method. Undefined is an honest answer. */
  fault: (method: string, call: number) => Fault | undefined = () => undefined;
  /** The height that is final; without it, the one that is confirmed. */
  finalHeight: number | undefined;
  landedErr: unknown = null;
  landedStatus = 'confirmed';
  logs: readonly string[] = [];
  readonly methods: string[] = [];
  prioritizationFees: readonly number[] = [];
  /** The options of each send. */
  readonly sendOptions: unknown[] = [];
  readonly sent: SentTransaction[] = [];
  simulate: (message: CompiledTransactionMessage) => SimulateResult = () => ({ unitsConsumed: 5_000 });
  slot = 100;
  statusSlot: number | undefined;
  readonly statuses = new Map<string, string>();
  transactionMetaErrMissing = false;
  transactionMetaMissing = false;
  transactionMissing = false;
  unconfirmed = false;
  url = '';
  readonly #server: Server = createServer((request, response) => {
    void this.#serve(request, response);
  });

  static async start(): Promise<FakeRpc> {
    const fake = new FakeRpc();
    await new Promise<void>((resolve) => fake.#server.listen(0, '127.0.0.1', resolve));
    fake.url = `http://127.0.0.1:${String((fake.#server.address() as AddressInfo).port)}`;
    return fake;
  }

  /** The transport of this SDK without the door: what the tests of the Go package use. */
  get client(): { readonly transport: DoorTransport } {
    const attempt = createAttempt({ timeoutMs: 30_000, url: this.url }, fetchTransport(this.url));
    const transport: DoorTransport = async ({ payload, signal }) => (await attempt({ payload, signal })).body as never;
    ownTransports.add(transport);
    return { transport };
  }

  /** Each signature that was sent, once. */
  get signatures(): readonly string[] {
    return [...new Set(this.sent.map(({ signature }) => signature))];
  }

  calls(method: string): number {
    return this.methods.filter((name) => name === method).length;
  }

  close(): void {
    this.#server.closeAllConnections();
    this.#server.close();
  }

  #answer(method: string, params: Params): Answer {
    const context = { slot: this.slot };
    switch (method) {
      case 'getAccountInfo': {
        const account = this.accounts.get(params[0] as string);
        const data = account && [Buffer.from(account.data).toString('base64'), 'base64'];
        const value = account ? { data, executable: false, lamports: 1, owner: account.owner, space: 0 } : null;
        return { result: { context, value } };
      }
      case 'getEpochInfo':
        return { result: { absoluteSlot: this.slot, blockHeight: this.#heightAt(params[0]) } };
      case 'getLatestBlockhash': {
        const value = { blockhash: this.blockhash, lastValidBlockHeight: this.slot + VALID_BLOCKS };
        return { result: { context, value } };
      }
      case 'getRecentPrioritizationFees': {
        const first = this.slot - this.prioritizationFees.length;
        return { result: this.prioritizationFees.map((fee, i) => ({ prioritizationFee: fee, slot: first + i })) };
      }
      case 'getSignatureStatuses': {
        const value = (params[0] as string[]).map((signature) => this.#status(signature));
        return { result: { context: { slot: this.statusSlot ?? this.slot }, value } };
      }
      case 'getTransaction':
        return this.#transaction(params[1] as { maxSupportedTransactionVersion?: number });
      case 'sendTransaction':
        this.sendOptions.push(params[1]);
        return { result: this.#send(params[0] as string) };
      case 'simulateTransaction': {
        const {
          err = null,
          logs = [],
          unitsConsumed = 0,
          ...costs
        } = this.simulate(decode(params[0] as string).message);
        return { result: { context, value: { ...costs, err, logs, unitsConsumed } } };
      }
      default:
        return { error: { code: -32601, message: `method not found: ${method}` } };
    }
  }

  /** A server takes "finalized" when the caller names nothing. */
  #heightAt(config: unknown): number {
    const { commitment = 'finalized' } = (config ?? {}) as { commitment?: string };
    return commitment === 'finalized' ? (this.finalHeight ?? this.blockHeight) : this.blockHeight;
  }

  #send(raw: string): string {
    const decoded = decode(raw);
    this.sent.push(decoded);
    if (!this.unconfirmed) this.statuses.set(decoded.signature, this.landedStatus);
    return decoded.signature;
  }

  async #serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const call = JSON.parse(Buffer.concat(parts).toString()) as { id: unknown; method: string; params: Params };
    this.methods.push(call.method);
    await new Promise((resolve) => setTimeout(resolve, this.delays.get(call.method) ?? 0));

    const fault = this.fault(call.method, this.calls(call.method));
    if (fault?.status !== undefined) {
      if (fault.arrives === true) this.#answer(call.method, call.params);
      response.statusCode = fault.status;
      if (fault.location !== undefined) response.setHeader('location', fault.location);
      response.end(fault.body ?? '');
      return;
    }

    const answer = fault === undefined || fault.arrives === true ? this.#answer(call.method, call.params) : undefined;
    const wrong = fault === undefined ? answer : wrongAnswer(fault);
    if (wrong === undefined) {
      request.socket.destroy();
      return;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ id: call.id, jsonrpc: '2.0', ...wrong }));
  }

  #status(signature: string): object | null {
    const confirmationStatus = this.statuses.get(signature);
    if (confirmationStatus === undefined) return null;
    return { confirmationStatus, confirmations: 1, err: this.landedErr, slot: this.slot };
  }

  #transaction({ maxSupportedTransactionVersion }: { maxSupportedTransactionVersion?: number }): Answer {
    if (maxSupportedTransactionVersion !== 1) {
      return { error: { code: -32015, message: 'Transaction version (1) is not supported by the requesting client' } };
    }
    if (this.transactionMissing) return { result: null };
    if (this.transactionMetaMissing) return { result: { meta: null, slot: this.slot } };
    const err = this.transactionMetaErrMissing ? null : this.landedErr;
    return { result: { meta: { err, logMessages: this.logs }, slot: this.slot } };
  }
}

/** A different blockhash for each number. */
export function blockhashOf(value: number): string {
  return getBase58Decoder().decode(new Uint8Array(BLOCKHASH_BYTES).fill(value));
}

/** The program of each instruction. */
export function programsOf(message: CompiledTransactionMessage): readonly (Address | undefined)[] {
  const indexes =
    message.version === 1
      ? message.instructionHeaders.map(({ programAccountIndex }) => programAccountIndex)
      : message.instructions.map(({ programAddressIndex }) => programAddressIndex);
  return indexes.map((index) => message.staticAccounts[index]);
}

function decode(raw: string): SentTransaction {
  const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(raw));
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  // A transaction that is only simulated has no signature yet.
  const isSigned = Object.values(transaction.signatures)[0] !== null;
  return { message, raw, signature: isSigned ? getSignatureFromTransaction(transaction) : '', transaction };
}

function wrongAnswer(fault: Fault): Answer | undefined {
  if ('result' in fault) return { result: fault.result };
  if (fault.code === undefined) return undefined;
  return { error: { code: fault.code, message: fault.message ?? 'fault' } };
}
