import { address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { decodeTxError } from '../../src/core/tx-error.js';

const SYSTEM = address('11111111111111111111111111111111');
// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_2022 = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
// eslint-disable-next-line sentinel/no-address -- placeholder from the program interface
const DVPN = address('SentineLDVPN1111111111111111111111111111111');
const OUTER = address('11111111111111111111111111111113');
const INNER = address('11111111111111111111111111111114');

const instructionError = (index: unknown, inner: unknown): unknown => ({ InstructionError: [index, inner] });

describe('decodeTxError', () => {
  const programs = [SYSTEM, TOKEN_2022, DVPN];

  it.each([
    [
      'system already in use',
      instructionError(0, { Custom: 0 }),
      [],
      'system error: AccountAlreadyInUse (0): account already in use',
    ],
    [
      'token owner mismatch',
      instructionError(1, { Custom: 4 }),
      [],
      'token-2022 error: OwnerMismatch (4): owner does not match',
    ],
    [
      'token fixed supply',
      instructionError(1, { Custom: 5 }),
      [],
      'token-2022 error: FixedSupply (5): the total supply of this token is fixed',
    ],
    [
      'token already in use',
      instructionError(1, { Custom: 6 }),
      [],
      'token-2022 error: AlreadyInUse (6): account or token already in use',
    ],
    [
      'token invalid state',
      instructionError(1, { Custom: 13 }),
      [],
      'token-2022 error: InvalidState (13): invalid account state for operation',
    ],
    [
      'token decimals',
      instructionError(1, { Custom: 18 }),
      [],
      'token-2022 error: MintDecimalsMismatch (18): decimals different from the Mint decimals',
    ],
    [
      'token last legacy code',
      instructionError(1, { Custom: 19 }),
      [],
      'token-2022 error: NonNativeNotSupported (19): instruction does not support non-native tokens',
    ],
    [
      'system nonce code',
      instructionError(0, { Custom: 8 }),
      [],
      'system error: NonceUnexpectedBlockhashValue (8): specified nonce does not match stored nonce',
    ],
    [
      'anchor constraint',
      instructionError(2, { Custom: 2006 }),
      [
        'Program log: AnchorError caused by account: node. Error Code: ConstraintSeeds. Error Number: 2006. ' +
          'Error Message: A seeds constraint was violated.',
      ],
      `${DVPN} error: ConstraintSeeds (2006): A seeds constraint was violated.`,
    ],
    ['runtime', instructionError(0, 'ReadonlyDataModified'), [], 'system error: ReadonlyDataModified (0): '],
    ['account not found', instructionError(0, 'AccountNotFound'), [], 'system error: AccountNotFound (0): '],
    ['unknown transaction', 'AccountNotFound', [], 'AccountNotFound'],
    [
      'unknown custom',
      instructionError(2, { Custom: 6100 }),
      [],
      `${DVPN} error: {"InstructionError":[2,{"Custom":6100}]}`,
    ],
    [
      'integers as Kit gives them',
      instructionError(1n, { Custom: 4n }),
      [],
      'token-2022 error: OwnerMismatch (4): owner does not match',
    ],
  ])('names %s', (_, error, logs, message) => {
    expect(decodeTxError(error, logs, programs).message).toBe(message);
  });

  it('ignores a failure that the caller caught', () => {
    const logs = [
      `Program ${OUTER} invoke [1]`,
      `Program ${TOKEN_2022} invoke [2]`,
      `Program ${TOKEN_2022} failed: custom program error: 0x1`,
      'Program log: handled token failure',
      `Program ${INNER} invoke [2]`,
      'Program log: AnchorError occurred. Error Code: InnerError. Error Number: 1. Error Message: handled.',
      `Program ${INNER} failed: custom program error: 0x1`,
      'Program log: handled inner failure',
      'Program log: AnchorError occurred. Error Code: OuterError. Error Number: 1. Error Message: outer failed.',
      `Program ${OUTER} failed: custom program error: 0x1`,
    ];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      code: 1,
      detail: 'outer failed.',
      errorName: 'OuterError',
      program: OUTER,
    });
  });

  it('blames the caller when it goes on after a caught failure and then fails with the same code', () => {
    const logs = [
      `Program ${OUTER} invoke [1]`,
      `Program ${TOKEN_2022} invoke [2]`,
      `Program ${TOKEN_2022} failed: custom program error: 0x1`,
      'Program log: handled token failure',
      `Program ${OUTER} failed: custom program error: 0x1`,
    ];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      code: 1,
      errorName: undefined,
      program: OUTER,
    });
  });

  it.each([1.5, -1, 2 ** 32, '1'])('keeps the raw error when the custom code is %j', (code) => {
    const error = instructionError(0, { Custom: code });
    expect(decodeTxError(error, [], [SYSTEM])).toMatchObject({ code: undefined, raw: JSON.stringify(error) });
  });

  it('keeps program and code when there are no logs', () => {
    expect(decodeTxError(instructionError(0, { Custom: 6000 }), [], [DVPN])).toMatchObject({
      code: 6000,
      errorName: undefined,
      program: DVPN,
    });
  });

  it('finds the inner program that failed', () => {
    const logs = [
      `Program ${OUTER} invoke [1]`,
      `Program ${INNER} invoke [2]`,
      'Program log: AnchorError occurred. Error Code: EarlierError. Error Number: 6000. Error Message: earlier.',
      `Program ${INNER} success`,
      `Program ${INNER} invoke [2]`,
      'Program log: AnchorError occurred. Error Code: ActualError. Error Number: 6001. Error Message: actual.',
      `Program ${INNER} failed: custom program error: 0x1771`,
      `Program ${OUTER} failed: custom program error: 0x1771`,
    ];
    expect(decodeTxError(instructionError(0, { Custom: 6001 }), logs, [OUTER])).toMatchObject({
      code: 6001,
      detail: 'actual.',
      errorName: 'ActualError',
      program: INNER,
    });
  });

  it('names a known code of an inner program', () => {
    const logs = [
      `Program ${OUTER} invoke [1]`,
      `Program ${TOKEN_2022} invoke [2]`,
      `Program ${TOKEN_2022} failed: custom program error: 0x1`,
      `Program ${OUTER} failed: custom program error: 0x1`,
    ];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER]).message).toBe(
      'token-2022 error: InsufficientFunds (1): insufficient funds',
    );
  });

  it.each([-1, 1.5, '0', 3, 1e30])('keeps the raw error when the instruction index is %j', (index) => {
    const error = instructionError(index, { Custom: 0 });
    expect(decodeTxError(error, [], [SYSTEM])).toMatchObject({
      errorName: undefined,
      program: undefined,
      raw: JSON.stringify(error),
    });
  });
});
