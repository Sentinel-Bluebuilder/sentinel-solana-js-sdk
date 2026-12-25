import { readFileSync } from 'node:fs';

import { address, createNoopSigner, type Address, type Instruction } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { findAssociatedTokenAddress, findProgramDataAddress } from '../../src/core/pda.js';
import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { fromHex, readVectors, toHex } from '../vectors.js';

type IdlType =
  | string
  | { readonly array: readonly [IdlType, number] }
  | { readonly defined: { readonly name: string } }
  | { readonly option: IdlType }
  | { readonly vec: IdlType };

interface Field {
  readonly name: string;
  readonly type: IdlType;
}

interface Idl {
  readonly constants?: readonly { readonly name: string; readonly type: IdlType; readonly value: string }[];
  readonly instructions: readonly { readonly args: readonly Field[]; readonly name: string }[];
  readonly types: readonly {
    readonly name: string;
    readonly type: { readonly fields?: readonly Field[]; readonly kind: string };
  }[];
}

interface Account {
  readonly address: Address;
  readonly signer: boolean;
  readonly writable: boolean;
}

interface InstructionVector {
  readonly accounts: readonly Account[];
  readonly data: string;
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>> & { readonly RemainingAccounts: readonly Account[] };
  readonly program: Address;
}

interface AddressVector {
  readonly address: string;
  readonly args: readonly unknown[];
  readonly bump: number;
  readonly function: string;
}

type Builder = (input: Record<string, unknown>, config: { programAddress: Address }) => Promise<Instruction>;
type Finder = (config: { programAddress: Address }) => Promise<readonly [Address, number]>;
type SeededFinder = (
  seeds: Record<string, unknown>,
  config: { programAddress: Address },
) => Promise<readonly [Address, number]>;

const PROGRAMS = [
  ['distributor', distributor],
  ['dvpn', dvpn],
] as const;
const NO_ADDRESS = address('11111111111111111111111111111111');
const SIGNER_ROLE = 2;
const WRITABLE_ROLE = 1;
// In the account list of open_subscription.
const TOKEN_PROGRAM_INDEX = 11;
// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

// The seeds of each address, in the order of the Go arguments after the program id.
const FINDERS: Readonly<Record<string, readonly [unknown, ...string[]]>> = {
  'distributor.FindClaimBitmapAddress': [distributor.findBitmapPda, 'shardId'],
  'distributor.FindConfigAddress': [distributor.findConfigPda],
  'distributor.FindRootsAddress': [distributor.findRootsPda],
  'distributor.FindScheduleBufferAddress': [distributor.findScheduleBufferPda, 'shardId', 'leafIndex', 'rentPayer'],
  'distributor.FindVaultAuthorityAddress': [distributor.findVaultAuthorityPda],
  'distributor.FindVestingStateAddress': [distributor.findVestingStatePda, 'shardId', 'leafIndex'],
  'dvpn.FindChannelAddress': [dvpn.findChannelPda, 'owner', 'channelId'],
  'dvpn.FindConfigAddress': [dvpn.findConfigPda],
  'dvpn.FindGrantAddress': [dvpn.findGrantPda, 'granter', 'grantee', 'target'],
  'dvpn.FindLeaseAddress': [dvpn.findLeasePda, 'provider', 'leaseId'],
  'dvpn.FindNodeAddress': [dvpn.findNodePda, 'owner', 'nodeId'],
  'dvpn.FindNodeUnbondingAddress': [dvpn.findNodeUnbondingPda, 'owner', 'nodeId'],
  'dvpn.FindPlanAddress': [dvpn.findPlanPda, 'provider', 'planId'],
  'dvpn.FindProviderAddress': [dvpn.findProviderPda, 'owner', 'providerId'],
  'dvpn.FindProviderUnbondingAddress': [dvpn.findProviderUnbondingPda, 'owner', 'providerId'],
  'dvpn.FindSubscriptionAddress': [dvpn.findSubscriptionPda, 'owner', 'plan'],
  'dvpn.FindUserAddress': [dvpn.findUserPda, 'owner'],
};
// These have their finder in src/core/pda.ts.
const CORE_FINDERS: Readonly<Record<string, (...args: readonly Address[]) => Promise<readonly [Address, number?]>>> = {
  'core.FindProgramDataAddress': async (programId = NO_ADDRESS) => [await findProgramDataAddress(programId)],
  'distributor.FindBeneficiaryTokenAddress': (owner = NO_ADDRESS, tokenProgram = NO_ADDRESS, mint = NO_ADDRESS) =>
    findAssociatedTokenAddress({ mint, owner, tokenProgram }),
  'dvpn.FindVaultAddress': (owner = NO_ADDRESS, tokenProgram = NO_ADDRESS, mint = NO_ADDRESS) =>
    findAssociatedTokenAddress({ mint, owner, tokenProgram }),
};

/** Turns the values of the Go vectors into those of the generated client, by the types in the IDL. */
class Reader {
  readonly idl: Idl;

  constructor(idl: Idl) {
    this.idl = idl;
  }

  fields(fields: readonly Field[], values: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const byName = new Map(Object.entries(values).map(([name, value]) => [name.toLowerCase(), value]));
    return Object.fromEntries(
      fields.map(({ name, type }) => {
        const key = name.replaceAll('_', '');
        if (!byName.has(key)) throw new Error(`the vector has no ${name}`);
        return [camel(name), this.value(type, byName.get(key))];
      }),
    );
  }

  value(type: IdlType, value: unknown): unknown {
    if (type === 'u64' || type === 'i64') return BigInt(value as string);
    if (type === 'pubkey') return address(value as string);
    if (type === 'bytes') return fromHex(value as string);
    if (typeof type === 'string') return value;
    if ('option' in type) return value === null ? null : this.value(type.option, value);
    if ('defined' in type) return this.#defined(type.defined.name, value);
    const inner = 'vec' in type ? type.vec : type.array[0];
    if (inner === 'u8') return fromHex(value as string);
    return (value as readonly unknown[]).map((item) => this.value(inner, item));
  }

  #defined(name: string, value: unknown): unknown {
    if (name === 'PositionTerms') {
      const { fields, variant } = value as { fields: Record<string, string>; variant: string };
      return variant === 'PositionTermsVoucher'
        ? { __kind: 'Voucher', voucherSigner: fields['VoucherSigner'] }
        : { __kind: 'Stream', expectedRatePerHour: BigInt(fields['ExpectedRatePerHour'] ?? '') };
    }
    const found = this.idl.types.find((type) => type.name === name)?.type;
    if (found === undefined) throw new Error(`the IDL has no ${name}`);
    return found.kind === 'enum' ? value : this.fields(found.fields ?? [], value as Record<string, unknown>);
  }
}

describe.each(PROGRAMS)('T2/%s/instruction', (name, client) => {
  const idl = JSON.parse(readFileSync(`idl/${name}.json`, 'utf8')) as Idl;
  const reader = new Reader(idl);
  const exported = new Map<string, unknown>(Object.entries(client));
  const vectors = readVectors<InstructionVector>(`instructions-${name}`);

  it('has four vectors for each instruction', () => {
    for (const { name: wanted } of idl.instructions) {
      expect(vectors.filter((vector) => vector.name === wanted)).toHaveLength(4);
    }
  });

  it.each(vectors.map((vector, i) => [vector.name, i % 4, vector] as const))('%s, vector %i', async (_, __, vector) => {
    const args = idl.instructions.find((item) => item.name === vector.name)?.args ?? [];
    const { RemainingAccounts: rest, ...params } = vector.params;
    const input = await inputOf(reader, args, { ...vector, params });
    const pascal = camel(`_${vector.name}`);
    const build = (exported.get(`get${pascal}InstructionAsync`) ?? exported.get(`get${pascal}Instruction`)) as Builder;
    const built = await build(input, { programAddress: vector.program });

    expect(built.programAddress).toBe(vector.program);
    expect(toHex(built.data ?? new Uint8Array())).toBe(vector.data);
    const accounts = (built.accounts ?? []).map(({ address: found, role }) => ({
      address: found,
      signer: (role & SIGNER_ROLE) !== 0,
      writable: (role & WRITABLE_ROLE) !== 0,
    }));
    // The program id stands for an account that is left out. Go asks for it with the rights of the account; the
    // generated client asks to read it, and the runtime never lets a program write to a program that is called.
    const wanted = vector.accounts.map((item) =>
      item.address === vector.program ? { ...item, writable: false } : item,
    );
    if (vector.name === 'open_subscription' && params['TokenProgram'] === null) {
      // Without a price Go leaves out the token program; the generated client always names it. The program reads it
      // only when there is a price.
      wanted[TOKEN_PROGRAM_INDEX] = { address: address(TOKEN_2022), signer: false, writable: false };
    }
    expect([...accounts, ...rest]).toEqual(wanted);
  });
});

/** `dvpn.FindNodeAddress` as the plan names it: the program and the account, then the name and its finder. */
const named = <T>(finders: Readonly<Record<string, T>>): (readonly [string, string, string, T])[] =>
  Object.entries(finders).map(([name, finder]) => {
    const [, program = '', account = ''] = /^(\w+)\.Find(\w+)Address$/.exec(name) ?? [];
    return [program, account, name, finder];
  });

describe('T2 addresses', () => {
  const vectors = readVectors<AddressVector>('addresses');

  it('knows every Go function', () => {
    const functions = new Set(vectors.map((vector) => vector.function));
    expect([...functions].sort()).toEqual([...Object.keys(FINDERS), ...Object.keys(CORE_FINDERS)].sort());
  });

  it.each(named(FINDERS))('T2/%s/address/%s', async (_, __, name, [finder, ...seeds]) => {
    const own = vectors.filter((vector) => vector.function === name);
    expect(own).toHaveLength(20);
    for (const { address: want, args, bump } of own) {
      const [programId, ...values] = args;
      const config = { programAddress: address(programId as string) };
      const input = Object.fromEntries(seeds.map((seed, i) => [seed, seedOf(seed, values[i])]));
      const found = await (seeds.length === 0 ? (finder as Finder)(config) : (finder as SeededFinder)(input, config));
      expect(found).toEqual([want, bump]);
    }
  });

  it.each(named(CORE_FINDERS))('T2/%s/address/%s', async (_, __, name, find) => {
    const own = vectors.filter((vector) => vector.function === name);
    expect(own).toHaveLength(20);
    for (const { address: want, args, bump } of own) {
      const [found, foundBump] = await find(...args.map((arg) => address(arg as string)));
      expect([found, foundBump]).toEqual([want, bump]);
    }
  });
});

describe('the constants of the dvpn program', () => {
  const idl = JSON.parse(readFileSync('idl/dvpn.json', 'utf8')) as Idl;
  const exported = new Map<string, unknown>(Object.entries(dvpn));
  const integers = (idl.constants ?? []).filter(({ type }) => typeof type === 'string' && /^[ui]\d+$/.test(type));

  it.each(integers.map(({ name, value }) => [name, value] as const))('%s is %s', (name, value) => {
    expect(String(exported.get(name))).toBe(value.replaceAll('_', ''));
  });
});

function camel(name: string): string {
  return name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
}

async function inputOf(
  reader: Reader,
  args: readonly Field[],
  vector: Pick<InstructionVector, 'accounts' | 'name' | 'program'> & { params: Readonly<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const signers = new Set(vector.accounts.filter(({ signer }) => signer).map((account) => account.address));
  const values = new Set(args.map(({ name }) => name.replaceAll('_', '')));
  const input: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(vector.params)) {
    // An account that Go leaves out is left out here too.
    if (values.has(name.toLowerCase()) || value === null) continue;
    const found = address(value as string);
    input[`${name.charAt(0).toLowerCase()}${name.slice(1)}`] = signers.has(found) ? createNoopSigner(found) : found;
  }

  const read = reader.fields(args, vector.params);
  if (vector.name !== 'claim') return { ...input, ...read };

  // The generated client takes the fields of the one argument, and two addresses that Go derives.
  const claim = read['args'] as { leafIndex: number; shardId: number };
  const config = { programAddress: vector.program };
  const [bitmap] = await distributor.findBitmapPda(claim, config);
  const [vestingState] = await distributor.findVestingStatePda(claim, config);
  return { ...input, ...claim, bitmap, vestingState };
}

function seedOf(name: string, value: unknown): unknown {
  return name.endsWith('Id') && typeof value === 'string' ? fromHex(value) : value;
}
