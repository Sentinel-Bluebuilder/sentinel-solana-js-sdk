import {
  AccountRole,
  address,
  compileTransaction,
  createSolanaRpcFromTransport,
  generateKeyPairSigner,
  getBase64Encoder,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  getTransactionEncoder,
  partiallySignTransaction,
} from '@solana/kit';
import type { Address, Instruction, KeyPairSigner, RpcTransport, Transaction } from '@solana/kit';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { UnexpectedStatusError } from '../../src/api/transport.js';
import { findAssociatedTokenAddress } from '../../src/core/pda.js';
import { findCause } from '../../src/core/wrap-error.js';
import {
  EstimateMismatchError,
  FEE_TRANSFER_OVERHEAD_BYTES,
  FeeExceedsMaxError,
  Kora,
} from '../../src/paymaster/kora.js';
import type { KoraConfig, Paymaster } from '../../src/paymaster/kora.js';
import { UnsentError } from '../../src/tx/errors.js';
import { NotHandedOverError } from '../../src/tx/paymaster.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { FakeKora } from '../support/fake-kora.js';
import { failure, setUp, SYSTEM, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';
import { newMessage } from '../support/transaction.js';

/* eslint-disable sentinel/no-address -- the same on every network */
const TOKEN = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const TOKEN_2022 = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
/* eslint-enable sentinel/no-address */
const DECIMALS = 6;

// Every function works as it is until a test changes it.
vi.mock('../../src/core/pda.js', { spy: true });

const koras: FakeKora[] = [];
afterAll(() => {
  for (const kora of koras) kora.close();
});

interface Fixture extends Setup {
  readonly estimate: { fee_in_token?: number; payment_address: Address; signer_pubkey: Address };
  readonly fakeKora: FakeKora;
  readonly kora: Kora;
  readonly mint: Address;
  readonly payer: KeyPairSigner;
  readonly paymentAddress: Address;
}

const newAddress = async (): Promise<Address> => (await generateKeyPairSigner()).address;

function mintData({ initialized = 1, size = 82, type = 0 } = {}): Uint8Array {
  const data = new Uint8Array(size);
  data[44] = DECIMALS;
  data[45] = initialized;
  if (size > 165) data[165] = type;
  return data;
}

async function startKora(
  config: Partial<KoraConfig> = {},
  { price = 'margin', tokenProgram = TOKEN_2022 }: { price?: string; tokenProgram?: Address } = {},
): Promise<Fixture> {
  const [setup, fakeKora, payer] = await Promise.all([setUp(), FakeKora.start(), generateKeyPairSigner()]);
  const [mint, paymentAddress] = await Promise.all([newAddress(), newAddress()]);
  koras.push(fakeKora);
  const estimate = { fee_in_token: 1234, payment_address: paymentAddress, signer_pubkey: payer.address };
  fakeKora.results.set('estimateTransactionFee', () => estimate);
  fakeKora.results.set('getConfig', { validation_config: { price: { type: price } } });
  fakeKora.results.set('getPayerSigner', { payment_address: paymentAddress, signer_address: payer.address });
  fakeKora.results.set('signTransaction', async (params: { readonly transaction?: unknown }) => {
    const bytes = getBase64Encoder().encode(String(params.transaction));
    const signed = await partiallySignTransaction([payer.keyPair], getTransactionDecoder().decode(bytes));
    return { signed_transaction: getBase64EncodedWireTransaction(signed) };
  });
  setup.fake.accounts.set(mint, { data: mintData(), owner: tokenProgram });
  const rpc = createSolanaRpcFromTransport(setup.fake.client.transport);
  const kora = new Kora(rpc, { endpoint: fakeKora.url, feeToken: mint, maxFeeBaseUnits: 0n, ...config });
  return { ...setup, estimate, fakeKora, kora, mint, payer, paymentAddress };
}

/** The bytes as the token program documents them. */
async function transferChecked(
  { mint, paymentAddress, signer }: Fixture,
  tokenProgram: Address,
  amount: readonly number[],
): Promise<Instruction> {
  const [source] = await findAssociatedTokenAddress({ mint, owner: signer.address, tokenProgram });
  const [destination] = await findAssociatedTokenAddress({ mint, owner: paymentAddress, tokenProgram });
  const accounts = [
    { address: source, role: AccountRole.WRITABLE },
    { address: mint, role: AccountRole.READONLY },
    { address: destination, role: AccountRole.WRITABLE },
    { address: signer.address, role: AccountRole.READONLY_SIGNER },
  ];
  const data = Uint8Array.from([12, ...amount, ...new Array<number>(8 - amount.length).fill(0), DECIMALS]);
  return { accounts, data, programAddress: tokenProgram };
}

const quoteOf = async ({ kora, payer, signer }: Fixture) => {
  const feeTransfer = await kora.feeTransfer(signer.address);
  if (feeTransfer === undefined) throw new Error('a fee transfer was expected');
  return feeTransfer.quote(compileTransaction(newMessage(payer.address)));
};

describe('new Kora', () => {
  it.each([
    ['feeToken', { feeToken: 'invalid' }],
    ['endpoint', { endpoint: 'kora' }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: undefined as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: -1n }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: null as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: '' as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: '5' as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: false as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: [] as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: 5 as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: Number.POSITIVE_INFINITY as unknown as bigint }],
    ['maxFeeBaseUnits', { maxFeeBaseUnits: 2n ** 64n }],
    ['maxFee', { maxFee: 5n } as Partial<KoraConfig>],
    ['apiKey has a character that no header can carry', { apiKey: 'a\nb' }],
  ])('refuses a wrong %s (T1/go/paymaster/kora/TestNewKora_RejectsInvalidFeeToken)', async (name, config) => {
    const error = await failure(startKora(config));
    expect(error).toBeInstanceOf(InvalidConfigError);
    expect(error.message).toContain(name);
  });

  it('keeps the reason why the token is no address', async () => {
    expect((await failure(startKora({ feeToken: 'invalid' }))).cause).toBeInstanceOf(Error);
  });

  it('lets the user pay only when that was asked for, and shows the key to the server', async () => {
    const { fakeKora, kora } = await startKora({ apiKey: ' secret\n' });
    expect(kora.fallsBack).toBe(false);
    await kora.address();
    expect(Object.values(fakeKora.headers[0] ?? {})).toContain('secret');
    expect((await startKora({ fallback: true })).kora.fallsBack).toBe(true);
  });
});

describe('Kora.address', () => {
  it('is the signer of the server, asked for once in 30 seconds', async () => {
    const { fakeKora, kora, payer } = await startKora();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    try {
      expect(await kora.address()).toBe(payer.address);
      now.mockReturnValue(30_999);
      expect(await kora.address()).toBe(payer.address);
      expect(fakeKora.methods).toHaveLength(1);
      now.mockReturnValue(31_000);
      await kora.address();
      expect(fakeKora.methods).toHaveLength(2);
    } finally {
      now.mockRestore();
    }
  });
});

describe('Kora.feeTransfer', () => {
  it('is nothing when the server is free (T1/go/paymaster/kora/TestKora_FeeTransfer_Free)', async () => {
    const { kora, signer } = await startKora({}, { price: 'free' });
    expect(await kora.feeTransfer(signer.address)).toBeUndefined();
  });

  it.each([
    ['token', TOKEN],
    ['token-2022', TOKEN_2022],
  ])('pays in a token of %s (T1/go/paymaster/kora/TestKora_FeeTransfer_QuotesFeeToken)', async (_, tokenProgram) => {
    const fixture = await startKora({}, { tokenProgram });
    const { fakeKora, kora, mint, payer, signer } = fixture;
    const feeTransfer = await kora.feeTransfer(signer.address);
    expect(feeTransfer?.instructions).toEqual([await transferChecked(fixture, tokenProgram, [])]);

    const quoted = await quoteOf(fixture);
    expect(quoted.fee).toEqual({ baseUnits: 1234n, feeToken: mint });
    expect(quoted.instructions).toEqual([await transferChecked(fixture, tokenProgram, [0xd2, 0x04])]);
    expect(fakeKora.params.get('estimateTransactionFee')).toMatchObject({ fee_token: mint, signer_key: payer.address });
  });

  it('fits into the room that is kept for it (T1/go/paymaster/kora/TestKora_FeeTransfer_FitsOverhead)', async () => {
    const { kora, payer, signer } = await startKora();
    const own = [transfer(signer.address, signer.address)];
    const paid = [...own, ...((await kora.feeTransfer(signer.address))?.instructions ?? [])];
    const bytesOf = (from: Address, instructions: readonly Instruction[]): number =>
      getTransactionEncoder().encode(compileTransaction(newMessage(from, instructions))).length;
    const more = bytesOf(payer.address, paid) - bytesOf(signer.address, own);
    expect(more).toBeLessThanOrEqual(FEE_TRANSFER_OVERHEAD_BYTES);
  });

  it('refuses a price above the limit, and takes one at the limit (T1/go/paymaster/kora/TestKora_FeeTransfer_RejectsAboveMax)', async () => {
    const error = await failure(startKora({ maxFeeBaseUnits: 1233n }).then(quoteOf));
    expect(error).toBeInstanceOf(FeeExceedsMaxError);
    expect(error).toMatchObject({ message: 'fee exceeds max: 1234 > 1233 base units', name: 'FeeExceedsMaxError' });
    expect((await quoteOf(await startKora({ maxFeeBaseUnits: 1234n }))).fee.baseUnits).toBe(1234n);
  });

  it.each(['payment_address', 'signer_pubkey'] as const)(
    'refuses a quote with another %s (T1/go/paymaster/kora/TestKora_FeeTransfer_RejectsMismatchedEstimate)',
    async (field) => {
      const fixture = await startKora();
      fixture.estimate[field] = await newAddress();
      const error = await failure(quoteOf(fixture));
      expect(error).toBeInstanceOf(EstimateMismatchError);
      const { payment_address: paymentAddress, signer_pubkey: signer } = fixture.estimate;
      const message = `estimate mismatch: signer ${signer}, payment address ${paymentAddress}`;
      expect(error).toMatchObject({ message, name: 'EstimateMismatchError' });
    },
  );

  it('refuses a quote without a price in the token (T4/paymaster-price-missing)', async () => {
    const fixture = await startKora();
    delete fixture.estimate.fee_in_token;
    expect((await failure(quoteOf(fixture))).message).toContain('missing fee_in_token');
  });

  it.each([
    ['is missing', undefined],
    ['belongs to another program', { data: mintData(), owner: SYSTEM }],
    ['is a token account', { data: mintData({ size: 165 }), owner: TOKEN_2022 }],
    ['is an extended token account', { data: mintData({ size: 170, type: 2 }), owner: TOKEN_2022 }],
    ['is extended in the old program', { data: mintData({ size: 170, type: 1 }), owner: TOKEN }],
    ['is not set up', { data: mintData({ initialized: 0 }), owner: TOKEN }],
  ])(
    'refuses a fee token that %s (T1/go/paymaster/kora/TestKora_FeeTransfer_RejectsInvalidFeeToken)',
    async (_, account) => {
      const { fake, kora, mint, signer } = await startKora();
      fake.accounts.delete(mint);
      if (account !== undefined) fake.accounts.set(mint, account);
      const error = await failure(kora.feeTransfer(signer.address));
      expect(error).toBeInstanceOf(InvalidConfigError);
      expect(error.message).toContain(`feeToken ${mint} ${account === undefined ? 'not found' : 'is not a mint'}`);
    },
  );

  it('stops reading the mint when the caller gives up', async () => {
    const { fakeKora, mint, signer } = await startKora();
    const signals: (AbortSignal | undefined)[] = [];
    const rpc = createSolanaRpcFromTransport(({ signal }: Parameters<RpcTransport>[0]) => {
      signals.push(signal);
      return Promise.reject(new Error('stop here'));
    });
    const kora = new Kora(rpc, { endpoint: fakeKora.url, feeToken: mint, maxFeeBaseUnits: 0n });
    const stop = new AbortController();
    await failure(kora.feeTransfer(signer.address));
    await failure(kora.feeTransfer(signer.address, stop.signal));
    stop.abort();
    expect(signals.map((signal) => signal?.aborted)).toEqual([undefined, true]);
  });

  it('takes a mint with extensions', async () => {
    const { fake, kora, mint, signer } = await startKora();
    fake.accounts.set(mint, { data: mintData({ size: 170, type: 1 }), owner: TOKEN_2022 });
    expect((await kora.feeTransfer(signer.address))?.instructions).toHaveLength(1);
  });

  it.each([
    ['fee token account', 'signer'],
    ['payment token account', 'paymentAddress'],
  ] as const)('says that the %s could not be derived', async (name, field) => {
    const fixture = await startKora();
    const { mint, signer } = fixture;
    const found = await findAssociatedTokenAddress({ mint, owner: signer.address, tokenProgram: TOKEN_2022 });
    const lost = new Error('no address');
    vi.mocked(findAssociatedTokenAddress).mockImplementation(({ owner }) =>
      owner === (field === 'signer' ? fixture.signer.address : fixture.paymentAddress)
        ? Promise.reject(lost)
        : Promise.resolve(found),
    );
    try {
      const error = await failure(fixture.kora.feeTransfer(fixture.signer.address));
      expect(error).toMatchObject({ cause: lost, message: `deriving ${name}: no address` });
    } finally {
      vi.mocked(findAssociatedTokenAddress).mockReset();
    }
  });

  it('says when the mint cannot be read', async () => {
    const { fake, kora, mint, signer } = await startKora();
    fake.fault = () => ({ status: 500 });
    const error = await failure(kora.feeTransfer(signer.address));
    expect(error).not.toBeInstanceOf(InvalidConfigError);
    expect(error.message).toContain(`fetching fee token mint ${mint}`);
  });
});

describe('Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod)', () => {
  it.each([
    ['nothing', ''],
    ['a page', '<html>'],
    ['JSON that is nested deeply', '['.repeat(500_000)],
    ['a number of 2,000 digits', '9'.repeat(2_000)],
  ])('says how to turn the method on when the answer is %s', async (_, body) => {
    const { fakeKora, kora, payer } = await startKora();
    fakeKora.status = 405;
    fakeKora.results.set('signTransaction', body);
    const error = await failure(kora.sign(compileTransaction(newMessage(payer.address))));
    expect(error.message).toContain("unexpected status 405: enable sign_transaction in kora's enabled_methods");
    expect(findCause(error, UnexpectedStatusError)).toMatchObject({ status: 405 });
  });

  it.each([
    ['another refusal', 500],
    ['an answer that is no JSON', 200],
  ])('leaves %s as it is', async (_, status) => {
    const { fakeKora, kora, payer } = await startKora();
    fakeKora.status = status;
    fakeKora.results.set('signTransaction', '<html>');
    const error = await failure(kora.sign(compileTransaction(newMessage(payer.address))));
    expect(error.message).not.toContain('enabled_methods');
  });

  it('promises that nobody has the transaction when its request never left (T4/paymaster-says-nobody-has-it)', async () => {
    const { fake, fakeKora, kora, newSender, payer, signer } = await startKora();
    fakeKora.close();
    const transaction = compileTransaction(newMessage(payer.address));
    expect(await failure(kora.sign(transaction))).toBeInstanceOf(NotHandedOverError);

    // The server is gone just before it should sign.
    const paymaster: Paymaster = {
      address: () => Promise.resolve(payer.address),
      fallsBack: true,
      feeTransfer: () => Promise.resolve(undefined),
      sign: (signed, signal) => kora.sign(signed, signal),
    };
    const receipt = await newSender({}, { paymaster }).send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.feePayer).toBe(signer.address);
    expect(fake.sent).toHaveLength(1);
  });

  it('promises nothing when the connection breaks after the request (T4/paymaster-says-nobody-has-it)', async () => {
    const { fakeKora, kora, payer } = await startKora();
    fakeKora.results.set('signTransaction', () => {
      fakeKora.close();
      return {};
    });
    const error = await failure(kora.sign(compileTransaction(newMessage(payer.address))));
    expect(error).not.toBeInstanceOf(NotHandedOverError);
    expect(fakeKora.methods).toEqual(['signTransaction']);
  });

  it('promises nothing after a stop, whatever the reason of the app is (T4/paymaster-says-nobody-has-it)', async () => {
    const { fakeKora, kora, payer } = await startKora();
    fakeKora.silent = true;
    const stop = new AbortController();
    const signed = failure(kora.sign(compileTransaction(newMessage(payer.address)), stop.signal));
    await vi.waitFor(() => {
      expect(fakeKora.methods).toEqual(['signTransaction']);
    });
    stop.abort(Object.assign(new Error('connect'), { code: 'ECONNREFUSED', syscall: 'connect' }));
    expect(await signed).not.toBeInstanceOf(NotHandedOverError);
  });

  it('refuses a transaction that names nobody', async () => {
    const { fakeKora, kora } = await startKora();
    const nobody = { messageBytes: new Uint8Array(37), signatures: {} } as unknown as Transaction;
    expect((await failure(kora.sign(nobody))).message).toBe('the transaction has no fee payer');
    expect(fakeKora.methods).toEqual([]);
  });
});

describe('a payment through Kora', () => {
  it('is paid by the server and paid back in the token', async () => {
    const { fake, kora, mint, newSender, payer, signer } = await startKora();
    const receipt = await newSender({}, { paymaster: kora }).send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt).toMatchObject({ feePayer: payer.address, tokenFee: { baseUnits: 1234n, feeToken: mint } });
    expect(fake.signatures).toEqual([receipt.signature]);
    expect(fake.sent[0]?.message.staticAccounts[0]).toBe(payer.address);
  });

  it.each([true, false])(
    'without the server, fallback %s (T1/go/paymaster/integration/TestSender_Send_FallsBackWhenKoraUnreachable)',
    async (fallback) => {
      const { fake, fakeKora, kora, newSender, signer } = await startKora({ fallback });
      fakeKora.close();
      const sender = newSender({}, { paymaster: kora });
      if (fallback) expect(await sender.rentPayer(signer.address)).toBe(signer.address);
      const sent = sender.send(signer, [transfer(signer.address, signer.address)]);
      if (fallback) {
        expect(await sent).toMatchObject({ feePayer: signer.address, tokenFee: undefined });
        return;
      }
      const error = await failure(sent);
      expect(error).toBeInstanceOf(UnsentError);
      expect(findCause(error, TypeError)).toBeDefined();
      expect(fake.sent).toHaveLength(0);
    },
  );
});
