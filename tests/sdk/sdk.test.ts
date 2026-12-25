import {
  address,
  createNoopSigner,
  getAddressDecoder,
  getAddressEncoder,
  getBase16Encoder,
  isOption,
  isSome,
  type AccountMeta,
  type Address,
  type Decoder,
  type Instruction,
} from '@solana/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { causesOf } from '../../src/core/wrap-error.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { BatchNotSortedError } from '../../src/program/batch.js';
import { MintMismatchError } from '../../src/program/client.js';
import type { ChannelQuery, CheckError, CheckReason } from '../../src/sdk/check.js';
import { newSentinel, type Sentinel } from '../../src/sdk/sdk.js';
import { addressOf, FakeAccounts } from '../support/fake-accounts.js';

const ANY = addressOf(200);
const MINT = addressOf(3);
const NODE = addressOf(7);
const PLAN = addressOf(8);
const PROGRAM = addressOf(77);
const PROVIDER = addressOf(6);
const VOUCHER_KEY = getAddressDecoder().decode(new Uint8Array(32).fill(0x66).fill(0x58, 0, 1));
// eslint-disable-next-line sentinel/no-address -- the same on every network
const CLOCK = address('SysvarC1ock11111111111111111111111111111111');
// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_2022 = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
const SYSTEM = address('11111111111111111111111111111111');
const NOW = 1_800_000_000n;
const AT = { programAddress: PROGRAM };

const OWNER = createNoopSigner(addressOf(1));
const OTHER = createNoopSigner(addressOf(5));

let fake: FakeAccounts;
let sdk: Sentinel;

const zeros = (size: number): Uint8Array => new Uint8Array(size);

async function setConfig(change: Partial<dvpn.ConfigArgs> = {}): Promise<Address> {
  const [config] = await dvpn.findConfigPda(AT);
  const value = {
    authority: ANY,
    bump: 0,
    channelCloseGraceSeconds: 0,
    decimals: 6,
    feeBps: 0,
    feesAccrued: 0n,
    leaseCloseGraceSeconds: 0,
    minNodeBond: 0n,
    minProviderBond: 0n,
    mint: MINT,
    nodeListingTtlSeconds: 100,
    pausedMask: 0,
    pendingAuthority: ANY,
    reserved: zeros(64),
    treasury: ANY,
    unbondingSeconds: 0,
    vault: ANY,
    ...change,
  };
  fake.set(config, PROGRAM, dvpn.getConfigEncoder().encode(value));
  return config;
}

function setNode(change: Partial<dvpn.NodeArgs> = {}): void {
  const value = {
    bond: 0n,
    bump: 0,
    channelPricePerGb: 0n,
    channelPricePerHour: 40n,
    country: zeros(2),
    feesAccrued: 0n,
    leasePricePerHour: 0n,
    listedAt: NOW - 99n,
    nodeId: zeros(32),
    openedAt: 5n,
    owner: ANY,
    protocols: 0,
    rentRecipient: ANY,
    reserved: zeros(64),
    revenue: 0n,
    status: dvpn.LISTING_STATUS_LISTED,
    uri: zeros(128),
    uriLen: 0,
    ...change,
  };
  fake.set(NODE, PROGRAM, dvpn.getNodeEncoder().encode(value));
}

function setProvider(change: Partial<dvpn.ProviderArgs> = {}): void {
  const value = {
    balance: 0n,
    bond: 0n,
    bump: 0,
    feesAccrued: 0n,
    openedAt: 0n,
    openLeases: 0,
    openPlans: 0,
    owner: ANY,
    providerId: zeros(32),
    rentRecipient: ANY,
    reserved: zeros(64),
    revenue: 0n,
    status: dvpn.LISTING_STATUS_LISTED,
    uri: zeros(128),
    uriLen: 0,
    ...change,
  };
  fake.set(PROVIDER, PROGRAM, dvpn.getProviderEncoder().encode(value));
}

function setPlan(change: Partial<dvpn.PlanArgs> = {}): void {
  const value = {
    bump: 0,
    dataCapGb: 11,
    durationSeconds: 12,
    maxConnections: 13,
    planId: zeros(32),
    price: 500n,
    provider: PROVIDER,
    rentRecipient: ANY,
    reserved: zeros(32),
    status: dvpn.LISTING_STATUS_LISTED,
    ...change,
  };
  fake.set(PLAN, PROGRAM, dvpn.getPlanEncoder().encode(value));
}

async function setSubscription(change: Partial<dvpn.SubscriptionArgs> = {}): Promise<Address> {
  const [address] = await dvpn.findSubscriptionPda({ owner: OWNER.address, plan: PLAN }, AT);
  const value = {
    bump: 0,
    dataCapGb: 11,
    expiresAt: NOW + 12n,
    maxConnections: 13,
    openedAt: NOW,
    owner: OWNER.address,
    plan: PLAN,
    price: 500n,
    provider: PROVIDER,
    rentRecipient: ANY,
    reserved: zeros(32),
    ...change,
  };
  fake.set(address, PROGRAM, dvpn.getSubscriptionEncoder().encode(value));
  return address;
}

async function setUser(balance: bigint): Promise<void> {
  const [user] = await dvpn.findUserPda({ owner: OWNER.address }, AT);
  const value = { balance, bump: 0, openChannels: 0, owner: OWNER.address, rentRecipient: ANY, reserved: zeros(32) };
  fake.set(user, PROGRAM, dvpn.getUserEncoder().encode(value));
}

interface Wallet {
  readonly amount: bigint;
  readonly delegate?: Address;
  readonly delegated?: bigint;
  readonly mint?: Address;
  readonly program?: Address;
  readonly state?: number;
}

async function setWallet({ amount, delegate, delegated = 0n, mint = MINT, program, state = 1 }: Wallet): Promise<void> {
  const data = zeros(165);
  const view = new DataView(data.buffer);
  data.set(getAddressEncoder().encode(mint), 0);
  view.setBigUint64(64, amount, true);
  if (delegate) {
    view.setUint32(72, 1, true);
    data.set(getAddressEncoder().encode(delegate), 76);
  }
  data[108] = state;
  view.setBigUint64(121, delegated, true);
  fake.set(await sdk.read.associatedTokenAddress(OWNER.address), program ?? TOKEN_2022, data);
}

async function setGrant(permissions: bigint, allowance: bigint, target: Address): Promise<Address> {
  const seeds = { grantee: OTHER.address, granter: OWNER.address, target };
  const [grant] = await dvpn.findGrantPda(seeds, AT);
  const rest = { bump: 0, createdAt: 0n, expiresAt: 0n, rentRecipient: ANY, reserved: zeros(32) };
  fake.set(grant, PROGRAM, dvpn.getGrantEncoder().encode({ ...seeds, ...rest, allowance, permissions }));
  return grant;
}

function setClock(now: bigint): void {
  const data = zeros(40);
  new DataView(data.buffer).setBigInt64(32, now, true);
  fake.set(CLOCK, addressOf(4), data);
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Number(NOW) * 1000 });
  fake = new FakeAccounts();
  sdk = newSentinel({ network: { mint: MINT, name: 'devnet', programId: PROGRAM }, rpc: fake.rpc });
  setClock(NOW);
  await setConfig();
  setNode();
  setPlan();
  setProvider();
  await setWallet({ amount: 1000n });
  return () => vi.useRealTimers();
});

const channel = (change: Partial<ChannelQuery> = {}): ChannelQuery => ({
  escrow: 1000n,
  node: NODE,
  signer: OWNER,
  terms: { kind: 'voucher', voucherSigner: VOUCHER_KEY },
  ...change,
});

async function reasonOf(check: Promise<unknown>): Promise<CheckReason> {
  const error = await check.then(
    () => new Error('the check passed'),
    (reason: unknown) => reason,
  );
  expect(error).toMatchObject({ name: 'CheckError' });
  return (error as CheckError).reason;
}

const addressesOf = ({ accounts = [] }: Instruction): readonly Address[] =>
  (accounts as readonly AccountMeta[]).map((account) => account.address);

describe('T4/check-before-channel', () => {
  it('opens a channel that can be paid for', async () => {
    const checked = await sdk.user.checkChannel(channel());
    const instruction = await sdk.user.openChannel(checked);

    const parsed = dvpn.parseOpenChannelInstruction(
      instruction as Parameters<typeof dvpn.parseOpenChannelInstruction>[0],
    );
    expect(instruction.programAddress).toBe(PROGRAM);
    expect(parsed.accounts).toMatchObject({
      mint: { address: MINT },
      node: { address: NODE },
      owner: { address: OWNER.address },
      ownerToken: { address: await sdk.read.associatedTokenAddress(OWNER.address) },
      rentPayer: { address: OWNER.address },
      vault: { address: await sdk.read.vaultAddress() },
    });
    // The program's own address stands for an account that is left out.
    expect(parsed.accounts.grant?.address).toBe(PROGRAM);
    expect(parsed.data).toMatchObject({
      channelRentRecipient: OWNER.address,
      escrow: 1000n,
      terms: { __kind: 'Voucher', voucherSigner: VOUCHER_KEY },
      userRentRecipient: OWNER.address,
    });
  });

  it('one check stands for one channel', async () => {
    const checked = await sdk.user.checkChannel(channel());
    const first = await sdk.user.openChannel(checked);
    expect(await sdk.user.openChannel(checked)).toEqual(first);
    const second = await sdk.user.openChannel(await sdk.user.checkChannel(channel()));
    expect(addressesOf(second)).not.toEqual(addressesOf(first));
  });

  it.each<[CheckReason, () => unknown]>([
    ['paused', () => setConfig({ pausedMask: dvpn.PAUSE_CHANNEL_OPENS })],
    [
      'nodeNotListed',
      () => {
        setNode({ status: dvpn.LISTING_STATUS_DELISTED });
      },
    ],
    [
      'nodeNotLive',
      () => {
        setNode({ listedAt: NOW - 100n });
      },
    ],
    ['balanceTooLow', () => setWallet({ amount: 999n })],
    ['balanceTooLow', () => setWallet({ amount: 1000n, mint: ANY })],
    ['balanceTooLow', () => setWallet({ amount: 1000n, state: 2 })],
    ['balanceTooLow', () => setWallet({ amount: 1000n, program: ANY })],
    [
      'clockWrong',
      () => {
        setClock(NOW + 51n);
      },
    ],
    [
      'clockWrong',
      () => {
        setClock(NOW - 51n);
      },
    ],
  ])('stops: %s (T4/clock-off-before-payment, T4/node-delisted-before-payment)', async (reason, change) => {
    await change();
    expect(await reasonOf(sdk.user.checkChannel(channel()))).toBe(reason);
  });

  it('allows a clock that is a little off, and another operation that is paused', async () => {
    setClock(NOW - 50n);
    await setConfig({ pausedMask: dvpn.PAUSE_SUBSCRIPTION_OPENS });
    await expect(sdk.user.checkChannel(channel())).resolves.toBeDefined();
  });

  it('stops for an escrow of zero before any read', async () => {
    expect(await reasonOf(sdk.user.checkChannel(channel({ escrow: 0n })))).toBe('escrowZero');
    expect(fake.requests).toEqual([]);
  });

  it('refuses the token of another network', async () => {
    await setConfig({ mint: ANY });
    await expect(sdk.user.checkChannel(channel())).rejects.toThrow(MintMismatchError);
  });

  it('wants a token account even when the credit is enough', async () => {
    await setUser(1000n);
    fake.accounts.delete(await sdk.read.associatedTokenAddress(OWNER.address));
    expect(await reasonOf(sdk.user.checkChannel(channel()))).toBe('balanceTooLow');
  });

  it('refuses a voucher key that everybody can sign for', async () => {
    const keyOf = (first: number, middle: number, last: number): Address =>
      getAddressDecoder().decode(zeros(32).fill(middle).fill(first, 0, 1).fill(last, 31));
    const weak = [keyOf(0, 0, 0), keyOf(0, 0, 0x80), keyOf(1, 0, 0), keyOf(1, 0, 0x80)];
    for (const first of [0xec, 0xed, 0xee]) weak.push(keyOf(first, 0xff, 0x7f), keyOf(first, 0xff, 0xff));
    for (const text of [
      '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
      'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
    ]) {
      weak.push(getAddressDecoder().decode(getBase16Encoder().encode(text)));
    }
    const offCurve = (await dvpn.findConfigPda(AT))[0];
    for (const voucherSigner of [...weak, offCurve]) {
      const query = channel({ terms: { kind: 'voucher', voucherSigner } });
      expect(await reasonOf(sdk.user.checkChannel(query))).toBe('voucherKeyWeak');
    }
    expect(fake.requests).toEqual([]);
  });

  it('counts what the program holds for the owner', async () => {
    await setUser(600n);
    await setWallet({ amount: 400n });
    await expect(sdk.user.checkChannel(channel())).resolves.toBeDefined();
    await setWallet({ amount: 399n });
    expect(await reasonOf(sdk.user.checkChannel(channel()))).toBe('balanceTooLow');
  });

  it('pays by time at the price of the node, up to the given one', async () => {
    const stream = (maxRatePerHour: bigint): ChannelQuery => channel({ terms: { kind: 'stream', maxRatePerHour } });
    const { plan } = await sdk.user.checkChannel(stream(40n));
    expect(plan.terms).toEqual({ __kind: 'Stream', expectedRatePerHour: 40n });
    expect(await reasonOf(sdk.user.checkChannel(stream(39n)))).toBe('priceTooHigh');
  });

  it('finds the channel that is open already, of the same kind (T4/stream-open-already)', async () => {
    const value = {
      bump: 0,
      channelId: zeros(32),
      closeStartedAt: 0n,
      escrow: 10n,
      mode: dvpn.POSITION_MODE_VOUCHER,
      node: NODE,
      nodeOpenedAt: 5n,
      openedAt: 0n,
      opener: OWNER.address,
      owner: OWNER.address,
      ratePerHour: 0n,
      redeemed: 0n,
      rentRecipient: ANY,
      reserved: zeros(32),
      status: dvpn.POSITION_STATUS_OPEN,
      streamBase: 0n,
      streamStartedAt: 0n,
      voucherSigner: VOUCHER_KEY,
    };
    fake.set(addressOf(50), PROGRAM, dvpn.getChannelEncoder().encode(value));
    await expect(sdk.user.checkChannel(channel())).rejects.toMatchObject({
      channels: [{ address: addressOf(50) }],
      message: 'a channel is open already',
      reason: 'channelExists',
    });
    await expect(sdk.user.checkChannel(channel({ allowAnother: true }))).resolves.toBeDefined();
    // One by vouchers does not stand in the way of a stream, and the other way round.
    const terms = { kind: 'stream', maxRatePerHour: 40n } as const;
    await expect(sdk.user.checkChannel(channel({ terms }))).resolves.toBeDefined();
    const started = { ...value, mode: dvpn.POSITION_MODE_STREAM, ratePerHour: 40n, streamStartedAt: NOW };
    fake.set(addressOf(50), PROGRAM, dvpn.getChannelEncoder().encode(started));
    await expect(sdk.user.checkChannel(channel({ terms }))).rejects.toMatchObject({
      channels: [{ address: addressOf(50) }],
      reason: 'channelExists',
    });
    await expect(sdk.user.checkChannel(channel({ allowAnother: true, terms }))).resolves.toBeDefined();
    await expect(sdk.user.checkChannel(channel())).resolves.toBeDefined();
  });

  it('a failed search is an error and no permission to pay', async () => {
    fake.fault = ({ method }) => (method === 'getProgramAccounts' ? new Error('down') : undefined);
    await expect(sdk.user.checkChannel(channel())).rejects.toThrow('down');
  });
});

describe('T4/check-grant', () => {
  const asOther = channel({ owner: OWNER.address, signer: OTHER });

  it('needs the right, the allowance and the delegation', async () => {
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('grantMissing');
    await setGrant(dvpn.PERM_FUND_CHANNELS, 1000n, NODE);
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('grantMissing');
    await setGrant(dvpn.PERM_OPEN_CHANNEL, 999n, NODE);
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('allowanceTooLow');

    const grant = await setGrant(dvpn.PERM_OPEN_CHANNEL, 1000n, NODE);
    const config = await setConfig();
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('delegationTooLow');
    await setWallet({ amount: 1000n, delegate: ANY, delegated: 1000n });
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('delegationTooLow');
    await setWallet({ amount: 1000n, delegate: config, delegated: 999n });
    expect(await reasonOf(sdk.user.checkChannel(asOther))).toBe('delegationTooLow');

    await setWallet({ amount: 1000n, delegate: config, delegated: 1000n });
    const instruction = await sdk.user.openChannel(await sdk.user.checkChannel(asOther));
    expect(addressesOf(instruction)).toContain(grant);
    expect(addressesOf(instruction)).toContain(OWNER.address);
  });

  it.each([
    ['the plan', PLAN],
    ['its provider', PROVIDER],
    ['this one subscription', undefined],
  ])('buys a plan for the owner with a grant for %s', async (_, target) => {
    const [subscription] = await dvpn.findSubscriptionPda({ owner: OWNER.address, plan: PLAN }, AT);
    await setWallet({ amount: 500n, delegate: await setConfig(), delegated: 500n });
    const grant = await setGrant(dvpn.PERM_OPEN_SUBSCRIPTION, 500n, target ?? subscription);
    const query = { maxPrice: 500n, owner: OWNER.address, plan: PLAN, signer: OTHER };
    const instruction = await sdk.user.openSubscription(await sdk.user.checkSubscription(query));
    const { accounts } = dvpn.parseOpenSubscriptionInstruction(
      instruction as Parameters<typeof dvpn.parseOpenSubscriptionInstruction>[0],
    );
    expect(accounts).toMatchObject({
      grant: { address: grant },
      owner: { address: OWNER.address },
      signer: { address: OTHER.address },
      subscription: { address: subscription },
    });
  });
});

// The reason alone does not say how much is missing, or which of two things is wrong with the wallet.
describe('the text of a check', () => {
  const byOther = { owner: OWNER.address, signer: OTHER };

  it.each<[string, () => unknown, Partial<ChannelQuery>]>([
    [
      'the local clock is 51 s off the chain',
      () => {
        setClock(NOW + 51n);
      },
      {},
    ],
    ['the owner has no usable token account', () => setWallet({ amount: 1000n, state: 2 }), {}],
    ['the wallet holds 899 of 900', () => Promise.all([setUser(100n), setWallet({ amount: 899n })]), {}],
    ['the grant allows 999 of 1000', () => setGrant(dvpn.PERM_OPEN_CHANNEL, 999n, NODE), byOther],
    ['the owner lets the program take 0 of 1000', () => setGrant(dvpn.PERM_OPEN_CHANNEL, 1000n, NODE), byOther],
    ['the price is 40, more than 39', () => undefined, { terms: { kind: 'stream', maxRatePerHour: 39n } }],
    ['the escrow must be more than zero', () => undefined, { escrow: 0n }],
    ['the program has paused this operation', () => setConfig({ pausedMask: dvpn.PAUSE_CHANNEL_OPENS }), {}],
    ['the signer has no right to do this', () => undefined, byOther],
    [
      'the node is not listed',
      () => {
        setNode({ status: dvpn.LISTING_STATUS_DELISTED });
      },
      {},
    ],
    [
      'the listing of the node has run out',
      () => {
        setNode({ listedAt: NOW - 100n });
      },
      {},
    ],
    [
      'the key for the vouchers is no usable public key',
      () => undefined,
      { terms: { kind: 'voucher', voucherSigner: addressOf(0) } },
    ],
  ])('%s; and it names no channel', async (message, change, query) => {
    await change();
    await expect(sdk.user.checkChannel(channel(query))).rejects.toMatchObject({
      channels: [],
      message,
      name: 'CheckError',
    });
  });
});

describe('T4/check-before-subscription', () => {
  const query = { maxPrice: 500n, plan: PLAN, signer: OWNER };

  it('opens at the terms that were checked', async () => {
    const instruction = await sdk.user.openSubscription(await sdk.user.checkSubscription(query));
    const parsed = dvpn.parseOpenSubscriptionInstruction(
      instruction as Parameters<typeof dvpn.parseOpenSubscriptionInstruction>[0],
    );
    expect(parsed.data).toMatchObject({
      expectedDataCapGb: 11,
      expectedDurationSeconds: 12,
      expectedMaxConnections: 13,
      expectedPrice: 500n,
      subscriptionRentRecipient: OWNER.address,
    });
    expect(parsed.accounts).toMatchObject({
      ownerToken: { address: await sdk.read.associatedTokenAddress(OWNER.address) },
      provider: { address: PROVIDER },
      vault: { address: await sdk.read.vaultAddress() },
    });
  });

  it('names no token account for a free plan: the owner may have none', async () => {
    setPlan({ price: 0n });
    setProvider({ owner: OTHER.address });
    fake.accounts.delete(await sdk.read.associatedTokenAddress(OWNER.address));
    const checked = await sdk.user.checkSubscription({ ...query, maxPrice: 0n, owner: ANY, signer: OTHER });
    const parsed = dvpn.parseOpenSubscriptionInstruction(
      (await sdk.user.openSubscription(checked)) as Parameters<typeof dvpn.parseOpenSubscriptionInstruction>[0],
    );
    expect(parsed.accounts.ownerToken?.address).toBe(PROGRAM);
    expect(parsed.accounts.vault?.address).toBe(PROGRAM);
    expect(parsed.accounts.owner.address).toBe(ANY);
  });

  it.each<[CheckReason, () => unknown]>([
    ['paused', () => setConfig({ pausedMask: dvpn.PAUSE_SUBSCRIPTION_OPENS })],
    [
      'planNotListed',
      () => {
        setPlan({ status: dvpn.LISTING_STATUS_DELISTED });
      },
    ],
    [
      'priceTooHigh',
      () => {
        setPlan({ price: 501n });
      },
    ],
    [
      'providerNotListed',
      () => {
        setProvider({ status: dvpn.LISTING_STATUS_DELISTED });
      },
    ],
    ['balanceTooLow', () => setWallet({ amount: 499n })],
    ['subscriptionExists', () => setSubscription()],
    [
      'clockWrong',
      () => {
        setClock(NOW + 51n);
      },
    ],
  ])('stops: %s', async (reason, change) => {
    await change();
    expect(await reasonOf(sdk.user.checkSubscription(query))).toBe(reason);
  });

  it('lets only the provider give a free plan away', async () => {
    setPlan({ price: 0n });
    expect(await reasonOf(sdk.user.checkSubscription(query))).toBe('grantMissing');
    setProvider({ owner: OWNER.address });
    await expect(sdk.user.checkSubscription(query)).resolves.toBeDefined();
    const free = { ...query, signer: OTHER };
    await setGrant(dvpn.PERM_OPEN_SUBSCRIPTION, 0n, PLAN);
    expect(await reasonOf(sdk.user.checkSubscription(free))).toBe('grantMissing');
    await setGrant(dvpn.PERM_OPEN_FREE_SUBSCRIPTION, 0n, PLAN);
    await expect(sdk.user.checkSubscription(free)).resolves.toBeDefined();
  });

  it('does not count the balance for channels: the program pays a plan from the wallet only', async () => {
    await setUser(1000n);
    await setWallet({ amount: 0n });
    expect(await reasonOf(sdk.user.checkSubscription(query))).toBe('balanceTooLow');
  });
});

describe('the text of a check of a plan', () => {
  it.each<[string, () => unknown]>([
    [
      'the plan is not listed',
      () => {
        setPlan({ status: dvpn.LISTING_STATUS_DELISTED });
      },
    ],
    [
      'the provider is not listed',
      () => {
        setProvider({ status: dvpn.LISTING_STATUS_DELISTED });
      },
    ],
  ])('%s', async (message, change) => {
    await change();
    const check = sdk.user.checkSubscription({ maxPrice: 500n, plan: PLAN, signer: OWNER });
    await expect(check).rejects.toMatchObject({ message, name: 'CheckError' });
  });
});

describe('T4/subscription-that-exists', () => {
  const END = '2027-01-15T08:00:00.000Z';
  const query = { maxPrice: 500n, plan: PLAN, signer: OWNER };

  it('says until when it runs, and speaks of closing only when it is over', async () => {
    const address = await setSubscription({ expiresAt: NOW });
    const check = (): Promise<unknown> => sdk.user.checkSubscription(query);
    const subscription = { address, value: { expiresAt: NOW, price: 500n } };
    setClock(NOW - 1n);
    await expect(check()).rejects.toMatchObject({
      message: `a subscription to this plan runs until ${END}; use it: closing it gives nothing of the price back`,
      reason: 'subscriptionExists',
      subscription,
    });
    setClock(NOW);
    await expect(check()).rejects.toMatchObject({
      message: `the subscription to this plan ended at ${END}; close it, then a new one can be opened`,
      reason: 'subscriptionExists',
      subscription,
    });
  });
});

describe('T4/close-a-running-subscription', () => {
  const closing = async (change: object = {}): Promise<Instruction> => {
    const subscription = await setSubscription({ expiresAt: NOW });
    return sdk.user.closeSubscription({ rentRecipient: ANY, signer: OWNER, subscription, ...change });
  };

  it('is refused by the time of the chain, however far off this computer is', async () => {
    vi.setSystemTime(Number(NOW + 90_000n) * 1000);
    setClock(NOW - 1n);
    await expect(closing()).rejects.toMatchObject({
      message: 'the subscription runs until 2027-01-15T08:00:00.000Z, and closing it gives nothing of the price back',
      reason: 'subscriptionRunning',
      subscription: { value: { expiresAt: NOW } },
    });
    vi.setSystemTime(Number(NOW - 90_000n) * 1000);
    setClock(NOW);
    expect(addressesOf(await closing())).toContain(OWNER.address);
  });

  it('needs evenIfRunning, and reads nothing then', async () => {
    setClock(NOW - 1n);
    await expect(closing({ evenIfRunning: false })).rejects.toMatchObject({ reason: 'subscriptionRunning' });
    fake.requests.length = 0;
    const early = await closing({ evenIfRunning: true });
    expect(fake.requests).toEqual([]);
    setClock(NOW);
    expect(await closing()).toEqual(early);
    const { subscription } = dvpn.parseCloseSubscriptionInstruction(
      early as Parameters<typeof dvpn.parseCloseSubscriptionInstruction>[0],
    ).accounts;
    expect(await closing({ subscription: { address: subscription.address } })).toEqual(early);
  });

  it('gives no instruction when the time cannot be read', async () => {
    fake.accounts.delete(CLOCK);
    await expect(closing()).rejects.toThrow('the server has no clock account');
    fake.fault = () => new Error('down');
    await expect(closing()).rejects.toThrow('down');
  });

  it('takes no answer that is older than the caller allows', async () => {
    await expect(closing({ minContextSlot: 101n })).rejects.toMatchObject({ name: 'ServerBehindError' });
    await expect(closing({ signal: AbortSignal.abort(new Error('stopped')) })).rejects.toThrow('stopped');
  });
});

describe('T4/missing-limit-is-no-permission', () => {
  const stream = (maxRatePerHour: unknown): ChannelQuery =>
    channel({ terms: { kind: 'stream', maxRatePerHour: maxRatePerHour as bigint } });
  const plan = (maxPrice: unknown): Promise<unknown> =>
    sdk.user.checkSubscription({ maxPrice: maxPrice as bigint, plan: PLAN, signer: OWNER });

  it.each([undefined, null, Number.NaN, 1_000, '1000', -1n, 2n ** 64n])(
    '%s is refused before anything is asked',
    async (value) => {
      await expect(plan(value)).rejects.toThrow('maxPrice is not a bigint');
      await expect(sdk.user.checkChannel(stream(value))).rejects.toThrow('maxRatePerHour is not a bigint');
      if (value !== -1n) {
        const wrong = channel({ escrow: value as bigint });
        await expect(sdk.user.checkChannel(wrong)).rejects.toThrow(value === null ? 'more than zero' : 'escrow is not');
      }
      expect(fake.requests).toEqual([]);
    },
  );

  it('a limit of 0 is a limit', async () => {
    expect(await reasonOf(plan(0n))).toBe('priceTooHigh');
    expect(await reasonOf(sdk.user.checkChannel(stream(0n)))).toBe('priceTooHigh');
  });

  it('a limit that is changed during the check changes nothing', async () => {
    const terms = { kind: 'stream' as const, maxRatePerHour: 0n };
    const checking = sdk.user.checkChannel(channel({ terms }));
    terms.maxRatePerHour = 1_000_000n;
    expect(await reasonOf(checking)).toBe('priceTooHigh');
  });
});

describe('T4/sol-at-the-user-address', () => {
  it('stops no payment, and counts as no credit', async () => {
    const [user] = await dvpn.findUserPda({ owner: OWNER.address }, AT);
    fake.set(user, SYSTEM, zeros(0));
    await expect(sdk.user.checkChannel(channel())).resolves.toBeDefined();
    await setWallet({ amount: 999n });
    expect(await reasonOf(sdk.user.checkChannel(channel()))).toBe('balanceTooLow');
  });
});

describe('T4/query-changed-meanwhile', () => {
  it('a check of a channel goes by what it was given', async () => {
    const value = {
      bump: 0,
      channelId: zeros(32),
      closeStartedAt: 0n,
      escrow: 10n,
      mode: dvpn.POSITION_MODE_VOUCHER,
      node: NODE,
      nodeOpenedAt: 5n,
      openedAt: 0n,
      opener: OWNER.address,
      owner: OWNER.address,
      ratePerHour: 0n,
      redeemed: 0n,
      rentRecipient: ANY,
      reserved: zeros(32),
      status: dvpn.POSITION_STATUS_OPEN,
      streamBase: 0n,
      streamStartedAt: 0n,
      voucherSigner: VOUCHER_KEY,
    };
    fake.set(addressOf(50), PROGRAM, dvpn.getChannelEncoder().encode(value));
    const query = { ...channel() };
    const check = sdk.user.checkChannel(query);
    Object.assign(query, { allowAnother: true });
    expect(await reasonOf(check)).toBe('channelExists');
  });

  it('another signer does not take the place of the one without a grant', async () => {
    const forChannel = { ...channel({ owner: OWNER.address, signer: OTHER }) };
    const forPlan = { maxPrice: 500n, owner: OWNER.address, plan: PLAN, signer: OTHER };
    const checks = [sdk.user.checkChannel(forChannel), sdk.user.checkSubscription(forPlan)];
    for (const query of [forChannel, forPlan]) Object.assign(query, { signer: OWNER });
    expect(await Promise.all(checks.map(reasonOf))).toEqual(['grantMissing', 'grantMissing']);
  });

  it('a signal that is put in later does not stop a check of a plan', async () => {
    const query = { maxPrice: 500n, plan: PLAN, signer: OWNER };
    const check = sdk.user.checkSubscription(query);
    Object.assign(query, { signal: AbortSignal.abort(new Error('too late')) });
    await expect(check).resolves.toBeDefined();
  });
});

describe('T4/batch-changed-meanwhile', () => {
  const bill = (cumulativeAmount: bigint): dvpn.VoucherArgs => ({
    cumulativeAmount,
    signature: new Uint8Array(64).fill(Number(cumulativeAmount)),
  });
  const amounts = (): object => ({ amounts: [1n, 2n] });
  const vouchers = (): object => ({ vouchers: [bill(1n), bill(2n)] });
  const nothing = (): object => ({});

  it.each([
    ['fundChannels', 'user', amounts],
    ['fundLeases', 'operator', amounts],
    ['redeemChannelStreams', 'operator', nothing],
    ['redeemChannelVouchers', 'operator', vouchers],
    ['redeemLeaseStreams', 'operator', nothing],
    ['redeemLeaseVouchers', 'operator', vouchers],
    ['sweepNodeFees', 'operator', nothing],
    ['sweepProviderFees', 'operator', nothing],
  ] as const)('%s takes the lists as they were at the call', async (name, part, lists) => {
    const build = (sdk[part] as unknown as Record<string, (input: object) => Promise<Instruction>>)[name];
    if (build === undefined) throw new Error(`${name} is missing`);
    const newInput = (): Record<string, unknown> => ({
      node: NODE,
      owner: OWNER.address,
      provider: PROVIDER,
      signer: OWNER,
      subjects: [addressOf(10), addressOf(11)],
      treasury: ANY,
      ...lists(),
    });
    const wanted = await build(newInput());

    const replaced = newInput();
    const made = build(replaced);
    for (const list of Object.values(replaced)) if (Array.isArray(list)) list.reverse();
    expect(await made).toEqual(wanted);

    // A voucher is an object of its own in the list, and its signature another one.
    const filled = newInput();
    const madeOfFilled = build(filled);
    for (const voucher of (filled['vouchers'] ?? []) as { cumulativeAmount: bigint; signature: Uint8Array }[]) {
      voucher.cumulativeAmount = 9n;
      voucher.signature.fill(9);
    }
    expect(await madeOfFilled).toEqual(wanted);
  });
});

describe('T4/input-copied-at-the-call', () => {
  const id = (): Uint8Array => zeros(32);
  const one = { owner: OWNER.address, signer: OWNER };

  it('lists that a framework watches are taken like others', async () => {
    const [amounts, subjects] = [[1n], [addressOf(10)]];
    const watched = { amounts: new Proxy(amounts, {}), subjects: new Proxy(subjects, {}) };
    const wanted = await sdk.user.fundChannels({ ...one, amounts, subjects });
    expect(await sdk.user.fundChannels({ ...one, ...watched })).toEqual(wanted);

    const vouchers = [{ cumulativeAmount: 1n, signature: new Uint8Array(64).fill(1) }];
    const watchedVouchers = new Proxy(
      vouchers.map((voucher) => new Proxy(voucher, {})),
      {},
    );
    const redeem = { node: NODE, signer: OWNER, subjects };
    expect(await sdk.operator.redeemChannelVouchers({ ...redeem, vouchers: watchedVouchers })).toEqual(
      await sdk.operator.redeemChannelVouchers({ ...redeem, vouchers }),
    );
  });

  it('a list of 64-bit numbers is copied too', async () => {
    const subjects = [addressOf(10)];
    const amounts = BigUint64Array.of(1n);
    const made = sdk.user.fundChannels({ ...one, amounts: amounts as never, subjects });
    amounts.fill(9n);
    expect(await made).toEqual(await sdk.user.fundChannels({ ...one, amounts: [1n], subjects }));
  });

  it('the terms of a lease and the prices of a node are those of the call', async () => {
    const lease = { ...one, escrow: 1n, node: NODE, provider: PROVIDER };
    const newTerms = (): dvpn.PositionTermsArgs & object => ({ __kind: 'Stream', expectedRatePerHour: 1n });
    const terms = newTerms();
    const leaseId = Buffer.from(id());
    const madeLease = sdk.operator.openLease({ ...lease, leaseId, terms });
    Object.assign(terms, { expectedRatePerHour: 9n });
    leaseId.fill(9);
    expect(await madeLease).toEqual(await sdk.operator.openLease({ ...lease, leaseId: id(), terms: newTerms() }));

    const node = { ...one, bond: 1n, country: zeros(2), protocols: 1 };
    const newPrices = (): dvpn.NodePricesArgs => ({
      channelPricePerGb: 1n,
      channelPricePerHour: 1n,
      leasePricePerHour: 1n,
    });
    const [nodeId, prices, uri] = [id(), newPrices(), zeros(3)];
    const madeNode = sdk.operator.openNode({ ...node, nodeId, prices, uri });
    Object.assign(prices, { channelPricePerHour: 9n });
    nodeId.fill(9);
    uri.fill(9);
    expect(await madeNode).toEqual(
      await sdk.operator.openNode({ ...node, nodeId: id(), prices: newPrices(), uri: zeros(3) }),
    );
  });

  it('a signer stays the object that it is', async () => {
    const signer = { ...OWNER };
    const { accounts = [] } = await sdk.user.fundChannels({ ...one, amounts: [1n], signer, subjects: [addressOf(10)] });
    const signers = accounts.flatMap((account) => ('signer' in account ? [account.signer] : []));
    expect(signers).toHaveLength(1);
    expect(signers[0]).toBe(signer);
  });
});

describe('T4/unknown-field-of-a-change', () => {
  it.each([
    ['setParams', () => sdk.admin.setParams({ authority: OWNER, feeBp: 1 } as never)],
    ['updateGrant', () => sdk.user.updateGrant({ allowence: 1n, grant: ANY, signer: OWNER } as never)],
    ['updateNode', () => sdk.operator.updateNode({ node: NODE, price: 1n, signer: OWNER } as never)],
    [
      'updatePlan',
      () => sdk.operator.updatePlan({ plan: PLAN, prices: 1n, provider: PROVIDER, signer: OWNER } as never),
    ],
    [
      'updateProvider',
      () => sdk.operator.updateProvider({ provider: PROVIDER, signer: OWNER, url: zeros(0) } as never),
    ],
  ])('%s refuses it', async (_, change) => {
    await expect(change()).rejects.toThrow('is not known');
  });

  it('a grant beside the signer is known', async () => {
    const [grant, one] = [ANY, { grant: ANY, signer: OWNER }];
    await expect(sdk.operator.updateNode({ ...one, node: NODE })).resolves.toBeDefined();
    await expect(sdk.operator.updatePlan({ ...one, plan: PLAN, provider: PROVIDER })).resolves.toBeDefined();
    await expect(sdk.operator.updateProvider({ ...one, provider: PROVIDER })).resolves.toBeDefined();
    await expect(sdk.user.updateGrant({ grant, signer: OWNER })).resolves.toBeDefined();
    await expect(sdk.admin.setParams({ authority: OWNER, config: ANY })).resolves.toBeDefined();
  });
});

/** Each check of a payment by somebody else, so that a grant is read too. */
describe('T4/check-passes-on-stop-and-slot', () => {
  const byOther = { owner: OWNER.address, signer: OTHER };

  async function readyForOther(): Promise<readonly [string, number, (options: object) => Promise<unknown>][]> {
    const config = await setConfig();
    await setWallet({ amount: 1000n, delegate: config, delegated: 1000n });
    await setGrant(dvpn.PERM_OPEN_CHANNEL | dvpn.PERM_OPEN_SUBSCRIPTION, 1000n, NODE);
    await setGrant(dvpn.PERM_OPEN_SUBSCRIPTION, 1000n, PLAN);
    const plan = { ...byOther, maxPrice: 500n, plan: PLAN };
    return [
      ['a channel', 3, (options) => sdk.user.checkChannel(channel({ ...byOther, ...options }))],
      ['a subscription', 3, (options) => sdk.user.checkSubscription({ ...plan, ...options })],
    ];
  }

  it('each read of a check asks for the slot of the caller', async () => {
    for (const [what, reads, check] of await readyForOther()) {
      fake.requests.length = 0;
      await check({ minContextSlot: 77n });
      const slots = fake.requests.map(({ config }) => config.minContextSlot);
      expect([what, slots]).toEqual([what, Array.from({ length: reads }, () => 77)]);
    }
  });

  it('a stop during any read ends the check before the next one', async () => {
    for (const [what, reads, check] of await readyForOther()) {
      for (let last = 1; last < reads; last += 1) {
        const stop = new AbortController();
        const reason = new Error('enough');
        fake.requests.length = 0;
        fake.fault = () => {
          if (fake.requests.length === last) stop.abort(reason);
          return undefined;
        };
        const error = await check({ signal: stop.signal }).then(
          () => undefined,
          (found: unknown) => found,
        );
        expect([what, last, fake.requests.length]).toEqual([what, last, last]);
        expect(causesOf(error)).toContain(reason);
      }
    }
  });

  it('closing a subscription asks for the slot too, and stops', async () => {
    const subscription = await setSubscription({ expiresAt: NOW });
    const input = { rentRecipient: ANY, signer: OWNER, subscription };
    await sdk.user.closeSubscription({ ...input, minContextSlot: 77n });
    expect(fake.requests.map(({ config }) => config.minContextSlot)).toEqual([77]);
    const signal = AbortSignal.abort(new Error('enough'));
    await expect(sdk.user.closeSubscription({ ...input, signal })).rejects.toThrow('enough');
  });
});

describe('T4/delegation-taken-back', () => {
  it('counts for nothing, although the account still names the program', async () => {
    const config = await setConfig();
    await setGrant(dvpn.PERM_OPEN_CHANNEL, 1000n, NODE);
    await setWallet({ amount: 1000n, delegate: config, delegated: 1000n });
    const account = await sdk.read.associatedTokenAddress(OWNER.address);
    const data = new Uint8Array(fake.accounts.get(account)?.data ?? []);
    const byOther = channel({ owner: OWNER.address, signer: OTHER });
    await expect(sdk.user.checkChannel(byOther)).resolves.toBeDefined();
    // The mark that says whether there is a delegate.
    data[72] = 0;
    fake.set(account, TOKEN_2022, data);
    expect(await reasonOf(sdk.user.checkChannel(byOther))).toBe('delegationTooLow');
  });
});

describe('T10/every-instruction-has-one-place', () => {
  it('has all 47, each one once', () => {
    const makers = ({ admin, operator, user }: Sentinel): readonly string[] =>
      [admin, operator, user].flatMap((part) => Object.keys(part)).filter((name) => !name.startsWith('check'));
    const names = makers(sdk).map((name) => (name === 'withdrawBalance' ? 'withdrawUserBalance' : name));
    const all = Object.keys(dvpn)
      .map((name) => /^get(\w+)InstructionDataEncoder$/.exec(name)?.[1])
      .filter((name) => name !== undefined)
      .map((name) => name.charAt(0).toLowerCase() + name.slice(1));
    expect(all).toHaveLength(47);
    expect([...names].sort()).toEqual([...all].sort());
  });
});

describe('T1/sdk-fills-in', () => {
  it('lets the signer pay the rent and gives it back to who paid', async () => {
    const plan = { dataCapGb: 1, durationSeconds: 2, maxConnections: 3, planId: zeros(32), price: 4n };
    const recipientOf = async (rentPayer?: typeof OTHER): Promise<Address> => {
      const input = { ...plan, provider: PROVIDER, signer: OWNER, ...(rentPayer && { rentPayer }) };
      const { data = zeros(0) } = await sdk.operator.openPlan(input);
      return dvpn.getOpenPlanInstructionDataDecoder().decode(data).planRentRecipient;
    };
    expect(await recipientOf()).toBe(OWNER.address);
    expect(await recipientOf(OTHER)).toBe(OTHER.address);
  });

  it('takes the real signer when the rent payer turns out to be the same address', async () => {
    // Sender.rentPayer gives the user back when no paymaster pays, and an app makes a stand-in of any address.
    const plan = { dataCapGb: 1, durationSeconds: 2, maxConnections: 3, planId: zeros(32), price: 4n };
    const input = { ...plan, provider: PROVIDER, rentPayer: createNoopSigner(OWNER.address), signer: OWNER };
    const { accounts = [] } = await sdk.operator.openPlan(input);
    const signers = accounts.flatMap((account) => ('signer' in account ? [account.signer] : []));
    expect(signers.length).toBeGreaterThan(1);
    expect(signers.every((one) => one === OWNER)).toBe(true);
  });

  it('gives every opening a rent recipient', async () => {
    const id = zeros(32);
    const common = { owner: OWNER.address, provider: PROVIDER, signer: OWNER };
    const prices = { channelPricePerGb: 1n, channelPricePerHour: 1n, leasePricePerHour: 1n };
    const made = await Promise.all([
      sdk.operator.openNode({
        ...common,
        bond: 1n,
        country: zeros(2),
        nodeId: id,
        prices,
        protocols: 1,
        uri: zeros(0),
      }),
      sdk.operator.openProvider({ owner: OWNER.address, signer: OWNER, bond: 1n, providerId: id, uri: zeros(0) }),
      sdk.operator.openLease({
        ...common,
        escrow: 1n,
        leaseId: id,
        node: NODE,
        terms: { __kind: 'Voucher', voucherSigner: VOUCHER_KEY },
      }),
      sdk.operator.closeNode({
        node: NODE,
        nodeUnbonding: ANY,
        owner: OWNER.address,
        rentRecipient: ANY,
        signer: OWNER,
      }),
      sdk.operator.closeProvider({ ...common, providerUnbonding: ANY, rentRecipient: ANY }),
      sdk.user.openGrant({ allowance: 0n, expiresAt: 0n, grantee: ANY, granter: OWNER, permissions: 1n, target: ANY }),
    ]);
    const wanted = Buffer.from(getAddressEncoder().encode(OWNER.address));
    for (const { data = zeros(0), programAddress } of made) {
      expect(programAddress).toBe(PROGRAM);
      expect(Buffer.from(data).subarray(-32)).toEqual(wanted);
    }
  });

  it('puts the accounts of a batch behind the others, sorted', async () => {
    const subjects = [addressOf(10), addressOf(11)];
    const input = { amounts: [1n, 2n], owner: OWNER.address, signer: OWNER };
    expect(addressesOf(await sdk.user.fundChannels({ ...input, subjects })).slice(-2)).toEqual(subjects);
    await expect(sdk.user.fundChannels({ ...input, subjects: [...subjects].reverse() })).rejects.toThrow(
      BatchNotSortedError,
    );
  });

  it('leaves alone what a change does not name', async () => {
    const { admin, operator, user } = sdk;
    const [node, plan, grant, one] = [NODE, PLAN, ANY, { signer: OWNER }];
    const of = async <T>(made: Promise<Instruction>, decoder: Decoder<T>): Promise<T> =>
      decoder.decode((await made).data ?? zeros(0));

    const changed = await Promise.all([
      of(operator.updateNode({ ...one, node, country: zeros(2) }), dvpn.getUpdateNodeInstructionDataDecoder()),
      of(
        operator.updatePlan({ ...one, plan, price: 5n, provider: PROVIDER }),
        dvpn.getUpdatePlanInstructionDataDecoder(),
      ),
      of(operator.updateProvider({ ...one, provider: PROVIDER }), dvpn.getUpdateProviderInstructionDataDecoder()),
      of(user.updateGrant({ ...one, allowance: 0n, grant }), dvpn.getUpdateGrantInstructionDataDecoder()),
      of(admin.setParams({ authority: OWNER, feeBps: 0 }), dvpn.getSetParamsInstructionDataDecoder()),
    ]);
    const given = changed.map((data) =>
      Object.entries(data).flatMap(([name, value]) => (isOption(value) && isSome(value) ? [name] : [])),
    );
    expect(given).toEqual([['country'], ['price'], [], ['allowance'], ['feeBps']]);
  });
});
