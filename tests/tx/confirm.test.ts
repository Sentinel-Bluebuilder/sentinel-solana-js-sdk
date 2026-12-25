// The wait for a transaction on a clock that the test moves: what is asked, when, and what ends the wait.
import { createSolanaRpcFromTransport, getAddressDecoder, signature } from '@solana/kit';
import type { Base64EncodedWireTransaction } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sleep } from '../../src/core/wait.js';
import { RpcLostError } from '../../src/door/rpc-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import {
  DVPN_ERROR__OPERATION_PAUSED,
  DVPN_ERROR__UNAUTHORIZED,
  DVPN_PROGRAM_ADDRESS,
} from '../../src/generated/dvpn/index.js';
import { confirm, fetchLandedLogs, isExpired, present, signatureStatus } from '../../src/tx/confirm.js';
import type { SendContext, SignedTransaction } from '../../src/tx/confirm.js';
import {
  BlockhashExpiredError,
  EmptyAnswerError,
  FailedOnChainError,
  IndeterminateError,
  type SendError,
} from '../../src/tx/errors.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { DEFAULT_TX_CONFIG } from '../../src/tx/tx.js';
import type { TxConfig } from '../../src/tx/tx.js';

const LAST_VALID = 250;
const SLOT = 400;
const TIMEOUT_MS = 5_000;
const PAUSED = { InstructionError: [0, { Custom: DVPN_ERROR__OPERATION_PAUSED }] };

const SIGNED: SignedTransaction = {
  lastValidBlockHeight: BigInt(LAST_VALID),
  programs: [DVPN_PROGRAM_ADDRESS],
  raw: 'c2lnbmVk' as Base64EncodedWireTransaction,
  signature: signature('1'.repeat(64)),
};

type Method = 'getEpochInfo' | 'getSignatureStatuses' | 'getTransaction' | 'sendTransaction';
/** The answer to the call with this number, from 1. isProof is the read that searches the history. */
type Answer = (call: number, isProof: boolean, params: unknown) => unknown;

interface Call {
  readonly at: number;
  readonly deadline: number | undefined;
  readonly method: Method;
  readonly params: unknown;
  readonly signal: AbortSignal | undefined;
}

interface Options extends Partial<Pick<SendContext, 'label' | 'rpcSubscriptions' | 'signal'>> {
  readonly answers?: Partial<Record<Method, Answer>>;
  readonly config?: Partial<TxConfig>;
}

const height = (blockHeight: number, absoluteSlot = SLOT): object => ({ absoluteSlot, blockHeight });
const landed = (confirmationStatus = 'confirmed', err: unknown = null): object => ({
  context: { slot: SLOT },
  value: [{ confirmationStatus, confirmations: 1, err, slot: SLOT - 1 }],
});
const unknown = (slot = SLOT): object => ({ context: { slot }, value: [null] });

/** A server that knows nothing of the transaction, until the test says otherwise. */
function serve({ answers = {}, config = {}, ...rest }: Options = {}): {
  readonly calls: Call[];
  readonly context: SendContext;
  readonly logs: string[];
  readonly timesOf: (method: Method) => readonly number[];
} {
  const started = performance.now();
  const calls: Call[] = [];
  const logs: string[] = [];
  const all: Record<Method, Answer> = {
    getEpochInfo: () => height(LAST_VALID),
    getSignatureStatuses: () => unknown(),
    getTransaction: () => null,
    sendTransaction: () => SIGNED.signature,
    ...answers,
  };
  const timesOf = (method: Method): readonly number[] =>
    calls.filter((call) => call.method === method).map(({ at }) => at);
  const transport = (async ({ deadline, payload, signal }: Parameters<DoorTransport>[0]) => {
    const { method, params } = payload as { method: Method; params: unknown };
    calls.push({ at: performance.now() - started, deadline: deadline && deadline - started, method, params, signal });
    const call = timesOf(method).length;
    const isProof = JSON.stringify(params).includes('"searchTransactionHistory":true');
    const cutOff = new Promise((_, reject) => {
      signal?.addEventListener('abort', () => {
        reject(new Error('cut off'));
      });
    });
    const answer = Promise.resolve().then(() => all[method](call, isProof, params));
    return { id: 1, jsonrpc: '2.0', result: await Promise.race([answer, cutOff]) };
  }) as DoorTransport;
  const context: SendContext = {
    config: { ...DEFAULT_TX_CONFIG, confirmTimeoutMs: TIMEOUT_MS, ...config },
    log: (message) => logs.push(message),
    programIds: { distributor: getAddressDecoder().decode(new Uint8Array(32).fill(7)), dvpn: DVPN_PROGRAM_ADDRESS },
    rpc: createSolanaRpcFromTransport(transport),
    transport,
    ...rest,
  };
  return { calls, context, logs, timesOf };
}

/** Runs the wait on the clock of the test: how it ended, and when. */
async function follow(context: SendContext): Promise<{ readonly at: number; readonly end: unknown }> {
  const started = performance.now();
  let at = -1;
  const end = confirm(context, SIGNED)
    .catch((error: unknown) => error)
    .finally(() => {
      at = performance.now() - started;
    });
  await vi.advanceTimersByTimeAsync(2 * TIMEOUT_MS);
  return { end: await end, at };
}

const never = async (): Promise<never> => new Promise(() => undefined);
const fails = (): never => {
  throw new RpcLostError('timeout');
};

describe('T4/failed-with-unreadable-logs: the chain said that it failed', () => {
  it('stays the answer when not even its error can be read', async () => {
    const err = {
      ...PAUSED,
      toJSON: () => {
        throw new Error('no text');
      },
    };
    const { context, logs } = serve({ answers: { getSignatureStatuses: () => landed('confirmed', err) } });
    const { end } = await follow(context);
    expect(end).toBeInstanceOf(FailedOnChainError);
    expect(end).toHaveProperty('cause.InstructionError');
    expect(logs.join('\n')).toContain('reading the reason of the failure');
  });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['clearTimeout', 'performance', 'setTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('T2/confirm/what-is-asked', () => {
  it('asks each second, sends the same bytes every two seconds, and gives up in time', async () => {
    const { calls, context, logs, timesOf } = serve({ label: 'pay' });
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect(end).toMatchObject({ label: 'pay', signature: SIGNED.signature });
    expect(at).toBe(TIMEOUT_MS);
    expect(timesOf('getSignatureStatuses')).toEqual([0, 1_000, 2_000, 3_000, 4_000]);
    expect(timesOf('getEpochInfo')).toEqual([1_000, 2_000, 3_000, 4_000]);
    expect(timesOf('sendTransaction')).toEqual([2_000, 4_000]);
    expect(timesOf('getTransaction')).toEqual([]);
    expect(calls.every(({ deadline }) => deadline === TIMEOUT_MS)).toBe(true);
    expect(logs).toEqual([]);
  });

  it('asks at the commitment of the config, and at first without the history', async () => {
    const { calls, context } = serve();
    await follow(context);
    const paramsOf = (method: Method): unknown => calls.find((call) => call.method === method)?.params;
    const commitment = 'confirmed';
    // The height has to be final, which is what a server takes when nothing is named.
    expect(paramsOf('getEpochInfo')).toEqual([]);
    expect(paramsOf('getSignatureStatuses')).toEqual([[SIGNED.signature], { searchTransactionHistory: false }]);
    expect(paramsOf('sendTransaction')).toEqual([
      SIGNED.raw,
      { encoding: 'base64', preflightCommitment: commitment, skipPreflight: true },
    ]);
  });

  it('names nothing to a server when "finalized" is wanted, which is its own default', async () => {
    const { calls, context } = serve({ config: { commitment: 'finalized' } });
    await follow(context);
    const paramsOf = (method: Method): unknown => calls.find((call) => call.method === method)?.params;
    expect(paramsOf('getEpochInfo')).toEqual([]);
    expect(paramsOf('sendTransaction')).toEqual([SIGNED.raw, { encoding: 'base64', skipPreflight: true }]);
  });

  it('goes on sending while every read hangs', async () => {
    const { context, logs, timesOf } = serve({ answers: { getEpochInfo: never, getSignatureStatuses: never } });
    const { end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect(timesOf('sendTransaction')).toEqual([2_000, 4_000]);
    // Reads that the end of the wait cut off are not worth a word.
    expect(logs).toEqual([]);
  });

  it('cuts off what still runs when the wait is over', async () => {
    const { calls, context } = serve({
      answers: { getEpochInfo: never, getSignatureStatuses: never, sendTransaction: never },
    });
    await follow(context);
    expect(calls.map(({ method }) => method).sort()).toEqual([
      'getEpochInfo',
      'getSignatureStatuses',
      'sendTransaction',
    ]);
    expect(calls.map(({ signal }) => signal?.aborted)).toEqual([true, true, true]);
  });

  it('says which call failed, and goes on', async () => {
    const { context, logs, timesOf } = serve({
      answers: { getEpochInfo: fails, getSignatureStatuses: fails, sendTransaction: fails },
    });
    const { end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect(timesOf('getSignatureStatuses')).toHaveLength(5);
    const { message } = new RpcLostError('timeout');
    expect([...new Set(logs)].sort()).toEqual([
      `reading the block height: ${message}`,
      `reading the status: ${message}`,
      `sending the transaction again: ${message}`,
    ]);
  });
});

describe('T2/confirm/what-ends-it', () => {
  it('a landed status, at once', async () => {
    const { calls, context } = serve({ answers: { getSignatureStatuses: () => landed() } });
    expect(await follow(context)).toEqual({ at: 0, end: BigInt(SLOT - 1) });
    // Nothing goes on behind the back of the caller.
    expect(calls).toHaveLength(1);
  });

  it('a landed status that comes later', async () => {
    const { context } = serve({ answers: { getSignatureStatuses: (call) => (call < 3 ? unknown() : landed()) } });
    expect(await follow(context)).toEqual({ at: 2_000, end: BigInt(SLOT - 1) });
  });

  it.each([
    ['confirmed', 'processed', false],
    ['confirmed', 'confirmed', true],
    ['confirmed', 'finalized', true],
    ['finalized', 'confirmed', false],
    ['finalized', 'finalized', true],
  ] as const)('wanted %s, seen %s: landed is %s', async (commitment, seen, isLanded) => {
    const { context } = serve({
      answers: { getSignatureStatuses: () => landed(seen) },
      config: { commitment },
    });
    const { end } = await follow(context);
    if (isLanded) expect(end).toBe(BigInt(SLOT - 1));
    else expect(end).toBeInstanceOf(IndeterminateError);
  });

  it.each([
    ['the last valid height itself', LAST_VALID, SLOT, false],
    ['one more, and the server of the status has seen it', LAST_VALID + 1, SLOT, true],
    ['one more, and the server of the status is one slot behind', LAST_VALID + 1, SLOT - 1, false],
  ])('expiry: %s (T4/blockhash-server-lags)', async (_, blockHeight, statusSlot, isOver) => {
    const { calls, context } = serve({
      answers: { getEpochInfo: () => height(blockHeight), getSignatureStatuses: () => unknown(statusSlot) },
      label: 'pay',
    });
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(isOver ? BlockhashExpiredError : IndeterminateError);
    expect((end as SendError).label).toBe('pay');
    expect(at).toBe(isOver ? 1_000 : TIMEOUT_MS);
    // Only the proof searches the history, and only when the height is past.
    const searched = calls.some(({ params }) => JSON.stringify(params).includes('"searchTransactionHistory":true'));
    expect(searched).toBe(blockHeight > LAST_VALID);
  });

  it.each([
    [130, 0, BlockhashExpiredError],
    [131, 0, IndeterminateError],
    [30, 100, BlockhashExpiredError],
    [30, 101, IndeterminateError],
  ])(
    '%i blocks after the last valid height, and %i slots until the status is read: %o (T4/server-forgets-the-payment)',
    async (blocks, slots, type) => {
      const { context } = serve({
        answers: { getEpochInfo: () => height(LAST_VALID + blocks), getSignatureStatuses: () => unknown(SLOT + slots) },
      });
      const { at, end } = await follow(context);
      expect(end).toBeInstanceOf(type);
      // Neither waits for the end of the time: nothing that comes later can tell more.
      expect(at).toBe(1_000);
    },
  );
  it.each([
    ['confirmed', LAST_VALID, false],
    ['confirmed', LAST_VALID + 1, true],
    ['finalized', LAST_VALID, false],
    ['finalized', LAST_VALID + 1, true],
  ] as const)(
    'wanted %s, past the height as confirmed, and the final height is %i: expired is %s (T4/expiry-is-final)',
    async (commitment, final, isOver) => {
      const { context } = serve({
        answers: {
          getEpochInfo: (_call, _isProof, params) =>
            height(JSON.stringify(params).includes('confirmed') ? LAST_VALID + 1 : final),
        },
        config: { commitment },
      });
      const { end } = await follow(context);
      expect(end).toBeInstanceOf(isOver ? BlockhashExpiredError : IndeterminateError);
    },
  );

  it.each([
    ['no slot', { absoluteSlot: null, blockHeight: LAST_VALID + 1 }],
    ['the slot 0', { absoluteSlot: 0, blockHeight: LAST_VALID + 1 }],
    ['a height as a text', { absoluteSlot: SLOT, blockHeight: '900' }],
  ])('a server that gives %s proves no expiry (T4/height-half-answered)', async (_, answer) => {
    const { context } = serve({ answers: { getEpochInfo: () => answer } });
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    // It is no answer, so the wait goes on.
    expect(at).toBe(TIMEOUT_MS);
  });

  it('a transaction that only the history knows is landed, not expired', async () => {
    const { context } = serve({
      answers: {
        getEpochInfo: () => height(LAST_VALID + 1),
        getSignatureStatuses: (_, isProof) => (isProof ? landed() : unknown()),
      },
    });
    expect(await follow(context)).toEqual({ at: 1_000, end: BigInt(SLOT - 1) });
  });

  it('the caller, at once and without a word', async () => {
    const caller = new AbortController();
    const { calls, context, logs } = serve({ answers: { getSignatureStatuses: never }, signal: caller.signal });
    setTimeout(() => {
      caller.abort();
    }, 1_500);
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect(at).toBe(1_500);
    expect(calls.every((call) => call.at <= 1_500)).toBe(true);
    expect(logs).toEqual([]);
  });

  it('a caller that has left already: nothing is asked', async () => {
    const { calls, context } = serve({ signal: AbortSignal.abort() });
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect(at).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe('T2/confirm/failed-on-chain', () => {
  const failed = { getSignatureStatuses: (): object => landed('confirmed', PAUSED) };
  const cases: readonly (readonly [string, Answer])[] = [
    ['with the transaction', () => ({ meta: { err: PAUSED, logMessages: [] }, slot: SLOT })],
    ['with a transaction without logs', () => ({ meta: { err: PAUSED, logMessages: null }, slot: SLOT })],
    ['with a transaction that leaves the error out', () => ({ meta: { err: null, logMessages: [] }, slot: SLOT })],
    ['with a transaction that does not know the error', () => ({ meta: { logMessages: [] }, slot: SLOT })],
    ['without its parts', () => ({ meta: null, slot: SLOT })],
    ['without the transaction', () => null],
  ];

  it.each(cases)('names the error of the program: %s', async (_, getTransaction) => {
    const { calls, context, logs } = serve({ answers: { ...failed, getTransaction }, label: 'pay' });
    const { end } = await follow(context);
    expect(end).toBeInstanceOf(FailedOnChainError);
    expect(end).toMatchObject({ label: 'pay', priorIndeterminate: false, signature: SIGNED.signature });
    expect((end as Error).cause).toBeInstanceOf(ProgramError);
    expect((end as Error).cause).toMatchObject({ code: DVPN_ERROR__OPERATION_PAUSED });
    expect(logs).toEqual([]);
    expect(calls.at(-1)?.params).toEqual([
      SIGNED.signature,
      { commitment: 'confirmed', encoding: 'base64', maxSupportedTransactionVersion: 1 },
    ]);
  });

  it('believes the transaction and its logs more than the status', async () => {
    const other = { InstructionError: [0, { Custom: DVPN_ERROR__UNAUTHORIZED }] };
    const getTransaction = (): object => ({ meta: { err: other, logMessages: [] }, slot: SLOT });
    const { context } = serve({ answers: { ...failed, getTransaction } });
    const { end } = await follow(context);
    expect((end as Error).cause).toMatchObject({ code: DVPN_ERROR__UNAUTHORIZED });
  });

  it('names it too when the transaction cannot be read, and says so (T1/go/tx/tx/TestSend_ReturnsLandedErrorWhenTransactionFetchFails)', async () => {
    const { context, logs } = serve({ answers: { ...failed, getTransaction: fails } });
    const { end } = await follow(context);
    expect((end as Error).cause).toMatchObject({ code: DVPN_ERROR__OPERATION_PAUSED });
    expect(logs).toEqual([`reading the failed transaction: ${new RpcLostError('timeout').message}`]);
  });

  it('is seen by the proof of the expiry too', async () => {
    const { context } = serve({
      answers: {
        getEpochInfo: () => height(LAST_VALID + 1),
        getSignatureStatuses: (_, isProof) => (isProof ? landed('confirmed', PAUSED) : unknown()),
      },
    });
    const { at, end } = await follow(context);
    expect(end).toBeInstanceOf(FailedOnChainError);
    expect(at).toBe(1_000);
  });
});

describe('T2/confirm/subscription', () => {
  /** A subscription that gives these notices and then stays open. */
  function subscribe(notices: readonly unknown[]): {
    readonly asked: unknown[];
    readonly rpcSubscriptions: NonNullable<SendContext['rpcSubscriptions']>;
    readonly signals: readonly AbortSignal[];
  } {
    const asked: unknown[] = [];
    const signals: AbortSignal[] = [];
    const subscription = {
      signatureNotifications: (...params: unknown[]) => {
        asked.push(params);
        return {
          subscribe: async ({ abortSignal }: { abortSignal: AbortSignal }): Promise<AsyncIterable<unknown>> => {
            signals.push(abortSignal);
            const stream = async function* (): AsyncGenerator {
              yield* notices;
              await never();
            };
            return Promise.resolve(stream());
          },
        };
      },
    };
    return {
      asked,
      signals,
      rpcSubscriptions: subscription as unknown as NonNullable<SendContext['rpcSubscriptions']>,
    };
  }

  it.each(['confirmed', 'finalized'] as const)(
    'ends the wait with the slot of a success at %s (T1/go/tx/tx/TestWatchWS_SubscribesAtRequestedCommitment)',
    async (commitment) => {
      const { asked, rpcSubscriptions, signals } = subscribe([{ context: { slot: 77n }, value: { err: null } }]);
      const { context } = serve({ config: { commitment }, rpcSubscriptions });
      expect(await follow(context)).toEqual({ at: 0, end: 77n });
      expect(asked).toEqual([[SIGNED.signature, { commitment }]]);
      // The subscription ends with the wait.
      expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
    },
  );

  it.each([
    ['a failure', { context: { slot: 77n }, value: { err: PAUSED } }],
    ['no error field', { context: { slot: 77n }, value: {} }],
    ['no value', { context: { slot: 77n }, value: null }],
    ['a text', { context: { slot: 77n }, value: 'receivedSignature' }],
    ['no slot', { context: {}, value: { err: null } }],
    ['no context', { context: null, value: { err: null } }],
    ['a slot of another type', { context: { slot: '77' }, value: { err: null } }],
    ['nothing', null],
    ['nothing at all', undefined],
  ])('leaves everything else to the asking: %s', async (_, notice) => {
    const { rpcSubscriptions } = subscribe([notice]);
    const { context, logs } = serve({
      answers: { getSignatureStatuses: (call) => (call < 2 ? unknown() : landed()) },
      rpcSubscriptions,
    });
    expect(await follow(context)).toEqual({ at: 1_000, end: BigInt(SLOT - 1) });
    expect(logs).toEqual([]);
  });

  it('says that it ended, and the asking goes on', async () => {
    const rpcSubscriptions = {
      signatureNotifications: () => ({ subscribe: async () => Promise.reject(new Error('socket closed')) }),
    } as unknown as NonNullable<SendContext['rpcSubscriptions']>;
    const { context, logs } = serve({
      answers: { getSignatureStatuses: (call) => (call < 2 ? unknown() : landed()) },
      rpcSubscriptions,
    });
    expect(await follow(context)).toEqual({ at: 1_000, end: BigInt(SLOT - 1) });
    expect(logs).toEqual(['the subscription ended, asking for the status goes on: socket closed']);
  });
});

describe('T2/confirm/logs', () => {
  const read = async (options: Options): Promise<unknown> => {
    const { context, logs, timesOf } = serve(options);
    const lines = fetchLandedLogs(context, SIGNED.signature);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    return { lines: await lines, logs, times: timesOf('getTransaction') };
  };

  it('waits a little for a server that does not have them yet', async () => {
    const answer = { meta: { err: null, logMessages: ['one', 'two'] }, slot: SLOT };
    expect(await read({ answers: { getTransaction: (call) => (call < 3 ? null : answer) } })).toEqual({
      lines: ['one', 'two'],
      logs: [],
      times: [0, 500, 1_000],
    });
  });

  it('gives up after three times', async () => {
    expect(await read({})).toEqual({ lines: undefined, logs: [], times: [0, 500, 1_000] });
  });

  it('stops when the caller leaves', async () => {
    const caller = new AbortController();
    const { calls, context } = serve({ answers: { getTransaction: never }, signal: caller.signal });
    const lines = fetchLandedLogs(context, SIGNED.signature);
    await vi.advanceTimersByTimeAsync(1);
    caller.abort();
    expect(await lines).toBeUndefined();
    expect(calls.map(({ signal }) => signal?.aborted)).toEqual([true]);
  });

  it('asks once only for a caller that has left', async () => {
    expect(await read({ answers: { getTransaction: () => null }, signal: AbortSignal.abort() })).toMatchObject({
      lines: undefined,
      times: expect.toSatisfy((times: readonly number[]) => times.length <= 1) as unknown,
    });
  });

  it.each([
    ['no parts', { meta: null, slot: SLOT }],
    ['no logs', { meta: { err: null, logMessages: null }, slot: SLOT }],
  ])('has nothing to give: %s', async (_, answer) => {
    expect(await read({ answers: { getTransaction: () => answer } })).toEqual({
      lines: undefined,
      logs: [],
      times: [0],
    });
  });

  it('says why they cannot be read, and does not ask again', async () => {
    expect(await read({ answers: { getTransaction: fails } })).toEqual({
      lines: undefined,
      logs: [`reading the logs: ${new RpcLostError('timeout').message}`],
      times: [0],
    });
  });
});

describe('T2/confirm/parts', () => {
  it.each([null, undefined])('refuses %s as an answer', (value) => {
    expect(() => present(value)).toThrow(EmptyAnswerError);
  });

  it.each([0, '', false])('takes %j as an answer', (value) => {
    expect(present(value)).toBe(value);
  });

  it('an empty answer about a signature is an error, not "unknown"', async () => {
    const { context } = serve({ answers: { getSignatureStatuses: () => null } });
    const asked = signatureStatus(context.rpc, SIGNED.signature, { commitment: 'confirmed', searchHistory: true });
    await expect(asked).rejects.toBeInstanceOf(EmptyAnswerError);
  });

  const wrong: readonly (readonly [string, unknown])[] = [
    ['no list', null],
    ['no entry', []],
    ['two entries', [null, null]],
    ['an entry that is a text', ['confirmed']],
    ['a status without its error', [{ confirmationStatus: 'confirmed', slot: SLOT }]],
    ['a pending status without its error', [{ confirmationStatus: 'processed', slot: SLOT }]],
    // JSON has no undefined, but a transport of the app can give one.
    ['a status whose error is undefined', [{ confirmationStatus: 'confirmed', err: undefined, slot: SLOT }]],
  ];

  it.each(wrong)('%s is no answer about a signature (T4/status-half-answered)', async (_, value) => {
    const answer = { context: { slot: SLOT }, value };
    const { context } = serve({ answers: { getSignatureStatuses: () => answer } });
    const asked = signatureStatus(context.rpc, SIGNED.signature, { commitment: 'confirmed', searchHistory: true });
    await expect(asked).rejects.toBeInstanceOf(EmptyAnswerError);
  });

  it.each(wrong)('past the height, %s does not prove that it expired (T4/status-half-answered)', async (_, value) => {
    const { context } = serve({
      answers: {
        getEpochInfo: () => height(LAST_VALID + 1),
        getSignatureStatuses: () => ({ context: { slot: SLOT }, value }),
      },
    });
    const { end } = await follow(context);
    expect(end).toBeInstanceOf(IndeterminateError);
    expect((end as IndeterminateError).inFlight).toEqual({
      lastValidBlockHeight: SIGNED.lastValidBlockHeight,
      raw: SIGNED.raw,
      signature: SIGNED.signature,
    });
  });

  it.each([
    ['unknown', true],
    ['pending', false],
  ] as const)('a signature that is %s: expired is %s', (state, want) => {
    const status = { contextSlot: 10n, state };
    expect(isExpired({ absoluteSlot: 10n, blockHeight: 251n }, 250n, status)).toBe(want);
  });

  it('sleeps as long as it is told, and leaves no listener behind', async () => {
    const { signal } = new AbortController();
    const remove = vi.spyOn(signal, 'removeEventListener');
    let isAwake = false;
    const sleeping = sleep(300, signal).then(() => {
      isAwake = true;
    });
    await vi.advanceTimersByTimeAsync(299);
    expect(isAwake).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isAwake).toBe(true);
    await sleeping;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('wakes up when the caller leaves, and leaves no timer behind', async () => {
    const caller = new AbortController();
    const sleeping = sleep(60_000, caller.signal);
    expect(vi.getTimerCount()).toBe(1);
    caller.abort();
    await sleeping;
    expect(vi.getTimerCount()).toBe(0);
    await sleep(60_000, caller.signal);
    expect(vi.getTimerCount()).toBe(0);
  });
});
