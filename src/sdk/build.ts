import type { Address, HasAddress, Instruction } from '@solana/kit';

import { withProgramId } from '../core/instruction.js';
import { validateBatch, type BatchKind } from '../program/batch.js';
import { remainingAccounts, type Client } from '../program/client.js';
import { checkNames, InvalidConfigError } from '../validate/validate.js';

/**
 * Every field of every instruction and of what is in them: a misspelt one would be dropped without a word, and of a
 * value of another kind Kit can make zeros. A test compares them with the IDL. The marks: * a number of at most 32 bits,
 * which Kit would write as 0 when it is missing; + a larger one; = bytes, with their length when it is fixed.
 */
const MARKS: Readonly<Record<string, string>> = Object.fromEntries(
  `__kind allowance+ amount+ amounts+ authority bond+ channel channelCloseGraceSeconds* channelId=32 channelPricePerGb+
  channelPricePerHour+ channelRentRecipient config country=2 cumulativeAmount+ dataCapGb* durationSeconds* escrow+
  expectedDataCapGb* expectedDurationSeconds* expectedMaxConnections* expectedPrice+ expectedRatePerHour+ expiresAt+
  feeBps* grant grantRentRecipient grantee granter lease leaseCloseGraceSeconds* leaseId=32 leasePricePerHour+
  leaseRentRecipient maxConnections* minNodeBond+ minProviderBond+ mint newAuthority node nodeId=32
  nodeListingTtlSeconds* nodeRentRecipient nodeUnbonding nodeUnbondingRentRecipient owner ownerToken pausedMask*
  permissions+ plan planId=32 planRentRecipient price+ prices program programData protocols* provider providerId=32
  providerRentRecipient providerUnbonding providerUnbondingRentRecipient rentPayer rentRecipient signature=64 signer
  subjects subscription subscriptionRentRecipient systemProgram target terms tokenProgram treasury unbondingSeconds*
  uri= user userRentRecipient vault voucherSigner vouchers`
    .split(/\s+/)
    .map((field) => [field.replace(/\W.*/, ''), field.replace(/^\w+/, '')]),
);

/** Stands for each number that Kit would write as 0. Kit looks at the value first, and that fails here. */
const MISSING = Object.fromEntries(
  Object.keys(MARKS).map((name) => [
    name,
    MARKS[name] === '*' ? { valueOf: () => refuse(name, 'missing') } : undefined,
  ]),
);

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
    validateBatch(kind, input.subjects);
    return withProgramId(await buildOne(input), client.network.programId, remainingAccounts(input.subjects));
  };
}

/** Fills in what every caller would have to look up: mint, vault, token account, and who pays the rent. */
export function builder<TBuilder extends Builder>(
  client: Client,
  build: TBuilder,
  ...rentRecipients: readonly RentRecipientKey<InputOf<TBuilder>>[]
): Build<TBuilder> {
  return (input) => fillAndBuild(client, build, { input, missing: MISSING, rentRecipients });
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
  if (['amounts', 'subjects', 'vouchers'].includes(name)) {
    return [...(value as Iterable<unknown>)].map((one) => copiedOne(name, one));
  }
  return copiedOne(name, value);
}

function copiedOne(name: string, value: unknown): unknown {
  if (!isOfKind(MARKS[name] ?? '', value)) refuse(name, 'no usable value');
  // The `slice` of a Buffer gives the same bytes again, not a copy.
  if (ArrayBuffer.isView(value)) return Uint8Array.prototype.slice.call(value);
  // A signer has an address and stays the object that it is, as Kit compares them.
  return typeof value !== 'object' || value === null || 'address' in value ? value : copyFields(value);
}

/** A field that is undefined or null is one that is not given. */
function copyFields<TInput extends object>(input: TInput): TInput {
  checkNames(input, MARKS);
  const given = Object.entries(input).filter(([, value]) => value !== undefined && value !== null);
  return Object.fromEntries(given.map(([name, value]) => [name, copied(name, value)])) as TInput;
}

async function fillAndBuild(
  client: Client,
  build: Builder,
  { input: given, missing, rentRecipients }: Filling,
): Promise<Instruction> {
  // Before the first wait: an amount that the app changes meanwhile would stand beside another account.
  const input = copyFields(given);
  const { authority, granter, owner, rentPayer, signer } = input as Payers;
  // Sender.rentPayer gives an address, also that of the user when no paymaster pays. Kit takes one signer for each
  // address, so a stand-in made from it must not come beside the real one.
  const same = [signer, granter, authority].find((one) => one?.address === rentPayer?.address);
  const payer = same ?? rentPayer ?? signer ?? granter ?? authority;
  const filled = {
    ...missing,
    ...Object.fromEntries(rentRecipients.map((name) => [name, payer?.address])),
    ...input,
    mint: client.network.mint,
    ownerToken: owner && (await client.associatedTokenAddress(owner)),
    rentPayer: payer,
    vault: await client.vaultAddress(),
  };
  // `builder` is typed by its input; the compiler cannot follow that through the fields that are filled in here.
  return build(filled as never, { programAddress: client.network.programId });
}

function isOfKind(mark: string, value: unknown): boolean {
  if (mark === '') return typeof value === 'object' || (typeof value === 'string' && value !== '');
  if (!mark.startsWith('=')) return typeof value === 'bigint' || Number.isSafeInteger(value);
  // Not `instanceof`: the bytes can come from another window.
  if (Object.prototype.toString.call(value) !== '[object Uint8Array]') return false;
  return mark === '=' || (value as Uint8Array).length === Number(mark.slice(1));
}

function refuse(name: string, what: string): never {
  throw new InvalidConfigError(`${name} is ${what}`);
}
