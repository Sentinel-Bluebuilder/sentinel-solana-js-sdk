// The names and the words of the errors of a send: an app decides by them whether it may pay again.
import { address, signature } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { TxError } from '../../src/core/tx-error.js';
import {
  DISTRIBUTOR_ERROR__MINT_DECIMALS_MISMATCH,
  getDistributorErrorMessage,
} from '../../src/generated/distributor/index.js';
import { DVPN_ERROR__UNAUTHORIZED, getDvpnErrorMessage } from '../../src/generated/dvpn/index.js';
import * as errors from '../../src/tx/errors.js';
import { ProgramError, programError } from '../../src/tx/program-error.js';
import { blockhashOf } from '../support/fake-rpc.js';

const SIGNATURE = signature('1'.repeat(64));
const cause = new Error('no answer');
const label = 'pay';
const landed = { label, priorIndeterminate: true, signature: SIGNATURE };
const inFlight = { lastValidBlockHeight: 250n, signature: SIGNATURE };

describe('T1/send-error-texts', () => {
  it.each<[errors.SendError, string, string, object]>([
    [new errors.UnsentError(cause, label), 'UnsentError', 'pay: no answer', { cause, label }],
    [new errors.UnsentError(cause), 'UnsentError', 'no answer', { cause, label: undefined }],
    [new errors.BlockhashExpiredError({ label }), 'BlockhashExpiredError', 'pay: blockhash expired', { label }],
    [
      new errors.RetryFailedError(cause, label),
      'RetryFailedError',
      'pay: an earlier try expired, and the next one was not sent: no answer',
      { cause, label },
    ],
    [
      new errors.FailedOnChainError(cause, landed),
      'FailedOnChainError',
      'pay: landed and failed, its fee was paid; an earlier try had expired: no answer',
      { cause, ...landed },
    ],
    [
      new errors.IndeterminateError(inFlight, label),
      'IndeterminateError',
      `pay: transaction ${SIGNATURE} outcome is indeterminate`,
      { label, signature: SIGNATURE },
    ],
    [
      new errors.IndeterminateError(undefined, undefined, cause),
      'IndeterminateError',
      'transaction at the paymaster outcome is indeterminate: no answer',
      { cause, signature: undefined },
    ],
  ])('%s', (error, name, message, fields) => {
    expect(error).toBeInstanceOf(errors.SendError);
    expect(error).toMatchObject({ message, name, ...fields });
    // A cause that is there and undefined would show in every log.
    expect('cause' in error).toBe('cause' in fields);
  });

  it('an unclear outcome has the record for settle, and a log does not show it', () => {
    const error = new errors.IndeterminateError(inFlight, label);
    expect(error.inFlight).toBe(inFlight);
    // A bigint in it would make JSON.stringify throw, in the log of an app.
    expect(Object.keys(error)).not.toContain('inFlight');
    expect(() => JSON.stringify(error)).not.toThrow();
    expect(new errors.IndeterminateError(undefined).inFlight).toBeUndefined();
  });

  it.each<[Error, string, string, object]>([
    [new errors.EmptyAnswerError(), 'EmptyAnswerError', 'the rpc server gave an empty answer', {}],
    [new errors.MissingInstructionsError(), 'MissingInstructionsError', 'missing instructions', {}],
    [new errors.TooManyAccountsError(65, 64), 'TooManyAccountsError', 'too many accounts: 65 exceed 64', {}],
    [
      new errors.TransactionTooLargeError(1_300, 1_232),
      'TransactionTooLargeError',
      'transaction too large: 1300 bytes exceed 1232',
      {},
    ],
    [new errors.TransientRpcError(cause), 'TransientRpcError', 'transient rpc error: no answer', { cause }],
  ])('%s', (error, name, message, fields) => {
    expect(error).toMatchObject({ message, name, ...fields });
  });
});

describe('programError', () => {
  const ids = { distributor: address(blockhashOf(1)), dvpn: address(blockhashOf(2)) };
  const UNKNOWN_CODE = 1;
  const errorOf = (program: string, code?: number, errorName?: string): TxError =>
    new TxError('raw', { program, ...(code !== undefined && { code }), ...(errorName !== undefined && { errorName }) });

  it('names an error of each of our programs', () => {
    const ofDvpn = errorOf(ids.dvpn, DVPN_ERROR__UNAUTHORIZED);
    const dvpn = programError(ofDvpn, ids);
    expect(dvpn).toBeInstanceOf(ProgramError);
    expect(dvpn).toMatchObject({
      cause: ofDvpn,
      code: DVPN_ERROR__UNAUTHORIZED,
      message: `program error: ${getDvpnErrorMessage(DVPN_ERROR__UNAUTHORIZED)}`,
      name: 'ProgramError',
      program: 'dvpn',
    });
    const code = DISTRIBUTOR_ERROR__MINT_DECIMALS_MISMATCH;
    expect(programError(errorOf(ids.distributor, code), ids)).toMatchObject({
      code,
      message: `program error: ${getDistributorErrorMessage(code)}`,
      program: 'distributor',
    });
  });

  it.each([
    ['without a code', errorOf(ids.dvpn)],
    ['with a code that the program does not have', errorOf(ids.dvpn, UNKNOWN_CODE)],
    ['with a code that the distributor does not have', errorOf(ids.distributor, UNKNOWN_CODE)],
    ['of another program', errorOf(blockhashOf(3), DVPN_ERROR__UNAUTHORIZED)],
    [
      'that the logs of the distributor name',
      errorOf(ids.distributor, DISTRIBUTOR_ERROR__MINT_DECIMALS_MISMATCH, 'MintDecimalsMismatch'),
    ],
  ])('leaves an error %s as it is', (_, decoded) => {
    expect(programError(decoded, ids)).toBe(decoded);
  });
});
