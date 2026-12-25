import { getAddressDecoder, getAddressEncoder, getU32Decoder, getU64Decoder, isOffCurveAddress } from '@solana/kit';
import type { Address, ReadonlyUint8Array, TransactionSigner } from '@solana/kit';

import { isSmallOrder } from '../auth/ed25519.js';
import type { AccountInfo, FetchOptions, Keyed } from '../core/fetch.js';
import { TOKEN_2022_PROGRAM } from '../core/programs.js';
import * as dvpn from '../generated/dvpn/index.js';
import { CLOCK, clockTime, MintMismatchError, type Client, type FindGrantQuery } from '../program/client.js';
import { live } from '../program/program.js';
import { checkAmounts } from '../session/amounts.js';
import { checkNames, InvalidConfigError } from '../validate/validate.js';

const OF_PAYER = { minContextSlot: true, owner: true, rentPayer: true, signal: true, signer: true } as const;
const OF_CHANNEL: Names<ChannelQuery> = { ...OF_PAYER, allowAnother: true, escrow: true, node: true, terms: true };
const OF_SUBSCRIPTION: Names<SubscriptionQuery> = { ...OF_PAYER, maxPrice: true, plan: true };

const CHANNEL_ID_BYTES = 32;
// Nodes refuse a request that is 60 s off, so stop before that.
const MAX_CLOCK_SKEW_SECONDS = 50;
const MS_PER_SECOND = 1000;

// How a token account is laid out.
const TOKEN_AMOUNT_OFFSET = 64;
const TOKEN_DELEGATE_TAG_OFFSET = 72;
const TOKEN_DELEGATE_OFFSET = 76;
const TOKEN_STATE_OFFSET = 108;
const TOKEN_DELEGATED_AMOUNT_OFFSET = 121;
const TOKEN_ACCOUNT_BYTES = 165;
const TOKEN_STATE_INITIALIZED = 1;

/** The payment would fail or is not wanted. Nothing was signed or paid. */
export class CheckError extends Error {
  override readonly name = 'CheckError';
  /** The channels that can be used instead, for `channelExists`. */
  readonly channels: readonly Keyed<dvpn.Channel>[];
  readonly reason: CheckReason;
  /** The one that is there already, for `subscriptionExists` and `subscriptionRunning`. */
  readonly subscription: Keyed<dvpn.Subscription> | undefined;

  constructor(
    reason: CheckReason,
    message: string,
    { channels = [], subscription, ...options }: CheckErrorOptions = {},
  ) {
    super(message, options);
    this.channels = channels;
    this.reason = reason;
    this.subscription = subscription;
  }
}

/** Every field of a query: the compiler sees when one is missing here. */
type Names<TQuery> = Readonly<Record<keyof TQuery, true>>;

/** What a `CheckError` carries. */
export interface CheckErrorOptions extends ErrorOptions {
  readonly channels?: readonly Keyed<dvpn.Channel>[];
  readonly subscription?: Keyed<dvpn.Subscription>;
}

/** Why nothing should be paid now. */
export type CheckReason =
  | 'allowanceTooLow'
  | 'balanceTooLow'
  | 'channelExists'
  | 'clockWrong'
  | 'delegationTooLow'
  | 'escrowZero'
  | 'grantMissing'
  | 'nodeNotListed'
  | 'nodeNotLive'
  | 'paused'
  | 'planNotListed'
  | 'priceTooHigh'
  | 'providerNotListed'
  | 'subscriptionExists'
  | 'subscriptionRunning'
  | 'voucherKeyWeak';

/**
 * How a channel is paid: by vouchers of a key, or by time at the price of the node. A stream costs until its channel is
 * closed or empty, used or not, so close it right after use.
 *
 * A channel by vouchers has no highest price: only its escrow limits what is paid, and no check looks at the price per
 * GB. So compare the price in the signed metadata of the node with what you want to pay before you open one.
 */
export type ChannelTerms =
  | { readonly kind: 'stream'; /** The most to pay, in base units. */ readonly maxRatePerHour: bigint }
  | { readonly kind: 'voucher'; readonly voucherSigner: Address };

/** The channel that somebody wants to open. */
export interface ChannelQuery extends FetchOptions, Payer {
  /** Open one more although another one, paid in the same way, can still pay this node. */
  readonly allowAnother?: boolean;
  /** What to pay in, in base units. */
  readonly escrow: bigint;
  readonly node: Address;
  readonly terms: ChannelTerms;
}

/** The plan that somebody wants to buy. */
export interface SubscriptionQuery extends FetchOptions, Payer {
  /** The most to pay, in base units. */
  readonly maxPrice: bigint;
  /** A plan without a price can be given away only by its provider, or with a grant of the provider. */
  readonly plan: Address;
}

/** How a subscription is closed. */
export interface CloseSubscriptionOptions extends FetchOptions {
  /** Close it although its time is not over. The rest of what was paid is lost. Nothing is read then. */
  readonly evenIfRunning?: boolean;
}

/** Who pays, and who signs for it. */
export interface Payer {
  /** The signer, when it is not given. For another owner the signer needs a grant. */
  readonly owner?: Address;
  /** The signer, when it is not given. */
  readonly rentPayer?: TransactionSigner;
  readonly signer: TransactionSigner;
}

/** What an opening needs to know. */
export interface ChannelPlan {
  readonly channelId: ReadonlyUint8Array;
  readonly escrow: bigint;
  readonly grant: Address | undefined;
  readonly node: Address;
  readonly owner: Address;
  readonly rentPayer: TransactionSigner;
  readonly signer: TransactionSigner;
  readonly terms: dvpn.PositionTermsArgs;
}

/** What a subscription needs to know. */
export interface SubscriptionPlan {
  readonly grant: Address | undefined;
  readonly owner: Address;
  readonly plan: Keyed<dvpn.Plan>;
  readonly rentPayer: TransactionSigner;
  readonly signer: TransactionSigner;
}

/**
 * Proof that a payment was checked; only a check makes one. It stands for one payment: a channel opened twice from the
 * same check has the same address, and the program refuses the second.
 */
export class Checked<TPlan> {
  readonly #plan: TPlan;

  constructor(plan: TPlan) {
    this.#plan = plan;
  }

  get plan(): TPlan {
    return this.#plan;
  }
}

interface Funds {
  readonly amount: bigint;
  /** What the program holds for the owner. */
  readonly credit: bigint;
  readonly grant: Keyed<dvpn.Grant> | undefined;
}

interface TokenAccount {
  readonly amount: bigint;
  readonly delegate: Address | undefined;
  readonly delegatedAmount: bigint;
}

/** Makes every free check before a channel is opened and paid for. */
export async function checkChannel(client: Client, { ...query }: ChannelQuery): Promise<Checked<ChannelPlan>> {
  const { escrow, node: nodeAddress, signer } = query;
  checkNames(query, OF_CHANNEL);
  // A copy: what is checked here is what is paid by, also when the app changes its object meanwhile.
  const terms = { ...query.terms };
  const { owner = signer.address, rentPayer = signer } = query;
  if (escrow <= 0n) throw new CheckError('escrowZero', 'the escrow must be more than zero');
  checkAmounts({ escrow });
  if (!['stream', 'voucher'].includes(terms.kind)) throw new InvalidConfigError('terms.kind oneof=stream voucher');
  if (terms.kind === 'voucher') checkVoucherKey(terms.voucherSigner);
  else checkAmounts({ maxRatePerHour: terms.maxRatePerHour });

  const { programId } = client.network;
  const [configAddress] = await dvpn.findConfigPda({ programAddress: programId });
  const [userAddress] = await dvpn.findUserPda({ owner }, { programAddress: programId });
  const tokenAddress = await client.associatedTokenAddress(owner);
  const [clock, configInfo, nodeInfo, user, token] = await readAll(
    client,
    [CLOCK, configAddress, nodeAddress, userAddress, tokenAddress],
    query,
  );
  const now = checkClock(clock);
  const config = checkConfig(client, configInfo, dvpn.PAUSE_CHANNEL_OPENS);
  const node = checkNode(client.nodes.decode(nodeInfo).value, config, now);
  // Anybody can send SOL to the address. That makes no account of the user, and the program makes one there all the same.
  const credit = user.owner === programId ? client.users.decode(user).value.balance : 0n;

  const channelId = crypto.getRandomValues(new Uint8Array(CHANNEL_ID_BYTES));
  const [channel] = await dvpn.findChannelPda({ channelId, owner }, { programAddress: programId });
  const permission = dvpn.PERM_OPEN_CHANNEL;
  const grant = await checkGrant(client, { ...query, now, owner, permission, subjects: [nodeAddress, channel] });
  checkFunds({ amount: escrow, credit, grant }, configAddress, tokenAccount(client, token));

  const wireTerms = checkTerms(terms, node);
  if (query.allowAnother !== true) {
    const voucherSigner = terms.kind === 'voucher' ? terms.voucherSigner : undefined;
    const same = { node: nodeAddress, nodeOpenedAt: node.openedAt, now, owner, voucherSigner };
    const channels = await client.findOpenChannels({ ...same, ...fetchOptions(query) });
    if (channels.length > 0) throw new CheckError('channelExists', 'a channel is open already', { channels });
  }
  return new Checked({
    channelId,
    escrow,
    grant: grant?.address,
    node: nodeAddress,
    owner,
    rentPayer,
    signer,
    terms: wireTerms,
  });
}

/** Makes every free check before a subscription is opened and paid for. */
export async function checkSubscription(
  client: Client,
  { ...query }: SubscriptionQuery,
): Promise<Checked<SubscriptionPlan>> {
  checkNames(query, OF_SUBSCRIPTION);
  const { maxPrice, signer } = query;
  checkAmounts({ maxPrice });
  const { owner = signer.address, rentPayer = signer } = query;
  const plan = await client.plans.fetch(query.plan, fetchOptions(query));
  const { price, provider } = plan.value;
  if (plan.value.status !== dvpn.LISTING_STATUS_LISTED) throw new CheckError('planNotListed', 'the plan is not listed');
  if (price > maxPrice) throw tooHigh(price, maxPrice);

  const { programId } = client.network;
  const [configAddress] = await dvpn.findConfigPda({ programAddress: programId });
  const [subscription] = await dvpn.findSubscriptionPda({ owner, plan: plan.address }, { programAddress: programId });
  const tokenAddress = await client.associatedTokenAddress(owner);
  const [clock, configInfo, providerInfo, existing, token] = await readAll(
    client,
    [CLOCK, configAddress, provider, subscription, tokenAddress],
    query,
  );
  const now = checkClock(clock);
  checkConfig(client, configInfo, dvpn.PAUSE_SUBSCRIPTION_OPENS);
  const { owner: providerOwner, status } = client.providers.decode(providerInfo).value;
  if (status !== dvpn.LISTING_STATUS_LISTED) {
    throw new CheckError('providerNotListed', 'the provider is not listed');
  }
  // Anybody can send SOL to the address. That makes no subscription, and the program opens one there all the same.
  if (existing.owner === programId) throw alreadyThere(client.subscriptions.decode(existing), now);

  // The owner pays for a plan with a price; the provider gives away one without.
  const isFree = price === 0n;
  const grant = await checkGrant(client, {
    ...fetchOptions(query),
    now,
    owner: isFree ? providerOwner : owner,
    permission: isFree ? dvpn.PERM_OPEN_FREE_SUBSCRIPTION : dvpn.PERM_OPEN_SUBSCRIPTION,
    signer,
    subjects: isFree ? [provider, plan.address] : [plan.address, provider, subscription],
  });
  if (!isFree) checkFunds({ amount: price, credit: 0n, grant }, configAddress, tokenAccount(client, token));
  return new Checked({ grant: grant?.address, owner, plan, rentPayer, signer });
}

/** Refuses a subscription whose time is not over. Only the clock of the chain counts, not the one of this computer. */
export async function checkSubscriptionEnded(client: Client, address: Address, options: FetchOptions): Promise<void> {
  const [clock, info] = await readAll(client, [CLOCK, address], options);
  const subscription = client.subscriptions.decode(info);
  if (hasEnded(subscription, clockTime(clock))) return;
  throw new CheckError(
    'subscriptionRunning',
    `the subscription runs until ${endOf(subscription)}, and closing it gives nothing of the price back`,
    { subscription },
  );
}

function alreadyThere(subscription: Keyed<dvpn.Subscription>, now: bigint): CheckError {
  const end = endOf(subscription);
  const message = hasEnded(subscription, now)
    ? `the subscription to this plan ended at ${end}; close it, then a new one can be opened`
    : `a subscription to this plan runs until ${end}; use it: closing it gives nothing of the price back`;
  return new CheckError('subscriptionExists', message, { subscription });
}

/** Gives the time of the chain, after a look at how far the local clock is off. */
function checkClock(info: AccountInfo): bigint {
  const now = clockTime(info);
  const skew = Math.abs(Math.floor(Date.now() / MS_PER_SECOND) - Number(now));
  if (skew > MAX_CLOCK_SKEW_SECONDS) {
    throw new CheckError('clockWrong', `the local clock is ${String(skew)} s off the chain`);
  }
  return now;
}

function checkConfig(client: Client, info: AccountInfo, pause: number): dvpn.Config {
  const { value } = client.configs.decode(info);
  if (value.mint !== client.network.mint) throw new MintMismatchError(value.mint, client.network.mint);
  if ((value.pausedMask & pause) !== 0) throw new CheckError('paused', 'the program has paused this operation');
  return value;
}

/** The program takes from what it holds first, and the rest from the wallet: for a grantee through its delegation. */
function checkFunds(
  { amount, credit, grant }: Funds,
  programDelegate: Address,
  wallet: TokenAccount | undefined,
): void {
  if (grant !== undefined && grant.value.allowance < amount) {
    throw new CheckError('allowanceTooLow', `the grant allows ${String(grant.value.allowance)} of ${String(amount)}`);
  }
  // The program wants to see the account even when the credit is enough.
  if (wallet === undefined) throw new CheckError('balanceTooLow', 'the owner has no usable token account');
  const rest = amount > credit ? amount - credit : 0n;
  if (wallet.amount < rest) {
    throw new CheckError('balanceTooLow', `the wallet holds ${String(wallet.amount)} of ${String(rest)}`);
  }
  const delegated = wallet.delegate === programDelegate ? wallet.delegatedAmount : 0n;
  if (grant !== undefined && delegated < rest) {
    throw new CheckError('delegationTooLow', `the owner lets the program take ${String(delegated)} of ${String(rest)}`);
  }
}

async function checkGrant(
  client: Client,
  query: Omit<FindGrantQuery, 'signer'> & Pick<Payer, 'signer'>,
): Promise<Keyed<dvpn.Grant> | undefined> {
  const signer = query.signer.address;
  if (signer === query.owner) return undefined;
  const grant = await client.findGrant({ ...query, signer });
  if (grant === undefined) throw new CheckError('grantMissing', 'the signer has no right to do this');
  return grant;
}

function checkNode(node: dvpn.Node, config: dvpn.Config, now: bigint): dvpn.Node {
  if (node.status !== dvpn.LISTING_STATUS_LISTED) throw new CheckError('nodeNotListed', 'the node is not listed');
  if (!live(node, config, now)) throw new CheckError('nodeNotLive', 'the listing of the node has run out');
  return node;
}

function checkTerms(terms: ChannelTerms, { channelPricePerHour }: dvpn.Node): dvpn.PositionTermsArgs {
  if (terms.kind === 'voucher') return { __kind: 'Voucher', voucherSigner: terms.voucherSigner };
  if (channelPricePerHour > terms.maxRatePerHour) throw tooHigh(channelPricePerHour, terms.maxRatePerHour);
  return { __kind: 'Stream', expectedRatePerHour: channelPricePerHour };
}

/** The program refuses these keys too, but only after the fee is paid. */
function checkVoucherKey(key: Address): void {
  if (isOffCurveAddress(key) || isSmallOrder(getAddressEncoder().encode(key))) {
    throw new CheckError('voucherKeyWeak', 'the key for the vouchers is no usable public key');
  }
}

function endOf({ value }: Keyed<dvpn.Subscription>): string {
  return new Date(Number(value.expiresAt) * MS_PER_SECOND).toISOString();
}

function fetchOptions({ minContextSlot, signal }: FetchOptions): FetchOptions {
  return { minContextSlot, signal };
}

/** The program lets anybody close it from the second in which it ends. */
function hasEnded({ value }: Keyed<dvpn.Subscription>, now: bigint): boolean {
  return now >= value.expiresAt;
}

/** Reads accounts in one call, so that all are of the same moment. */
async function readAll<const TAddresses extends readonly Address[]>(
  client: Client,
  addresses: TAddresses,
  options: FetchOptions,
): Promise<{ readonly [TKey in keyof TAddresses]: AccountInfo }> {
  // There is exactly one for each address, or the read fails.
  return (await client.accountInfos(addresses, fetchOptions(options))) as {
    readonly [TKey in keyof TAddresses]: AccountInfo;
  };
}

/** What a wallet holds of the token; `undefined` when it has no usable account. */
function tokenAccount(client: Client, { data, owner }: AccountInfo): TokenAccount | undefined {
  if (data === undefined || owner !== TOKEN_2022_PROGRAM || data.length < TOKEN_ACCOUNT_BYTES) return undefined;
  if (getAddressDecoder().decode(data) !== client.network.mint) return undefined;
  if (data[TOKEN_STATE_OFFSET] !== TOKEN_STATE_INITIALIZED) return undefined;
  const hasDelegate = getU32Decoder().decode(data, TOKEN_DELEGATE_TAG_OFFSET) === 1;
  return {
    amount: getU64Decoder().decode(data, TOKEN_AMOUNT_OFFSET),
    delegate: hasDelegate ? getAddressDecoder().decode(data, TOKEN_DELEGATE_OFFSET) : undefined,
    delegatedAmount: getU64Decoder().decode(data, TOKEN_DELEGATED_AMOUNT_OFFSET),
  };
}

function tooHigh(price: bigint, most: bigint): CheckError {
  return new CheckError('priceTooHigh', `the price is ${String(price)}, more than ${String(most)}`);
}
