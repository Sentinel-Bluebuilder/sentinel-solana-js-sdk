// The side of the server in the tests on the real program: answers of LiteSVM in the form of Solana's JSON-RPC.
import {
  getBase58Encoder,
  getBase64Decoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  type Address,
  type RpcTransport,
  type Transaction,
  type TransactionMessageBytes,
} from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';
import type { FailedTransactionMetadata, LiteSVM, SimulatedTransactionInfo, TransactionMetadata } from 'litesvm';
/** The error in the form that a server gives. */
export function errorOf(result: FailedTransactionMetadata): object {
  const error = result.err();
  if (typeof error === 'object' && 'index' in error && 'err' in error) {
    const inner = error.err();
    if (typeof inner === 'object' && 'code' in inner)
      return { InstructionError: [error.index, { Custom: inner.code }] };
  }
  throw new Error(`not refused by a program: ${result.toString()}\n${result.meta().logs().join('\n')}`);
}

export function isFailed(
  result: FailedTransactionMetadata | SimulatedTransactionInfo | TransactionMetadata,
): result is FailedTransactionMetadata {
  return 'err' in result;
}

/** Lets Kit's client, and so the SDK, read this chain as it reads a server. */
export function transportOf(svm: LiteSVM): RpcTransport {
  const results = new Map<string, { readonly err: object | null; readonly logs: readonly string[] }>();
  const slot = (): number => Number(svm.getClock().slot);
  const wire = (address: Address): object | null => {
    const account = svm.getAccount(address);
    if (!account.exists) return null;
    const { data, executable, programAddress: owner } = account;
    const text = getBase64Decoder().decode(data);
    return { data: [text, 'base64'], executable, lamports: Number(account.lamports), owner, space: data.length };
  };
  const answer = (method: string, [target, config]: readonly [unknown, unknown]): unknown => {
    switch (method) {
      case 'getAccountInfo':
        return wire(target as Address);
      case 'getMultipleAccounts':
        return (target as readonly Address[]).map(wire);
      case 'getProgramAccounts': {
        const { filters } = config as { filters: readonly Filter[] };
        return svm
          .getProgramAccounts(target as Address)
          .filter(({ data }) => filters.every((filter) => isMatch(new Uint8Array(data), filter)))
          .map(({ address }) => ({ account: wire(address), pubkey: address }));
      }
      case 'getSignatureStatuses':
        return (target as readonly string[]).map((signature) => {
          const landed = results.get(signature);
          return landed
            ? { confirmationStatus: 'finalized', confirmations: null, err: landed.err, slot: slot() }
            : null;
        });
      case 'getLatestBlockhash':
        return { blockhash: svm.latestBlockhash(), lastValidBlockHeight: 1_000 };
      case 'simulateTransaction':
        return simulate(svm, decodeWire(target as string));
      default:
        throw new Error(`the test chain has no ${method}`);
    }
  };
  // These two answer without the slot of the answer.
  const answerBare = (method: string, target: unknown): object | string | undefined => {
    if (method === 'getTransaction') {
      const landed = results.get(target as string);
      return landed && { meta: { err: landed.err, logMessages: landed.logs }, slot: slot() };
    }
    if (method !== 'sendTransaction') return undefined;
    const transaction = decodeWire(target as string);
    const signature = getSignatureFromTransaction(transaction);
    const result = svm.sendTransaction(transaction);
    results.set(
      signature,
      isFailed(result) ? { err: errorOf(result), logs: result.meta().logs() } : { err: null, logs: result.logs() },
    );
    return signature;
  };
  return (({ payload }) => {
    const { id, method, params } = JSON.parse(stringifyJsonWithBigInts(payload)) as {
      id: unknown;
      method: string;
      params: [unknown, unknown];
    };
    if (method === 'getMinimumBalanceForRentExemption') {
      const rent = svm.minimumBalanceForRentExemption(BigInt(params[0] as number));
      return Promise.resolve({ id, jsonrpc: '2.0', result: Number(rent) });
    }
    const result = answerBare(method, params[0]) ?? { context: { slot: slot() }, value: answer(method, params) };
    return Promise.resolve({ id, jsonrpc: '2.0', result });
  }) as RpcTransport;
}

interface Filter {
  readonly dataSize?: number;
  readonly memcmp?: { readonly bytes: string; readonly offset: number };
}

function isMatch(data: Uint8Array, { dataSize, memcmp }: Filter): boolean {
  if (dataSize !== undefined && data.length !== dataSize) return false;
  return (
    !memcmp ||
    getBase58Encoder()
      .encode(memcmp.bytes)
      .every((byte, i) => data[memcmp.offset + i] === byte)
  );
}

function decodeWire(raw: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(raw));
}

/** Runs a transaction that nobody has signed, on the newest blockhash, as a server does when it is asked to. */
function simulate(svm: LiteSVM, transaction: Transaction): object {
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  const current = { ...message, lifetimeToken: svm.latestBlockhash() };
  const messageBytes = getCompiledTransactionMessageEncoder().encode(current) as unknown as TransactionMessageBytes;
  svm.withSigverify(false);
  let result: FailedTransactionMetadata | SimulatedTransactionInfo;
  try {
    result = svm.simulateTransaction({ ...transaction, messageBytes });
  } finally {
    svm.withSigverify(true);
  }
  if (isFailed(result)) return { err: errorOf(result), logs: result.meta().logs(), unitsConsumed: 0 };

  const lamportsOf = (address: Address): bigint => {
    const account = svm.getAccount(address);
    return account.exists ? account.lamports : 0n;
  };
  const before = message.staticAccounts.map(lamportsOf);
  const changed = new Map(result.postAccounts().map((account) => [account.address, account.lamports] as const));
  const after = message.staticAccounts.map((address, index) => changed.get(address) ?? before[index] ?? 0n);
  const sum = (balances: readonly bigint[]): bigint => balances.reduce((total, balance) => total + balance, 0n);
  return {
    err: null,
    // SOL is neither made nor burnt, so what is missing afterwards is the fee.
    fee: Number(sum(before) - sum(after)),
    logs: result.meta().logs(),
    postBalances: after.map(Number),
    preBalances: before.map(Number),
    unitsConsumed: Number(result.meta().computeUnitsConsumed()),
  };
}
