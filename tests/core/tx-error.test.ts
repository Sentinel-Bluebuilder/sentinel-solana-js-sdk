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

describe('decodeTxError (T1/go/core/tx_error/TestDecodeTxError, T1/go/core/tx_error/TestDecodeTxError_RPCError)', () => {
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

  it('ignores a failure that the caller caught (T1/go/core/tx_error/TestDecodeTxError_CaughtCPI)', () => {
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

  it('keeps program and code when there are no logs (T1/go/core/tx_error/TestDecodeTxError_CustomWithoutLogsPreservesProgramAndCode)', () => {
    for (const program of [DVPN, OUTER]) {
      expect(decodeTxError(instructionError(0, { Custom: 6000 }), [], [program])).toMatchObject({
        code: 6000,
        errorName: undefined,
        program,
      });
    }
  });

  it('finds the inner program that failed (T1/go/core/tx_error/TestDecodeTxError_FailingCPI)', () => {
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

  it('names a known code of an inner program (T1/go/core/tx_error/TestDecodeTxError_FailingCPIStaticCode)', () => {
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

  it.each([-1, 1.5, '0', 3, 1e30])(
    'keeps the raw error when the instruction index is %j (T1/go/core/tx_error/TestDecodeTxError_MalformedInstructionIndex)',
    (index) => {
      const error = instructionError(index, { Custom: 0 });
      expect(decodeTxError(error, [], [SYSTEM])).toMatchObject({
        errorName: undefined,
        program: undefined,
        raw: JSON.stringify(error),
      });
    },
  );

  it.each([
    null,
    {},
    { InstructionError: null },
    { InstructionError: [0] },
    { InstructionError: [0, { Custom: 1 }, 2] },
    instructionError(0, null),
    instructionError(0, ''),
    instructionError(0, 7),
    instructionError(0, { Other: 1 }),
  ])('keeps the raw error when it has another form: %j', (error) => {
    const decoded = decodeTxError(error, [], [SYSTEM]);
    expect(decoded).toMatchObject({ code: undefined, errorName: undefined, name: 'TxError', program: undefined });
    expect(decoded.message).toBe(JSON.stringify(error));
  });

  it('takes the largest code', () => {
    expect(decodeTxError(instructionError(0, { Custom: 2 ** 32 - 1 }), [], [DVPN]).code).toBe(4_294_967_295);
  });
});

describe('the names of known errors', () => {
  it.each([
    [
      'system',
      SYSTEM,
      [
        'AccountAlreadyInUse: account already in use',
        'ResultWithNegativeLamports: account does not have enough SOL to perform the operation',
        'InvalidProgramId: cannot assign account to this program id',
        'InvalidAccountDataLength: cannot allocate account data of this length',
        'MaxSeedLengthExceeded: length of requested seed is too long',
        'AddressWithSeedMismatch: provided address does not match addressed derived from seed',
        'NonceNoRecentBlockhashes: advancing stored nonce requires a populated RecentBlockhashes sysvar',
        'NonceBlockhashNotExpired: stored nonce is still in recent_blockhashes',
        'NonceUnexpectedBlockhashValue: specified nonce does not match stored nonce',
      ],
    ],
    [
      'token-2022',
      TOKEN_2022,
      [
        'NotRentExempt: lamport balance below rent-exempt threshold',
        'InsufficientFunds: insufficient funds',
        'InvalidMint: invalid mint',
        'MintMismatch: account not associated with this mint',
        'OwnerMismatch: owner does not match',
        'FixedSupply: the total supply of this token is fixed',
        'AlreadyInUse: account or token already in use',
        'InvalidNumberOfProvidedSigners: invalid number of provided signers',
        'InvalidNumberOfRequiredSigners: invalid number of required signers',
        'UninitializedState: state is uninitialized',
        'NativeNotSupported: instruction does not support native tokens',
        'NonNativeHasBalance: non-native account can only be closed if its balance is zero',
        'InvalidInstruction: invalid instruction',
        'InvalidState: invalid account state for operation',
        'Overflow: operation overflowed',
        'AuthorityTypeNotSupported: account does not support specified authority type',
        'MintCannotFreeze: this token mint cannot freeze accounts',
        'AccountFrozen: account is frozen',
        'MintDecimalsMismatch: decimals different from the Mint decimals',
        'NonNativeNotSupported: instruction does not support non-native tokens',
      ],
    ],
  ])('%s', (program, address_, known) => {
    const messages = known.map(
      (_, code) => decodeTxError(instructionError(0, { Custom: code }), [], [address_]).message,
    );
    expect(messages).toEqual(
      known.map((text, code) => `${program} error: ${text.replace(': ', ` (${code.toString()}): `)}`),
    );
    const next = decodeTxError(instructionError(0, { Custom: known.length }), [], [address_]);
    expect(next).toMatchObject({ code: known.length, errorName: undefined });
  });
});

/** Who is blamed for the code 1, where the instruction is one of OUTER. */
describe('whom the logs blame', () => {
  const invoked = (program: string, depth: number): string => `Program ${program} invoke [${depth.toString()}]`;
  const failed = (program: string, code = 1): string =>
    `Program ${program} failed: custom program error: 0x${code.toString(16)}`;
  const stopped = (program: string): string => `Program ${program} failed: Program failed to complete`;
  const succeeded = (program: string): string => `Program ${program} success`;
  const NAMED = 'Program log: AnchorError occurred. Error Code: Named. Error Number: 1. Error Message: with a name.';

  it.each<[what: string, logs: readonly string[], program: string, errorName: string | undefined]>([
    ['the start is cut off', [failed(OUTER)], OUTER, undefined],
    ['the start is cut off after the name', [NAMED, failed(OUTER)], OUTER, 'Named'],
    ['the start is cut off, and it ended without a code', [NAMED, stopped(OUTER)], OUTER, 'Named'],
    ['the start is cut off, and another code ended it', [NAMED, failed(OUTER, 2)], OUTER, undefined],
    ['the start is cut off inside a call', [NAMED, failed(TOKEN_2022), failed(OUTER)], OUTER, 'Named'],
    ['only the inner failure is there', [NAMED, failed(TOKEN_2022)], OUTER, 'Named'],
    [
      'the start is cut off before a call',
      [NAMED, invoked(TOKEN_2022, 2), failed(TOKEN_2022), failed(OUTER)],
      OUTER,
      'Named',
    ],
    ['the end is cut off', [NAMED, invoked(OUTER, 1)], OUTER, undefined],
    ['another instruction failed', [invoked(INNER, 1), failed(INNER)], OUTER, undefined],
    ['another code ended it', [invoked(OUTER, 1), NAMED, failed(OUTER, 2)], OUTER, undefined],
    ['it ended without a code', [invoked(OUTER, 1), NAMED, stopped(OUTER)], OUTER, 'Named'],
    [
      'the inner code was another one',
      [invoked(OUTER, 1), invoked(TOKEN_2022, 2), failed(TOKEN_2022, 2), failed(OUTER)],
      OUTER,
      undefined,
    ],
    [
      'neither says a code',
      [invoked(OUTER, 1), invoked(TOKEN_2022, 2), stopped(TOKEN_2022), stopped(OUTER)],
      OUTER,
      undefined,
    ],
    [
      'the next call hides a caught failure',
      [
        invoked(OUTER, 1),
        invoked(TOKEN_2022, 2),
        failed(TOKEN_2022),
        invoked(INNER, 2),
        succeeded(INNER),
        failed(OUTER),
      ],
      OUTER,
      undefined,
    ],
    [
      'the failure of a program that did not run',
      [invoked(OUTER, 1), invoked(TOKEN_2022, 2), failed(INNER), succeeded(TOKEN_2022), failed(OUTER)],
      OUTER,
      undefined,
    ],
    [
      'lines that only look like a failure or a call',
      [
        succeeded(INNER),
        invoked(OUTER, 1),
        'Program',
        `Program ${INNER}`,
        `Program ${INNER} invoke`,
        `Program ${INNER} invoke [2] again`,
        `Program ${INNER} waits [2]`,
        failed(INNER),
        invoked(TOKEN_2022, 2),
        `Programs ${TOKEN_2022} failed: custom program error: 0x1`,
        succeeded(TOKEN_2022),
        failed(OUTER),
      ],
      OUTER,
      undefined,
    ],
    [
      'the inner program, between lines about others',
      [
        `  Program ${OUTER}  invoke  [1]`,
        invoked(TOKEN_2022, 2),
        `Program ${TOKEN_2022} consumed 10 of 20 compute units`,
        succeeded(INNER),
        failed(TOKEN_2022),
        failed(OUTER),
      ],
      'token-2022',
      'InsufficientFunds',
    ],
  ])('%s', (_, logs, program, errorName) => {
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      code: 1,
      errorName,
      program,
    });
  });

  // Each line stands before the name that OUTER gives its error. A line that is taken for a call would get the name.
  it.each([
    ['a call without a depth', `Program ${INNER} invoke`],
    ['a call with words after its depth', `Program ${INNER} invoke [2] again`],
    ['another word before a depth', `Program ${INNER} waits [2]`],
    ['output that looks like a call', 'Program log: invoke [2] of the plan'],
    ['a failure with a reason of one word', `Program ${INNER} failed: aborted`],
  ])('%s is no call', (_, line) => {
    const logs = [invoked(OUTER, 1), line, NAMED, failed(OUTER)];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      errorName: 'Named',
      program: OUTER,
    });
  });

  it('a call inside a call ends with its success', () => {
    const logs = [
      invoked(OUTER, 1),
      invoked(INNER, 2),
      invoked(TOKEN_2022, 3),
      succeeded(TOKEN_2022),
      NAMED,
      failed(INNER),
      failed(OUTER),
    ];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      errorName: 'Named',
      program: INNER,
    });
  });

  it('the caller that names its own error after a caught one with the same code is blamed', () => {
    const logs = [invoked(OUTER, 1), invoked(TOKEN_2022, 2), failed(TOKEN_2022), NAMED, failed(OUTER)];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER])).toMatchObject({
      errorName: 'Named',
      program: OUTER,
    });
  });

  it.each([
    [
      'a number that no code can have',
      'Program log: AnchorError occurred. Error Code: Big. Error Number: 4294967296. Error Message: x',
    ],
    [
      'a quote in another output',
      'Program log: x Program log: AnchorError occurred. Error Code: Q. Error Number: 1. Error Message: x',
    ],
    ['a text of two lines', 'Program log: AnchorError occurred. Error Code: Two. Error Number: 1. Error Message: x\ny'],
  ])('%s does not take the place of the name before', (_, line) => {
    const logs = [invoked(OUTER, 1), NAMED, line, failed(OUTER)];
    expect(decodeTxError(instructionError(0, { Custom: 1 }), logs, [OUTER]).errorName).toBe('Named');
  });

  it('nobody is blamed for an instruction that the transaction does not have', () => {
    const error = decodeTxError(instructionError(3, 'InvalidArgument'), [], [OUTER]);
    expect(error).toMatchObject({ errorName: undefined, program: undefined });
  });
});
