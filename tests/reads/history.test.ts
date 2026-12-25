// Real transactions of the program on devnet, made by whoever used it: each instruction is read by the SDK and written
// again, and has to come out the same. The first part needs no network; the second one runs only when SENTINEL_READS is set.
import {
  AccountRole,
  createNoopSigner,
  getBase58Encoder,
  isSignerRole,
  isWritableRole,
  type AccountMeta,
  type Address,
  type Signature,
} from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { defaultRpcConfig, newClient } from '../../src/index.js';
import { addressOf } from '../support/fake-accounts.js';

// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
const PAGE = 1_000;
const PAGES = 5;
/** Below what the public server takes of one method. */
const PAUSE_MS = 260;
/** The public server lets a thousand of these through in more than 20 minutes on some days. */
const HISTORY_MS = 2_700_000;
const WANTED = 1_000;

interface Raw {
  readonly accounts: readonly AccountMeta[];
  readonly data: Uint8Array;
}
interface Parsed {
  readonly accounts: Readonly<Record<string, AccountMeta | undefined>>;
  readonly data: Readonly<Record<string, unknown>>;
  readonly instructionType: dvpn.DvpnInstruction;
}
type Build = (
  input: object,
  config: object,
) => { readonly accounts: readonly AccountMeta[]; readonly data: Uint8Array };

/** Reads an instruction and writes it again. Returns its name, and what is not the same. */
function again({ accounts, data }: Raw): { readonly kind: string; readonly wrong: readonly string[] } {
  const parsed = dvpn.parseDvpnInstruction({ accounts, data, programAddress: PROGRAM }) as unknown as Parsed;
  const kind = dvpn.DvpnInstruction[parsed.instructionType];
  const build = (dvpn as unknown as Record<string, Build>)[`get${kind}Instruction`];
  if (build === undefined) return { kind, wrong: ['it has no builder'] };
  const input = Object.entries(parsed.accounts).map(([name, meta]): [string, unknown] => {
    // The program itself stands for an account that is left out. The generated reader knows only the address that it was made
    // with, and nobody can write to a program, so the transaction shows the account as read-only.
    if (meta === undefined || meta.address === PROGRAM) return [name, undefined];
    return [name, isSignerRole(meta.role) ? createNoopSigner(meta.address) : meta.address];
  });
  const written = build({ ...parsed.data, ...Object.fromEntries<unknown>(input) }, { programAddress: PROGRAM });

  const wrong: string[] = [];
  if (Buffer.compare(Buffer.from(written.data), Buffer.from(data)) !== 0) wrong.push('its data');
  for (const [index, own] of written.accounts.entries()) {
    const real = accounts[index];
    if (real?.address !== own.address) wrong.push(`account ${String(index)}`);
    // The transaction can give an account more rights than one instruction asks for, never fewer.
    else if (isWritableRole(own.role) && !isWritableRole(real.role))
      wrong.push(`account ${String(index)} is not writable`);
    else if (isSignerRole(own.role) && !isSignerRole(real.role)) wrong.push(`account ${String(index)} does not sign`);
  }
  return { kind, wrong };
}

/** The part of a transaction, as the server writes it, that is needed here. */
interface Message {
  readonly accountKeys: readonly Address[];
  readonly header: {
    readonly numReadonlySignedAccounts: number;
    readonly numReadonlyUnsignedAccounts: number;
    readonly numRequiredSignatures: number;
  };
  readonly instructions: readonly {
    readonly accounts: readonly number[];
    readonly data: string;
    readonly programIdIndex: number;
  }[];
}
interface Loaded {
  readonly readonly: readonly Address[];
  readonly writable: readonly Address[];
}

function instructionsOf({ accountKeys, header, instructions }: Message, loaded?: Loaded): readonly Raw[] {
  const { numReadonlySignedAccounts, numReadonlyUnsignedAccounts, numRequiredSignatures } = header;
  const metas: AccountMeta[] = accountKeys.map((address, index) => {
    if (index < numRequiredSignatures) {
      const isWritable = index < numRequiredSignatures - numReadonlySignedAccounts;
      return { address, role: isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER };
    }
    const isWritable = index < accountKeys.length - numReadonlyUnsignedAccounts;
    return { address, role: isWritable ? AccountRole.WRITABLE : AccountRole.READONLY };
  });
  metas.push(...(loaded?.writable ?? []).map((address) => ({ address, role: AccountRole.WRITABLE })));
  metas.push(...(loaded?.readonly ?? []).map((address) => ({ address, role: AccountRole.READONLY })));
  return instructions
    .filter(({ programIdIndex }) => metas[programIdIndex]?.address === PROGRAM)
    .map(({ accounts, data }) => ({
      accounts: accounts.flatMap((index) => metas[index] ?? []),
      data: Uint8Array.from(getBase58Encoder().encode(data)),
    }));
}

describe('T1/history-reader', () => {
  const [node, signer] = [addressOf(7), createNoopSigner(addressOf(7))];
  const made = dvpn.getDelistNodeInstruction({ node, signer }, { programAddress: PROGRAM });
  const raw: Raw = { accounts: made.accounts, data: Uint8Array.from(made.data) };

  it('finds nothing wrong with an instruction of the SDK', () => {
    expect(again(raw)).toEqual({ kind: 'DelistNode', wrong: [] });
  });

  it('takes an account that is left out for one, and still sees a wrong one beside it', () => {
    const [channel, user, rentRecipient] = [2, 3, 4].map((last) => addressOf(last)) as [Address, Address, Address];
    const own = createNoopSigner(addressOf(5));
    const input = { channel, config: addressOf(6), rentRecipient, signer: own, user };
    const { accounts, data } = dvpn.getCloseChannelInstruction(input, { programAddress: PROGRAM });
    const closing = { accounts, data: Uint8Array.from(data) };
    expect(accounts.filter(({ address }) => address === PROGRAM)).toHaveLength(2);
    expect(again(closing)).toEqual({ kind: 'CloseChannel', wrong: [] });
    const weak = accounts.map((meta) => (meta.address === user ? { ...meta, role: AccountRole.READONLY } : meta));
    expect(again({ ...closing, accounts: weak }).wrong).toEqual(['account 3 is not writable']);
  });

  it('notices data behind the end, an account without its rights, and a missing one', () => {
    expect(again({ ...raw, data: Uint8Array.from([...raw.data, 0]) }).wrong).toEqual(['its data']);
    // The same account in both places here: the first one signs, the second one is written to.
    const weak = raw.accounts.map((meta, index) => (index === 1 ? { ...meta, role: AccountRole.READONLY } : meta));
    expect(again({ ...raw, accounts: weak }).wrong).toEqual(['account 1 is not writable']);
    const unsigned = raw.accounts.map(({ address }) => ({ address, role: AccountRole.WRITABLE }));
    expect(() => again({ ...raw, accounts: unsigned })).toThrow('TransactionSigner');
    expect(() => again({ ...raw, accounts: raw.accounts.slice(1) })).toThrow();
  });
});

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T5/real-history', { timeout: HISTORY_MS }, () => {
  it('reads a thousand real transactions, and writes each instruction the same', async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    const all: Signature[] = [];
    for (let page = 0; page < PAGES; page += 1) {
      const before = all.at(-1);
      const options = { limit: PAGE, ...(before === undefined ? {} : { before }) };
      const found = await rpc.getSignaturesForAddress(PROGRAM, options).send();
      all.push(...found.filter(({ err }) => err === null).map(({ signature }) => signature));
    }
    // Spread over all pages: the newest ones alone could be of one kind.
    const step = Math.max(1, Math.floor(all.length / WANTED));
    const chosen = all.filter((_, index) => index % step === 0).slice(0, WANTED);

    const kinds = new Map<string, number>();
    const payers = new Set<string>();
    const wrong: string[] = [];
    let read = 0;
    for (const signature of chosen) {
      const options = { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 1 } as const;
      const answer = await rpc.getTransaction(signature, options).send();
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      if (answer === null) continue;
      read += 1;
      if (read % 100 === 0) process.stdout.write(`\n${String(read)} transactions read\n`);
      const message = answer.transaction.message as unknown as Message;
      payers.add(message.accountKeys[0] ?? '');
      for (const raw of instructionsOf(
        message,
        (answer.meta as { loadedAddresses?: Loaded } | null)?.loadedAddresses,
      )) {
        const { kind, wrong: found } = again(raw);
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        if (found.length > 0) wrong.push(`${signature} ${kind}: ${found.join(', ')}`);
      }
    }
    const list = [...kinds].map(([kind, count]) => `${kind} ${String(count)}`).join(', ');
    process.stdout.write(`\n${String(read)} transactions of ${String(payers.size)} payers: ${list}\n`);
    expect(wrong).toEqual([]);
    expect(read).toBeGreaterThan(WANTED * 0.9);
    expect(kinds.size).toBeGreaterThan(1);
  });
});
