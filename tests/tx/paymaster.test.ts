import {
  address,
  generateKeyPairSigner,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  partiallySignTransaction,
  signBytes,
  verifySignature,
} from '@solana/kit';
import type { Address, KeyPairSigner, SignatureBytes, Transaction } from '@solana/kit';
import { describe, expect, it, vi } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { BlockhashExpiredError, IndeterminateError, RetryFailedError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import {
  FeeTransferMismatchError,
  NotHandedOverError,
  PaymasterFailedError,
  PaymasterMessageChangedError,
  PaymasterSignatureError,
  UnknownSignerError,
} from '../../src/tx/paymaster.js';
import type { FeeTransfer, Paymaster } from '../../src/tx/paymaster.js';
import { ProgramError } from '../../src/tx/program-error.js';
import type { Receipt } from '../../src/tx/tx.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { FakeRpc, SimulateResult } from '../support/fake-rpc.js';
import { failure, instruction, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';

class UnreachableError extends Error {
  override readonly name = 'UnreachableError';
}

/** What `fetch` throws when nobody listens. */
const refused = new TypeError('fetch failed', {
  cause: Object.assign(new Error('connect'), { code: 'ECONNREFUSED', syscall: 'connect' }),
});
const unreachable = (): Promise<never> => Promise.reject(new UnreachableError('paymaster unreachable'));
const payerOf = (fake: FakeRpc): readonly unknown[] => fake.sent.map(({ message }) => message.staticAccounts[0]);

function paymasterWith(key: KeyPairSigner, change: Partial<Paymaster> = {}): Paymaster {
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: false,
    feeTransfer: () => Promise.resolve(undefined),
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

describe('Sender.rentPayer (T1/go/tx/paymaster/TestSender_RentPayer)', () => {
  it('is the signer, or the paymaster when there is one', async () => {
    const { newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    expect(await newSender().rentPayer(signer.address)).toBe(signer.address);
    expect(await newSender({}, { paymaster: paymasterWith(key) }).rentPayer(signer.address)).toBe(key.address);
  });

  it('is the signer when the paymaster fails and falls back', async () => {
    const { newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const failing = (fallsBack: boolean): Promise<Address> => {
      const paymaster = paymasterWith(key, { address: unreachable, fallsBack });
      return newSender({}, { paymaster }).rentPayer(signer.address);
    };
    expect(await failing(true)).toBe(signer.address);
    expect(findCause(await failure(failing(false)), UnreachableError)).toBeDefined();
  });
});

describe('a paymaster that pays', () => {
  it('signs as the fee payer (T1/go/tx/paymaster/TestSender_Send_PaymasterPaysFees)', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const sender = newSender({}, { paymaster: paymasterWith(key) });
    const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt).toMatchObject({ feePayer: key.address, tokenFee: undefined });
    expect(payerOf(fake)).toEqual([key.address]);
    const message = fake.sent[0]?.message;
    if (message?.version !== 1) throw new Error('version 1 expected');
    // Nothing is added for a paymaster that asks for nothing.
    expect(message.instructionPayloads.map(({ instructionData }) => instructionData)).toEqual([
      transfer(signer.address, signer.address).data,
    ]);
    const { messageBytes = new Uint8Array(), signatures = {} } = fake.sent[0]?.transaction ?? {};
    expect(Object.keys(signatures)).toEqual([key.address, signer.address]);
    for (const [owner, signature] of Object.entries(signatures)) {
      if (signature === null) throw new Error(`${owner} has not signed`);
      expect(await verifySignature(await getPublicKeyFromAddress(address(owner)), signature, messageBytes)).toBe(true);
    }
  });

  it('is paid back with the quoted transfer (T1/go/tx/paymaster/TestSender_Send_PaymasterFeeTransfer)', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const fee = { baseUnits: 1_234n, feeToken: SYSTEM };
    const feeTransfer: FeeTransfer = {
      instructions: [transfer(signer.address, key.address, 0n)],
      quote: () => Promise.resolve({ fee, instructions: [transfer(signer.address, key.address, fee.baseUnits)] }),
    };
    const paymaster = paymasterWith(key, { feeTransfer: () => Promise.resolve(feeTransfer) });
    const receipt = await newSender({}, { paymaster }).send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.tokenFee).toEqual(fee);
    const message = fake.sent[0]?.message;
    if (message?.version !== 1) throw new Error('version 1 expected');
    expect(message.instructionPayloads).toHaveLength(2);
    expect(message.instructionPayloads.at(-1)?.instructionData).toEqual(
      transfer(signer.address, key.address, fee.baseUnits).data,
    );
  });

  it('does not hide an error of the program, and nobody else pays then (T1/go/tx/paymaster/TestSender_Send_PaymasterKeepsProgramError)', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    fake.simulate = () => ({
      err: { InstructionError: [0, { Custom: 6000 }] },
      logs: [
        `Program ${DVPN_PROGRAM_ADDRESS} invoke [1]`,
        `Program ${DVPN_PROGRAM_ADDRESS} failed: custom program error: 0x1770`,
      ],
    });
    for (const [change, isBlamed] of [
      [{}, false],
      [{ address: unreachable }, true],
    ] as const) {
      const paymaster = paymasterWith(key, { ...change, fallsBack: true });
      const error = await failure(newSender({}, { paymaster }).send(signer, [instruction(DVPN_PROGRAM_ADDRESS)]));
      expect(error).toBeInstanceOf(UnsentError);
      expect(findCause(error, ProgramError)?.code).toBe(6000);
      expect(findCause(error, PaymasterFailedError) !== undefined).toBe(isBlamed);
    }
    expect(fake.sent).toHaveLength(0);
  });
});

interface Failing {
  readonly change?: (key: KeyPairSigner) => Partial<Paymaster>;
  readonly simulated?: unknown;
  readonly type: abstract new (...args: never[]) => Error;
}

const placeholder = instruction(SYSTEM);
const quoting = (quote: FeeTransfer['quote']): Partial<Paymaster> => ({
  feeTransfer: () => Promise.resolve({ instructions: [placeholder], quote }),
});
const fee = { baseUnits: 1n, feeToken: SYSTEM };

const FAILURES: Record<string, Failing> = {
  'fee payer not found': { simulated: 'AccountNotFound', type: PaymasterFailedError },
  'fee transfer cannot be asked for': { change: () => ({ feeTransfer: unreachable }), type: UnreachableError },
  'fee transfer fails': {
    change: () => quoting(() => Promise.resolve({ fee, instructions: [placeholder] })),
    simulated: { InstructionError: [1, 'InvalidAccountData'] },
    type: PaymasterFailedError,
  },
  'insufficient funds for fee': { simulated: 'InsufficientFundsForFee', type: PaymasterFailedError },
  'insufficient funds for rent': {
    simulated: { InsufficientFundsForRent: { account_index: 0 } },
    type: PaymasterFailedError,
  },
  'invalid account for fee': { simulated: 'InvalidAccountForFee', type: PaymasterFailedError },
  'no address': { change: () => ({ address: unreachable }), type: UnreachableError },
  'quote fails': { change: () => quoting(unreachable), type: UnreachableError },
  'quoted instruction count': {
    change: () => quoting(() => Promise.resolve({ fee, instructions: [placeholder, placeholder] })),
    type: FeeTransferMismatchError,
  },
  'signer of the paymaster is another one by now': {
    change: () => {
      const other = generateKeyPairSigner();
      return {
        address: async () => (await other).address,
        sign: async (transaction) => partiallySignTransaction([(await other).keyPair], transaction),
      };
    },
    type: PaymasterFailedError,
  },
  'rent payer instruction fails': {
    simulated: { InstructionError: [0, { Custom: 1 }] },
    type: PaymasterFailedError,
  },
};

/** The user has signed and the paymaster has the transaction: it could have sent it, whatever it says. */
const HANDED_OVER: Record<string, Failing> = {
  'changed message': {
    change: () => ({
      sign: (transaction) => {
        const messageBytes = Uint8Array.from([
          ...transaction.messageBytes,
          0,
        ]) as unknown as Transaction['messageBytes'];
        return Promise.resolve({ ...transaction, messageBytes });
      },
    }),
    type: PaymasterMessageChangedError,
  },
  'a connection that was never made, which can be that of a second request': {
    change: () => ({ sign: () => Promise.reject(refused) }),
    type: TypeError,
  },
  'a promise that is only the cause of an error': {
    change: () => ({ sign: () => Promise.reject(new Error('second try', { cause: new NotHandedOverError(refused) })) }),
    type: NotHandedOverError,
  },
  'missing signature': {
    change: () => ({ sign: (transaction) => Promise.resolve(transaction) }),
    type: PaymasterSignatureError,
  },
  'no signature': { change: () => ({ sign: unreachable }), type: UnreachableError },
  'signature of another key': {
    change: (key) => ({
      sign: async (transaction) => {
        const other = await generateKeyPairSigner();
        const signature = await signBytes(other.keyPair.privateKey, transaction.messageBytes);
        return { ...transaction, signatures: { ...transaction.signatures, [key.address]: signature } };
      },
    }),
    type: PaymasterSignatureError,
  },
};

describe('T4/paymaster-changes-its-copy', () => {
  it.each(['its own place', 'the place of the user'])(
    'a paymaster that signs and then removes %s holds a payment, so it is never told as unsent',
    async (what) => {
      const { fake, newSender, signer } = await setUp();
      const key = await generateKeyPairSigner();
      let held = 0;
      const sign: Paymaster['sign'] = async (transaction) => {
        const signed = await partiallySignTransaction([key.keyPair], transaction);
        held = Object.values(signed.signatures).filter((signature) => signature !== null).length;
        const gone = what === 'its own place' ? key.address : signer.address;
        Reflect.deleteProperty(transaction.signatures, gone);
        return { ...signed, signatures: { ...signed.signatures, [gone]: null } };
      };
      const sender = newSender(
        { confirmTimeoutMs: 500 },
        { paymaster: { ...paymasterWith(key, { sign }), fallsBack: true } },
      );
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
      expect(held).toBe(2);
      expect(error).toBeInstanceOf(IndeterminateError);
      expect(fake.sent).toHaveLength(0);
    },
  );

  it('a paymaster that uses the buffer of its answer again cannot make one payment into two', async () => {
    // It sends the payment itself, and it lands. The buffer changes later and later, so also while we check it.
    for (const steps of [0, 2, 4, 8, 12, 16, 20]) {
      const { fake, newSender, signer } = await setUp();
      const key = await generateKeyPairSigner();
      const landed: string[] = [];
      const sign: Paymaster['sign'] = async (transaction) => {
        const signed = await partiallySignTransaction([key.keyPair], transaction);
        const name = getSignatureFromTransaction(signed);
        landed.push(name);
        fake.statuses.set(name, 'confirmed');
        const own = new Uint8Array(signed.signatures[key.address] ?? []);
        void (async (): Promise<void> => {
          for (let step = 0; step < steps; step += 1) await new Promise(setImmediate);
          own.fill(9);
        })();
        return { ...signed, signatures: { ...signed.signatures, [key.address]: own as SignatureBytes } };
      };
      const sender = newSender({ confirmTimeoutMs: 500, retries: 1 }, { paymaster: paymasterWith(key, { sign }) });
      const sent = await Promise.allSettled([sender.send(signer, [transfer(signer.address, signer.address)])]);
      expect(landed).toHaveLength(1);
      // What we send is what we checked.
      for (const { signature } of fake.sent) expect(signature).toBe(landed[0]);
      if (sent[0].status === 'rejected') expect(sent[0].reason).toBeInstanceOf(IndeterminateError);
      else expect(sent[0].value.signature).toBe(landed[0]);
    }
  });

  it('a paymaster that writes over its bytes after signing does not disturb the payment', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const sign: Paymaster['sign'] = async (transaction) => {
      const messageBytes = transaction.messageBytes.slice() as unknown as Transaction['messageBytes'];
      const signed = await partiallySignTransaction([key.keyPair], { ...transaction, messageBytes });
      (transaction.messageBytes as unknown as Uint8Array).fill(0);
      return signed;
    };
    const sender = newSender({}, { paymaster: paymasterWith(key, { sign }) });
    const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.feePayer).toBe(key.address);
    expect(fake.sent).toHaveLength(1);
  });
});

describe.each(Object.entries(FAILURES))(
  'paymaster failure: %s (T1/go/tx/paymaster/TestSender_Send_PaymasterFailure)',
  (_, { change, simulated, type }) => {
    const run = async (fallsBack: boolean): Promise<Setup & { key: KeyPairSigner; sent: Promise<Receipt> }> => {
      const setup = await setUp();
      const { fake, newSender, signer } = setup;
      const key = await generateKeyPairSigner();
      if (simulated !== undefined) {
        fake.simulate = (message): SimulateResult =>
          message.staticAccounts[0] === signer.address ? { unitsConsumed: 5_000 } : { err: simulated };
      }
      const paymaster = { ...paymasterWith(key), fallsBack };
      const sender = newSender({}, { paymaster });
      const rentPayer = await sender.rentPayer(signer.address);
      // It works while the rent payer is asked for, and fails in the send.
      Object.assign(paymaster, change?.(key));
      const sent = sender.send(signer, [transfer(rentPayer, signer.address)], { label: 'transfer' });
      return { ...setup, key, sent };
    };

    it('sends nothing without the fallback', async () => {
      const { fake, sent } = await run(false);
      const error = await failure(sent);
      expect(error).toBeInstanceOf(UnsentError);
      expect(findCause(error, type)).toBeDefined();
      expect(findCause(error, PaymasterFailedError)).toBeDefined();
      expect(fake.sent).toHaveLength(0);
    });

    it('lets the signer pay with it', async () => {
      const { fake, key, logs, sent, signer } = await run(true);
      expect((await sent).feePayer).toBe(signer.address);
      expect(fake.sent).toHaveLength(1);
      expect(fake.sent[0]?.message.staticAccounts).not.toContain(key.address);
      expect(logs.join('\n')).toContain('transfer: paying fees and rent with the signer: paymaster failed');
    });
  },
);

describe('T4/paymaster-has-the-transaction', () => {
  const start = async (
    change: (key: KeyPairSigner) => Partial<Paymaster> = () => ({}),
  ): Promise<Setup & { key: KeyPairSigner; paymaster: Paymaster }> => {
    const setup = await setUp();
    const key = await generateKeyPairSigner();
    return { ...setup, key, paymaster: paymasterWith(key, { fallsBack: true, ...change(key) }) };
  };

  it.each(Object.entries(HANDED_OVER))(
    '%s: nobody pays instead, and it is not called unsent (T4/paymaster-changes-message, T4/paymaster-bad-signature)',
    async (_, { change, type }) => {
      const { fake, newSender, paymaster, signer } = await start(change);
      const sender = newSender({ retries: 2 }, { paymaster });
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)], { label: 'pay' }));
      expect(error).toBeInstanceOf(IndeterminateError);
      expect(error).toMatchObject({ label: 'pay', signature: undefined });
      expect(error.message).toContain('pay: transaction at the paymaster outcome is indeterminate: ');
      expect(findCause(error, type)).toBeDefined();
      expect(fake.sent).toHaveLength(0);
    },
  );

  it.each([true, false])(
    'nobody has it when the paymaster itself says so: the signer pays, if that is allowed: %s (T4/paymaster-says-nobody-has-it)',
    async (fallsBack) => {
      const sign = vi.fn(() => Promise.reject(new NotHandedOverError(refused)));
      const { fake, newSender, paymaster, signer } = await start(() => ({ fallsBack, sign }));
      const sent = newSender({ retries: 2 }, { paymaster }).send(signer, [transfer(signer.address, signer.address)]);
      if (fallsBack) {
        expect((await sent).feePayer).toBe(signer.address);
      } else {
        const error = await failure(sent);
        expect(error).toBeInstanceOf(UnsentError);
        expect(error.message).toContain('paymaster failed: signing: nobody has the transaction: fetch failed');
      }
      expect(sign).toHaveBeenCalledTimes(1);
      expect(fake.sent).toHaveLength(fallsBack ? 1 : 0);
    },
  );

  it('after a stop the reason of the app is no promise of the paymaster (T4/paymaster-says-nobody-has-it)', async () => {
    const stop = new AbortController();
    const sign = (): Promise<never> => {
      stop.abort(new NotHandedOverError(new Error('of another payment')));
      return new Promise(() => undefined);
    };
    const { fake, newSender, paymaster, signer } = await start(() => ({ sign }));
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender({}, { paymaster }).send(signer, pay, { signal: stop.signal }));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(fake.sent).toHaveLength(0);
  });

  it('has a record of its own in the error, whatever beforeSend does to the one that it got (T4/record-changed-meanwhile)', async () => {
    const { newSender, paymaster, signer } = await start();
    let first: InFlight | undefined;
    const beforeSend = (sent: InFlight): never => {
      first = { ...sent };
      Object.assign(sent, { lastValidBlockHeight: 1n, raw: undefined, signature: 'changed' });
      throw new Error('the disk is full');
    };
    const pay = [transfer(signer.address, signer.address)];
    const error = await failure(newSender({}, { paymaster }).send(signer, pay, { beforeSend }));
    if (!(error instanceof IndeterminateError)) throw error;
    expect(first).toBeDefined();
    expect(error.inFlight).toEqual(first);
  });

  it('gives the paymaster nothing after the caller gave up', async () => {
    const stop = new AbortController();
    const sign = vi.fn<Paymaster['sign']>();
    const { fake, newSender, paymaster, signer } = await start(() => ({ sign }));
    const wallet = {
      address: signer.address,
      signTransactions: (transactions: Parameters<typeof signer.signTransactions>[0]) => {
        stop.abort();
        return signer.signTransactions(transactions);
      },
    };
    const sent = newSender({}, { paymaster }).send(wallet, [transfer(signer.address, signer.address)], {
      signal: stop.signal,
    });
    expect(await failure(sent)).toBeInstanceOf(UnsentError);
    expect(sign).not.toHaveBeenCalled();
    expect(fake.sent).toHaveLength(0);
  });

  it('is unclear, with the signature, when the record fails after the paymaster has signed', async () => {
    const { fake, newSender, paymaster, signer } = await start();
    let signature: string | undefined;
    const beforeSend = (sent: InFlight): never => {
      signature = sent.signature;
      throw new Error('the disk is full');
    };
    const sent = newSender({}, { paymaster }).send(signer, [transfer(signer.address, signer.address)], { beforeSend });
    const error = await failure(sent);
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(signature).toBeDefined();
    expect(error).toMatchObject({ signature });
    expect(error.message).toContain('the disk is full');
    expect(fake.sent).toHaveLength(0);
  });

  it('follows a payment that the server refused, and signs no other one', async () => {
    const { fake, newSender, paymaster, signer } = await start();
    newBlockhashEachTry(fake);
    fake.fault = (method) => (method === 'sendTransaction' ? { status: 429 } : undefined);
    const signatures = new Set<string>();
    const beforeSend = (sent: InFlight): void => {
      signatures.add(sent.signature);
    };
    const sender = newSender({ confirmTimeoutMs: 1_500, retries: 2 }, { paymaster });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)], { beforeSend }));
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(signatures.size).toBe(1);
    expect(error).toMatchObject({ signature: [...signatures][0] });
  });
});

describe('the fallback', () => {
  it('does not happen after the caller gave up', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const stop = new AbortController();
    const giveUp = (): Promise<never> => {
      stop.abort();
      return unreachable();
    };
    const paymaster = paymasterWith(key, { address: giveUp, fallsBack: true });
    const options = { signal: stop.signal };
    const sender = newSender({}, { paymaster });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)], options));
    expect(error).toBeInstanceOf(UnsentError);
    // The wait for the paymaster ends with the signal, so the stop is the reason.
    expect(findCause(error, DOMException)?.name).toBe('AbortError');
    expect(logs).toEqual([]);
    expect(fake.sent).toHaveLength(0);
  });

  it('is refused when an instruction needs a key that nobody has (T1/go/tx/paymaster/TestSender_Send_PaymasterRefusesUnknownSigner)', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const ask = vi.fn(unreachable);
    const paymaster = paymasterWith(key, { address: ask, fallsBack: true });
    const forgotten = [transfer(address(blockhashOf(1)), signer.address)];
    const error = await failure(
      newSender({ retries: 2 }, { paymaster }).send(signer, forgotten, { label: 'transfer' }),
    );
    // Another try would miss the same key.
    expect(ask).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('not falling back: unknown signer');
    expect(findCause(error, UnknownSignerError)).toBeDefined();
    expect(findCause(error, UnreachableError)).toBeDefined();
    expect(fake.sent).toHaveLength(0);
    expect(logs.join('\n')).toMatch(/transfer: not falling back to the signer.*unknown signer/);
  });

  it('names a missing key, which is not the fault of the paymaster (T1/go/tx/paymaster/TestSender_Send_PaymasterRejectsMissingSignerKey)', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    const missing = address(blockhashOf(1));
    const paymaster = paymasterWith(key, { fallsBack: true });
    const error = await failure(newSender({}, { paymaster }).send(signer, [transfer(missing, signer.address)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(`signing: signer key ${missing} not found`);
    expect(findCause(error, PaymasterFailedError)).toBeUndefined();
    expect(fake.sent).toHaveLength(0);
  });

  it.each([
    [1, 'falls back once and asks the paymaster again', BlockhashExpiredError],
    [2, 'never falls back after a send', RetryFailedError],
  ])(
    'with an expired try, failing simulation %i: %s (T1/go/tx/paymaster/TestSender_Send_PaymasterRetriesAfterExpiry, T4/paymaster-down)',
    async (failing, _, type) => {
      const { fake, newSender, signer } = await setUp();
      const key = await generateKeyPairSigner();
      fake.blockHeight = 300;
      fake.unconfirmed = true;
      let simulations = 0;
      fake.simulate = (message) => {
        if (message.staticAccounts[0] !== key.address) return { unitsConsumed: 5_000 };
        simulations += 1;
        return simulations === failing ? { err: 'AccountNotFound' } : { unitsConsumed: 5_000 };
      };
      const sender = newSender({ retries: 1 }, { paymaster: paymasterWith(key, { fallsBack: true }) });
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
      expect(error).toBeInstanceOf(type);
      expect(findCause(error, UnsentError)).toBeUndefined();
      if (failing === 2) expect(findCause(error, PaymasterFailedError)).toBeDefined();
      expect(payerOf(fake)).toEqual(failing === 1 ? [signer.address, key.address] : [key.address]);
    },
  );
});
