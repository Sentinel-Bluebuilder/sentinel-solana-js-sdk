// The bytes that the Go SDK makes from the same input.
import {
  AccountRole,
  createKeyPairSignerFromPrivateKeyBytes,
  decompileTransactionMessage,
  getBase16Decoder,
  getBase16Encoder,
  getCompiledTransactionMessageDecoder,
} from '@solana/kit';
import type { Address, Instruction, ReadonlyUint8Array } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { estimatePriorityFee } from '../../src/tx/priority-fee.js';
import priorityFees from '../../vectors/priority-fee.json' with { type: 'json' };
import transactions from '../../vectors/transactions-v1.json' with { type: 'json' };
import { setUp } from '../support/sender.js';

const V1_LIMIT = 4_096;
// Go keeps accounts with equal rights in the given order, Kit sorts them by address.
const OTHER_ORDER = 'priority fee above 2^53';
const hex = (text: string): Uint8Array => new Uint8Array(getBase16Encoder().encode(text));

/** Payer, blockhash, limits, and each instruction with its accounts, their rights and its data. */
function meaningOf(message: ReadonlyUint8Array): unknown {
  return decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode(message));
}

function roleOf(signs: boolean, writable: boolean): AccountRole {
  if (signs) return writable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER;
  return writable ? AccountRole.WRITABLE : AccountRole.READONLY;
}

describe('priority fee (T2/priority-fee-edges)', () => {
  it.each(priorityFees.vectors)('$name', ({ maxFee, result, samples, units }) => {
    const given = samples.map(({ prioritizationFee, slot }) => ({
      prioritizationFee: BigInt(prioritizationFee),
      slot: BigInt(slot),
    }));
    expect(estimatePriorityFee(given, units, BigInt(maxFee))).toBe(BigInt(result));
  });
});

describe('version 1 transactions (T2/transaction-v1-message)', () => {
  it.each(transactions.vectors)('$name', async (vector) => {
    const { fake, newSender } = await setUp();
    const signer = await createKeyPairSignerFromPrivateKeyBytes(hex(vector.seed));
    expect(signer.address).toBe(vector.payer);
    fake.blockhash = vector.blockhash;

    const instructions = vector.instructions.map(({ accounts, data, program }): Instruction => ({
      accounts: accounts.map(({ address, signer: signs, writable }) => ({
        address: address as Address,
        role: roleOf(signs, writable),
      })),
      data: hex(data),
      programAddress: program as Address,
    }));
    const sender = newSender({
      loadedDataLimitBytes: vector.loadedAccountsDataSizeLimit,
      maxTransactionBytes: V1_LIMIT,
      priorityFeeLamports: BigInt(vector.priorityFeeLamports),
      priorityFeeMode: 'fixed',
    });
    const receipt = await sender.send(signer, instructions, { computeUnitLimit: vector.computeUnitLimit });

    const [sent] = fake.sent;
    expect(sent && meaningOf(sent.transaction.messageBytes)).toEqual(meaningOf(hex(vector.message)));
    if (vector.name === OTHER_ORDER) return;
    expect(getBase16Decoder().decode(Buffer.from(sent?.raw ?? '', 'base64'))).toBe(vector.transaction);
    expect(receipt.signature).toBe(vector.signature);
  });
});
