import { containsBytes, getBase58Decoder, getBase64Encoder } from '@solana/kit';
import type {
  Address,
  Base58EncodedBytes,
  Decoder,
  GetAccountInfoApi,
  GetMultipleAccountsApi,
  GetProgramAccountsApi,
  ReadonlyUint8Array,
  Rpc,
} from '@solana/kit';

import { checkNames, InvalidConfigError } from '../validate/validate.js';
import { abortable } from './wait.js';
import { inStep } from './wrap-error.js';

const FETCH_NAMES: Readonly<Record<keyof FetchOptions, true>> = { minContextSlot: true, signal: true };
const MAX_RPC_FILTERS = 4;

/** The most accounts that a server gives in one answer. */
export const MAX_ACCOUNTS_PER_CALL = 100;

/** The server says that there is no such account. A failed read is never this error. */
export class AccountNotFoundError extends Error {
  override readonly name = 'AccountNotFoundError';
  readonly address: Address;

  constructor(kind: string, address: Address, options?: ErrorOptions) {
    super(`${kind} account not found: ${address}`, options);
    this.address = address;
  }
}

/** The account holds something else than expected. */
export class InvalidAccountError extends Error {
  override readonly name = 'InvalidAccountError';

  constructor(kind: string, address: Address, options?: ErrorOptions) {
    super(`not a ${kind} account: ${address}`, options);
  }
}

/** The account belongs to another program. */
export class OwnerMismatchError extends Error {
  override readonly name = 'OwnerMismatchError';

  constructor(address: Address, options?: ErrorOptions) {
    super(`account owned by another program: ${address}`, options);
  }
}

/** The server answered with a state that is older than the caller allows. */
export class ServerBehindError extends Error {
  override readonly name = 'ServerBehindError';

  constructor(slot: bigint, minContextSlot: bigint, options?: ErrorOptions) {
    super(`the rpc server is behind: its answer is from slot ${String(slot)}, not ${String(minContextSlot)}`, options);
  }
}

/** An account as the server gave it; without `data` and `owner` there is none. */
export interface AccountInfo {
  readonly address: Address;
  readonly data?: ReadonlyUint8Array;
  readonly owner?: Address;
  readonly slot: bigint;
}

/** Where accounts come from. */
export interface AccountSource {
  /** Without it, the one that the client was made with. */
  readonly commitment?: 'confirmed' | 'finalized' | undefined;
  readonly programId: Address;
  readonly rpc: Rpc<GetAccountInfoApi & GetMultipleAccountsApi & GetProgramAccountsApi>;
}

/** One kind of account of a program. */
export interface AccountType<TValue> {
  readonly decoder: Decoder<TValue>;
  readonly discriminator: ReadonlyUint8Array;
  readonly name: string;
  /** In bytes. */
  readonly size: number;
}

/** What a read may be given. */
export interface FetchOptions {
  /** An answer from an older slot is an error. Give the slot of a landed transaction to see what it did. */
  readonly minContextSlot?: bigint | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** A decoded account, and the slot of the answer it was in. */
export interface Keyed<TValue> {
  readonly address: Address;
  readonly slot: bigint;
  readonly value: TValue;
}

/** Bytes that an account must have at an offset. */
export interface Memcmp {
  readonly bytes: ReadonlyUint8Array;
  readonly offset: number;
}

/** Reads the accounts of one kind. */
export class AccountReader<TValue> {
  readonly #source: AccountSource;
  readonly #type: AccountType<TValue>;

  constructor(source: AccountSource, type: AccountType<TValue>) {
    this.#source = source;
    this.#type = type;
  }

  /** @internal Decodes an account that was read as it is. */
  decode(info: AccountInfo): Keyed<TValue> {
    if (info.data === undefined) throw new AccountNotFoundError(this.#type.name, info.address);
    if (info.owner !== this.#source.programId) throw new OwnerMismatchError(info.address);
    return { address: info.address, slot: info.slot, value: decodeAccount(this.#type, info.address, info.data) };
  }

  /** Reads one account. One that was closed is gone like one that never was: both are an `AccountNotFoundError`. */
  async fetch(address: Address, options: FetchOptions = {}): Promise<Keyed<TValue>> {
    checkFetchOptions(options);
    const { commitment, rpc } = this.#source;
    const { minContextSlot, signal } = options;
    const config = { ...slotConfig(commitment, minContextSlot), encoding: 'base64' } as const;
    const { context, value } = await answerOf(
      { doing: `fetching ${this.#type.name} account ${address}`, minContextSlot },
      rpc.getAccountInfo(address, config).send(abortable(signal)),
    );
    return this.decode(infoOf(address, context.slot, value));
  }

  /** Reads many accounts, in the order of the addresses. It fails when one of them is missing. */
  async fetchBatch(addresses: readonly Address[], options: FetchOptions = {}): Promise<readonly Keyed<TValue>[]> {
    checkFetchOptions(options);
    const infos = await fetchAccountInfos(this.#source, addresses, options);
    return infos.map((info) => this.decode(info));
  }

  /** Reads many accounts, in the order of the addresses, with `null` for each one that does not exist. */
  async fetchMaybeBatch(
    addresses: readonly Address[],
    options: FetchOptions = {},
  ): Promise<readonly (Keyed<TValue> | null)[]> {
    checkFetchOptions(options);
    const infos = await fetchAccountInfos(this.#source, addresses, options);
    return infos.map((info) => (info.data === undefined ? null : this.decode(info)));
  }

  /** Finds all accounts of this kind that have the given bytes. One that was closed is not among them, and no error. */
  async find(filters: readonly Memcmp[] = [], options: FetchOptions = {}): Promise<readonly Keyed<TValue>[]> {
    checkFetchOptions(options);
    const { commitment, programId, rpc } = this.#source;
    const { minContextSlot, signal } = options;
    const all = [{ bytes: this.#type.discriminator, offset: 0 }, ...filters];
    const config = {
      ...slotConfig(commitment, minContextSlot),
      encoding: 'base64',
      filters: wireFilters(all, this.#type.size),
      withContext: true,
    } as const;
    const { context, value } = await answerOf(
      { doing: `finding ${this.#type.name} accounts`, minContextSlot },
      rpc.getProgramAccounts(programId, config).send(abortable(signal)),
    );

    return value
      .map(({ account, pubkey }) => infoOf(pubkey, context.slot, account))
      .filter(({ data }) => data?.length === this.#type.size && all.every((filter) => matches(data, filter)))
      .map((info) => this.decode(info));
  }
}

/** Refuses a name that is not known: a misspelled `minContextSlot` would let an old answer pass. */
export function checkFetchOptions(options: FetchOptions): void {
  checkNames(options, FETCH_NAMES);
  checkSlot(options.minContextSlot);
}

/** Refuses null and numbers: with them an answer of any age would pass. */
export function checkSlot(minContextSlot: unknown): void {
  if (minContextSlot !== undefined && typeof minContextSlot !== 'bigint') {
    throw new InvalidConfigError('minContextSlot is not a bigint');
  }
}

/** Decodes the bytes of an account, after a look at what kind it is. */
export function decodeAccount<TValue>(type: AccountType<TValue>, address: Address, data: ReadonlyUint8Array): TValue {
  if (data.length < type.size || !matches(data, { bytes: type.discriminator, offset: 0 })) {
    throw new InvalidAccountError(type.name, address);
  }
  return type.decoder.decode(data);
}

/** Refuses bytes of another length: a filter with them would also compare the field that follows, or only a part. */
export function exactBytes(bytes: ReadonlyUint8Array, size: number): ReadonlyUint8Array {
  if (bytes.length !== size) throw new RangeError(`expected ${String(size)} bytes, got ${String(bytes.length)}`);
  return bytes;
}

/** Reads many accounts as they are, in the order of the addresses. */
export async function fetchAccountInfos(
  { commitment, rpc }: AccountSource,
  addresses: readonly Address[],
  { minContextSlot, signal }: FetchOptions = {},
): Promise<readonly AccountInfo[]> {
  const infos: AccountInfo[] = [];
  for (let start = 0; start < addresses.length; start += MAX_ACCOUNTS_PER_CALL) {
    const part = addresses.slice(start, start + MAX_ACCOUNTS_PER_CALL);
    const config = { ...slotConfig(commitment, minContextSlot), encoding: 'base64' } as const;
    const { context, value } = await answerOf(
      { doing: `fetching ${String(part.length)} accounts`, minContextSlot },
      rpc.getMultipleAccounts(part, config).send(abortable(signal)),
    );
    if (value.length !== part.length) {
      throw new Error(`fetching accounts: expected ${String(part.length)} accounts, got ${String(value.length)}`);
    }
    part.forEach((address, index) => infos.push(infoOf(address, context.slot, value[index])));
  }
  return infos;
}

async function answerOf<TAnswer extends { readonly context: { readonly slot: bigint } }>(
  { doing, minContextSlot }: { readonly doing: string; readonly minContextSlot: bigint | undefined },
  sent: Promise<TAnswer>,
): Promise<TAnswer> {
  const answer = await inStep(doing, () => sent);
  const { slot } = answer.context;
  // Some servers do not know the option and answer anyway. Without a slot nobody knows how old the answer is.
  if (minContextSlot !== undefined && !isSince(slot, minContextSlot)) throw new ServerBehindError(slot, minContextSlot);
  return answer;
}

function infoOf(
  address: Address,
  slot: bigint,
  account: { readonly data: readonly [string, string]; readonly owner: Address } | null | undefined,
): AccountInfo {
  // Only null says that there is none. Without a word the answer is no answer.
  if (account === undefined) throw new Error(`the answer says nothing about account ${address}`);
  if (account === null) return { address, slot };
  return { address, data: getBase64Encoder().encode(account.data[0]), owner: account.owner, slot };
}

/** Kit's types do not say that a server may leave the slot out. A comparison with nothing is false, whatever it asks. */
function isSince(slot: unknown, least: bigint): boolean {
  return typeof slot === 'bigint' && slot >= least;
}

function matches(data: ReadonlyUint8Array, { bytes, offset }: Memcmp): boolean {
  return containsBytes(data, bytes, offset);
}

function slotConfig(
  commitment: AccountSource['commitment'],
  minContextSlot: bigint | undefined,
): { readonly commitment?: 'confirmed' | 'finalized'; readonly minContextSlot?: bigint } {
  return { ...(commitment && { commitment }), ...(minContextSlot !== undefined && { minContextSlot }) };
}

/** The first filters go to the server, and the size when there is a place left. The answer is checked against all. */
function wireFilters(
  filters: readonly Memcmp[],
  size: number,
): readonly (
  | { readonly dataSize: bigint }
  | { readonly memcmp: { readonly bytes: Base58EncodedBytes; readonly encoding: 'base58'; readonly offset: bigint } }
)[] {
  const wire = filters.slice(0, MAX_RPC_FILTERS).map(({ bytes, offset }) => ({
    memcmp: {
      bytes: getBase58Decoder().decode(bytes) as Base58EncodedBytes,
      encoding: 'base58',
      offset: BigInt(offset),
    } as const,
  }));
  return wire.length < MAX_RPC_FILTERS ? [...wire, { dataSize: BigInt(size) }] : wire;
}
