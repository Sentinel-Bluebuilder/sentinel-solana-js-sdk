// The log of the app is called at every step of a payment. Whatever it does, the payment ends as it would have ended.
import { address, generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { Address, KeyPairSigner } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import type { DoorTransport } from '../../src/door/door.js';
import { FailedOnChainError, IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import { PaymasterFailedError } from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import type { SenderOptions } from '../../src/tx/tx.js';
import { MAX_TIMER_MS } from '../../src/validate/validate.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { Fault } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';

const CUSTOM_6000 = { InstructionError: [0, { Custom: 6000 }] };
const unhandled: unknown[] = [];
const keep = (reason: unknown): void => {
  unhandled.push(reason);
};

beforeAll(() => {
  process.on('unhandledRejection', keep);
  vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
});

afterAll(async () => {
  await new Promise((resolve) => setTimeout(resolve, 50));
  process.off('unhandledRejection', keep);
  vi.restoreAllMocks();
  expect(unhandled).toEqual([]);
});

/** What the log of an app may do wrong. An async function fits the type of a log. */
const BROKEN: [string, () => unknown][] = [
  [
    'throws',
    () => {
      throw new Error('the disk is full');
    },
  ],
  ['gives a promise that fails', () => Promise.reject(new Error('the disk is full'))],
];

/** The log that breaks, and what it was called with. */
function brokenLog(end: () => unknown): { readonly heard: string[]; readonly log: (message: string) => void } {
  const heard: string[] = [];
  const log = (message: string): unknown => {
    heard.push(message);
    return end();
  };
  return { heard, log: log };
}

interface Place {
  readonly options?: Partial<SenderOptions>;
  readonly prepare?: (setup: Setup) => void;
  /** The beginning of what the log is told there. */
  readonly says: string;
}

/** Lets the server fail one method, in the calls that are named. */
function failing(
  wanted: string,
  isFailing: (call: number) => boolean,
  fault: Fault = { status: 500 },
): (setup: Setup) => void {
  return ({ fake }) => {
    fake.fault = (method, call) => (method === wanted && isFailing(call) ? fault : undefined);
  };
}

const closedSubscription = {
  signatureNotifications: () => ({ subscribe: () => Promise.reject(new Error('closed')) }),
} as unknown as NonNullable<SenderOptions['rpcSubscriptions']>;

const PLACES: Record<string, Place> = {
  'after an unclear send': {
    prepare: failing('sendTransaction', () => true, { arrives: true }),
    says: 'no clear answer to the send',
  },
  'after it has landed': { says: 'transaction confirmed' },
  'before the send, without the fees': {
    prepare: failing('getRecentPrioritizationFees', () => true),
    says: 'no priority fee',
  },
  'when the subscription ends': {
    options: { rpcSubscriptions: closedSubscription },
    says: 'the subscription ended',
  },
  'while the height is read': {
    prepare: ({ fake }) => {
      fake.fault = (method, call) =>
        method === 'getEpochInfo' || (method === 'getSignatureStatuses' && call <= 3) ? { status: 500 } : undefined;
    },
    says: 'reading the block height',
  },
  'while the logs of the landed payment are read': {
    prepare: failing('getTransaction', () => true),
    says: 'reading the logs',
  },
  'while the same bytes go out again': {
    prepare: ({ fake }) => {
      fake.fault = (method, call) =>
        (method === 'sendTransaction' && call > 1) || (method === 'getSignatureStatuses' && call <= 4)
          ? { status: 500 }
          : undefined;
    },
    says: 'sending the transaction again',
  },
  'while the status is read': {
    prepare: failing('getSignatureStatuses', (call) => call === 1),
    says: 'reading the status',
  },
};

describe.each(BROKEN)('T4/log-that-throws: a log that %s', (_, end) => {
  describe.concurrent('one payment, and its receipt', () => {
    it.for(Object.entries(PLACES))('%s', { timeout: 20_000 }, async ([, place], { expect: check }) => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      newBlockhashEachTry(fake);
      place.prepare?.(setup);
      const { heard, log } = brokenLog(end);
      const sender = newSender({ confirmTimeoutMs: 10_000 }, { ...place.options, log });
      const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
      check(heard.some((text) => text.startsWith(place.says))).toBe(true);
      check(fake.signatures).toEqual([receipt.signature]);
    });
  });

  it('while it waits for a newer blockhash: both payments land', async () => {
    const { fake, newSender, signer } = await setUp();
    const { blockhash } = fake;
    const { heard, log } = brokenLog(() => {
      fake.blockhash = blockhashOf(9);
      return end();
    });
    const pay = [transfer(signer.address, signer.address)];
    const sender = newSender({}, { log });
    const first = await sender.send(signer, pay);
    fake.blockhash = blockhash;
    const second = await sender.send(signer, pay);
    expect(heard.join('\n')).toContain('an equal transaction was sent');
    expect(fake.signatures).toEqual([first.signature, second.signature]);
  });

  it('a payment that failed on the chain is told as failed', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedErr = CUSTOM_6000;
    fake.fault = (method) => (method === 'getTransaction' ? { status: 500 } : undefined);
    const { heard, log } = brokenLog(end);
    const error = await failure(newSender({}, { log }).send(signer, [transfer(signer.address, signer.address)]));
    expect(heard.join('\n')).toContain('reading the failed transaction');
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(error).toMatchObject({ signature: fake.signatures[0] });
    expect(fake.signatures).toHaveLength(1);
  });

  it('a payment that nobody answers for is unclear, with its signature', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => {
      if (method === 'sendTransaction') return { arrives: true };
      return ['getEpochInfo', 'getSignatureStatuses'].includes(method) ? {} : undefined;
    };
    const { log } = brokenLog(end);
    const sender = newSender({ confirmTimeoutMs: 1_500 }, { log });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(error).toMatchObject({ signature: fake.signatures[0] });
    expect(fake.signatures).toHaveLength(1);
  });

  describe('with a paymaster that cannot be reached', () => {
    const paymasterOf = (key: KeyPairSigner): Paymaster => ({
      address: () => Promise.reject(new PaymasterFailedError(new Error('unreachable'))),
      fallsBack: true,
      feeTransfer: () => Promise.resolve(undefined),
      sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    });

    it('the signer pays the rent and the fee', async () => {
      const { fake, newSender, signer } = await setUp();
      const { heard, log } = brokenLog(end);
      const sender = newSender({}, { log, paymaster: paymasterOf(await generateKeyPairSigner()) });
      expect(await sender.rentPayer(signer.address)).toBe(signer.address);
      const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
      expect(heard.join('\n')).toMatch(/paying rent with the signer[^]*paying fees and rent with the signer/);
      expect(receipt.feePayer).toBe(signer.address);
      expect(fake.signatures).toEqual([receipt.signature]);
    });

    it('nothing is sent when the signer cannot pay either', async () => {
      const { fake, newSender, signer } = await setUp();
      const { heard, log } = brokenLog(end);
      const sender = newSender({}, { log, paymaster: paymasterOf(await generateKeyPairSigner()) });
      const missing: Address = address(blockhashOf(1));
      const error = await failure(sender.send(signer, [transfer(missing, signer.address)]));
      expect(heard.join('\n')).toContain('not falling back to the signer');
      expect(error).toBeInstanceOf(UnsentError);
      expect(fake.sent).toEqual([]);
    });
  });
});

/** The transport of an app, which looks at no signal, with the end of one method as the test wants it. */
function wrap(
  { fake }: Setup,
  change: (ask: () => Promise<unknown>) => Promise<unknown>,
  method = 'sendTransaction',
): { transport: DoorTransport } {
  const { transport } = fake.client;
  const own = ({ payload }: Parameters<DoorTransport>[0]): Promise<unknown> => {
    const ask = (): Promise<unknown> => transport({ payload });
    return (payload as { method: string }).method === method ? change(ask) : ask();
  };
  return { transport: own as DoorTransport };
}

describe('T4/unknown-error-after-send', () => {
  it('is unclear, with the signature, and nothing is signed again', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    newBlockhashEachTry(fake);
    // A runtime that cannot join two signals, which shows only after the send.
    const { signal } = new AbortController();
    const client = wrap(setup, (ask) => {
      const any = vi.spyOn(AbortSignal, 'any').mockImplementation(() => {
        throw new TypeError('not a signal');
      });
      onTestFinished(() => {
        any.mockRestore();
      });
      return ask();
    });
    const sender = newSender({}, { client });
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(sender.send(signer, pay, { label: 'open channel', signal }));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(error).toMatchObject({ cause: expect.any(TypeError) as unknown, label: 'open channel' });
    expect(error).toMatchObject({ signature: fake.signatures[0] });
    expect(fake.signatures).toHaveLength(1);
  });

  it('an error without a text does not end the wait', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    const client = wrap(setup, async (ask) => {
      await ask();

      throw Object.create(null);
    });
    const receipt = await newSender({}, { client }).send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.signatures).toEqual([receipt.signature]);
  });

  it('a landed payment has its receipt, also when the server leaves out the slot', async () => {
    const { fake, newSender, signer } = await setUp();
    const value = [{ confirmationStatus: 'confirmed', err: null }];
    fake.fault = (method) =>
      method === 'getSignatureStatuses' ? { result: { context: { slot: 100 }, value } } : undefined;
    const receipt = await newSender().send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.signatures).toEqual([receipt.signature]);
    // The server saw the payment at its own slot, so what is read from there on shows it.
    expect(receipt.slot).toBe(100n);
  });
});

describe('T4/transport-that-never-answers', () => {
  const never = new Promise<never>(() => undefined);
  const confirmTimeoutMs = 1_000;

  it('a send that arrived is followed, and gives its receipt', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    const client = wrap(setup, async (ask) => {
      await ask();
      return never;
    });
    const sender = newSender({ confirmTimeoutMs }, { client });
    const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.signatures).toEqual([receipt.signature]);
  });

  it('a send that did not arrive is unclear and never unsent, and nothing is signed again', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    const recorded: string[] = [];
    const sender = newSender({ confirmTimeoutMs }, { client: wrap(setup, () => never) });
    const beforeSend = ({ signature }: { signature: string }): void => {
      recorded.push(signature);
    };
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(sender.send(signer, pay, { beforeSend }));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(recorded).toHaveLength(1);
    expect(error).toMatchObject({ signature: recorded[0] });
    expect(fake.sent).toEqual([]);
  });

  it('the receipt comes without the logs of the chain', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    const client = wrap(setup, () => never, 'getTransaction');
    const sender = newSender({ confirmTimeoutMs }, { client });
    const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.logsSimulated).toBe(true);
    expect(fake.signatures).toEqual([receipt.signature]);
  });

  it('a payment that failed on the chain is told as failed', async () => {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    fake.landedErr = CUSTOM_6000;
    const sender = newSender({ confirmTimeoutMs }, { client: wrap(setup, () => never, 'getTransaction') });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(error).toMatchObject({ cause: { code: 6000 }, signature: fake.signatures[0] });
  });
});

describe('T4/failed-with-unreadable-logs', () => {
  it('is told as failed, with the code that the chain gave', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    fake.landedErr = CUSTOM_6000;
    fake.logs = [1] as unknown as readonly string[];
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(error).toMatchObject({ cause: { code: 6000 }, signature: fake.signatures[0] });
    expect(logs.join('\n')).toContain('reading the reason of the failure');
    expect(fake.signatures).toHaveLength(1);
  });
});

describe('T4/longest-wait-between-tries', () => {
  it('a wait that a timer cannot keep is cut to the longest one, and not left out', async () => {
    const { fake, newSender, signer } = await setUp();
    const stop = new AbortController();
    const { signal } = stop;
    fake.fault = (method) => {
      if (method !== 'sendTransaction') return undefined;
      setTimeout(() => {
        stop.abort();
      }, 500);
      return { status: 429 };
    };
    const sender = newSender({ retries: 1, retryDelayMs: MAX_TIMER_MS });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)], { signal }));
    expect(error).toBeInstanceOf(UnsentError);
    expect(fake.calls('sendTransaction')).toBe(1);
  });
});
