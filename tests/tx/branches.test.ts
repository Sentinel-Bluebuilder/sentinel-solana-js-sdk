// Each branch of the steps before a send, of a preview and of `settle` that ends badly or waits.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AccountRole, createDefaultRpcTransport, generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { Instruction, KeyPairSigner, TransactionSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import { RpcRefusedError } from '../../src/door/rpc-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { EmptyAnswerError, IndeterminateError, TooManyAccountsError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import { PaymasterFailedError } from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import { Sender } from '../../src/tx/tx.js';
import type { SenderOptions } from '../../src/tx/tx.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { programsOf } from '../support/fake-rpc.js';
import { addressOf } from '../support/fake-accounts.js';
import { failure, instruction, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';

const enough = new Error('enough');
const FEE = { baseUnits: 1n, feeToken: SYSTEM };
/** Stands for the instruction that pays a paymaster back. */
const TOLL = addressOf(9);

const payMyself = ({ signer }: Setup): readonly Instruction[] => [transfer(signer.address, signer.address)];

async function paymasterWith(change: Partial<Paymaster> = {}): Promise<Paymaster & { readonly key: KeyPairSigner }> {
  const key = await generateKeyPairSigner();
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: true,
    feeTransfer: () => Promise.resolve(undefined),
    key,
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

/** Wants to be paid back with one instruction, and quotes others. */
function tolled(announced: Instruction, quoted: readonly Instruction[]): Partial<Paymaster> {
  const quote = { fee: FEE, instructions: quoted };
  return { feeTransfer: () => Promise.resolve({ instructions: [announced], quote: () => Promise.resolve(quote) }) };
}

/** Keeps the signal of each call. */
function watchSignals({
  fake,
}: Setup): Pick<SenderOptions, 'client'> & { signals: Map<string, AbortSignal | undefined> } {
  const signals = new Map<string, AbortSignal | undefined>();
  const transport = ((request: Parameters<DoorTransport>[0]) => {
    signals.set((request.payload as { method: string }).method, request.signal);
    return fake.client.transport(request);
  }) as DoorTransport;
  return { client: { transport }, signals };
}

async function recordOne(): Promise<InFlight> {
  const setup = await setUp();
  const recorded: InFlight[] = [];
  const beforeSend = (sent: InFlight): void => {
    recorded.push(sent);
  };
  await setup.newSender().send(setup.signer, payMyself(setup), { beforeSend });
  const [sent] = recorded;
  if (sent === undefined) throw new Error('nothing was recorded');
  return sent;
}

describe('T4/stop-reaches-each-step', () => {
  it('each read before a send', async () => {
    const setup = await setUp();
    const { client, signals } = watchSignals(setup);
    const stop = new AbortController();
    await setup.newSender({}, { client }).send(setup.signer, payMyself(setup), { signal: stop.signal });
    stop.abort(enough);
    for (const method of ['simulateTransaction', 'getRecentPrioritizationFees', 'getLatestBlockhash']) {
      expect([method, signals.get(method)?.aborted]).toEqual([method, true]);
    }
  });

  it('each call of settle', async () => {
    const sent = await recordOne();
    const setup = await setUp();
    const { client, signals } = watchSignals(setup);
    const stop = new AbortController();
    await setup.newSender({}, { client }).settle(sent, stop.signal);
    stop.abort(enough);
    for (const method of ['getEpochInfo', 'getSignatureStatuses', 'sendTransaction']) {
      expect([method, signals.get(method)?.aborted]).toEqual([method, true]);
    }
  });

  it('the wallet', async () => {
    const setup = await setUp();
    const given: unknown[] = [];
    const wallet: TransactionSigner = {
      address: setup.signer.address,
      signTransactions: (transactions, config) => {
        given.push(config?.abortSignal);
        return setup.signer.signTransactions(transactions);
      },
    };
    const { signal } = new AbortController();
    await setup.newSender().send(wallet, payMyself(setup), { signal });
    expect(given).toEqual([signal]);
  });

  it('each question to a paymaster', async () => {
    const setup = await setUp();
    const given: unknown[] = [];
    const plain = await paymasterWith();
    const paymaster: Paymaster = {
      address: (signal) => {
        given.push(['address', signal]);
        return plain.address();
      },
      fallsBack: false,
      feeTransfer: (_, signal) => {
        given.push(['feeTransfer', signal]);
        const quote = (_transaction: unknown, signal?: AbortSignal): Promise<object> => {
          given.push(['quote', signal]);
          return Promise.resolve({ fee: FEE, instructions: [instruction(TOLL)] });
        };
        return Promise.resolve({ instructions: [instruction(TOLL)], quote } as Awaited<
          ReturnType<Paymaster['feeTransfer']>
        >);
      },
      sign: (transaction, signal) => {
        given.push(['sign', signal]);
        return plain.sign(transaction);
      },
    };
    const { signal } = new AbortController();
    await setup.newSender({}, { paymaster }).send(setup.signer, payMyself(setup), { signal });
    expect(given.map((entry) => (entry as [string])[0])).toEqual(['address', 'feeTransfer', 'quote', 'sign']);
    for (const entry of given) expect((entry as [string, unknown])[1]).toBe(signal);
  });

  it('a stop before the call, and one while the fees are read, end it before the next question', async () => {
    const setup = await setUp();
    const before = await failure(
      setup.newSender().send(setup.signer, payMyself(setup), { signal: AbortSignal.abort(enough) }),
    );
    expect(before).toBeInstanceOf(UnsentError);
    expect(before.cause).toBe(enough);
    expect(setup.fake.methods).toEqual([]);

    const stop = new AbortController();
    setup.fake.fault = (method) => {
      if (method === 'getRecentPrioritizationFees') stop.abort(enough);
      return undefined;
    };
    const during = await failure(setup.newSender().send(setup.signer, payMyself(setup), { signal: stop.signal }));
    expect(during).toBeInstanceOf(UnsentError);
    expect(during.cause).toBe(enough);
    expect(setup.fake.methods).toEqual(['simulateTransaction', 'getRecentPrioritizationFees']);
  });
});

describe('T4/equal-payment-waits', () => {
  it('asks for the next blockhash after a pause, and pays then', async () => {
    const setup = await setUp();
    const { fake, logs, newSender, signer } = setup;
    const sender = newSender();
    await sender.send(signer, payMyself(setup));
    const asked = fake.calls('getLatestBlockhash');

    // The chain has a new one before the pause of 500 ms is over.
    const next = newSender(
      {},
      {
        log: (message) => {
          logs.push(message);
          if (!message.includes('an equal transaction was sent')) return;
          setTimeout(() => {
            fake.blockhash = addressOf(1, 2, 3);
          }, 300);
        },
      },
    );
    await next.send(signer, payMyself(setup));
    expect(fake.calls('getLatestBlockhash') - asked).toBe(2);
    expect(logs.filter((line) => line.includes('waiting for the next one'))).toHaveLength(1);
    expect(fake.signatures).toHaveLength(2);
  });

  it('a stop ends the pause at once', async () => {
    const setup = await setUp();
    await setup.newSender().send(setup.signer, payMyself(setup));
    const stop = new AbortController();
    let late: Promise<string> | undefined;
    const log = (message: string): void => {
      if (!message.includes('an equal transaction was sent')) return;
      // The stop comes when the pause has begun. This wait begins earlier than what is left of it, and is shorter.
      queueMicrotask(() => {
        late = new Promise((resolve) => {
          setTimeout(resolve, 400, 'late');
        });
        stop.abort(enough);
      });
    };
    const end = failure(setup.newSender({}, { log }).send(setup.signer, payMyself(setup), { signal: stop.signal }));
    const first = await Promise.race([
      end,
      new Promise((resolve) => {
        const look = setInterval(() => {
          if (late === undefined) return;
          clearInterval(look);
          void late.then(resolve);
        }, 1);
      }),
    ]);
    expect(first).toBeInstanceOf(UnsentError);
    expect((first as Error).cause).toBe(enough);
    expect(setup.fake.sent).toHaveLength(1);
  });
});

describe('T4/paymaster-part-that-fails', () => {
  const huge = { ...instruction(TOLL), data: new Uint8Array(5_000) };

  it.each([
    ['its announced part makes the transaction too large', tolled(huge, [instruction(TOLL)]), 'too large'],
    ['its quoted part makes the transaction too large', tolled(instruction(TOLL), [huge]), 'too large'],
    ['it quotes more than it announced', tolled(instruction(TOLL), [instruction(TOLL), instruction(TOLL)]), 'mismatch'],
  ])('%s: the signer pays', async (_, change, text) => {
    const setup = await setUp();
    const paymaster = await paymasterWith(change);
    const receipt = await setup.newSender({}, { paymaster }).send(setup.signer, payMyself(setup));
    expect(receipt.feePayer).toBe(setup.signer.address);
    expect(setup.logs.join()).toContain(text);
    expect(setup.fake.signatures).toHaveLength(1);
  });

  describe.each([0, 1] as const)('in version %i', (version) => {
    /** The simulation fails in the instruction of this program. */
    async function payWith(program: string): Promise<{ setup: Setup; result: Promise<{ feePayer: string }> }> {
      const setup = await setUp();
      setup.fake.simulate = (message) => {
        const index = programsOf(message).indexOf(program as typeof TOLL);
        return index < 0 ? { unitsConsumed: 5_000 } : { err: { InstructionError: [index, 'InvalidArgument'] } };
      };
      const paymaster = await paymasterWith(tolled(instruction(TOLL), [instruction(TOLL)]));
      const result = setup.newSender({}, { paymaster }).send(setup.signer, payMyself(setup), { version });
      return { result, setup };
    }

    it('the signer pays when the payment to the paymaster fails', async () => {
      const { result, setup } = await payWith(TOLL);
      expect((await result).feePayer).toBe(setup.signer.address);
    });

    it('nobody pays when the instruction of the app fails', async () => {
      const { result, setup } = await payWith(SYSTEM);
      const error = await failure(result);
      expect(error).toBeInstanceOf(UnsentError);
      expect(findCause(error, PaymasterFailedError)).toBeUndefined();
      expect(setup.fake.calls('simulateTransaction')).toBe(1);
      expect(setup.fake.sent).toEqual([]);
    });
  });

  it('what it gives back is no good: unclear, and the signer does not pay instead', async () => {
    const setup = await setUp();
    // It gives back what it got, without a signature of its own.
    const paymaster = await paymasterWith({ sign: (transaction) => Promise.resolve(transaction) });
    const error = await failure(setup.newSender({}, { paymaster }).send(setup.signer, payMyself(setup)));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(setup.fake.sent).toEqual([]);
  });
});

describe('T4/answer-without-content', () => {
  const context = { slot: 100 };

  it.each([
    ['simulateTransaction', 'simulating', null],
    ['simulateTransaction', 'simulating', { context, value: null }],
    ['getLatestBlockhash', 'fetching latest blockhash', null],
    ['getLatestBlockhash', 'fetching latest blockhash', { context, value: null }],
  ])('%s (%s) gives %j: unsent', async (method, step, result) => {
    const setup = await setUp();
    setup.fake.fault = (asked) => (asked === method ? { result } : undefined);
    const error = await failure(setup.newSender().send(setup.signer, payMyself(setup)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(step);
    expect(findCause(error, EmptyAnswerError)).toBeDefined();
    expect(setup.fake.sent).toEqual([]);
  });

  it('recent fees that cannot be read are told, and the payment goes on without one', async () => {
    const setup = await setUp();
    setup.fake.prioritizationFees = [50_000];
    setup.fake.fault = (method) => (method === 'getRecentPrioritizationFees' ? { status: 500 } : undefined);
    await setup.newSender().send(setup.signer, payMyself(setup));
    expect(setup.logs.filter((line) => line.startsWith('no priority fee, as the recent ones'))).toHaveLength(1);
    expect(setup.fake.signatures).toHaveLength(1);
  });

  it('a simulation and a landed payment without logs give a receipt with none', async () => {
    const setup = await setUp();
    setup.fake.simulate = () => ({ logs: null, unitsConsumed: 5_000 });
    setup.fake.fault = (method) => (method === 'getTransaction' ? { code: -32601 } : undefined);
    const receipt = await setup.newSender().send(setup.signer, payMyself(setup));
    expect(receipt).toMatchObject({ logs: [], logsSimulated: true });
  });
});

describe('T4/accounts-at-the-limit', () => {
  it.each([
    [64, true],
    [65, false],
  ])('%i accounts, with an instruction that names none, can be sent: %s', async (count, fits) => {
    const setup = await setUp();
    // The payer and two programs are the first three.
    const accounts = Array.from({ length: count - 3 }, (_, i) => ({
      address: addressOf(100, i + 1),
      role: AccountRole.READONLY,
    }));
    const pay = [{ programAddress: TOLL }, { accounts, programAddress: DVPN_PROGRAM_ADDRESS }];
    const end = setup.newSender({ maxTransactionBytes: 4_096 }).send(setup.signer, pay);
    if (fits) await expect(end).resolves.toBeDefined();
    else expect(findCause(await failure(end), TooManyAccountsError)).toBeDefined();
  });
});

describe('T4/preview-that-fails', () => {
  const COSTS = { fee: 5_000, postBalances: [1], preBalances: [2], unitsConsumed: 5_000 };

  it('a stop while the paymaster is asked: nobody else is asked, and the error says where it was', async () => {
    const setup = await setUp();
    const stop = new AbortController();
    const paymaster = await paymasterWith({
      address: () => {
        stop.abort(enough);
        return new Promise(() => undefined);
      },
    });
    const preview = setup.newSender({}, { paymaster }).preview(setup.signer, payMyself(setup), { signal: stop.signal });
    const error = await failure(preview);
    expect(findCause(error, PaymasterFailedError)?.message).toContain('fetching address: enough');
    expect(setup.fake.methods).toEqual([]);
  });

  it('after a paymaster that failed, the signer stands for it everywhere', async () => {
    const setup = await setUp();
    const { signer } = setup;
    let fails = false;
    const paymaster = await paymasterWith({
      feeTransfer: () => (fails ? Promise.reject(new Error('down')) : Promise.resolve(undefined)),
    });
    const sender = setup.newSender({ priorityFeeMode: 'never' }, { paymaster });
    const rentPayer = await sender.rentPayer(signer.address);
    expect(rentPayer).toBe(paymaster.key.address);
    fails = true;
    let named: readonly string[] = [];
    setup.fake.simulate = ({ staticAccounts }) => {
      named = staticAccounts;
      return { ...COSTS, postBalances: staticAccounts.map(() => 1), preBalances: staticAccounts.map(() => 1) };
    };
    const cost = await sender.preview(signer, [transfer(rentPayer, signer.address)]);
    expect(cost.feePayer).toBe(signer.address);
    expect(named).toContain(signer.address);
    expect(named).not.toContain(rentPayer);
  });

  it.each([
    ['no fee', { ...COSTS, fee: null }],
    ['no balances', { ...COSTS, preBalances: null }],
    ['balances of other accounts', COSTS],
  ])('says that there are %s', async (missing, answer) => {
    const setup = await setUp();
    setup.fake.simulate = () => answer;
    const error = await failure(setup.newSender().preview(setup.signer, payMyself(setup)));
    expect(error.message).toBe(`the rpc server does not tell the cost of the transaction: ${missing}`);
  });
});

describe('T4/settle-step-by-step', () => {
  it.each([
    ['getEpochInfo', 'reading the block height for'],
    ['getSignatureStatuses', 'reading the status of'],
    ['sendTransaction', 'sending'],
  ])('a failure of %s says "%s" and which payment', async (method, step) => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.fault = (asked) => (asked === method ? { status: 500 } : undefined);
    const error = await failure(newSender().settle(sent));
    expect(error.message).toContain(`${step} ${sent.signature}`);
  });

  it('sends the bytes again without a trial on the server, and never while the chain has them', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    expect(await newSender().settle(sent)).toEqual({ state: 'unknown' });
    expect(fake.sendOptions).toMatchObject([{ skipPreflight: true }]);
    fake.statuses.set(sent.signature, 'processed');
    expect(await newSender().settle(sent)).toEqual({ state: 'unknown' });
    expect(fake.sent).toHaveLength(1);
  });

  it('says what is wrong with the bytes of a record', async () => {
    const sent = await recordOne();
    const { newSender } = await setUp();
    const settle = async (raw: unknown): Promise<Error> => failure(newSender().settle({ ...sent, raw } as InFlight));
    expect((await settle(null)).message).toContain('raw is not a text');
    const broken = await settle('AAAA');
    expect(broken).toBeInstanceOf(InvalidConfigError);
    expect(broken.message).toContain('raw is not a signed transaction');
    expect(broken.cause).toBeInstanceOf(Error);
  });
});

describe('T4/network-question-fails', () => {
  it('says what was asked, and nothing is signed', async () => {
    const setup = await setUp();
    setup.fake.fault = (method) => (method === 'getGenesisHash' ? { status: 500 } : undefined);
    const network = { mint: SYSTEM, name: 'devnet', programId: SYSTEM } as const;
    newBlockhashEachTry(setup.fake);
    const error = await failure(setup.newSender({}, { network }).send(setup.signer, payMyself(setup)));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('asking the rpc server for its network');
    expect(setup.fake.methods).toEqual(['getGenesisHash']);
  });
});

/** The bytes of the last instruction that was sent. */
function lastData({ fake }: Setup): readonly number[] {
  const message = fake.sent.at(-1)?.message as unknown as {
    readonly instructionPayloads: readonly { readonly instructionData?: Uint8Array }[];
  };
  return [...(message.instructionPayloads.at(-1)?.instructionData ?? [])];
}

describe('T4/data-of-any-view', () => {
  const words = Uint16Array.of(0, 2, 0, 1, 0, 0, 0, 0);
  const { buffer } = words;

  it.each([
    ['a DataView', new DataView(buffer, 2, 12)],
    ['a list of 16 bits', new Uint16Array(buffer, 2, 6)],
    ['a part of a buffer', new Uint8Array(buffer, 2, 12)],
  ])('%s is sent byte by byte', async (_, data) => {
    const setup = await setUp();
    const { signer } = setup;
    await setup.newSender().send(signer, [{ ...transfer(signer.address, signer.address), data: data as never }]);
    expect(lastData(setup)).toEqual([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('T4/send-options-checked', () => {
  it.each([
    ['beforeSend is not a function', { beforeSend: 'x' }],
    ['beforeSend is not a function', { beforeSend: null }],
    ['version oneof=0 1', { version: '1' }],
    ['version oneof=0 1', { version: 2 }],
    ['version oneof=0 1', { version: null }],
  ])('%s: refused before the paymaster has anything', async (text, options) => {
    const setup = await setUp();
    let isSigned = false;
    const paymaster = await paymasterWith({
      sign: () => {
        isSigned = true;
        return Promise.reject(new Error('signed'));
      },
    });
    const error = await failure(
      setup.newSender({}, { paymaster }).send(setup.signer, payMyself(setup), options as never),
    );
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.cause).toBeInstanceOf(InvalidConfigError);
    expect(error.message).toContain(text);
    expect([isSigned, setup.fake.methods]).toEqual([false, []]);
  });
});

describe('T4/send-options-checked: the preview', () => {
  it('refuses the same version', async () => {
    const setup = await setUp();
    const error = await failure(setup.newSender().preview(setup.signer, payMyself(setup), { version: '1' as never }));
    expect(error.message).toContain('version oneof=0 1');
    expect(setup.fake.methods).toEqual([]);
  });
});

describe('T4/sender-keeps-its-settings', () => {
  it.each(['maxPriorityFeeLamports', 'priorityFeeLamports'])(
    '%s has to be a whole number of the chain',
    async (name) => {
      const { newSender } = await setUp();
      for (const value of [null, undefined, '', '5', 5, false, Number.POSITIVE_INFINITY, -1n, 2n ** 64n]) {
        expect(() => newSender({ [name]: value })).toThrow(`${name} gte=0`);
      }
      expect(newSender({ [name]: 0n }).config).toMatchObject({ [name]: 0n });
    },
  );

  it('nobody changes the configuration', async () => {
    const { config } = (await setUp()).newSender();
    expect(() => Object.assign(config, { maxPriorityFeeLamports: 2n ** 63n })).toThrow(TypeError);
  });

  it('what the app changes in its options later changes nothing', async () => {
    const setup = await setUp();
    const network = { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } as const;
    const options: SenderOptions = { client: setup.fake.client, network };
    const sender = new Sender(options);
    Object.assign(options, {
      paymaster: await paymasterWith({ address: () => Promise.reject(enough), fallsBack: false }),
    });
    // On another network the sender would ask the server for its network, and refuse this one.
    Object.assign(network, { name: 'mainnet' });
    await expect(sender.send(setup.signer, payMyself(setup))).resolves.toMatchObject({
      feePayer: setup.signer.address,
    });
    expect(setup.fake.methods).not.toContain('getGenesisHash');
  });
});

describe('T4/too-many-calls-with-an-answer', () => {
  const RESULT = '{"jsonrpc":"2.0","id":"1","result":"x"}';
  const coded = (code: number): string => `{"jsonrpc":"2.0","id":"1","error":{"code":${String(code)},"message":"no"}}`;
  const bodies = [RESULT, ...[-32002, -32603, -32429, -32005, -1].map(coded)];
  const each = [true, false].flatMap((useDoor) =>
    [...bodies, ...[429, -32600, -32601, -32602].map(coded), ''].map((body) => ({
      body,
      isAnswer: bodies.includes(body),
      useDoor,
    })),
  );

  it.each(each)(
    '429 with $body, door $useDoor: one payment',
    { timeout: 30_000 },
    async ({ body, isAnswer, useDoor }) => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      newBlockhashEachTry(fake);
      // The first send arrives when its answer says so. All that follow are refused without a word, up to the fifth.
      fake.fault = (method, call) => {
        if (method !== 'sendTransaction' || call > 4) return undefined;
        return call === 1 ? { arrives: isAnswer, body, status: 429 } : { body: '', status: 429 };
      };
      const client = newClient({ ...defaultRpcConfig('localnet'), url: fake.url, useDoor });
      const receipt = await newSender({ confirmTimeoutMs: 20_000, retries: 1 }, { client }).send(
        signer,
        payMyself(setup),
      );
      expect(fake.signatures).toEqual([receipt.signature]);
      expect(fake.calls('sendTransaction') === 1).toBe(isAnswer);
    },
  );
});

describe('T4/too-many-calls-one-by-one', () => {
  it.each([429, -32600, -32601, -32602])(
    'a send refused with the code %i is repeated by the door, without a try of the sender',
    async (code) => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      const body = `{"jsonrpc":"2.0","id":"1","error":{"code":${String(code)},"message":"no"}}`;
      fake.fault = (method, call) => (method === 'sendTransaction' && call === 1 ? { body, status: 429 } : undefined);
      const client = newClient({ ...defaultRpcConfig('localnet'), url: fake.url });
      const receipt = await newSender({ retries: 0 }, { client }).send(signer, payMyself(setup));
      expect(fake.signatures).toEqual([receipt.signature]);
      expect(fake.calls('sendTransaction')).toBe(2);
    },
  );

  it('a read that is answered is not asked again, whatever the status', async () => {
    const { fake } = await setUp();
    const body = '{"jsonrpc":"2.0","id":"1","result":7}';
    fake.fault = (method) => (method === 'getSlot' ? { body, status: 429 } : undefined);
    const { rpc } = newClient({ ...defaultRpcConfig('localnet'), url: fake.url });
    await expect(rpc.getSlot().send()).resolves.toBe(7n);
    expect(fake.calls('getSlot')).toBe(1);
  });
});

describe('T4/paid-first-with-an-answer', () => {
  const RESULT = '{"jsonrpc":"2.0","id":"1","result":7}';
  const PROCESSED = '{"jsonrpc":"2.0","id":"1","error":{"code":-32002,"message":"already been processed"}}';

  /** A server that asks for money at the send, behind a client with all that belongs to one. */
  async function paidFirst(body: string, useDoor: boolean): Promise<Setup & { readonly send: () => Promise<unknown> }> {
    const setup = await setUp();
    const { fake, newSender, signer } = setup;
    fake.fault = (method) => (method === 'sendTransaction' ? { arrives: true, body, status: 402 } : undefined);
    const client = newClient({ ...defaultRpcConfig('localnet'), url: fake.url, useDoor });
    const sender = newSender({ confirmTimeoutMs: 700, retries: 0 }, { client });
    return { ...setup, send: () => sender.send(signer, payMyself(setup)) };
  }

  it.each([
    ['a result', RESULT],
    ['a code of its own', PROCESSED],
  ])('with %s the payment is followed, and never told as unsent', async (_, body) => {
    // The door rests after a 402, so nobody can ask what became of it.
    const resting = await paidFirst(body, true);
    const error = await failure(resting.send());
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(error).toHaveProperty('signature', resting.fake.signatures[0]);
    expect(resting.fake.signatures).toHaveLength(1);

    const asking = await paidFirst(body, false);
    const receipt = await asking.send();
    expect(asking.fake.signatures).toHaveLength(1);
    expect(receipt).toHaveProperty('signature', asking.fake.signatures[0]);
  });

  it.each(['', 'pay first', '{"jsonrpc":"2.0","id":"1"}'])('with %j alone nothing was sent', async (body) => {
    const { fake, send } = await paidFirst(body, true);
    const error = await failure(send());
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, RpcRefusedError)?.reason).toBe('credit');
    expect(fake.calls('sendTransaction')).toBe(1);
  });

  it('a read gets the answer that came with it', async () => {
    const { fake } = await setUp();
    fake.fault = () => ({ body: RESULT, status: 402 });
    const { rpc } = newClient({ ...defaultRpcConfig('localnet'), url: fake.url });
    expect(await rpc.getSlot().send()).toBe(7n);
  });
});

describe('T4/redirect-of-a-send', () => {
  /** An address where nobody listens. */
  async function closedUrl(): Promise<string> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    return `http://127.0.0.1:${String(port)}/`;
  }

  it.each([301, 302, 303, 307, 308].flatMap((status) => [true, false].map((useDoor) => ({ status, useDoor }))))(
    'status $status, door $useDoor: a server that took the payment and points elsewhere gets no second one',
    async ({ status, useDoor }) => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      const location = await closedUrl();
      newBlockhashEachTry(fake);
      fake.fault = (method, call) =>
        method === 'sendTransaction' && call === 1 ? { arrives: true, location, status } : undefined;
      const client = newClient({ ...defaultRpcConfig('localnet'), url: fake.url, useDoor });
      const receipt = await newSender({ confirmTimeoutMs: 5_000, retries: 1 }, { client }).send(
        signer,
        payMyself(setup),
      );
      expect(fake.signatures).toEqual([receipt.signature]);
    },
  );
});

const SECOND = ['nobody', '429', '402', '-32602', '-32003'] as const;

/** A second server. It never had the payment that it refuses. */
async function secondServer(answer: (typeof SECOND)[number]): Promise<{ close: () => void; url: string }> {
  const server = createServer((_, response) => {
    const code = Number(answer);
    if (code > 0) response.statusCode = code;
    response.end(code > 0 ? '' : `{"jsonrpc":"2.0","id":"1","error":{"code":${answer},"message":"no"}}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
  if (answer === 'nobody') await new Promise((resolve) => server.close(resolve));
  return { close: () => server.close(), url };
}

describe('T4/transport-of-the-app-follows-a-redirect', () => {
  const WAYS = ['with the door', 'without the door', 'bare'] as const;

  it.each(SECOND.flatMap((second) => WAYS.map((way) => ({ second, way }))))(
    'Kit $way, second address: $second: one payment',
    { timeout: 30_000 },
    async ({ second, way }) => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      const { close, url } = await secondServer(second);
      newBlockhashEachTry(fake);
      fake.fault = (method, call) =>
        method === 'sendTransaction' && call === 1 ? { arrives: true, location: url, status: 307 } : undefined;
      const transport = createDefaultRpcTransport({ url: fake.url });
      const config = { ...defaultRpcConfig('localnet'), url: fake.url, useDoor: way === 'with the door' };
      const client = way === 'bare' ? { transport } : newClient(config, { transport });
      try {
        const sending = newSender({ confirmTimeoutMs: 3_000, retries: 1 }, { client }).send(signer, payMyself(setup));
        const end: unknown = await sending.catch((error: unknown) => error);
        // Landed, or not known: never told as unsent, and never paid again.
        if (end instanceof Error) expect(end).toBeInstanceOf(IndeterminateError);
        else expect(end).toMatchObject({ signature: fake.signatures[0] });
        expect(fake.signatures).toHaveLength(1);
      } finally {
        close();
      }
    },
  );
});

describe('T4/transport-of-the-app-asks-two-servers', () => {
  const lost = { arrives: true } as const;

  /** Both are clients of this SDK, and each one tells the truth, but only about its own server. */
  async function failover(second: (typeof SECOND)[number], useDoor: boolean): Promise<Failover> {
    const setup = await setUp();
    const { close, url } = await secondServer(second);
    const [one, two] = [setup.fake.url, url].map(
      (address) => newClient({ ...defaultRpcConfig('localnet'), url: address, useDoor }).transport,
    ) as [DoorTransport, DoorTransport];
    newBlockhashEachTry(setup.fake);
    setup.fake.fault = (method, call) => (method === 'sendTransaction' && call === 1 ? lost : undefined);
    return { ...setup, close, one, two };
  }

  const isSend = (request: Parameters<DoorTransport>[0]): boolean =>
    (request.payload as { method: string }).method === 'sendTransaction';

  interface Failover extends Setup {
    readonly close: () => void;
    readonly one: DoorTransport;
    readonly two: DoorTransport;
  }

  const ways: Readonly<Record<string, (both: Failover) => DoorTransport>> = {
    'at once': ({ one, two }) =>
      ((request) => (isSend(request) ? Promise.any([two(request), one(request)]) : one(request))) as DoorTransport,
    'in turn': ({ one, two }) =>
      ((request) => (isSend(request) ? one(request).catch(() => two(request)) : one(request))) as DoorTransport,
  };
  const cases = Object.keys(ways).flatMap((way) =>
    SECOND.flatMap((second) => [true, false].map((useDoor) => ({ second, useDoor, way }))),
  );

  it.each(cases)(
    '$way, second server: $second, door $useDoor: one payment',
    { timeout: 30_000 },
    async ({ second, useDoor, way }) => {
      const both = await failover(second, useDoor);
      const transport = ways[way]?.(both) ?? both.one;
      const sender = both.newSender({ confirmTimeoutMs: 3_000, retries: 1 }, { client: { transport } });
      const end: unknown = await sender.send(both.signer, payMyself(both)).catch((error: unknown) => error);
      both.close();
      if (end instanceof Error) expect(end).toBeInstanceOf(IndeterminateError);
      else expect(end).toMatchObject({ signature: both.fake.signatures[0] });
      expect(both.fake.signatures).toHaveLength(1);
    },
  );

  it('a stop between the two: the second one never had it, but the first one has', async () => {
    const both = await failover('-32602', true);
    const stop = new AbortController();
    const transport = ((request) =>
      isSend(request)
        ? both.one(request).catch(() => {
            stop.abort(enough);
            return both.two(request);
          })
        : both.one(request)) as DoorTransport;
    const sending = both.newSender({}, { client: { transport } });
    const error = await failure(sending.send(both.signer, payMyself(both), { signal: stop.signal }));
    both.close();
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(error).toHaveProperty('signature', both.fake.signatures[0]);
  });
});
