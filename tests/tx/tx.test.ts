import { AccountRole, address, createSolanaRpcSubscriptions, generateKeyPairSigner } from '@solana/kit';
import type { RpcSubscriptions, SignatureNotificationsApi, TransactionPartialSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { TxError } from '../../src/core/tx-error.js';
import { findCause } from '../../src/core/wrap-error.js';
import { RpcError } from '../../src/door/rpc-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import { DISTRIBUTOR_ERROR__UNAUTHORIZED, DISTRIBUTOR_PROGRAM_ADDRESS } from '../../src/generated/distributor/index.js';
import {
  DVPN_ERROR__OPERATION_PAUSED,
  DVPN_ERROR__UNAUTHORIZED,
  DVPN_PROGRAM_ADDRESS,
} from '../../src/generated/dvpn/index.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  MissingInstructionsError,
  TooManyAccountsError,
  TransactionTooLargeError,
  UnsentError,
} from '../../src/tx/errors.js';
import { WrongNetworkError } from '../../src/tx/network.js';
import { writableAccounts } from '../../src/tx/prepare.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { DEFAULT_TX_CONFIG, validateTxConfig } from '../../src/tx/tx.js';
import type { SenderOptions, SendOptions, TxConfig } from '../../src/tx/tx.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { blockhashOf, programsOf } from '../support/fake-rpc.js';
import type { Fault, FakeRpc } from '../support/fake-rpc.js';
import { FakeWs } from '../support/fake-ws.js';
import { failure, instruction, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';

// eslint-disable-next-line sentinel/no-address -- names the network
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_2022 = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

const custom = (code: number): object => ({ InstructionError: [0, { Custom: code }] });
const dvpnFailed = [
  `Program ${DVPN_PROGRAM_ADDRESS} invoke [1]`,
  'Program log: AnchorError occurred. Error Code: Unauthorized. Error Number: 6000. Error Message: unauthorized.',
  `Program ${DVPN_PROGRAM_ADDRESS} failed: custom program error: 0x1770`,
];

describe('DEFAULT_TX_CONFIG', () => {
  it('is that of the Go SDK', () => {
    expect(DEFAULT_TX_CONFIG).toEqual({
      commitment: 'confirmed',
      computeUnitMarginPercent: 20,
      confirmTimeoutMs: 90_000,
      loadedDataLimitBytes: 8 * 1_024 * 1_024,
      maxPriorityFeeLamports: 100_000n,
      maxTransactionBytes: 1_232,
      priorityFeeLamports: 0n,
      priorityFeeMode: 'auto',
      retries: 3,
      retryDelayMs: 2_000,
    });
  });
});

describe('the first send', () => {
  it('simulates once for each try, and no send asks the server for its own check (T4/one-simulation)', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    await failure(newSender({ retries: 1 }).send(signer, [transfer(signer.address, signer.address)]));
    expect(fake.signatures).toHaveLength(2);
    expect(fake.calls('simulateTransaction')).toBe(2);
    for (const options of fake.sendOptions) expect(options).toMatchObject({ skipPreflight: true });
  });

  it('asks the server for no second check, because the sender has simulated already', async () => {
    const { fake, newSender, signer } = await setUp();
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.sendOptions[0]).toMatchObject({ encoding: 'base64', skipPreflight: true });
  });
});

describe('validateTxConfig (T1/go/tx/tx/TestConfig_Validate)', () => {
  it('accepts the default', () => {
    expect(() => {
      validateTxConfig(DEFAULT_TX_CONFIG);
    }).not.toThrow();
  });

  it.each<[string, object]>([
    ['commitment', { commitment: 'processed' }],
    ['computeUnitMarginPercent', { computeUnitMarginPercent: 101 }],
    ['confirmTimeoutMs', { confirmTimeoutMs: 0 }],
    ['confirmTimeoutMs', { confirmTimeoutMs: Number.NaN }],
    ['confirmTimeoutMs', { confirmTimeoutMs: Number.POSITIVE_INFINITY }],
    ['loadedDataLimitBytes', { loadedDataLimitBytes: 0 }],
    ['maxPriorityFeeLamports', { maxPriorityFeeLamports: -1n }],
    ['maxTransactionBytes', { maxTransactionBytes: 0 }],
    ['priorityFeeLamports', { priorityFeeLamports: -1n }],
    ['priorityFeeMode', { priorityFeeMode: 'invalid' }],
    ['retries', { retries: -1 }],
    ['retries', { retries: Number.POSITIVE_INFINITY }],
    ['retryDelayMs', { retryDelayMs: -1 }],
    ['retryDelayMs', { retryDelayMs: Number.POSITIVE_INFINITY }],
    ['confirmTimeout', { confirmTimeout: 5 }],
    ['toString', { toString: 5 }],
  ])('refuses a wrong %s', (field, change) => {
    const check = (): void => {
      validateTxConfig({ ...DEFAULT_TX_CONFIG, ...change });
    };
    expect(check).toThrow(InvalidConfigError);
    expect(check).toThrow(field);
  });

  it('a sender refuses a name that it does not know', async () => {
    const config = { maxPriorityFee: 1n } as Partial<TxConfig>;
    const { newSender } = await setUp();
    expect(() => newSender(config)).toThrow('invalid configuration: maxPriorityFee is not known');
  });

  it('a sender refuses an option that it does not know, which would drop the whole configuration', async () => {
    const { newSender } = await setUp();
    expect(() => newSender({}, { confg: {} } as Partial<SenderOptions>)).toThrow('confg is not known');
  });

  it.each(['send', 'preview'] as const)(
    '%s refuses an option that it does not know, with nothing sent',
    async (name) => {
      const { fake, newSender, signer } = await setUp();
      const options = { beforeSnd: () => undefined } as SendOptions;
      const error = await failure(newSender()[name](signer, [transfer(signer.address, signer.address)], options));
      expect(error).toBeInstanceOf(UnsentError);
      expect(findCause(error, InvalidConfigError)?.message).toBe('invalid configuration: beforeSnd is not known');
      expect(fake.sendOptions).toEqual([]);
    },
  );
});

describe('the options of a preview', () => {
  it('are its own: one that only a send has is refused', async () => {
    const { newSender, signer } = await setUp();
    const pay = [transfer(signer.address, signer.address)];
    for (const [name, value] of Object.entries({ beforeSend: () => undefined, label: 'x' })) {
      const error = await failure(newSender().preview(signer, pay, { [name]: value }));
      expect(findCause(error, InvalidConfigError)?.message).toBe(`invalid configuration: ${name} is not known`);
    }
  });
});

describe('writableAccounts (T1/go/tx/tx/TestWritable_KeepsPayerFirstAndDedupes)', () => {
  it('keeps the payer first and names each account once', () => {
    const [payer, written, readOnly] = [blockhashOf(1), blockhashOf(2), blockhashOf(3)].map((text) => address(text));
    if (!payer || !written || !readOnly) throw new Error('three addresses');
    const accounts = [
      { address: written, role: AccountRole.WRITABLE },
      { address: readOnly, role: AccountRole.READONLY },
      { address: written, role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
    ];
    expect(writableAccounts([{ accounts, programAddress: SYSTEM }], payer)).toEqual([payer, written]);
  });
});

describe('Sender.send', () => {
  it('sends one version 1 transaction and confirms it by asking (T1/go/tx/tx/TestSend_ConfirmsByPolling, T4/v1-without-data-limit)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.prioritizationFees = [5_000, 6_000, 7_000];
    const receipt = await newSender().send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt).toMatchObject({ computeUnitLimit: 6_000, feePayer: signer.address, slot: 100n });
    expect(fake.sent.map(({ signature }) => signature)).toEqual([receipt.signature]);
    // The median of 6 000 micro-lamports for 6 000 units is 36 lamports.
    expect(fake.sent[0]?.message).toMatchObject({
      configValues: [
        { kind: 'u64', value: 36n },
        { kind: 'u32', value: 6_000 },
        { kind: 'u32', value: 8_388_608 },
      ],
      version: 1,
    });
  });

  it('puts the limits in front as instructions in version 0', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.prioritizationFees = [5_000];
    await newSender().send(signer, [transfer(signer.address, signer.address)], { version: 0 });
    const message = fake.sent[0]?.message;
    if (!message) throw new Error('nothing was sent');
    expect(message.version).toBe(0);
    const programs = programsOf(message);
    expect(programs).toHaveLength(4);
    expect(programs.at(-1)).toBe(SYSTEM);
    expect(new Set(programs.slice(0, 3)).size).toBe(1);
  });

  it('gives the logs of the landed transaction, or else those of the simulation (T1/go/tx/tx/TestSend_UsesLandedLogs)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({ logs: ['simulated'], unitsConsumed: 5_000 });
    fake.logs = ['landed'];
    const sender = newSender();
    expect(await sender.send(signer, [transfer(signer.address, signer.address)])).toMatchObject({
      logs: ['landed'],
      logsSimulated: false,
    });
    fake.transactionMissing = true;
    fake.blockhash = blockhashOf(9);
    expect(await sender.send(signer, [transfer(signer.address, signer.address)])).toMatchObject({
      logs: ['simulated'],
      logsSimulated: true,
    });
  });

  it('refuses an empty transaction (T1/go/tx/tx/TestSend_RejectsEmpty)', async () => {
    const { newSender, signer } = await setUp();
    const error = await failure(newSender().send(signer, []));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.cause).toBeInstanceOf(MissingInstructionsError);
  });

  it('refuses a transaction that is one byte too large (T1/go/tx/tx/TestSend_TransactionByteBoundary)', async () => {
    const { fake, newSender, signer } = await setUp();
    const config = { priorityFeeMode: 'never' } as const;
    const instructions = [transfer(signer.address, signer.address)];
    await newSender(config).send(signer, instructions);
    const bytes = Buffer.from(fake.sent[0]?.raw ?? '', 'base64').length;

    fake.blockhash = blockhashOf(9);
    await newSender({ ...config, maxTransactionBytes: bytes }).send(signer, instructions);
    expect(fake.sent).toHaveLength(2);
    const error = await failure(newSender({ ...config, maxTransactionBytes: bytes - 1 }).send(signer, instructions));
    expect(findCause(error, TransactionTooLargeError)).toBeDefined();
    expect(fake.sent).toHaveLength(2);
  });

  it('refuses many instructions above a limit of the app (T1/go/tx/tx/TestSend_RejectsOversizedTransaction)', async () => {
    const { fake, newSender, signer } = await setUp();
    const many = Array.from({ length: 40 }, () => transfer(signer.address, signer.address));
    const error = await failure(newSender({ maxTransactionBytes: 300 }).send(signer, many));
    expect(findCause(error, TransactionTooLargeError)).toBeDefined();
    expect(fake.sent).toHaveLength(0);
  });

  it('refuses what the chain would refuse, whatever the configuration says (T1/go/tx/tx/TestSend_RejectsOversizedTransaction, T1/v1-65-accounts)', async () => {
    const { fake, newSender, signer } = await setUp();
    const large = newSender({ maxTransactionBytes: 5_000 });
    const tooLong = await failure(large.send(signer, [instruction(SYSTEM, new Uint8Array(4_200))]));
    expect(findCause(tooLong, TransactionTooLargeError)).toBeDefined();

    // With the signer and the program: 64 accounts pass, 65 do not.
    const naming = (count: number): Promise<unknown> => {
      const accounts = Array.from({ length: count }, (_, i) => ({
        address: address(blockhashOf(i + 1)),
        role: AccountRole.READONLY,
      }));
      return large.send(signer, [{ accounts, programAddress: SYSTEM }]);
    };
    await naming(62);
    expect(fake.sent).toHaveLength(1);
    expect(findCause(await failure(naming(63)), TooManyAccountsError)).toBeDefined();
    expect(fake.sent).toHaveLength(1);
  });

  it('names a signer that is missing', async () => {
    const { fake, newSender, signer } = await setUp();
    const other = await generateKeyPairSigner();
    const instructions = [transfer(other.address, signer.address)];
    const error = await failure(newSender().send(signer, instructions));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain(`signer key ${other.address} not found`);
    expect(fake.sent).toHaveLength(0);

    fake.blockhash = blockhashOf(9);
    await newSender().send(signer, instructions, { signers: [other] });
    expect(fake.sent).toHaveLength(1);
  });
});

describe('program errors', () => {
  it('names an error of the simulation and sends nothing (T1/go/tx/tx/TestSend_ReturnsProgramError, T1/go/tx/tx/TestSend_PreparationFailureIsUnsent)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({ err: custom(6000), logs: dvpnFailed });
    const error = await failure(newSender().send(signer, [instruction(DVPN_PROGRAM_ADDRESS)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, ProgramError)).toMatchObject({ code: DVPN_ERROR__UNAUTHORIZED, program: 'dvpn' });
    expect(fake.sent).toHaveLength(0);
  });

  it('sends nothing after any other error of the simulation (T1/go/tx/tx/TestSend_PreparationFailureIsUnsent)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({ err: 'simulation rejected' });
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.message).toContain('simulation rejected');
    expect(fake.sent).toHaveLength(0);
  });

  it('decodes an error of the system program (T1/go/tx/tx/TestSend_DecodesSimulatedSystemError)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({
      err: custom(0),
      logs: [`Program ${SYSTEM} invoke [1]`, `Program ${SYSTEM} failed: custom program error: 0x0`],
    });
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error.message).toBe('simulation failed: system error: AccountAlreadyInUse (0): account already in use');
    expect(fake.sent).toHaveLength(0);
  });

  it('does not take a simulated error of the distributor for ours (T1/go/tx/tx/TestSend_DoesNotAttributeSimulatedOtherProgramErrorToDVPN)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.simulate = () => ({
      err: custom(6000),
      logs: dvpnFailed.map((line) => line.replace(DVPN_PROGRAM_ADDRESS, DISTRIBUTOR_PROGRAM_ADDRESS)),
    });
    const error = await failure(newSender().send(signer, [instruction(DISTRIBUTOR_PROGRAM_ADDRESS)]));
    // As in Go, an error that the logs of the distributor name is a TxError.
    expect(findCause(error, ProgramError)).toBeUndefined();
    expect(findCause(error, TxError)).toMatchObject({
      code: DISTRIBUTOR_ERROR__UNAUTHORIZED,
      program: DISTRIBUTOR_PROGRAM_ADDRESS,
    });
  });

  it('gives the name that the landed logs say (T1/go/tx/tx/TestSend_ReturnsLandedProgramError)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedErr = custom(2006);
    fake.logs = [
      'Program log: AnchorError caused by account: node. Error Code: ConstraintSeeds. Error Number: 2006. ' +
        'Error Message: A seeds constraint was violated.',
    ];
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(findCause(error, TxError)).toMatchObject({ code: 2006, errorName: 'ConstraintSeeds' });
    expect(error.message).not.toContain('failed on chain');
  });

  it.each<[string, Partial<FakeRpc>, number]>([
    [
      'the transaction cannot be read',
      { fault: (method: string): Fault | undefined => (method === 'getTransaction' ? { status: 500 } : undefined) },
      1,
    ],
    ['its error is left out', { transactionMetaErrMissing: true }, 0],
    ['its details are left out', { transactionMetaMissing: true }, 0],
  ])(
    'keeps the error of the status when no program of ours is named and %s (T1/go/tx/tx/TestSend_ReturnsLandedErrorWhenTransactionFetchFails, T1/go/tx/tx/TestSend_ReturnsStatusErrorWhenTransactionMetadataIsIncomplete)',
    async (_, change, lines) => {
      const { fake, logs, newSender, signer } = await setUp();
      Object.assign(fake, { landedErr: custom(2006) }, change);
      const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
      expect(error).toBeInstanceOf(FailedOnChainError);
      expect(findCause(error, TxError)?.raw).toContain('InstructionError');
      expect(findCause(error, TxError)?.raw).toContain('2006');
      expect(logs.filter((line) => line.includes('reading the failed transaction'))).toHaveLength(lines);
    },
  );

  it('keeps an error of the server with its code and its words (T1/go/tx/tx/TestClassify_FormatsRPCErrorAndPreservesCause)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) =>
      method === 'simulateTransaction' ? { code: -32603, message: 'internal error' } : undefined;
    const client = newClient(defaultRpcConfig('localnet', { url: fake.url, wsUrl: fake.url.replace('http', 'ws') }));
    const error = await failure(
      newSender({ retries: 0 }, { client }).send(signer, [transfer(signer.address, signer.address)]),
    );
    expect(error.message).toBe('simulating: internal error');
    expect(findCause(error, RpcError)).toMatchObject({ code: -32603 });
  });

  it('does not take the error of another program for ours (T1/go/tx/tx/TestSend_DoesNotAttributeUnrelatedProgramErrorToDVPN)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedErr = custom(6000);
    fake.logs = [
      `Program ${SYSTEM} invoke [1]`,
      `Program ${TOKEN_2022} invoke [2]`,
      'Program log: AnchorError occurred. Error Code: Unauthorized. Error Number: 6000. Error Message: denied.',
      `Program ${TOKEN_2022} failed: custom program error: 0x1770`,
      `Program ${SYSTEM} failed: custom program error: 0x1770`,
    ];
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
    expect(findCause(error, ProgramError)).toBeUndefined();
    expect(findCause(error, TxError)?.program).toBe('token-2022');
  });

  it('takes the error that ended the transaction, not one that was handled (T1/go/tx/tx/TestSend_ReturnsFinalLandedDVPNError)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedErr = custom(6001);
    fake.logs = [
      `Program ${DVPN_PROGRAM_ADDRESS} invoke [1]`,
      `Program ${TOKEN_2022} invoke [2]`,
      'Program log: AnchorError occurred. Error Code: Unauthorized. Error Number: 6000. Error Message: no.',
      `Program ${TOKEN_2022} failed: custom program error: 0x1770`,
      'Program log: handled child failure',
      'Program log: AnchorError occurred. Error Code: OperationPaused. Error Number: 6001. Error Message: paused.',
      `Program ${DVPN_PROGRAM_ADDRESS} failed: custom program error: 0x1771`,
    ];
    const error = await failure(newSender().send(signer, [instruction(DVPN_PROGRAM_ADDRESS)]));
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(findCause(error, ProgramError)?.code).toBe(DVPN_ERROR__OPERATION_PAUSED);
  });

  it.each([
    ['the transaction is there', {}],
    ['it cannot be read', { fault: (method: string) => (method === 'getTransaction' ? { status: 500 } : undefined) }],
    ['its error is left out', { transactionMetaErrMissing: true }],
    ['its details are left out', { transactionMetaMissing: true }],
    ['the server does not know it', { transactionMissing: true }],
  ])(
    'names a landed error without logs: %s (T1/go/tx/tx/TestSend_ReturnsStatusErrorWhenTransactionMetadataIsIncomplete, T1/go/tx/tx/TestSend_LandedCustomWithoutLogsUsesGeneratedErrors)',
    async (_, change) => {
      for (const [program, code] of [
        [DVPN_PROGRAM_ADDRESS, DVPN_ERROR__UNAUTHORIZED],
        [DISTRIBUTOR_PROGRAM_ADDRESS, DISTRIBUTOR_ERROR__UNAUTHORIZED],
      ] as const) {
        const { fake, newSender, signer } = await setUp();
        Object.assign(fake, { landedErr: custom(6000) }, change);
        const error = await failure(newSender().send(signer, [instruction(program)]));
        expect(error).toBeInstanceOf(FailedOnChainError);
        expect(findCause(error, ProgramError)?.code).toBe(code);
      }
    },
  );

  it.each<[string, (fake: FakeRpc, programId: string) => void]>([
    [
      'landed',
      (fake) => {
        fake.landedErr = custom(6000);
      },
    ],
    [
      'simulated',
      (fake, programId) => {
        const logs = dvpnFailed.map((line) => line.replace(DVPN_PROGRAM_ADDRESS, programId));
        fake.simulate = () => ({ err: custom(6000), logs });
      },
    ],
  ])(
    'knows the program under its own address: %s (T1/go/tx/tx/TestSender_Send_DecodesConfiguredProgramErrors)',
    async (_, fail) => {
      const { fake, newSender, signer } = await setUp();
      const programId = address(blockhashOf(7));
      const network = { mint: SYSTEM, name: 'localnet', programId } as const;
      fail(fake, programId);
      const error = await failure(newSender({}, { network }).send(signer, [instruction(programId)]));
      expect(findCause(error, ProgramError)).toMatchObject({ code: DVPN_ERROR__UNAUTHORIZED, program: 'dvpn' });
    },
  );
});

describe.concurrent(
  'a failure that may still be dropped (T1/go/tx/tx/TestSend_ProcessedFailureWaitsForConfirmed)',
  () => {
    it.for([
      ['processed', 'confirmed', false],
      ['confirmed', 'confirmed', true],
      ['confirmed', 'finalized', false],
      ['finalized', 'finalized', true],
    ] as const)('%s while waiting for %s: final %s', async ([status, commitment, isFinal], { expect: check }) => {
      const { fake, newSender, signer } = await setUp();
      fake.landedErr = custom(6000);
      fake.landedStatus = 'processed';
      fake.fault = (method, call) => {
        // From the second answer on it has come as far as the case says.
        if (method === 'getSignatureStatuses' && call === 2) {
          for (const signature of fake.signatures) fake.statuses.set(signature, status);
        }
        return undefined;
      };
      const sender = newSender({ commitment, confirmTimeoutMs: 3_000 });
      const error = await failure(sender.send(signer, [instruction(DVPN_PROGRAM_ADDRESS)]));
      check(error).toBeInstanceOf(isFinal ? FailedOnChainError : IndeterminateError);
      check(fake.calls('getSignatureStatuses')).toBeGreaterThanOrEqual(2);
    });
  },
);

describe('two equal payments', () => {
  it('get two signatures, also at the same moment (T4/two-equal-payments)', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    const sender = newSender();
    const pay = (): Promise<unknown> => sender.send(signer, [transfer(signer.address, signer.address)]);
    setTimeout(() => {
      fake.blockhash = blockhashOf(5);
    }, 200);
    await Promise.all([pay(), pay()]);
    expect(fake.signatures).toHaveLength(2);
    expect(logs.join('\n')).toContain('an equal transaction was sent');
  });

  it('a retry of the same send may use its own message again (T1/go/tx/tx/TestSend_RebuildsAfterExpiry)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    const error = await failure(newSender({ retries: 1 }).send(signer, [transfer(signer.address, signer.address)]));
    expect(error).toBeInstanceOf(BlockhashExpiredError);
    expect(fake.sent).toHaveLength(2);
    expect(fake.signatures).toHaveLength(1);
  });
});

describe('the priority fee', () => {
  it('is read once a minute for the same accounts (T4/fee-kept-60s)', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const sender = newSender();
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.calls('getRecentPrioritizationFees')).toBe(1);
    await sender.send(signer, [transfer(signer.address, address(blockhashOf(8)))]);
    expect(fake.calls('getRecentPrioritizationFees')).toBe(2);
  });
});

describe('giving up', () => {
  it('before the send means unsent (T4/abort-before-send)', async () => {
    const { fake, newSender, signer } = await setUp();
    const stop = new AbortController();
    const options: SendOptions = {
      beforeSend: () => expect.fail('nothing should be recorded'),
      signal: stop.signal,
    };
    fake.simulate = () => {
      stop.abort();
      return { unitsConsumed: 5_000 };
    };
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)], options));
    expect(error).toBeInstanceOf(UnsentError);
    expect(fake.sent).toHaveLength(0);
  });

  it('while the wallet signs, or while the send is recorded, means unsent', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    let recorded = 0;
    const giveUpIn = async (moment: 'record' | 'sign'): Promise<void> => {
      const stop = new AbortController();
      const wallet: TransactionPartialSigner = {
        address: signer.address,
        signTransactions: async (transactions) => {
          const signatures = await signer.signTransactions(transactions);
          if (moment === 'sign') stop.abort();
          return signatures;
        },
      };
      const beforeSend = (): void => {
        recorded += 1;
        stop.abort();
      };
      const options = { beforeSend, signal: stop.signal };
      const error = await failure(newSender().send(wallet, [transfer(signer.address, signer.address)], options));
      expect(error).toBeInstanceOf(UnsentError);
      expect(fake.calls('sendTransaction')).toBe(0);
    };
    await giveUpIn('sign');
    expect(recorded).toBe(0);
    await giveUpIn('record');
    expect(recorded).toBe(1);
  });

  it('after the send means unclear, with the signature (T4/abort-after-send)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.unconfirmed = true;
    const stop = new AbortController();
    setTimeout(() => {
      stop.abort();
    }, 400);
    const start = performance.now();
    const sent = newSender().send(signer, [transfer(signer.address, signer.address)], { signal: stop.signal });
    const error = await failure(sent);
    expect(error).toBeInstanceOf(IndeterminateError);
    expect(findCause(error, IndeterminateError)?.signature).toBe(fake.signatures[0]);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe('the network check', () => {
  // eslint-disable-next-line sentinel/no-address -- names the network
  const mainnet = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
  const network = { mint: SYSTEM, name: 'devnet', programId: DVPN_PROGRAM_ADDRESS } as const;

  it('asks once before the first signature (T1/go/tx/network/TestSender_ChecksTheNetworkOnceBeforeSigning)', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: DEVNET } : undefined);
    const sender = newSender({}, { network });
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.calls('getGenesisHash')).toBe(1);
    expect(fake.methods[0]).toBe('getGenesisHash');
  });

  it.each<[string, SenderOptions['network']['name'], Fault, number, 'refuses' | 'sends' | 'wrong']>([
    ['the right one', 'devnet', { result: DEVNET }, 1, 'sends'],
    ['another one', 'devnet', { result: mainnet }, 2, 'wrong'],
    ['another one than mainnet', 'mainnet', { result: DEVNET }, 2, 'wrong'],
    ['no answer', 'devnet', { code: -32603, message: 'internal error' }, 2, 'refuses'],
    ['a server without the question', 'devnet', { code: -32601, message: 'no such method' }, 1, 'sends'],
    ['a local network', 'localnet', { result: mainnet }, 0, 'sends'],
  ])(
    'two payments, %s (T1/go/tx/network/TestSender_ChecksTheNetworkOnceBeforeSigning)',
    async (_, name, answer, asked, end) => {
      const { fake, newSender, signer } = await setUp();
      newBlockhashEachTry(fake);
      fake.fault = (method) => (method === 'getGenesisHash' ? answer : undefined);
      const sender = newSender({}, { network: { ...network, name } });
      for (let payment = 0; payment < 2; payment += 1) {
        const sent = sender.send(signer, [transfer(signer.address, signer.address)]);
        if (end === 'sends') {
          await sent;
          continue;
        }
        const error = await failure(sent);
        expect(error).toBeInstanceOf(UnsentError);
        expect(findCause(error, WrongNetworkError) !== undefined).toBe(end === 'wrong');
      }
      expect(fake.calls('getGenesisHash')).toBe(asked);
      expect(fake.sent).toHaveLength(end === 'sends' ? 2 : 0);
    },
  );

  it.each(['', 'main'])(
    'no payment for the network "%s", which nobody knows (T1/go/tx/network/TestSender_ChecksTheNetworkOnceBeforeSigning)',
    async (name) => {
      const { fake, newSender, signer } = await setUp();
      const pay = async (): Promise<unknown> =>
        newSender({}, { network: { ...network, name: name as 'devnet' } }).send(signer, [
          transfer(signer.address, signer.address),
        ]);
      expect(findCause(await failure(pay()), WrongNetworkError)).toBeUndefined();
      expect(fake.methods).toEqual([]);
    },
  );

  it('signs nothing for another network, and asks again next time (T4/wrong-network)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: mainnet } : undefined);
    const sender = newSender({}, { network });
    for (const asked of [1, 2]) {
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
      expect(error).toBeInstanceOf(UnsentError);
      expect(error.cause).toBeInstanceOf(WrongNetworkError);
      expect(fake.methods).toEqual(Array(asked).fill('getGenesisHash'));
    }
  });
});

describe('subscriptions (T4/silent-websocket)', () => {
  const subscriptions = (notices: readonly unknown[]): RpcSubscriptions<SignatureNotificationsApi> => {
    const subscribe = async function* (): AsyncGenerator {
      yield* notices;
      await Promise.resolve();
    };
    const pending = { subscribe: () => Promise.resolve(subscribe()) };
    return { signatureNotifications: () => pending } as unknown as RpcSubscriptions<SignatureNotificationsApi>;
  };

  it('a notice of success ends the wait', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.unconfirmed = true;
    const rpcSubscriptions = subscriptions([{ context: { slot: 7n }, value: { err: null } }]);
    const receipt = await newSender({}, { rpcSubscriptions }).send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.slot).toBe(7n);
  });

  it.each([
    ['a failure', { context: { slot: 7n }, value: { err: custom(6000) } }],
    ['a notice that it was received', { context: { slot: 7n }, value: 'receivedSignature' }],
    ['no outcome', { context: { slot: 7n }, value: null }],
    ['no result', undefined],
    ['null', null],
  ])('%s is left to the polling (T1/go/tx/tx/TestWatchWS_ANotificationWithoutResult)', async (_, notice) => {
    const { fake, newSender, signer } = await setUp();
    const sender = newSender({}, { rpcSubscriptions: subscriptions([notice]) });
    const receipt = await sender.send(signer, [transfer(signer.address, signer.address)]);
    expect(receipt.slot).toBe(BigInt(fake.slot));
  });

  it('a websocket that does not connect is only logged (T1/go/tx/tx/TestSender_Send_ConfirmsByPollingWhenWSUnreachable)', async () => {
    const { logs, newSender, signer } = await setUp();
    const pending = { subscribe: () => Promise.reject(new Error('connecting websocket')) };
    const rpcSubscriptions = { signatureNotifications: () => pending } as never;
    await newSender({}, { rpcSubscriptions }).send(signer, [transfer(signer.address, signer.address)]);
    expect(logs.join('\n')).toContain('connecting websocket');
  });

  it('nobody listens at the address of the websocket: the payment lands (T1/go/tx/tx/TestSender_Send_ConfirmsByPollingWhenWSUnreachable)', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    // The status comes a second later, so the websocket has the time to fail.
    fake.fault = (method, call) => (method === 'getSignatureStatuses' && call === 1 ? { status: 500 } : undefined);
    const rpcSubscriptions = createSolanaRpcSubscriptions('ws://127.0.0.1:1');
    await newSender({}, { rpcSubscriptions }).send(signer, [transfer(signer.address, signer.address)]);
    expect(fake.sent).toHaveLength(1);
    expect(logs.join('\n')).toContain('the subscription ended, asking for the status goes on: ');
  });

  it.each([
    ['null', null],
    ['nothing', undefined],
  ])(
    'a real websocket whose notice holds %s ends neither the wait nor the program (T1/go/tx/tx/TestWatchWS_ANotificationWithoutResult)',
    async (_, notice) => {
      const { fake, newSender, signer } = await setUp();
      fake.fault = (method, call) => (method === 'getSignatureStatuses' && call === 1 ? { status: 500 } : undefined);
      const server = new FakeWs([notice as never]);
      try {
        const rpcSubscriptions = await server.connect();
        const receipt = await newSender({}, { rpcSubscriptions }).send(signer, [
          transfer(signer.address, signer.address),
        ]);
        expect(server.requests[0]).toMatchObject({
          method: 'signatureSubscribe',
          params: [receipt.signature, { commitment: 'confirmed' }],
        });
        expect(fake.calls('getSignatureStatuses')).toBe(2);
      } finally {
        server.close();
      }
    },
  );
});
