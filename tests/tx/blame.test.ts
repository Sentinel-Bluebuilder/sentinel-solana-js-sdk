// Whose fault a failed simulation is, and what the signer pays when the paymaster does not. A wrong answer here makes
// the user pay for a mistake of their own instruction, or stops a payment that they could have made themselves.
import {
  AccountRole,
  address,
  createSolanaRpcFromTransport,
  generateKeyPairSigner,
  getAddressEncoder,
} from '@solana/kit';
import type { AccountMeta, Instruction, RpcTransport } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { TransactionTooLargeError } from '../../src/tx/errors.js';
import { checkNetwork, WrongNetworkError } from '../../src/tx/network.js';
import {
  blamesPaymaster,
  FeeTransferMismatchError,
  markOversizeFailed,
  markPaymasterFailed,
  NotHandedOverError,
  PaymasterFailedError,
  PaymasterMessageChangedError,
  PaymasterSignatureError,
  resolveFeeTransfer,
  resolvePayer,
  shouldFallBack,
  toSelfPaid,
  UnknownSignerError,
} from '../../src/tx/paymaster.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import { blockhashOf } from '../support/fake-rpc.js';
import { failure, SYSTEM } from '../support/sender.js';

const USER = address(blockhashOf(1));
const RENT_PAYER = address(blockhashOf(2));
const OTHER = address(blockhashOf(3));

const naming = (...accounts: readonly AccountMeta[]): Instruction => ({ accounts, programAddress: SYSTEM });
const signs = (of: AccountMeta['address']): AccountMeta => ({ address: of, role: AccountRole.WRITABLE_SIGNER });
const written = (of: AccountMeta['address']): AccountMeta => ({ address: of, role: AccountRole.WRITABLE });

const paymaster = (change: Partial<Paymaster> = {}): Paymaster => ({
  address: () => Promise.resolve(RENT_PAYER),
  fallsBack: true,
  feeTransfer: () => Promise.resolve(undefined),
  sign: (transaction) => Promise.resolve(transaction),
  ...change,
});

describe('T4/who-is-to-blame', () => {
  const probe = {
    firstFeeTransfer: 4,
    instructions: [
      naming(signs(USER), written(OTHER)),
      naming(written(RENT_PAYER), signs(USER)),
      naming(signs(RENT_PAYER), written(OTHER)),
      { programAddress: SYSTEM },
      naming(signs(USER), written(OTHER)),
    ],
    payer: OTHER,
    rentPayer: RENT_PAYER,
  };
  const failing = (index: unknown): unknown => ({ InstructionError: [index, { Custom: 1 }] });

  it.each<[string, unknown, boolean]>([
    ['the payer does not exist', 'AccountNotFound', true],
    ['the payer has too little for the fee', 'InsufficientFundsForFee', true],
    ['the payer cannot pay a fee', 'InvalidAccountForFee', true],
    ['another failure of the whole transaction', 'BlockhashNotFound', false],
    ['null', null, false],
    ['nothing', undefined, false],
    ['a number', 7, false],
    ['the payer has too little for rent', { InsufficientFundsForRent: { account_index: 0 } }, true],
    ['another account has too little for rent', { InsufficientFundsForRent: { account_index: 1 } }, false],
    ['rent of an account without a number', { InsufficientFundsForRent: {} }, false],
    ['rent of nothing', { InsufficientFundsForRent: null }, false],
    ['an object without an instruction', { DuplicateInstruction: 1 }, false],
    ['an instruction error that is no list', { InstructionError: 'Custom' }, false],
    ['an instruction that is not there', failing(9), false],
    ['an instruction of the user alone', failing(0), false],
    ['an instruction that names the rent payer, who signs another one', failing(1), true],
    ['an instruction that the rent payer signs', failing(2), true],
    ['an instruction without accounts', failing(3), false],
    ['the transfer that pays the paymaster back', failing(4), true],
  ])('%s', (_, txError, isBlamed) => {
    expect(blamesPaymaster(txError, probe)).toBe(isBlamed);
  });

  it('counts a rent payer who signs nothing only when they pay the fee as well', () => {
    const instructions = [naming(written(RENT_PAYER), signs(USER)), { programAddress: SYSTEM }];
    const silent = { firstFeeTransfer: 2, instructions, rentPayer: RENT_PAYER };
    expect(blamesPaymaster(failing(0), { ...silent, payer: OTHER })).toBe(false);
    expect(blamesPaymaster(failing(0), { ...silent, payer: RENT_PAYER })).toBe(true);
    expect(blamesPaymaster(failing(0), { ...silent, payer: RENT_PAYER, rentPayer: undefined })).toBe(false);
  });

  it('marks a transaction that is too large, and no other error', () => {
    const tooLarge = new TransactionTooLargeError(1_300, 1_232);
    const other = new Error('other');
    expect(markOversizeFailed(paymaster(), tooLarge)).toBeInstanceOf(PaymasterFailedError);
    expect(markOversizeFailed(paymaster(), other)).toBe(other);
    expect(markOversizeFailed(undefined, tooLarge)).toBe(tooLarge);
    expect(markPaymasterFailed(undefined, other)).toBe(other);
    expect(markPaymasterFailed(paymaster(), other)).toMatchObject({ cause: other });
  });

  it('lets the signer pay only for a failure of a paymaster that allows it, before the caller gives up', () => {
    const failed = new PaymasterFailedError(new Error('down'));
    expect(shouldFallBack(paymaster(), failed)).toBe(true);
    expect(shouldFallBack(paymaster(), failed, new AbortController().signal)).toBe(true);
    expect(shouldFallBack(paymaster(), new Error('of the program'))).toBe(false);
    // Behind another error it is that of someone else, such as the wallet.
    expect(shouldFallBack(paymaster(), new Error('signing', { cause: failed }))).toBe(false);
    expect(shouldFallBack(paymaster({ fallsBack: false }), failed)).toBe(false);
    expect(shouldFallBack(paymaster(), failed, AbortSignal.abort())).toBe(false);
    expect(shouldFallBack(undefined, failed)).toBe(false);
  });
});

describe('toSelfPaid', () => {
  it('puts the signer in the place of the rent payer, and changes nothing else', async () => {
    const [signer, friend, third] = await Promise.all([
      generateKeyPairSigner(),
      generateKeyPairSigner(),
      generateKeyPairSigner(),
    ]);
    const carried = { ...signs(third.address), signer: third };
    const looked = { address: OTHER, addressIndex: 0, lookupTableAddress: SYSTEM, role: AccountRole.WRITABLE } as const;
    const bare = { programAddress: SYSTEM };
    const accounts = [signs(RENT_PAYER), written(RENT_PAYER), signs(friend.address), carried, looked];
    const instructions = [{ accounts, data: Uint8Array.of(1), programAddress: SYSTEM }, bare];
    expect(toSelfPaid(instructions, [signer, friend], RENT_PAYER)).toEqual([
      { ...instructions[0], accounts: [signs(signer.address), ...accounts.slice(1)] },
      bare,
    ]);
    expect(() => toSelfPaid([naming(signs(OTHER))], [signer], RENT_PAYER)).toThrow(UnknownSignerError);
    expect(() => toSelfPaid([naming(signs(OTHER))], [signer], undefined)).toThrow(UnknownSignerError);
  });
});

describe('T4/fallback-pays-the-rent: the data', () => {
  const bytes = (...of: readonly AccountMeta['address'][]): readonly number[] =>
    of.flatMap((one) => [...getAddressEncoder().encode(one)]);

  it('names the user wherever it named the rent payer, at any place, and stays as it was otherwise', async () => {
    const signer = await generateKeyPairSigner();
    const data = Uint8Array.from([5, ...bytes(RENT_PAYER, OTHER), 6, 7, ...bytes(RENT_PAYER)]);
    const before = [...data];
    const [paid] = toSelfPaid([{ ...naming(signs(RENT_PAYER)), data }], [signer], RENT_PAYER);
    const { address: user } = signer;
    expect([...(paid?.data ?? [])]).toEqual([5, ...bytes(user, OTHER), 6, 7, ...bytes(user)]);
    // The instruction of the app is still its own.
    expect([...data]).toEqual(before);
  });

  it('is left alone where the rent payer signs nothing, and where the app holds the key', async () => {
    const [signer, key] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()]);
    const silent = { ...naming(written(RENT_PAYER), signs(signer.address)), data: Uint8Array.from(bytes(RENT_PAYER)) };
    expect(toSelfPaid([silent], [signer], RENT_PAYER)).toEqual([silent]);
    const held = { ...naming(signs(key.address)), data: Uint8Array.from(bytes(key.address)) };
    expect(toSelfPaid([held], [signer, key], key.address)).toEqual([held]);
  });
});
describe('the errors of a paymaster', () => {
  it.each([
    [
      new FeeTransferMismatchError(2, 1),
      'FeeTransferMismatchError',
      'fee transfer instruction count mismatch: quoted 2 for 1 placeholders',
    ],
    [new NotHandedOverError(new Error('down')), 'NotHandedOverError', 'nobody has the transaction: down'],
    [new PaymasterFailedError(new Error('down')), 'PaymasterFailedError', 'paymaster failed: down'],
    [new PaymasterMessageChangedError(), 'PaymasterMessageChangedError', 'paymaster message changed'],
    [new PaymasterSignatureError(OTHER), 'PaymasterSignatureError', `paymaster signature mismatch: ${OTHER}`],
    [new UnknownSignerError(OTHER), 'UnknownSignerError', `unknown signer ${OTHER}`],
  ])('%s', (error, name, message) => {
    expect(error).toMatchObject({ message, name });
  });

  it('say what the paymaster was asked for', async () => {
    const down = (): Promise<never> => Promise.reject(new Error('down'));
    const failing = paymaster({ address: down, feeTransfer: down });
    expect((await failure(resolvePayer(failing, USER))).message).toBe('paymaster failed: fetching address: down');
    expect((await failure(resolveFeeTransfer(failing, USER))).message).toBe(
      'paymaster failed: fetching fee transfer: down',
    );
    expect(await resolvePayer(undefined, USER)).toBe(USER);
    expect(await resolveFeeTransfer(undefined, USER)).toBeUndefined();
  });
});

describe('the question for the network', () => {
  it('names both networks, and ends when the caller gives up', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const transport = (({ signal }: Parameters<RpcTransport>[0]) => {
      signals.push(signal);
      return Promise.resolve({ id: 1, jsonrpc: '2.0', result: SYSTEM });
    }) as RpcTransport;
    const rpc = createSolanaRpcFromTransport(transport);
    const error = await failure(checkNetwork(rpc, 'devnet'));
    expect(error).toBeInstanceOf(WrongNetworkError);
    expect(error.message).toBe(
      `the rpc server is on another network: expected devnet, the server has genesis hash ${SYSTEM}`,
    );

    const stop = new AbortController();
    await failure(checkNetwork(rpc, 'devnet', stop.signal));
    stop.abort();
    expect(signals.map((signal) => signal?.aborted)).toEqual([undefined, true]);
  });
});
