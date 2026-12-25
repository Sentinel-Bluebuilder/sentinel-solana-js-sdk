import type { Address, HasAddress, Instruction } from '@solana/kit';

import { withProgramId } from '../core/instruction.js';
import { validateBatch, type BatchKind } from '../program/batch.js';
import { remainingAccounts, type Client } from '../program/client.js';
import { checkNames } from '../validate/validate.js';

/** What the SDK knows itself. */
type Known = 'mint' | 'ownerToken' | 'vault';

type RentRecipientKey<TInput> = Extract<keyof TInput, `${string}RentRecipient`>;

/** May be left out: the signer pays the rent, and who paid it gets it back. */
type Defaulted<TInput> = Extract<keyof TInput, 'rentPayer'> | RentRecipientKey<TInput>;

/** The input of a generated builder, without what the SDK fills in. */
export type BuildInput<TInput> = Omit<TInput, Defaulted<TInput> | Known> &
  Partial<Pick<TInput, Defaulted<TInput>>> &
  ('ownerToken' extends keyof TInput ? { readonly owner: Address } : unknown);

/** What a generated builder asks for. */
export type InputOf<TBuilder> = TBuilder extends (input: infer TInput, ...rest: never[]) => unknown ? TInput : never;

/** A builder of the generated client. */
export type Builder = (
  input: never,
  config: { readonly programAddress: Address },
) => Instruction | Promise<Instruction>;

/** The accounts that a batch is for. */
export interface Subjects {
  readonly subjects: readonly Address[];
}

/** Makes one kind of instruction. */
export type Build<TBuilder> = (input: BuildInput<InputOf<TBuilder>>) => Promise<Instruction>;

/**
 * Makes one instruction for many accounts, which must be sorted: see `sortedUniqueSubjects` and `splitBatches`. A list
 * beside `subjects`, such as `amounts` or `vouchers`, must have the same order, and nothing can check that: take both
 * from `splitPairs`.
 */
export type BuildBatch<TBuilder> = (input: BuildInput<InputOf<TBuilder>> & Subjects) => Promise<Instruction>;

/** The fields that an instruction can leave as they are. */
type Changeable<TInput> = { [TKey in keyof TInput]-?: null extends TInput[TKey] ? TKey : never }[keyof TInput];

/** Makes an instruction that changes something. A field that is not given stays as it is. */
export type BuildChange<TBuilder> = (
  input: Omit<BuildInput<InputOf<TBuilder>>, Changeable<InputOf<TBuilder>>> &
    Partial<Pick<InputOf<TBuilder>, Changeable<InputOf<TBuilder>>>>,
) => Promise<Instruction>;

interface Fields<TInput> {
  readonly others: Readonly<Record<Exclude<keyof BuildInput<TInput>, Changeable<TInput>>, true>>;
  readonly unchanged: Readonly<Record<Changeable<TInput>, null>>;
}

interface Payers {
  readonly authority?: HasAddress;
  readonly granter?: HasAddress;
  readonly owner?: Address;
  readonly rentPayer?: HasAddress;
  readonly signer?: HasAddress;
}

/** Like `builder`, for an instruction with the accounts of a batch behind its own. */
export function batchBuilder<TBuilder extends Builder>(
  client: Client,
  kind: BatchKind,
  build: TBuilder,
): BuildBatch<TBuilder> {
  const buildOne = builder(client, build);
  return async (given) => {
    const input = copyFields(given);
    const { subjects } = input;
    validateBatch(kind, subjects);
    return withProgramId(await buildOne(input), client.network.programId, remainingAccounts(subjects));
  };
}

/** Fills in what every caller would have to look up: mint, vault, token account, and who pays the rent. */
export function builder<TBuilder extends Builder>(
  client: Client,
  build: TBuilder,
  ...rentRecipients: readonly RentRecipientKey<InputOf<TBuilder>>[]
): Build<TBuilder> {
  return async (given) => {
    // Before the first wait: an amount that the app changes meanwhile would stand beside another account.
    const input = copyFields(given);
    const { authority, granter, owner, rentPayer, signer } = input as Payers;
    // Sender.rentPayer gives an address, also that of the user when no paymaster pays. Kit takes one signer for each
    // address, so a stand-in made from it must not come beside the real one.
    const same = [signer, granter, authority].find((one) => one?.address === rentPayer?.address);
    const payer = same ?? rentPayer ?? signer ?? granter ?? authority;
    const { mint, programId } = client.network;
    const filled = {
      ...Object.fromEntries(rentRecipients.map((name) => [name, payer?.address])),
      ...input,
      mint,
      ownerToken: owner && (await client.associatedTokenAddress(owner)),
      rentPayer: payer,
      vault: await client.vaultAddress(),
    };
    // `builder` is typed by its input; the compiler cannot follow that through the fields that are filled in here.
    return build(filled as never, { programAddress: programId });
  };
}

/**
 * Like `builder`, for an instruction that changes something. `unchanged` names every field that may be left out, and
 * `others` all the rest: a misspelt field would be left as it is without a word.
 */
export function changer<TBuilder extends Builder>(
  client: Client,
  build: TBuilder,
  { others, unchanged }: Fields<InputOf<TBuilder>>,
): BuildChange<TBuilder> {
  const buildAll = builder(client, build);
  // Together the two parts are the whole input, which the compiler cannot see for a type that is still open.
  return async (input) => {
    checkNames(input, { ...unchanged, ...others });
    return buildAll({ ...unchanged, ...input } as never);
  };
}

/**
 * A copy of what an instruction is made from, by hand: `structuredClone` refuses the proxies that some frameworks put
 * around the lists of an app. A signer has an address and stays the object that it is, as Kit compares them.
 */
function copied(value: unknown): unknown {
  // The one of a Buffer gives the same bytes again, not a copy.
  if (ArrayBuffer.isView(value)) return Uint8Array.prototype.slice.call(value);
  if (Array.isArray(value)) return value.map(copied);
  return isPlain(value) && !('address' in value) ? copyFields(value) : value;
}

function copyFields<TInput extends object>(input: TInput): TInput {
  return Object.fromEntries(Object.entries(input).map(([name, value]) => [name, copied(value)])) as TInput;
}

function isPlain(value: unknown): value is object {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}
