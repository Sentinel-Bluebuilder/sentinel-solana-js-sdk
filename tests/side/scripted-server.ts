// A chain server and a paymaster that answer by a script. Each side plays against its own copy, so whatever differs in
// the end comes from the side and not from the server.
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  createKeyPairSignerFromPrivateKeyBytes,
  getBase58Decoder,
  getBase64Decoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  partiallySignTransaction,
} from '@solana/kit';
import type { KeyPairSigner, Transaction } from '@solana/kit';

import { sleep } from '../../src/core/wait.js';
import { CLASSIC_TOKEN, DECIMALS } from '../support/token.js';

const BLOCKS_TO_LIVE = 150;
const FIRST_HEIGHT = 800;
const FIRST_SLOT = 1_000;
const KEY_BYTES = 32;
const MINT_BYTES = 82;
const MINT_DECIMALS_OFFSET = 44;
const MINT_INITIALIZED_OFFSET = 45;
const PAYMASTER_SEED = 9;

/** The calls that a side makes once for each try. How often it asks for the end depends on the clock, so not those. */
const COUNTED = [
  'estimateTransactionFee',
  'getConfig',
  'getGenesisHash',
  'getLatestBlockhash',
  'getPayerSigner',
  'getRecentPrioritizationFees',
  'signTransaction',
  'simulateTransaction',
];

/** What becomes of a payment once the chain has it. Without a word about it, it lands at once. */
export interface Fate {
  readonly err?: unknown;
  /** Its last valid height passes as soon as the server sees it: at every commitment, or only at "confirmed". */
  readonly expires?: 'confirmed' | true;
  readonly lands?: false;
  readonly landsAfterMs?: number;
  readonly status?: 'confirmed' | 'finalized' | 'processed';
}

/** What the server does, in the words of a case file. */
export interface Script {
  /** The answers to the calls of a method, in order. After the last one the server is honest. */
  readonly answers?: Readonly<Record<string, readonly Step[]>>;
  /** Recent priority fees, the oldest first. */
  readonly fees?: readonly number[];
  readonly genesisHash?: string;
  readonly logs?: readonly string[];
  /** One for each different payment, in the order in which the server saw them. */
  readonly payments?: readonly Fate[];
  readonly paymaster?: { readonly fee?: number; readonly price?: string };
  readonly simulation?: { readonly err?: unknown; readonly unitsConsumed?: number };
  /** The answers about a signature come from a server that is behind. */
  readonly statusBehind?: boolean;
}

/** What the server has seen in the end. */
export interface Seen {
  readonly calls: Readonly<Record<string, number>>;
  /** Payments that landed without an error. More than one is the user's money gone twice. */
  readonly paid: number;
  /** Different signed payments that left the side, to the chain server or to the paymaster. */
  readonly payments: number;
  /** How often each of them came to the chain server. */
  readonly sends: readonly number[];
}

/** One answer that is not honest. Without `arrives`, what was asked for does not happen. */
export interface Step {
  readonly arrives?: true;
  /** Sent as it is. */
  readonly body?: string;
  readonly code?: number;
  /** The connection ends: before the answer, or in the middle of it. */
  readonly cut?: 'answer' | true;
  readonly delayMs?: number;
  readonly forever?: true;
  readonly message?: string;
  readonly result?: unknown;
  readonly retryAfter?: string;
  /** No answer ever comes. */
  readonly silent?: true;
  readonly status?: number;
  readonly times?: number;
}

type Params = Readonly<Record<string, unknown>> & readonly unknown[];

interface Payment {
  readonly fate: Fate;
  /** In the time of `performance.now()`. */
  landsAt: number | undefined;
  sends: number;
  readonly signature: string;
}

export class ScriptedServer {
  url = '';
  readonly #calls = new Map<string, number>();
  #confirmedBlocks = 0;
  #finalBlocks = 0;
  readonly #honest: Readonly<Record<string, (params: Params) => unknown>> = {
    estimateTransactionFee: () => ({
      fee_in_lamports: 5_000,
      fee_in_token: this.#script.paymaster?.fee ?? 7,
      payment_address: this.#paymaster.address,
      signer_pubkey: this.#paymaster.address,
    }),
    getAccountInfo: () => ({ context: this.#context(), value: mint() }),
    getConfig: () => ({ validation_config: { price: { type: this.#script.paymaster?.price ?? 'fixed' } } }),
    getEpochInfo: ([config]) => {
      const { commitment = 'finalized' } = (config ?? {}) as { commitment?: string };
      return epochInfo(commitment === 'finalized' ? this.#finalBlocks : this.#confirmedBlocks);
    },
    getGenesisHash: () => this.#script.genesisHash,
    getLatestBlockhash: () => {
      // A new one after each payment: whoever signs again signs another payment.
      const blockhash = getBase58Decoder().decode(new Uint8Array(KEY_BYTES).fill(this.#payments.size + 1));
      const lastValidBlockHeight = FIRST_HEIGHT + this.#confirmedBlocks + BLOCKS_TO_LIVE;
      return { context: this.#context(), value: { blockhash, lastValidBlockHeight } };
    },
    getPayerSigner: () => ({ payment_address: this.#paymaster.address, signer_address: this.#paymaster.address }),
    getRecentPrioritizationFees: () => {
      const fees = this.#script.fees ?? [];
      return fees.map((fee, i) => ({ prioritizationFee: fee, slot: FIRST_SLOT - fees.length + i }));
    },
    getSignatureStatuses: ([signatures]) => ({
      context: this.#script.statusBehind === true ? { slot: FIRST_SLOT } : this.#context(),
      value: (signatures as readonly string[]).map((signature) => this.#status(signature)),
    }),
    getTransaction: ([signature]) => {
      const payment = this.#find(signature as string);
      if (payment === undefined || !hasLanded(payment)) return null;
      return { meta: { err: payment.fate.err ?? null, logMessages: this.#script.logs ?? [] }, slot: FIRST_SLOT };
    },
    sendTransaction: ([raw]) => {
      const payment = this.#see(decode(raw as string));
      payment.landsAt ??= landingTime(payment.fate);
      return payment.signature;
    },
    signTransaction: async ({ transaction }) => {
      const signed = await partiallySignTransaction([this.#paymaster.keyPair], decode(transaction as string));
      return { signed_transaction: getBase64EncodedWireTransaction(signed), signer_pubkey: this.#paymaster.address };
    },
    simulateTransaction: () => {
      const { err = null, unitsConsumed = 5_000 } = this.#script.simulation ?? {};
      return { context: this.#context(), value: { err, logs: ['simulated'], unitsConsumed } };
    },
  };
  readonly #paymaster: KeyPairSigner;
  /** By their messages: two signatures under one message are one payment. */
  readonly #payments = new Map<string, Payment>();
  readonly #script: Script;
  readonly #server: Server = createServer((request, response) => {
    void this.#serve(request, response);
  });

  private constructor(script: Script, paymaster: KeyPairSigner) {
    this.#script = script;
    this.#paymaster = paymaster;
  }

  static async start(script: Script): Promise<ScriptedServer> {
    const seed = new Uint8Array(KEY_BYTES).fill(PAYMASTER_SEED);
    const server = new ScriptedServer(script, await createKeyPairSignerFromPrivateKeyBytes(seed));
    await new Promise<void>((resolve) => server.#server.listen(0, '127.0.0.1', resolve));
    server.url = `http://127.0.0.1:${String((server.#server.address() as AddressInfo).port)}`;
    return server;
  }

  close(): void {
    this.#server.closeAllConnections();
    this.#server.close();
  }

  /** The chain gets a transaction in another way than from a side: before the situation begins. */
  remember(raw: string): void {
    const payment = this.#see(decode(raw));
    payment.landsAt = landingTime(payment.fate);
  }

  /** With `all`, every method is counted: for a situation in which no call depends on the clock. */
  seen(all: boolean): Seen {
    const payments = [...this.#payments.values()];
    return {
      calls: Object.fromEntries([...this.#calls].filter(([method]) => all || COUNTED.includes(method))),
      paid: payments.filter((payment) => hasLanded(payment) && payment.fate.err === undefined).length,
      payments: payments.length,
      sends: payments.map(({ sends }) => sends),
    };
  }

  #answer(method: string, params: Params): unknown {
    const answer = this.#honest[method];
    if (answer === undefined) throw new Error(`the script knows no ${method}`);
    return answer(params);
  }

  #context(): { readonly slot: number } {
    return { slot: FIRST_SLOT + this.#confirmedBlocks };
  }

  /** Counts what came, whatever the answer will be. */
  #count(method: string, params: Params): number {
    const call = (this.#calls.get(method) ?? 0) + 1;
    this.#calls.set(method, call);
    if (method === 'sendTransaction') this.#see(decode(params[0] as string)).sends += 1;
    if (method === 'signTransaction') this.#see(decode(params['transaction'] as string));
    return call;
  }

  #find(signature: string): Payment | undefined {
    return [...this.#payments.values()].find((payment) => payment.signature === signature);
  }

  #see(transaction: Transaction): Payment {
    const message = getBase64Decoder().decode(transaction.messageBytes);
    const known = this.#payments.get(message);
    const signature = signatureOf(transaction);
    if (known?.signature === signature) return known;

    // From the paymaster on, the same payment has the signature that names it on the chain.
    const fate = known?.fate ?? this.#script.payments?.[this.#payments.size] ?? {};
    const payment: Payment = { fate, landsAt: known?.landsAt, sends: known?.sends ?? 0, signature };
    this.#payments.set(message, payment);
    if (known === undefined && fate.expires !== undefined) {
      this.#confirmedBlocks += BLOCKS_TO_LIVE + 1;
      if (fate.expires === true) this.#finalBlocks = this.#confirmedBlocks;
    }
    return payment;
  }

  async #serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const { id, method, params } = JSON.parse(Buffer.concat(parts).toString()) as Call;

    const step = stepOf(this.#script.answers?.[method] ?? [], this.#count(method, params));
    if (step === undefined) {
      response.end(JSON.stringify({ id, jsonrpc: '2.0', result: await this.#answer(method, params) }));
      return;
    }
    await sleep(step.delayMs ?? 0);
    const honest = step.arrives === true || isOnlyLate(step) ? await this.#answer(method, params) : null;
    if (step.silent === true) return;
    if (step.cut === true) request.socket.destroy();
    else give(response, step, JSON.stringify({ id, jsonrpc: '2.0', ...wrong(step, honest) }));
  }

  #status(signature: string): object | null {
    const payment = this.#find(signature);
    if (payment === undefined || !hasLanded(payment)) return null;
    const { err = null, status = 'confirmed' } = payment.fate;
    return { confirmationStatus: status, confirmations: status === 'finalized' ? null : 1, err, slot: FIRST_SLOT };
  }
}

interface Call {
  readonly id: unknown;
  readonly method: string;
  readonly params: Params;
}

function decode(raw: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(raw));
}

function epochInfo(blocks: number): object {
  return {
    absoluteSlot: FIRST_SLOT + blocks,
    blockHeight: FIRST_HEIGHT + blocks,
    epoch: 1,
    slotIndex: 1,
    slotsInEpoch: 432_000,
    transactionCount: 1,
  };
}

/** A body that the script does not name is JSON; a refusal by status alone has none. */
function give(response: ServerResponse, step: Step, json: string): void {
  if (step.cut === 'answer') {
    response.setHeader('content-length', json.length);
    response.write(json.slice(0, json.length / 2), () => response.socket?.destroy());
    return;
  }
  if (step.retryAfter !== undefined) response.setHeader('retry-after', step.retryAfter);
  response.statusCode = step.status ?? 200;
  response.end(step.body ?? (step.status !== undefined && step.code === undefined ? '' : json));
}

function hasLanded({ landsAt }: Payment): boolean {
  return landsAt !== undefined && landsAt <= performance.now();
}

function isOnlyLate(step: Step): boolean {
  return Object.keys(step).every((key) => ['delayMs', 'forever', 'times'].includes(key));
}

function landingTime({ lands, landsAfterMs = 0 }: Fate): number | undefined {
  return lands === false ? undefined : performance.now() + landsAfterMs;
}

function mint(): object {
  const data = Buffer.alloc(MINT_BYTES);
  data[MINT_DECIMALS_OFFSET] = DECIMALS;
  data[MINT_INITIALIZED_OFFSET] = 1;
  return {
    data: [data.toString('base64'), 'base64'],
    executable: false,
    lamports: 1,
    owner: CLASSIC_TOKEN,
    space: MINT_BYTES,
  };
}

/** The first signature names the transaction. There is none before the paymaster has signed. */
function signatureOf({ signatures }: Transaction): string {
  const first = Object.values(signatures)[0] ?? null;
  return first === null ? '' : getBase58Decoder().decode(first);
}

function stepOf(steps: readonly Step[], call: number): Step | undefined {
  let last = 0;
  for (const step of steps) {
    last += step.times ?? 1;
    if (step.forever === true || call <= last) return step;
  }
  return undefined;
}

function wrong(step: Step, honest: unknown): object {
  if (step.code !== undefined) return { error: { code: step.code, message: step.message ?? 'refused' } };
  return { result: 'result' in step ? step.result : honest };
}
