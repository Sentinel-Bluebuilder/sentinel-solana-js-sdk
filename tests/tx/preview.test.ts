import { generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { CompiledTransactionMessage, KeyPairSigner, TransactionPartialSigner } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { MissingInstructionsError, UnsentError } from '../../src/tx/errors.js';
import type { Paymaster } from '../../src/tx/paymaster.js';
import { PreviewUnavailableError } from '../../src/tx/preview.js';
import { ProgramError } from '../../src/tx/program-error.js';
import type { SendOptions } from '../../src/tx/tx.js';
import type { FakeRpc, SimulateResult } from '../support/fake-rpc.js';
import { failure, instruction, setUp, SYSTEM, transfer } from '../support/sender.js';

const COSTS = { fee: 5_000, postBalances: [94_999, 1, 1], preBalances: [100_000, 0, 1], unitsConsumed: 5_000 };

/** Answers with these, and keeps the messages that were asked about. */
function simulateWith(fake: FakeRpc, result: SimulateResult): readonly CompiledTransactionMessage[] {
  const messages: CompiledTransactionMessage[] = [];
  fake.simulate = (message) => {
    messages.push(message);
    return result;
  };
  return messages;
}

function paymasterWith(key: KeyPairSigner, change: Partial<Paymaster> = {}): Paymaster {
  return {
    address: () => Promise.resolve(key.address),
    fallsBack: true,
    feeTransfer: () => Promise.resolve(undefined),
    sign: (transaction) => partiallySignTransaction([key.keyPair], transaction),
    ...change,
  };
}

describe('Sender.preview', () => {
  it('names the payer, the fee and every account whose balance changes', async () => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    simulateWith(fake, COSTS);
    const cost = await newSender({ priorityFeeMode: 'never' }).preview(signer, [transfer(signer.address, to)]);
    expect(cost).toEqual({
      changes: [
        { address: signer.address, lamports: -5_001n },
        { address: to, lamports: 1n },
      ],
      feeLamports: 5_000n,
      feePayer: signer.address,
    });
    expect(fake.calls('simulateTransaction')).toBe(1);
  });

  it.each([
    ['a priority fee', { priorityFeeLamports: 777n, priorityFeeMode: 'fixed' }, {}, 777n, 6_000],
    ['a limit of the caller', { priorityFeeMode: 'never' }, { computeUnitLimit: 9_000 }, undefined, 9_000],
  ] as const)('asks about the transaction as it would be sent, with %s', async (_name, config, options, fee, units) => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    const messages = simulateWith(fake, COSTS);
    await newSender(config).preview(signer, [transfer(signer.address, to)], options);
    expect(messages).toHaveLength(2);
    const values = [
      ...(fee === undefined ? [] : [{ kind: 'u64', value: fee }]),
      { kind: 'u32', value: units },
      { kind: 'u32', value: 8_388_608 },
    ];
    expect(messages[1]).toMatchObject({ configValues: values, version: 1 });
  });

  it('uses the version of the caller', async () => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    // Version 0 names one program more, for its limits.
    const messages = simulateWith(fake, { ...COSTS, postBalances: [1, 1, 1, 1], preBalances: [1, 1, 1, 1] });
    await newSender().preview(signer, [transfer(signer.address, to)], { version: 0 });
    expect(messages[0]?.version).toBe(0);
  });

  it.each<[string, SimulateResult]>([
    ['no fee', { ...COSTS, fee: null }],
    ['a fee that is left out', { postBalances: [1, 1, 1], preBalances: [1, 1, 1] }],
    ['no balances before', { ...COSTS, preBalances: null }],
    ['no balances after', { ...COSTS, postBalances: null }],
    ['too few balances before', { ...COSTS, preBalances: [1, 1] }],
    ['too few balances after', { ...COSTS, postBalances: [1, 1] }],
  ])('is an error and no guess when the server gives %s', async (_name, result) => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    simulateWith(fake, result);
    const error = await failure(newSender().preview(signer, [transfer(signer.address, to)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(error.cause).toBeInstanceOf(PreviewUnavailableError);
  });

  it('fails like the send when the program refuses', async () => {
    const { fake, newSender, signer } = await setUp();
    simulateWith(fake, {
      err: { InstructionError: [0, { Custom: 6000 }] },
      logs: [
        `Program ${DVPN_PROGRAM_ADDRESS} invoke [1]`,
        `Program ${DVPN_PROGRAM_ADDRESS} failed: custom program error: 0x1770`,
      ],
    });
    const refused = [instruction(DVPN_PROGRAM_ADDRESS)];
    const [previewed, sent] = [
      await failure(newSender().preview(signer, refused)),
      await failure(newSender().send(signer, refused)),
    ];
    expect(findCause(previewed, ProgramError)?.code).toBe(6000);
    expect(previewed).toBeInstanceOf(UnsentError);
    expect(previewed.message).toBe(sent.message);
  });

  it('refuses an empty transaction', async () => {
    const { fake, newSender, signer } = await setUp();
    const error = await failure(newSender().preview(signer, []));
    expect(error.cause).toBeInstanceOf(MissingInstructionsError);
    expect(fake.methods).toEqual([]);
  });

  it('gives up with the signal', async () => {
    const { fake, newSender, signer } = await setUp();
    simulateWith(fake, COSTS);
    const reason = new Error('enough');
    const options = { signal: AbortSignal.abort(reason) };
    const error = await failure(newSender().preview(signer, [transfer(signer.address, SYSTEM)], options));
    expect(error.cause).toBe(reason);
    expect(fake.calls('simulateTransaction')).toBe(0);
  });

  it('checks the network first', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: SYSTEM } : undefined);
    const network = { mint: SYSTEM, name: 'devnet', programId: DVPN_PROGRAM_ADDRESS } as const;
    const error = await failure(newSender({}, { network }).preview(signer, [transfer(signer.address, SYSTEM)]));
    expect((error.cause as Error).name).toBe('WrongNetworkError');
    expect(fake.calls('simulateTransaction')).toBe(0);
  });
});

describe('a preview leaves no trace', () => {
  it('signs nothing, sends nothing and records nothing', async () => {
    const { fake, newSender, signer } = await setUp();
    simulateWith(fake, COSTS);
    let signatures = 0;
    const watched: TransactionPartialSigner = {
      address: signer.address,
      signTransactions: (...call) => {
        signatures += 1;
        return signer.signTransactions(...call);
      },
    };
    let records = 0;
    // The type of the options has no `beforeSend`; a caller without types may still give one.
    const options: SendOptions = {
      beforeSend: () => {
        records += 1;
      },
    };
    const { address: to } = await generateKeyPairSigner();
    await newSender().preview(watched, [transfer(signer.address, to)], options);
    expect({ records, sent: fake.sent.length, signatures }).toEqual({ records: 0, sent: 0, signatures: 0 });
    expect(new Set(fake.methods)).toEqual(new Set(['getRecentPrioritizationFees', 'simulateTransaction']));
  });

  it('does not make the send after it wait for another blockhash', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    simulateWith(fake, COSTS);
    const { address: to } = await generateKeyPairSigner();
    const sender = newSender();
    const same = [transfer(signer.address, to)];
    await sender.preview(signer, same);
    await sender.send(signer, same);
    expect(fake.sent).toHaveLength(1);
    expect(fake.calls('getLatestBlockhash')).toBe(1);
    expect(logs.filter((line) => line.includes('equal transaction'))).toEqual([]);
  });
});

describe('a preview with a paymaster', () => {
  it('names the paymaster', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    simulateWith(fake, { ...COSTS, postBalances: [95_000, 0, 1] });
    const sender = newSender({}, { paymaster: paymasterWith(key) });
    const cost = await sender.preview(signer, [transfer(signer.address, signer.address)]);
    expect(cost).toMatchObject({ changes: [{ address: key.address, lamports: -5_000n }], feePayer: key.address });
  });

  it.each([true, false])('names the signer when the paymaster fails, if it falls back: %s', async (fallsBack) => {
    const { fake, newSender, signer } = await setUp();
    const { address: to } = await generateKeyPairSigner();
    simulateWith(fake, COSTS);
    const address = (): Promise<never> => Promise.reject(new Error('paymaster unreachable'));
    const paymaster = paymasterWith(await generateKeyPairSigner(), { address, fallsBack });
    const asked = newSender({}, { paymaster }).preview(signer, [transfer(signer.address, to)]);
    if (fallsBack) expect(await asked).toMatchObject({ feePayer: signer.address });
    else expect((await failure(asked)).message).toContain('paymaster unreachable');
  });
});
