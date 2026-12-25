import type { Address, HasAddress, Instruction } from '@solana/kit';

import { withProgramId } from '../core/instruction.js';
import { validateBatch, type BatchKind } from '../program/batch.js';
import { remainingAccounts, type Client } from '../program/client.js';
import { checkNames, InvalidConfigError } from '../validate/validate.js';

/**
 * Every field of every instruction, as a misspelt one would be dropped without a word. A test compares them with the
 * IDL. A star marks a number of at most 32 bits: Kit would write it as 0 when it is missing. For a larger one it fails.
 */
const FIELDS = fieldsOf(`
  allowance amount amounts authority bond channel channelCloseGraceSeconds* channelId channelRentRecipient config country
  dataCapGb* durationSeconds* escrow expectedDataCapGb* expectedDurationSeconds* expectedMaxConnections* expectedPrice
  expiresAt feeBps* grant grantRentRecipient grantee granter lease leaseCloseGraceSeconds* leaseId leaseRentRecipient
  maxConnections* minNodeBond minProviderBond mint newAuthority node nodeId nodeListingTtlSeconds* nodeRentRecipient
  nodeUnbonding nodeUnbondingRentRecipient owner ownerToken pausedMask* permissions plan planId planRentRecipient price
  prices program programData protocols* provider providerId providerRentRecipient providerUnbonding
  providerUnbondingRentRecipient rentPayer rentRecipient signer subjects subscription subscriptionRentRecipient
  systemProgram target terms tokenProgram treasury unbondingSeconds* uri user userRentRecipient vault vouchers`);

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

/** What `fillAndBuild` works with. */
interface Filling {
  readonly input: object;
  /** What stands for a field that is not given. */
  readonly missing: object;
  readonly rentRecipients: readonly PropertyKey[];
}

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
  return (input) => fillAndBuild(client, build, { input, missing: FIELDS, rentRecipients });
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
  return async (input) => {
    checkNames(input, { ...unchanged, ...others });
    return fillAndBuild(client, build, { input, missing: unchanged, rentRecipients: [] });
  };
}

/** A copy by hand: `structuredClone` refuses the proxies that some frameworks put around the lists of an app. */
function copied(name: string, value: unknown): unknown {
  // The `slice` of a Buffer gives the same bytes again, not a copy.
  if (ArrayBuffer.isView(value)) return Uint8Array.prototype.slice.call(value);
  if (Array.isArray(value)) return value.map((one) => copied(name, one));
  // A signer has an address and stays the object that it is, as Kit compares them.
  if (typeof value === 'object' && value !== null) return 'address' in value ? value : copyFields(value);
  // Kit would make 0 of an empty text or `false`, and cut a fraction off.
  if (value === '' || typeof value === 'boolean' || (typeof value === 'number' && !Number.isSafeInteger(value))) {
    throw new InvalidConfigError(`${name} is no usable value`);
  }
  return value;
}

/** A field that is undefined or null is one that is not given. */
function copyFields<TInput extends object>(input: TInput): TInput {
  const given = Object.entries(input).filter(([, value]) => value !== undefined && value !== null);
  return Object.fromEntries(given.map(([name, value]) => [name, copied(name, value)])) as TInput;
}

/** The names, those with a star with a value that fails when it is read, as Kit does before it writes a number. */
function fieldsOf(list: string): object {
  const missing = (name: string): never => {
    throw new InvalidConfigError(`${name} is missing`);
  };
  return Object.fromEntries(
    list
      .trim()
      .split(/\s+/)
      .map((field) => {
        const [name = '', star] = field.split('*');
        return [name, star === undefined ? undefined : { valueOf: () => missing(name) }];
      }),
  );
}

async function fillAndBuild(
  client: Client,
  build: Builder,
  { input: given, missing, rentRecipients }: Filling,
): Promise<Instruction> {
  checkNames(given, FIELDS);
  // Before the first wait: an amount that the app changes meanwhile would stand beside another account.
  const input = copyFields(given);
  const { authority, granter, owner, rentPayer, signer } = input as Payers;
  // Sender.rentPayer gives an address, also that of the user when no paymaster pays. Kit takes one signer for each
  // address, so a stand-in made from it must not come beside the real one.
  const same = [signer, granter, authority].find((one) => one?.address === rentPayer?.address);
  const payer = same ?? rentPayer ?? signer ?? granter ?? authority;
  const { mint, programId } = client.network;
  const filled = {
    ...missing,
    ...Object.fromEntries(rentRecipients.map((name) => [name, payer?.address])),
    ...input,
    mint,
    ownerToken: owner && (await client.associatedTokenAddress(owner)),
    rentPayer: payer,
    vault: await client.vaultAddress(),
  };
  // `builder` is typed by its input; the compiler cannot follow that through the fields that are filled in here.
  return build(filled as never, { programAddress: programId });
}
