import {
  compileTransaction,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  partiallySignTransaction,
} from '@solana/kit';
import type { Address, KeyPairSigner, Transaction } from '@solana/kit';
import { afterAll, describe, expect, it } from 'vitest';

import { UnexpectedRedirectError, UnexpectedStatusError } from '../../src/api/transport.js';
import { findCause } from '../../src/core/wrap-error.js';
import { Client, isFree, KoraError } from '../../src/paymaster/client.js';
import { FakeKora } from '../support/fake-kora.js';
import { failure } from '../support/sender.js';
import { newMessage } from '../support/transaction.js';

const fakes: FakeKora[] = [];
afterAll(() => {
  for (const fake of fakes) fake.close();
});

const newAddress = async (): Promise<Address> => (await generateKeyPairSigner()).address;

async function setUp(): Promise<{
  readonly client: Client;
  readonly fake: FakeKora;
  readonly payer: KeyPairSigner;
  readonly transaction: Transaction;
}> {
  const [fake, payer] = await Promise.all([FakeKora.start(), generateKeyPairSigner()]);
  fakes.push(fake);
  return { client: new Client(fake.url), fake, payer, transaction: compileTransaction(newMessage(payer.address)) };
}

describe('the time limit of a call', () => {
  it.each([
    [0, 'timeoutMs gt=0'],
    [-1, 'timeoutMs gt=0'],
    [Number.NaN, 'timeoutMs gt=0'],
    [2_147_483_648, 'timeoutMs max=2147483647'],
    [Infinity, 'timeoutMs max=2147483647'],
  ])('%s cannot be kept, and is refused before any call', (timeoutMs, text) => {
    expect(() => new Client('http://127.0.0.1:1', { timeoutMs })).toThrow(`invalid configuration: ${text}`);
  });

  it('the longest that a timer can keep is taken', () => {
    expect(() => new Client('http://127.0.0.1:1', { timeoutMs: 2_147_483_647 })).not.toThrow();
  });
});

describe('Client.estimateTransactionFee (T1/go/paymaster/client/TestClient_EstimateTransactionFee)', () => {
  it('sends the transaction and reads the price', async () => {
    const { client, fake, payer, transaction } = await setUp();
    const [feeToken, paymentAddress] = await Promise.all([newAddress(), newAddress()]);
    const result = { fee_in_lamports: 5000, payment_address: paymentAddress, signer_pubkey: payer.address };
    const terms = { feePayer: payer.address, feeToken };

    fake.results.set('estimateTransactionFee', { ...result, fee_in_token: 2500 });
    const want = { feeBaseUnits: 2500n, feeLamports: 5000n, paymentAddress, signer: payer.address };
    expect(await client.estimateTransactionFee(transaction, terms)).toEqual(want);
    expect(fake.params.get('estimateTransactionFee')).toEqual({
      fee_token: feeToken,
      sig_verify: false,
      signer_key: payer.address,
      transaction: getBase64EncodedWireTransaction(transaction),
    });

    fake.results.set('estimateTransactionFee', result);
    expect((await client.estimateTransactionFee(transaction, terms)).feeBaseUnits).toBeUndefined();

    // A fee that is not named is not a fee of zero.
    for (const fee_in_lamports of [undefined, null]) {
      fake.results.set('estimateTransactionFee', { ...result, fee_in_lamports });
      expect((await client.estimateTransactionFee(transaction, terms)).feeLamports).toBeUndefined();
    }
    fake.results.set('estimateTransactionFee', { ...result, fee_in_lamports: 0 });
    expect((await client.estimateTransactionFee(transaction, terms)).feeLamports).toBe(0n);

    fake.results.set('estimateTransactionFee', { fee_in_lamports: 1 });
    const error = await failure(client.estimateTransactionFee(transaction, terms));
    expect(error.message).toContain('paymaster estimateTransactionFee: parsing payment_address');
  });

  it.each([
    ['18446744073709551615', 18_446_744_073_709_551_615n],
    ['9007199254740993', 9_007_199_254_740_993n],
    ['18446744073709551616', undefined],
    ['-1', undefined],
    ['1.5', undefined],
    ['"7"', undefined],
  ])('reads the amount %s exactly or not at all', async (text, amount) => {
    const { client, fake, payer, transaction } = await setUp();
    const { address } = payer;
    const body = `{"result":{"fee_in_token":${text},"payment_address":"${address}","signer_pubkey":"${address}"}}`;
    fake.results.set('estimateTransactionFee', body);
    const call = client.estimateTransactionFee(transaction, { feePayer: address, feeToken: address });
    if (amount === undefined) expect((await failure(call)).message).toContain('decoding result: fee_in_token is not');
    else expect((await call).feeBaseUnits).toBe(amount);
  });
});

describe('Client.payerSigner', () => {
  it('reads both addresses, and sends the key only when there is one (T1/go/paymaster/client/TestClient_PayerSigner)', async () => {
    const { client, fake } = await setUp();
    const [paymentAddress, signer] = await Promise.all([newAddress(), newAddress()]);
    fake.results.set('getPayerSigner', { payment_address: paymentAddress, signer_address: signer });
    expect(await new Client(fake.url, { apiKey: 'secret' }).payerSigner()).toEqual({ paymentAddress, signer });
    expect(fake.headers.at(-1)?.['x-api-key']).toBe('secret');
    await client.payerSigner();
    await new Client(fake.url, { apiKey: '' }).payerSigner();
    expect(fake.headers.slice(1).map((headers) => headers['x-api-key'])).toEqual([undefined, undefined]);
  });

  it('refuses a redirect (T1/go/paymaster/client/TestClient_PayerSigner_RefusesRedirect)', async () => {
    const { client, fake } = await setUp();
    const target = await setUp();
    fake.status = 307;
    fake.redirect = target.fake.url;
    expect(findCause(await failure(client.payerSigner()), UnexpectedRedirectError)).toBeDefined();
    expect(target.fake.methods).toEqual([]);
  });

  it.each([
    [
      'an error in the answer',
      200,
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"denied"}}',
      'denied (code -32000)',
      KoraError,
    ],
    ['an error with a bad status', 500, '{"error":{"code":7,"message":"broken"}}', 'broken (code 7)', KoraError],
    ['an HTTP status', 502, 'bad gateway', 'unexpected status 502', UnexpectedStatusError],
    ['an HTTP status with JSON', 404, '{}', 'unexpected status 404', UnexpectedStatusError],
    ['too many bytes', 200, `{"result":"${'a'.repeat(1_048_576)}"}`, 'response exceeds 1048576 bytes', Error],
  ])(
    'reports %s (T1/go/paymaster/client/TestClient_PayerSigner_ReportsFailures)',
    async (_, status, body, message, type) => {
      const { client, fake } = await setUp();
      fake.status = status;
      fake.results.set('getPayerSigner', body);
      const error = await failure(client.payerSigner());
      expect(error.message).toBe(`paymaster getPayerSigner: ${message}`);
      expect(findCause(error, type)).toBeDefined();
    },
  );

  it.each([
    ['nested deeply', '['.repeat(500_000)],
    ['with a number of 2,000 digits', `{"result":${'9'.repeat(2_000)}}`],
  ])('reports an answer %s, after its status', async (_, body) => {
    const { client, fake } = await setUp();
    fake.results.set('getPayerSigner', body);
    expect((await failure(client.payerSigner())).message).toContain('paymaster getPayerSigner: decoding response: ');
    fake.status = 502;
    expect((await failure(client.payerSigner())).message).toBe('paymaster getPayerSigner: unexpected status 502');
  });

  it.each(['{}', '{"result":7}', '{"result":[]}'])('reports an answer without a result: %s', async (body) => {
    const { client, fake } = await setUp();
    fake.results.set('getPayerSigner', body);
    const { message } = await failure(client.payerSigner());
    expect(message).toBe('paymaster getPayerSigner: decoding result: not an object');
  });

  it('reads null as a result without members, as Go does', async () => {
    const { client, fake } = await setUp();
    fake.results.set('getPayerSigner', '{"result":null}');
    expect((await failure(client.payerSigner())).message).toContain('getPayerSigner: parsing payment_address: ');
  });

  it('reports an answer that is not JSON', async () => {
    const { client, fake } = await setUp();
    fake.results.set('getPayerSigner', 'hello');
    expect((await failure(client.payerSigner())).message).toContain('paymaster getPayerSigner: decoding response');
  });

  it('ends on time, and when the caller gives up', async () => {
    const { fake } = await setUp();
    fake.silent = true;
    const reason = new Error('enough');
    const stop = AbortSignal.abort(reason);
    expect((await failure(new Client(fake.url).payerSigner(stop))).message).toContain('enough');
    expect(fake.methods).toEqual([]);

    const error = await failure(new Client(fake.url, { timeoutMs: 50 }).payerSigner());
    expect(findCause(error, DOMException)?.name).toBe('TimeoutError');
  });

  it('does not show the key in the address', async () => {
    const { fake } = await setUp();
    fake.close();
    const url = `${fake.url.replace('://', '://user:PASSWORD@')}PATHKEY?key=QUERYKEY`;
    const error = await failure(new Client(url).payerSigner());
    const shown = [error, error.cause, (error.cause as Error).cause].map((one) => String((one as Error).stack)).join();
    expect(shown).toContain('sending request');
    expect(shown).not.toMatch(/PASSWORD|PATHKEY|QUERYKEY/);
  });
});

describe('Client.price (T1/go/paymaster/client/TestClient_Price)', () => {
  it.each([
    ['free', true],
    ['margin', false],
  ])('%s', async (type, free) => {
    const { client, fake } = await setUp();
    fake.results.set('getConfig', { validation_config: { price: { type } } });
    const price = await client.price();
    expect(price).toEqual({ type });
    expect(isFree(price)).toBe(free);
  });

  it.each([{}, { validation_config: {} }, { validation_config: { price: { type: null } } }])(
    'a missing price is an error, never free: %o',
    async (result) => {
      const { client, fake } = await setUp();
      fake.results.set('getConfig', result);
      expect((await failure(client.price())).message).toBe('paymaster getConfig: decoding result: no price type');
    },
  );
});

describe('a request that cannot be written', () => {
  it('names the method and sends nothing', async () => {
    const { client, fake, payer, transaction } = await setUp();
    const { address } = payer;
    const unsigned = { ...transaction, signatures: {} } as Transaction;
    const estimate = client.estimateTransactionFee(unsigned, { feePayer: address, feeToken: address });
    expect((await failure(estimate)).message).toContain('paymaster estimateTransactionFee: encoding transaction: ');
    expect((await failure(client.signTransaction(unsigned, address))).message).toContain(
      'paymaster signTransaction: encoding transaction: ',
    );

    const endless: { self?: unknown } = {};
    endless.self = endless;
    expect((await failure(client.signTransaction(transaction, endless as Address))).message).toContain(
      'paymaster signTransaction: encoding request: ',
    );
    expect(fake.methods).toEqual([]);
  });
});

describe('Client.signTransaction (T1/go/paymaster/client/TestClient_SignTransaction)', () => {
  it('gives back what the server signed', async () => {
    const { client, fake, payer, transaction } = await setUp();
    const signed = await partiallySignTransaction([payer.keyPair], transaction);
    const wire = getBase64EncodedWireTransaction(signed);
    fake.results.set('signTransaction', { signed_transaction: wire });
    const returned = await client.signTransaction(transaction, payer.address);
    expect(getBase64EncodedWireTransaction(returned)).toBe(wire);
    expect(fake.params.get('signTransaction')).toEqual({
      sig_verify: false,
      signer_key: payer.address,
      transaction: getBase64EncodedWireTransaction(transaction),
    });
  });

  it.each([
    [{ lighthouse_assertion_added: true }, "disable kora's lighthouse"],
    [{}, 'paymaster signTransaction: decoding signed_transaction'],
    [{ signed_transaction: '' }, 'paymaster signTransaction: decoding signed_transaction'],
  ])('refuses %o', async (result, message) => {
    const { client, fake, payer, transaction } = await setUp();
    fake.results.set('signTransaction', result);
    expect((await failure(client.signTransaction(transaction, payer.address))).message).toContain(message);
  });
});
