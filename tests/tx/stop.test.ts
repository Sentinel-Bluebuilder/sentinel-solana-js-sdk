// An app can stop a send with any error, also with one of ours about another payment. That never says what became of
// this one: before the send it is unsent, and after it unclear, with its own signature.
import { generateKeyPairSigner, partiallySignTransaction, signature } from '@solana/kit';
import type { KeyPairSigner, TransactionSigner } from '@solana/kit';
import { describe, expect, it, vi } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import { ownTransports } from '../../src/door/rpc-attempt.js';
import { RpcError, RpcRefusedError } from '../../src/door/rpc-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  RetryFailedError,
  UnsentError,
} from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import { NotHandedOverError } from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import type { SenderOptions, SendOptions } from '../../src/tx/tx.js';
import { failure, instruction, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';

const OTHER: InFlight = { lastValidBlockHeight: 1n, signature: signature('1'.repeat(64)) };
const other = new Error('of another payment');
const refusedPort = Object.assign(new Error('connect'), { code: 'ECONNREFUSED', syscall: 'connect' });
const landed = { label: 'other', priorIndeterminate: false, signature: OTHER.signature };

const REASONS: [string, Error][] = [
  ['an UnsentError', new UnsentError(other)],
  ['an IndeterminateError', new IndeterminateError(OTHER)],
  ['a FailedOnChainError', new FailedOnChainError(other, landed)],
  ['a BlockhashExpiredError', new BlockhashExpiredError()],
  ['a connection that was never made', new TypeError('fetch failed', { cause: refusedPort })],
  ['a 429', new RpcError('too many requests', { code: 429, status: 429 })],
  ['a refusal of the door', new RpcRefusedError('cancelled')],
  ['a NotHandedOverError', new NotHandedOverError(other)],
];

interface Run extends Setup {
  readonly paymaster: Paymaster | undefined;
  readonly recorded: readonly InFlight[];
  /** Pays, and gives the error of it. */
  readonly pay: (options?: Partial<SenderOptions>, send?: SendOptions) => Promise<Error>;
  readonly stop: AbortController;
}

function paymasterWith(key: KeyPairSigner, change: Partial<Paymaster> = {}): Paymaster {
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: true,
    feeTransfer: () => Promise.resolve(undefined),
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

async function start(withPaymaster: boolean): Promise<Run> {
  const setup = await setUp();
  const { fake, newSender, signer } = setup;
  newBlockhashEachTry(fake);
  const paymaster = withPaymaster ? paymasterWith(await generateKeyPairSigner()) : undefined;
  const recorded: InFlight[] = [];
  const stop = new AbortController();
  const pay: Run['pay'] = (options = {}, send = {}) => {
    const sender = newSender({ retries: 2 }, { ...(paymaster && { paymaster }), ...options });
    const beforeSend = (sent: InFlight): void => {
      recorded.push(sent);
    };
    const instructions = [transfer(signer.address, signer.address)];
    return failure(sender.send(signer, instructions, { beforeSend, label: 'mine', signal: stop.signal, ...send }));
  };
  return { ...setup, pay, paymaster, recorded, stop };
}

/** A transport that does something of its own with a send, and passes on everything else. */
function onSend(
  { fake }: Setup,
  act: (ask: () => Promise<unknown>) => Promise<unknown>,
): Pick<SenderOptions, 'client'> {
  const transport = ((request: Parameters<DoorTransport>[0]) => {
    const ask = (): Promise<unknown> => fake.client.transport(request);
    return (request.payload as { method: string }).method === 'sendTransaction' ? act(ask) : ask();
  }) as DoorTransport;
  ownTransports.add(transport);
  return { client: { transport } };
}

/** The record that an unclear outcome carries. */
function recordOf(error: Error): InFlight | undefined {
  return error instanceof IndeterminateError ? error.inFlight : undefined;
}

function expectUnclear(error: Error, { recorded }: Run): void {
  expect(error).toBeInstanceOf(IndeterminateError);
  expect(recorded).toHaveLength(1);
  expect(error).toMatchObject({ label: 'mine', signature: recorded[0]?.signature });
  expect(recordOf(error)).toEqual(recorded[0]);
}

describe.each([
  ['alone', false],
  ['with a paymaster', true],
])('T4/stop-is-no-proof: %s', (_, withPaymaster) => {
  it.each(REASONS)('before the send, %s: unsent', async (_name, reason) => {
    const run = await start(withPaymaster);
    const { fake, pay, recorded, stop } = run;
    fake.simulate = () => {
      stop.abort(reason);
      return { unitsConsumed: 5_000 };
    };
    const error = await pay();
    expect(error).toBeInstanceOf(UnsentError);
    expect(error).not.toBe(reason);
    expect(error).toMatchObject({ label: 'mine' });
    expect(recorded).toEqual([]);
    expect(fake.calls('sendTransaction')).toBe(0);
  });

  it.each(REASONS)('during the send, %s: unclear', async (_name, reason) => {
    const run = await start(withPaymaster);
    const { fake, pay, stop } = run;
    const options = onSend(run, async (ask) => {
      await ask();
      stop.abort(reason);
      throw reason;
    });
    expectUnclear(await pay(options), run);
    expect(fake.signatures).toHaveLength(1);
  });

  it.each(REASONS)('during a send through the door, %s: unclear', async (_name, reason) => {
    const run = await start(withPaymaster);
    const { fake, pay, stop } = run;
    // The server takes the bytes and keeps its answer back until long after the stop.
    fake.delays.set('sendTransaction', 3_000);
    const watching = setInterval(() => {
      if (fake.calls('sendTransaction') > 0) stop.abort(reason);
    }, 5);
    const wsUrl = fake.url.replace('http', 'ws');
    try {
      const error = await pay({ client: newClient(defaultRpcConfig('localnet', { url: fake.url, wsUrl })) });
      expectUnclear(error, run);
    } finally {
      clearInterval(watching);
    }
  });

  it.each(REASONS)('after the send, %s: unclear', async (_name, reason) => {
    const run = await start(withPaymaster);
    const { fake, pay, stop } = run;
    fake.unconfirmed = true;
    fake.fault = (method) => {
      if (method === 'getSignatureStatuses') stop.abort(reason);
      return undefined;
    };
    expectUnclear(await pay(), run);
    expect(fake.signatures).toHaveLength(1);
  });

  it.each([
    ['a refusal of the door that is about something else', new RpcRefusedError('credit')],
    ['an error of the app that has the same reason', Object.assign(new Error('stopped'), { reason: 'cancelled' })],
  ])('a stop and %s, after the server has the bytes: unclear', async (_name, error) => {
    const run = await start(withPaymaster);
    const { fake, pay, stop } = run;
    const options = onSend(run, async (ask) => {
      await ask();
      stop.abort(other);
      throw error;
    });
    expectUnclear(await pay(options), run);
    expect(fake.signatures).toHaveLength(1);
  });

  it('a stop that the door says came before the call went out', async () => {
    const run = await start(withPaymaster);
    const { fake, pay, stop } = run;
    const options = onSend(run, () => {
      stop.abort(other);
      return Promise.reject(new RpcRefusedError('cancelled', other));
    });
    const error = await pay(options);
    // The paymaster has the transaction too, and may have sent it.
    if (withPaymaster) expectUnclear(error, run);
    else expect(error).toBeInstanceOf(UnsentError);
    expect(fake.sent).toEqual([]);
  });
});

describe('T4/stop-in-the-pause', () => {
  it.each(REASONS)('between two tries, %s: unsent, at once', async (_name, reason) => {
    const { fake, newSender, signer, stop } = await start(false);
    fake.fault = (method) => (method === 'simulateTransaction' ? { status: 429 } : undefined);
    // The random part is the last thing before the pause, so the stop comes when the pause has just begun.
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      queueMicrotask(() => {
        stop.abort(reason);
      });
      return 0;
    });
    try {
      const sender = newSender({ retries: 2, retryDelayMs: 60_000 });
      const pay = [transfer(signer.address, signer.address)];
      const error = await failure(sender.send(signer, pay, { label: 'mine', signal: stop.signal }));
      expect(error).toBeInstanceOf(UnsentError);
      expect(error).not.toBe(reason);
      expect(error).toMatchObject({ label: 'mine' });
      expect(fake.methods).toEqual(['simulateTransaction']);
    } finally {
      random.mockRestore();
    }
  });
});

describe('T4/stop-is-no-proof: at the paymaster', () => {
  it.each(REASONS)('while it signs, %s: unclear, and the signer does not pay instead', async (_name, reason) => {
    const { fake, pay, recorded, stop } = await start(false);
    const sign = (): Promise<never> => {
      stop.abort(reason);
      return Promise.reject(reason);
    };
    const error = await pay({ paymaster: paymasterWith(await generateKeyPairSigner(), { sign }) });
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(error).toMatchObject({ label: 'mine', signature: undefined });
    expect(recorded).toEqual([]);
    expect(fake.sent).toEqual([]);
  });
});

describe('T4/error-of-another-payment', () => {
  it.each(REASONS.slice(0, 3))('%s from the app is never the end of this send', async (_name, reason) => {
    const { fake, newSender, pay, signer } = await start(false);
    const refuse = (): Promise<never> => Promise.reject(reason);
    const instructions = [transfer(signer.address, signer.address)];
    const wallet = { address: signer.address, signTransactions: refuse } as TransactionSigner;
    for (const error of [
      await pay({}, { beforeSend: refuse }),
      await failure(newSender().send(wallet, instructions, { label: 'mine' })),
      await pay({ paymaster: paymasterWith(await generateKeyPairSigner(), { address: refuse, fallsBack: false }) }),
    ]) {
      expect(error).toBeInstanceOf(UnsentError);
      expect(error).not.toBe(reason);
      expect(findCause(error, UnsentError)).toMatchObject({ label: 'mine' });
    }
    expect(fake.sent).toEqual([]);
  });

  it.each(REASONS.slice(0, 3))('%s as a stop after an expired try says what came before', async (_name, reason) => {
    const { fake, pay, stop } = await start(false);
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    const next = fake.simulate;
    fake.simulate = (message) => {
      if (fake.calls('simulateTransaction') === 2) stop.abort(reason);
      return next(message);
    };
    const error = await pay();
    expect(error).toBeInstanceOf(RetryFailedError);
    expect(error).toMatchObject({ label: 'mine' });
    expect(fake.signatures).toHaveLength(1);
  });

  it('an error of the runtime after the send is no end of this payment, whatever its class', async () => {
    const { fake, pay, recorded } = await start(false);
    fake.unconfirmed = true;
    const { signal } = new AbortController();
    // It is read first before the send, and then for the wait after it.
    Object.defineProperty(signal, 'aborted', {
      get: () => {
        if (fake.sent.length > 0) throw new BlockhashExpiredError();
        return false;
      },
    });
    const watched = await pay({}, { signal });
    expect(watched).toBeInstanceOf(IndeterminateError);
    expect(watched).toMatchObject({ signature: recorded[0]?.signature });
    expect(fake.signatures).toHaveLength(1);
  });
});

describe('T4/no-record-after-the-end', () => {
  it.each([false, true])('a stop while the record is written, with a paymaster: %s', async (withPaymaster) => {
    const { fake, pay, stop } = await start(withPaymaster);
    let record: InFlight | undefined;
    const beforeSend = async (sent: InFlight): Promise<void> => {
      stop.abort(other);
      await new Promise((resolve) => setTimeout(resolve, 50));
      record = sent;
    };
    const error = await pay({}, { beforeSend });
    // The caller drops the record of a payment that was not sent, so nothing may write it after that.
    expect(record).toBeDefined();
    expect(error).toBeInstanceOf(withPaymaster ? IndeterminateError : UnsentError);
    expect(recordOf(error)).toEqual(withPaymaster ? record : undefined);
    expect(fake.sent).toEqual([]);
  });
});

describe('T4/app-that-never-ends', () => {
  const enough = new Error('enough');

  /** Never ends, and lets the caller give up as soon as it was asked. */
  const hang = (stop: AbortController) => (): Promise<never> => {
    setTimeout(() => {
      stop.abort(enough);
    }, 0);
    return new Promise(() => undefined);
  };

  it('a wallet: unsent', async () => {
    const { fake, newSender, signer, stop } = await start(false);
    const wallet = { address: signer.address, signTransactions: hang(stop) } as TransactionSigner;
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender().send(wallet, pay, { signal: stop.signal }));
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, UnsentError)?.message).toContain('signing: enough');
    expect(fake.sent).toEqual([]);
  });

  it.each(['address', 'feeTransfer', 'quote'])('a paymaster that is asked for its %s: unsent', async (step) => {
    const { fake, pay, stop } = await start(false);
    const never = hang(stop);
    const quoting = (): Promise<object> => Promise.resolve({ instructions: [instruction(SYSTEM)], quote: never });
    const change = step === 'quote' ? { feeTransfer: quoting } : { [step]: never };
    const paymaster = paymasterWith(await generateKeyPairSigner(), change as Partial<Paymaster>);
    const error = await pay({ paymaster });
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('enough');
    expect(fake.sent).toEqual([]);
  });

  it('a paymaster that has the transaction: unclear', async () => {
    const { fake, pay, stop } = await start(false);
    const error = await pay({ paymaster: paymasterWith(await generateKeyPairSigner(), { sign: hang(stop) }) });
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(recordOf(error)).toBeUndefined();
    expect(fake.sent).toEqual([]);
  });

  it('the question who pays the rent', async () => {
    const { newSender, signer, stop } = await start(false);
    const paymaster = paymasterWith(await generateKeyPairSigner(), { address: hang(stop) });
    const error = await failure(newSender({}, { paymaster }).rentPayer(signer.address, stop.signal));
    expect(error.message).toContain('enough');
  });
});
