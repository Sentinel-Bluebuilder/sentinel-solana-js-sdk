import { AccountRole, getI64Decoder } from '@solana/kit';
import type {
  AccountMeta,
  AccountSignerMeta,
  Address,
  GetMinimumBalanceForRentExemptionApi,
  Instruction,
  Rpc,
  TransactionSigner,
} from '@solana/kit';

import { unixSeconds, type GrantQuery, type GrantSource } from '../auth/auth.js';
import { AccountReader, checkFetchOptions, checkSlot, decodeAccount, fetchAccountInfos } from '../core/fetch.js';
import type { AccountInfo, AccountSource, AccountType, FetchOptions, Keyed } from '../core/fetch.js';
import { ASSOCIATED_TOKEN_PROGRAM, findAssociatedTokenAddress } from '../core/pda.js';
import { TOKEN_2022_PROGRAM } from '../core/programs.js';
import { abortable } from '../core/wait.js';
import { inStep } from '../core/wrap-error.js';
import { channelNodeFilter, channelOwnerFilter } from '../generated/dvpn/filters/index.js';
import * as dvpn from '../generated/dvpn/index.js';
import { validateNetwork, type Network } from '../version/version.js';
import { checkAddress, checkCommitment, checkNames, InvalidConfigError } from '../validate/validate.js';
import { streamAccrued } from './program.js';

const NAMES: Readonly<Record<keyof ClientOptions, true>> = { commitment: true, network: true, rpc: true };
const OPEN_CHANNEL_NAMES: Readonly<Record<keyof OpenChannelQuery, true>> = {
  minContextSlot: true,
  minRoom: true,
  node: true,
  nodeOpenedAt: true,
  now: true,
  owner: true,
  signal: true,
  voucherSigner: true,
};

/** The account in which the chain keeps its time. */
// eslint-disable-next-line sentinel/no-address -- the same on every network
export const CLOCK = 'SysvarC1ock11111111111111111111111111111111' as Address;
const CLOCK_TIME_OFFSET = 32;

const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address;
// A grant for every subject names this one.
const ANY_SUBJECT = SYSTEM_PROGRAM;
// The instruction of the associated token program that does nothing when the account is there.
const CREATE_IDEMPOTENT = Uint8Array.of(1);

const GRANT_TYPE: AccountType<dvpn.Grant> = {
  decoder: dvpn.getGrantDecoder(),
  discriminator: dvpn.GRANT_DISCRIMINATOR,
  name: 'grant',
  size: dvpn.getGrantSize(),
};

/** The program is set up for another token than the caller named. */
export class MintMismatchError extends Error {
  override readonly name = 'MintMismatchError';

  constructor(found: Address, wanted: Address, options?: ErrorOptions) {
    super(`config mint does not match the mint of the network: config mint ${found}, expected ${wanted}`, options);
  }
}

/** The program to read, and the server to read it from. */
export interface ClientOptions {
  /** Without it, the one that `rpc` was made with. */
  readonly commitment?: AccountSource['commitment'];
  readonly network: Network;
  /** The `rpc` of `newClient` or `connect`, or any client of Kit. */
  readonly rpc: AccountSource['rpc'] & Rpc<GetMinimumBalanceForRentExemptionApi>;
}

/** Who acts for whom, and with which permission. */
export interface FindGrantQuery extends FetchOptions, Omit<GrantQuery, 'signal' | 'subjects'> {
  /** The time that decides about an expiry, in Unix seconds, normally that of the chain. Else the local clock. */
  readonly now?: bigint | undefined;
  /** A grant for one of these is enough; so is one for every subject. */
  readonly subjects?: readonly Address[];
}

/** What a channel must be like to be used again. */
export interface OpenChannelQuery extends FetchOptions {
  /** The least that must be left, in base units: 1 when it is not given. */
  readonly minRoom?: bigint | undefined;
  readonly node: Address;
  /** `openedAt` of the node. A channel from before the node was closed and opened again cannot be redeemed. */
  readonly nodeOpenedAt: bigint;
  /** The time that decides what a stream has run up, in Unix seconds, normally that of the chain. Else the local clock. */
  readonly now?: bigint | undefined;
  readonly owner: Address;
  /** The key that signs the vouchers; `undefined` finds the channels that are paid by time. */
  readonly voucherSigner: Address | undefined;
}

/** Reads the state of the program. */
export class Client implements GrantSource {
  readonly channels: AccountReader<dvpn.Channel>;
  readonly configs: AccountReader<dvpn.Config>;
  readonly grants: AccountReader<dvpn.Grant>;
  readonly leases: AccountReader<dvpn.Lease>;
  readonly network: Network;
  readonly nodeUnbondings: AccountReader<dvpn.NodeUnbonding>;
  readonly nodes: AccountReader<dvpn.Node>;
  readonly plans: AccountReader<dvpn.Plan>;
  readonly providerUnbondings: AccountReader<dvpn.ProviderUnbonding>;
  readonly providers: AccountReader<dvpn.Provider>;
  readonly subscriptions: AccountReader<dvpn.Subscription>;
  readonly users: AccountReader<dvpn.User>;
  readonly #rpc: ClientOptions['rpc'];
  readonly #source: AccountSource;

  constructor(options: ClientOptions) {
    checkNames(options, NAMES);
    const { commitment, rpc } = options;
    if (commitment !== undefined) checkCommitment(commitment);
    const network = { ...options.network };
    validateNetwork(network);
    this.network = network;
    this.#rpc = rpc;
    const source = { commitment, programId: network.programId, rpc };
    this.#source = source;
    this.channels = new AccountReader(source, {
      decoder: dvpn.getChannelDecoder(),
      discriminator: dvpn.CHANNEL_DISCRIMINATOR,
      name: 'channel',
      size: dvpn.getChannelSize(),
    });
    this.configs = new AccountReader(source, {
      decoder: dvpn.getConfigDecoder(),
      discriminator: dvpn.CONFIG_DISCRIMINATOR,
      name: 'config',
      size: dvpn.getConfigSize(),
    });
    this.grants = new AccountReader(source, GRANT_TYPE);
    this.leases = new AccountReader(source, {
      decoder: dvpn.getLeaseDecoder(),
      discriminator: dvpn.LEASE_DISCRIMINATOR,
      name: 'lease',
      size: dvpn.getLeaseSize(),
    });
    this.nodeUnbondings = new AccountReader(source, {
      decoder: dvpn.getNodeUnbondingDecoder(),
      discriminator: dvpn.NODE_UNBONDING_DISCRIMINATOR,
      name: 'node unbonding',
      size: dvpn.getNodeUnbondingSize(),
    });
    this.nodes = new AccountReader(source, {
      decoder: dvpn.getNodeDecoder(),
      discriminator: dvpn.NODE_DISCRIMINATOR,
      name: 'node',
      size: dvpn.getNodeSize(),
    });
    this.plans = new AccountReader(source, {
      decoder: dvpn.getPlanDecoder(),
      discriminator: dvpn.PLAN_DISCRIMINATOR,
      name: 'plan',
      size: dvpn.getPlanSize(),
    });
    this.providerUnbondings = new AccountReader(source, {
      decoder: dvpn.getProviderUnbondingDecoder(),
      discriminator: dvpn.PROVIDER_UNBONDING_DISCRIMINATOR,
      name: 'provider unbonding',
      size: dvpn.getProviderUnbondingSize(),
    });
    this.providers = new AccountReader(source, {
      decoder: dvpn.getProviderDecoder(),
      discriminator: dvpn.PROVIDER_DISCRIMINATOR,
      name: 'provider',
      size: dvpn.getProviderSize(),
    });
    this.subscriptions = new AccountReader(source, {
      decoder: dvpn.getSubscriptionDecoder(),
      discriminator: dvpn.SUBSCRIPTION_DISCRIMINATOR,
      name: 'subscription',
      size: dvpn.getSubscriptionSize(),
    });
    this.users = new AccountReader(source, {
      decoder: dvpn.getUserDecoder(),
      discriminator: dvpn.USER_DISCRIMINATOR,
      name: 'user',
      size: dvpn.getUserSize(),
    });
  }

  /** Reads accounts of any kind as they are, all of one moment when they are at most 100. */
  async accountInfos(addresses: readonly Address[], options: FetchOptions = {}): Promise<readonly AccountInfo[]> {
    checkFetchOptions(options);
    return fetchAccountInfos(this.#source, addresses, options);
  }

  /** The account that holds the tokens of an owner. */
  async associatedTokenAddress(owner: Address): Promise<Address> {
    const seeds = { mint: this.network.mint, owner, tokenProgram: TOKEN_2022_PROGRAM };
    const [address] = await findAssociatedTokenAddress(seeds);
    return address;
  }

  /**
   * The time of the chain, in Unix seconds. The program goes by it when something ends or can be closed, and writes it
   * into what it opens. The clock of this computer can be off.
   */
  async chainTime(options?: FetchOptions): Promise<bigint> {
    // There is exactly one for each address, or the read fails.
    const [clock] = (await this.accountInfos([CLOCK], options)) as readonly [AccountInfo];
    return clockTime(clock);
  }

  /** Makes sure that the program uses the token of the network. */
  async checkMint(options?: FetchOptions): Promise<void> {
    const { mint } = await this.config(options);
    if (mint !== this.network.mint) throw new MintMismatchError(mint, this.network.mint);
  }

  /** The settings of the program. */
  async config(options?: FetchOptions): Promise<dvpn.Config> {
    const [address] = await dvpn.findConfigPda({ programAddress: this.network.programId });
    const { value } = await this.configs.fetch(address, options);
    return value;
  }

  /**
   * Creates the token account of an owner. Nothing happens when there is one, so put it in front of any transaction that
   * pays somebody who may not have one yet.
   */
  async createTokenAccount(owner: Address, rentPayer: TransactionSigner): Promise<Instruction> {
    const payer: AccountSignerMeta = {
      address: rentPayer.address,
      role: AccountRole.WRITABLE_SIGNER,
      signer: rentPayer,
    };
    return {
      accounts: [
        payer,
        { address: await this.associatedTokenAddress(owner), role: AccountRole.WRITABLE },
        { address: owner, role: AccountRole.READONLY },
        { address: this.network.mint, role: AccountRole.READONLY },
        { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
        { address: TOKEN_2022_PROGRAM, role: AccountRole.READONLY },
      ],
      data: CREATE_IDEMPOTENT,
      programAddress: ASSOCIATED_TOKEN_PROGRAM,
    };
  }

  /** Finds a valid grant. `undefined` means that there is none; a failed read is an error. */
  async findGrant({ ...query }: FindGrantQuery): Promise<Keyed<dvpn.Grant> | undefined> {
    checkSlot(query.minContextSlot);
    const { owner, signer, subjects = [] } = query;
    const { programId } = this.network;
    const found = await Promise.all(
      [...subjects, ANY_SUBJECT].map((target) =>
        dvpn.findGrantPda({ grantee: signer, granter: owner, target }, { programAddress: programId }),
      ),
    );
    const addresses = found.map(([address]) => address);
    const infos = await fetchAccountInfos(this.#source, addresses, query);

    const now = query.now ?? unixSeconds(new Date());
    for (const { address, data, owner: holder, slot } of infos) {
      if (data === undefined || holder !== programId) continue;
      const value = decodeAccount(GRANT_TYPE, address, data);
      if (grantCovers(value, query, now)) return { address, slot, value };
    }
    return undefined;
  }

  /**
   * Finds the channels that can still pay the node: open, with room, and by time or with vouchers of the given key. Ask
   * before a channel is opened. An empty list means that there is none; a failed search is an error. The room of vouchers
   * counts only what the node has redeemed, so take off those that were signed since.
   */
  async findOpenChannels(query: OpenChannelQuery): Promise<readonly Keyed<dvpn.Channel>[]> {
    checkNames(query, OPEN_CHANNEL_NAMES);
    const { minContextSlot, minRoom = 1n, node, nodeOpenedAt, owner, signal, voucherSigner } = query;
    // Otherwise the list would be empty, and that means that no channel is open.
    if (typeof nodeOpenedAt !== 'bigint') throw new InvalidConfigError('nodeOpenedAt is not a bigint');
    if (!('voucherSigner' in query)) throw new InvalidConfigError('voucherSigner required, also when it is undefined');
    if (voucherSigner !== undefined) checkAddress('voucherSigner', voucherSigner);
    const now = query.now ?? unixSeconds(new Date());
    const filters = [channelOwnerFilter(owner), channelNodeFilter(node)];
    const channels = await this.channels.find(filters, { minContextSlot, signal });
    return channels.filter(
      ({ value }) =>
        value.status === dvpn.POSITION_STATUS_OPEN &&
        value.mode === (voucherSigner === undefined ? dvpn.POSITION_MODE_STREAM : dvpn.POSITION_MODE_VOUCHER) &&
        (voucherSigner === undefined || value.voucherSigner === voucherSigner) &&
        value.nodeOpenedAt === nodeOpenedAt &&
        value.escrow - used(value, now) >= minRoom,
    );
  }

  /** The address of the grant that an instruction must name; `undefined` for the owner, or when there is none. */
  async grantAddress(query: FindGrantQuery): Promise<Address | undefined> {
    if (query.signer === query.owner) return undefined;
    return (await this.findGrant(query))?.address;
  }

  /** Tells whether there is a valid grant. */
  async hasGrant(query: FindGrantQuery): Promise<boolean> {
    return (await this.findGrant(query)) !== undefined;
  }

  /** The lamports that an account with this many bytes has to hold. Whoever pays them gets them back when it is closed. */
  async rentOf(space: bigint, { signal }: Pick<FetchOptions, 'signal'> = {}): Promise<bigint> {
    const { commitment } = this.#source;
    const pending = this.#rpc.getMinimumBalanceForRentExemption(space, commitment && { commitment });
    return inStep(`fetching the rent of ${String(space)} bytes`, () => pending.send(abortable(signal)));
  }

  /** The account that holds all tokens of the program. */
  async vaultAddress(): Promise<Address> {
    const [config] = await dvpn.findConfigPda({ programAddress: this.network.programId });
    return this.associatedTokenAddress(config);
  }
}

/** The time in the clock account. */
export function clockTime({ data }: AccountInfo): bigint {
  if (data === undefined) throw new Error('the server has no clock account');
  return getI64Decoder().decode(data, CLOCK_TIME_OFFSET);
}

/** The subjects of a batch, as the instruction wants them behind its own accounts. */
export function remainingAccounts(subjects: readonly Address[]): readonly AccountMeta[] {
  return subjects.map((address) => ({ address, role: AccountRole.WRITABLE }));
}

function grantCovers(grant: dvpn.Grant, { owner, permission, signer }: FindGrantQuery, now: bigint): boolean {
  return (
    grant.granter === owner &&
    grant.grantee === signer &&
    (grant.permissions & permission) === permission &&
    (grant.expiresAt === 0n || now < grant.expiresAt)
  );
}

/** What the node can take already. A stream runs on also when nothing is redeemed. */
function used(channel: dvpn.Channel, now: bigint): bigint {
  if (channel.mode !== dvpn.POSITION_MODE_STREAM) return channel.redeemed;
  return streamAccrued({ ...channel, startedAt: channel.streamStartedAt }, now);
}
