// What the package offers: each part of it has a test, and the parts that others only use from the inside are here.
import { spawnSync } from 'node:child_process';

import type { TransactionSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { unixSeconds } from '../../src/auth/index.js';
import * as sdk from '../../src/index.js';
import { NodeApi, newInsecureClient as newNodeClient } from '../../src/nodeapi/index.js';
import { FEE_TRANSFER_COMPUTE_UNITS, FEE_TRANSFER_OVERHEAD_BYTES } from '../../src/paymaster/kora.js';
import { newInsecureClient as newProviderClient, ProviderApi } from '../../src/providerapi/index.js';
import { addressOf } from '../support/fake-accounts.js';
import { failure, setUp, transfer } from '../support/sender.js';

const network = { mint: addressOf(3), name: 'localnet', programId: addressOf(77) } as const;

describe('T10/every-export-called', { timeout: 60_000 }, () => {
  it('names each export that no test uses', () => {
    const said = spawnSync(process.execPath, ['tools/exports-called.mjs'], { encoding: 'utf8' });
    expect(said.stdout.trim().split('\n')).toEqual([expect.stringMatching(/^\d+ exports .* without a test: 0$/)]);
  });
});

describe('the parts of the SDK alone', () => {
  it('are the same as those of newSentinel', () => {
    const { rpc } = sdk.connect(sdk.defaultRpcConfig('localnet'));
    const all = sdk.newSentinel({ network, rpc });
    const read = new sdk.Client({ network, rpc });
    const parts = { admin: sdk.newAdmin(read), operator: sdk.newOperator(read), user: sdk.newUser(read) };
    for (const name of ['admin', 'operator', 'user'] as const) {
      expect(Object.keys(parts[name]).length).toBeGreaterThan(0);
      expect(Object.keys(parts[name])).toEqual(Object.keys(all[name]));
    }
  });

  it('gives a client of each API its class', () => {
    expect(newNodeClient('https://127.0.0.1', { allowPrivateAddress: true })).toBeInstanceOf(NodeApi);
    expect(newProviderClient('https://127.0.0.1', { allowPrivateAddress: true })).toBeInstanceOf(ProviderApi);
  });
});

describe('the errors that a caller tells apart', () => {
  it('an error of a send has its class, its label and its cause', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = () => ({ code: -32_602, message: 'no' });
    const client = sdk.newClient(
      sdk.defaultRpcConfig('localnet', { url: fake.url, wsUrl: fake.url.replace('http', 'ws') }),
    );
    const pay = (from: TransactionSigner): Promise<unknown> =>
      newSender({}, { client }).send(from, [transfer(from.address, from.address)], { label: 'the bill' });
    const error = await failure(pay(signer));
    expect(error).toBeInstanceOf(sdk.SendError);
    expect(error).toMatchObject({ label: 'the bill' });
    expect(sdk.findCause(error, sdk.RpcError)).toBeDefined();
  });

  it('an error of a check has its reason', () => {
    const error = new sdk.CheckError('channelExists', 'there is one');
    expect(error).toMatchObject({ channels: [], name: 'CheckError', reason: 'channelExists' });
  });

  // An app that has the package twice, or that is made small, can only go by the name.
  it.each([
    ['BatchNotSortedError', new sdk.BatchNotSortedError(1)],
    ['BatchTooLargeError', new sdk.BatchTooLargeError(2, 1)],
    ['InvalidCountryError', new sdk.InvalidCountryError('x')],
    ['InvalidIdError', new sdk.InvalidIdError('x')],
    ['InvalidVoucherSignatureError', new sdk.voucher.InvalidVoucherSignatureError()],
    ['MintMismatchError', new sdk.MintMismatchError(addressOf(1), addressOf(2))],
    ['PreviewUnavailableError', new sdk.PreviewUnavailableError('x')],
  ])('%s has its name (T4/error-keeps-its-name)', (name, error) => {
    expect(error.name).toBe(name);
  });

  it('a promise that nobody has the transaction keeps its cause', () => {
    const cause = new Error('down');
    expect(new sdk.NotHandedOverError(cause).cause).toBe(cause);
  });

  it('an empty answer says so', () => {
    expect(new sdk.EmptyAnswerError()).toMatchObject({ name: 'EmptyAnswerError' });
  });
});

describe('the numbers that others count on', () => {
  it('a voucher message has its length', () => {
    const { channelMessage, leaseMessage, MESSAGE_BYTES } = sdk.voucher;
    expect(MESSAGE_BYTES).toBe(80);
    for (const build of [channelMessage, leaseMessage]) expect(build(addressOf(1), 1n, 1n)).toHaveLength(MESSAGE_BYTES);
  });

  it('a time is cut to whole seconds, also before 1970', () => {
    expect(unixSeconds(new Date(1_999))).toBe(1n);
    expect(unixSeconds(new Date(-1))).toBe(-1n);
  });

  it('the transfer of a fee has room in a transaction', () => {
    expect([FEE_TRANSFER_COMPUTE_UNITS, FEE_TRANSFER_OVERHEAD_BYTES]).toEqual([10_000, 256]);
  });
});
