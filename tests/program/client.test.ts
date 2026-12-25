import { AccountRole, address, generateKeyPairSigner, type Address } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InvalidAccountError, ServerBehindError } from '../../src/core/fetch.js';
import { findAssociatedTokenAddress } from '../../src/core/pda.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { sortedUniqueSubjects } from '../../src/program/batch.js';
import * as program from '../../src/program/client.js';
import { PERMS_NODE } from '../../src/program/program.js';
import { UnknownNetworkError, type Network } from '../../src/version/version.js';
import { addressOf, FakeAccounts } from '../support/fake-accounts.js';

const ANY = addressOf();
const NODE = addressOf(7);
const OPERATOR = addressOf(5);
const OWNER = addressOf(1);
const PROGRAM = addressOf(77);
const VOUCHER_KEY = addressOf(9);
const NETWORK: Network = { mint: addressOf(1), name: 'devnet', programId: PROGRAM };

let client: program.Client;
let fake: FakeAccounts;

beforeEach(() => {
  fake = new FakeAccounts();
  client = new program.Client({ network: NETWORK, rpc: fake.rpc });
});

afterEach(() => {
  vi.useRealTimers();
});

const grantOf = async (target: Address): Promise<Address> =>
  (await dvpn.findGrantPda({ grantee: OPERATOR, granter: OWNER, target }, { programAddress: PROGRAM }))[0];

async function setGrant(target: Address, change: Partial<dvpn.GrantArgs> = {}, holder = PROGRAM): Promise<Address> {
  const address = await grantOf(target);
  const grant = {
    allowance: 0n,
    bump: 0,
    createdAt: 0n,
    expiresAt: 0n,
    grantee: OPERATOR,
    granter: OWNER,
    permissions: dvpn.PERM_LIST_NODE,
    rentRecipient: ANY,
    reserved: new Uint8Array(32),
    target,
    ...change,
  };
  fake.set(address, holder, dvpn.getGrantEncoder().encode(grant));
  return address;
}

describe('Client.chainTime (T1/chain-time)', () => {
  // eslint-disable-next-line sentinel/no-address -- the same on every network
  const CLOCK = address('SysvarC1ock11111111111111111111111111111111');

  beforeEach(() => {
    // Slot, start of the epoch, epoch, next epoch, time: each has another value.
    const data = new Uint8Array(40);
    [7n, 1_000n, 8n, 9n, 1_800_000_000n].forEach((value, index) => {
      new DataView(data.buffer).setBigInt64(index * 8, value, true);
    });
    fake.set(CLOCK, addressOf(4), data);
  });

  it('gives the time of the chain, however far off this computer is', async () => {
    vi.useFakeTimers({ now: 0 });
    expect(await client.chainTime()).toBe(1_800_000_000n);
  });

  it('takes no answer that is older than the caller allows, and stops with the signal', async () => {
    expect(await client.chainTime({ minContextSlot: 100n })).toBe(1_800_000_000n);
    await expect(client.chainTime({ minContextSlot: 101n })).rejects.toBeInstanceOf(ServerBehindError);
    const signal = AbortSignal.abort(new Error('stopped'));
    await expect(client.chainTime({ signal })).rejects.toThrow('stopped');
  });

  it('is an error when the server has no clock, and never the time of this computer', async () => {
    fake.accounts.delete(CLOCK);
    await expect(client.chainTime()).rejects.toThrow('the server has no clock account');
  });
});

describe('Client.createTokenAccount', () => {
  it('asks the associated token program, idempotently, with the payer as signer', async () => {
    const payer = await generateKeyPairSigner();
    const { accounts, data, programAddress } = await client.createTokenAccount(OWNER, payer);
    // eslint-disable-next-line sentinel/no-address -- the same on every network
    const tokenProgram = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
    // eslint-disable-next-line sentinel/no-address -- the same on every network
    const associated = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
    const [token] = await findAssociatedTokenAddress({ mint: NETWORK.mint, owner: OWNER, tokenProgram });
    expect(programAddress).toBe(associated);
    expect(data).toEqual(Uint8Array.of(1));
    expect(accounts).toEqual([
      { address: payer.address, role: AccountRole.WRITABLE_SIGNER, signer: payer },
      { address: token, role: AccountRole.WRITABLE },
      { address: OWNER, role: AccountRole.READONLY },
      { address: NETWORK.mint, role: AccountRole.READONLY },
      { address: addressOf(), role: AccountRole.READONLY },
      { address: tokenProgram, role: AccountRole.READONLY },
    ]);
  });
});

describe('Client.rentOf', () => {
  it('asks the server with the commitment of the client', async () => {
    expect(await client.rentOf(165n)).toBe(1_234_567n);
    const finalized = new program.Client({ commitment: 'finalized', network: NETWORK, rpc: fake.rpc });
    await finalized.rentOf(200n);
    expect(fake.requests).toMatchObject([
      { config: { commitment: 'confirmed' }, method: 'getMinimumBalanceForRentExemption', target: 165 },
      { method: 'getMinimumBalanceForRentExemption', target: 200 },
    ]);
    // Kit adds `confirmed` by itself, and leaves out `finalized`, which is what a server does without a word.
    expect(fake.requests[1]?.config).not.toMatchObject({ commitment: 'confirmed' });
  });

  it('says what failed, and stops with the signal', async () => {
    fake.fault = () => new Error('gone');
    await expect(client.rentOf(165n)).rejects.toThrow('fetching the rent of 165 bytes: gone');
    fake.fault = () => undefined;
    await expect(client.rentOf(165n, { signal: AbortSignal.abort(new Error('enough')) })).rejects.toThrow('enough');
  });
});

const query = (...subjects: readonly Address[]): program.FindGrantQuery => ({
  owner: OWNER,
  permission: dvpn.PERM_LIST_NODE,
  signer: OPERATOR,
  subjects,
});

async function setConfig(mint: Address): Promise<Address> {
  const [address] = await dvpn.findConfigPda({ programAddress: PROGRAM });
  const config = {
    authority: ANY,
    bump: 0,
    channelCloseGraceSeconds: 0,
    decimals: 6,
    feeBps: 0,
    feesAccrued: 0n,
    leaseCloseGraceSeconds: 0,
    minNodeBond: 0n,
    minProviderBond: 0n,
    mint,
    nodeListingTtlSeconds: 0,
    pausedMask: 0,
    pendingAuthority: ANY,
    reserved: new Uint8Array(64),
    treasury: OPERATOR,
    unbondingSeconds: 0,
    vault: ANY,
  };
  fake.set(address, PROGRAM, dvpn.getConfigEncoder().encode(config));
  return address;
}

describe('T1/go/program/client/TestClient_Config', () => {
  it('reads the settings and compares the mint', async () => {
    await setConfig(NETWORK.mint);
    expect(await client.config()).toMatchObject({ mint: NETWORK.mint, treasury: OPERATOR });
    await expect(client.checkMint()).resolves.toBeUndefined();

    await setConfig(OPERATOR);
    await expect(client.checkMint()).rejects.toThrow(program.MintMismatchError);
  });

  it('refuses an unknown network', () => {
    const network = { ...NETWORK, name: 'main' as Network['name'] };
    expect(() => new program.Client({ network, rpc: fake.rpc })).toThrow(UnknownNetworkError);
  });
});

describe('T1/go/program/client/TestClient_FindGrant', () => {
  it('finds a grant for the subject with the permission', async () => {
    expect(await client.findGrant(query(NODE))).toBeUndefined();

    const address = await setGrant(NODE);
    expect(await client.findGrant(query(NODE))).toMatchObject({ address, slot: 100n, value: { target: NODE } });
    expect(await client.findGrant(query(addressOf(8)))).toBeUndefined();
    expect(await client.findGrant({ ...query(NODE), permission: dvpn.PERM_UPDATE_NODE })).toBeUndefined();
    expect(await client.findGrant({ ...query(NODE), permission: PERMS_NODE })).toBeUndefined();
  });

  it('takes a grant for every subject too', async () => {
    const address = await setGrant(ANY);
    expect((await client.findGrant(query(NODE)))?.address).toBe(address);
    const { subjects, ...without } = query();
    expect(subjects).toEqual([]);
    expect(await client.hasGrant(without)).toBe(true);
  });

  it('does not trust the names in a grant blindly', async () => {
    await setGrant(NODE, { grantee: NODE });
    expect(await client.hasGrant(query(NODE))).toBe(false);
    await setGrant(NODE, { granter: NODE });
    expect(await client.hasGrant(query(NODE))).toBe(false);
  });

  it('never takes a failed read for "none"', async () => {
    fake.fault = () => new Error('no answer');
    await expect(client.findGrant(query(NODE))).rejects.toThrow('no answer');
    await expect(client.hasGrant(query(NODE))).rejects.toThrow('no answer');
    await expect(client.grantAddress(query(NODE))).rejects.toThrow('no answer');
  });

  it('says when a grant cannot be decoded or the server is behind', async () => {
    fake.set(await grantOf(NODE), PROGRAM, new Uint8Array(201));
    await expect(client.findGrant(query(NODE))).rejects.toThrow(InvalidAccountError);
    await expect(client.findGrant({ ...query(), minContextSlot: 101n })).rejects.toThrow(ServerBehindError);
  });
});

describe('T1/go/program/client/TestClient_FindGrant_ExpiredOrForeignAccountAbsent', () => {
  it('skips an expired grant and an account of another program', async () => {
    await setGrant(ANY, { expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 3600n });
    expect(await client.findGrant(query())).toBeUndefined();
    await setGrant(ANY, {}, OWNER);
    expect(await client.findGrant(query())).toBeUndefined();
  });
});

describe('T1/grant-expiry-chain-time', () => {
  it('is judged by the time passed in, with the local clock one hour off', async () => {
    const chain = 1_800_000_000n;
    await setGrant(ANY, { expiresAt: chain + 60n });
    vi.useFakeTimers({ now: Number(chain + 3600n) * 1000, toFake: ['Date'] });
    expect(await client.hasGrant(query())).toBe(false);
    expect(await client.hasGrant({ ...query(), now: chain })).toBe(true);
    expect(await client.hasGrant({ ...query(), now: chain + 59n })).toBe(true);
    expect(await client.hasGrant({ ...query(), now: chain + 60n })).toBe(false);

    vi.setSystemTime(Number(chain - 3600n) * 1000);
    expect(await client.hasGrant(query())).toBe(true);
    expect(await client.hasGrant({ ...query(), now: chain + 60n })).toBe(false);
  });
});

describe('T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone', () => {
  it('asks nothing for the owner', async () => {
    expect(await client.grantAddress({ ...query(), signer: OWNER })).toBeUndefined();
    expect(fake.requests).toHaveLength(0);

    const address = await setGrant(ANY, { permissions: PERMS_NODE });
    expect(await client.grantAddress({ ...query(), permission: PERMS_NODE })).toBe(address);
    expect(await client.grantAddress({ ...query(), permission: dvpn.PERM_OPEN_LEASE })).toBeUndefined();
  });
});

describe('T1/go/program/client/TestClient_RemainingAccounts_WritableNonSigners', () => {
  it('lets the program write to each one, and asks for no signature', () => {
    const subjects = sortedUniqueSubjects([addressOf(3), addressOf(1), addressOf(2)]);
    const want = subjects.map((address) => ({ address, role: AccountRole.WRITABLE }));
    expect(program.remainingAccounts(subjects)).toEqual(want);
  });
});

function channel(change: Partial<dvpn.ChannelArgs> = {}): Uint8Array {
  const args = {
    bump: 0,
    channelId: new Uint8Array(32),
    closeStartedAt: 0n,
    escrow: 100n,
    mode: dvpn.POSITION_MODE_VOUCHER,
    node: NODE,
    nodeOpenedAt: 50n,
    openedAt: 60n,
    opener: OWNER,
    owner: OWNER,
    ratePerHour: 0n,
    redeemed: 40n,
    rentRecipient: OWNER,
    reserved: new Uint8Array(32),
    status: dvpn.POSITION_STATUS_OPEN,
    streamBase: 0n,
    streamStartedAt: 0n,
    voucherSigner: VOUCHER_KEY,
    ...change,
  };
  return new Uint8Array(dvpn.getChannelEncoder().encode(args));
}

const channelQuery: program.OpenChannelQuery = {
  node: NODE,
  nodeOpenedAt: 50n,
  owner: OWNER,
  voucherSigner: VOUCHER_KEY,
};

describe('T1/find-open-channels', () => {
  it('finds the one that can pay and asks the server for owner and node', async () => {
    fake.set(addressOf(20), PROGRAM, channel());
    const found = await client.findOpenChannels(channelQuery);
    expect(found).toMatchObject([{ address: addressOf(20), slot: 100n, value: { escrow: 100n, redeemed: 40n } }]);
    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.config.filters).toMatchObject([
      { memcmp: { offset: 0 } },
      { memcmp: { bytes: OWNER, offset: 40 } },
      { memcmp: { bytes: NODE, offset: 72 } },
      { dataSize: 299 },
    ]);
  });

  it.each([
    ['of another owner', { owner: OPERATOR }],
    ['to another node', { node: OPERATOR }],
    ['with another voucher signer', { voucherSigner: OPERATOR }],
    ['that is closing', { status: dvpn.POSITION_STATUS_CLOSING }],
    ['that is a stream', { mode: dvpn.POSITION_MODE_STREAM }],
    ['from before the node was opened again', { nodeOpenedAt: 49n }],
    ['that is used up', { redeemed: 100n }],
  ])('never offers one %s', async (_, change) => {
    fake.set(addressOf(20), PROGRAM, channel(change));
    expect(await client.findOpenChannels(channelQuery)).toEqual([]);
  });

  it('finds a stream only when streams are asked for, as long as its time leaves something', async () => {
    // 100 in all, 10 before second 1000, then 60 an hour: 90 are left at 1000, 30 an hour later, none after 1.5 hours.
    const mode = dvpn.POSITION_MODE_STREAM;
    const running = {
      mode,
      ratePerHour: 60n,
      streamBase: 10n,
      streamStartedAt: 1_000n,
      voucherSigner: address('11111111111111111111111111111111'),
    };
    fake.set(addressOf(20), PROGRAM, channel());
    fake.set(addressOf(21), PROGRAM, channel(running));
    const at = (now: bigint, minRoom?: bigint) =>
      client.findOpenChannels({ ...channelQuery, minRoom, now, voucherSigner: undefined });
    expect(await at(1_000n, 90n)).toMatchObject([{ address: addressOf(21) }]);
    expect(await at(4_600n, 30n)).toHaveLength(1);
    expect(await at(4_600n, 31n)).toHaveLength(0);
    expect(await at(6_399n)).toHaveLength(1);
    expect(await at(6_400n)).toHaveLength(0);
    // The clock of this computer, when no time is given: long after the end.
    expect(await client.findOpenChannels({ ...channelQuery, voucherSigner: undefined })).toEqual([]);
    expect(await client.findOpenChannels(channelQuery)).toMatchObject([{ address: addressOf(20) }]);
  });

  it('counts the room that is asked for', async () => {
    fake.set(addressOf(20), PROGRAM, channel());
    expect(await client.findOpenChannels({ ...channelQuery, minRoom: 60n })).toHaveLength(1);
    expect(await client.findOpenChannels({ ...channelQuery, minRoom: 61n })).toHaveLength(0);
  });
});

describe('T4/channel-search-fails', () => {
  it('is an error, never "none"', async () => {
    fake.set(addressOf(20), PROGRAM, channel());
    fake.fault = () => new Error('no answer');
    await expect(client.findOpenChannels(channelQuery)).rejects.toThrow('no answer');
    fake.fault = () => ({ error: { code: -32010, message: 'excluded from account secondary indexes' } });
    await expect(client.findOpenChannels(channelQuery)).rejects.toThrow(/^finding channel accounts: /);
    fake.fault = () => undefined;
    await expect(client.findOpenChannels({ ...channelQuery, minContextSlot: 101n })).rejects.toThrow(ServerBehindError);
  });
});

describe('new Client', () => {
  it('refuses an option that it does not know', () => {
    const options = { comitment: 'finalized', network: NETWORK, rpc: fake.rpc };
    expect(() => new program.Client(options)).toThrow('invalid configuration: comitment is not known');
  });
});

describe('the options of a read', () => {
  it('a name that is not known is refused', async () => {
    const options = { minContextSlt: 5n } as object;
    const reads = [client.accountInfos([ANY], options), client.config(options), client.checkMint(options)];
    // All at once: one that waits for its turn would be an error that nobody handles.
    await Promise.all(reads.map((read) => expect(read).rejects.toThrow('minContextSlt is not known')));
    expect(fake.requests).toEqual([]);
  });
});

describe('T1/client-readers', () => {
  const kinds = [
    ['channels', dvpn.CHANNEL_DISCRIMINATOR, 299],
    ['configs', dvpn.CONFIG_DISCRIMINATOR, 277],
    ['grants', dvpn.GRANT_DISCRIMINATOR, 201],
    ['leases', dvpn.LEASE_DISCRIMINATOR, 331],
    ['nodeUnbondings', dvpn.NODE_UNBONDING_DISCRIMINATOR, 153],
    ['nodes', dvpn.NODE_DISCRIMINATOR, 337],
    ['plans', dvpn.PLAN_DISCRIMINATOR, 155],
    ['providerUnbondings', dvpn.PROVIDER_UNBONDING_DISCRIMINATOR, 153],
    ['providers', dvpn.PROVIDER_DISCRIMINATOR, 313],
    ['subscriptions', dvpn.SUBSCRIPTION_DISCRIMINATOR, 198],
    ['users', dvpn.USER_DISCRIMINATOR, 117],
  ] as const;

  it.each(kinds)('%s reads its own kind only, with the size of Go', async (name, discriminator, size) => {
    kinds.forEach(([, bytes, length], i) => {
      const data = new Uint8Array(length);
      data.set(bytes);
      fake.set(addressOf(100 + i), PROGRAM, data);
    });
    const found = await client[name].find();
    expect(found).toHaveLength(1);
    expect(found[0]?.value).toMatchObject({ discriminator });
    expect(fake.requests[0]?.config.filters?.at(-1)).toEqual({ dataSize: size });
  });

  it('T10/finder-has-fetch: what a search finds can be read by its address, for every kind of account', async () => {
    const discriminators = Object.keys(dvpn).filter((name) => /^get\w+DiscriminatorBytes$/.test(name));
    const accounts = discriminators.filter(
      (name) => name.replace('get', 'fetch').replace('DiscriminatorBytes', '') in dvpn,
    );
    expect(accounts).toHaveLength(kinds.length);

    for (const [i, [name, discriminator, size]] of kinds.entries()) {
      const at = addressOf(100 + i);
      const data = new Uint8Array(size);
      data.set(discriminator);
      fake.set(at, PROGRAM, data);
      const [found] = await client[name].find();
      expect(found?.address).toBe(at);
      expect(await client[name].fetch(at)).toEqual(found);
    }
  });

  it('T10/finder-has-fetch: no search is repeated by a timer', async () => {
    vi.useFakeTimers();
    await client.nodes.find();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(fake.requests).toHaveLength(1);
  });
});

describe('T1/client-token-accounts', () => {
  it('the vault is the token account of the config', async () => {
    const [config] = await dvpn.findConfigPda({ programAddress: PROGRAM });
    expect(await client.vaultAddress()).toBe(await client.associatedTokenAddress(config));
    // eslint-disable-next-line sentinel/no-address -- Token-2022, the same on every network
    const tokenProgram = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
    const [want] = await findAssociatedTokenAddress({ mint: NETWORK.mint, owner: OWNER, tokenProgram });
    expect(await client.associatedTokenAddress(OWNER)).toBe(want);
  });
});

describe('T4/search-asked-wrongly', () => {
  it.each([null, '', 'no address'])(
    'a key for the vouchers that is %j is refused, not taken as none open',
    async (key) => {
      const query = { ...channelQuery, voucherSigner: key as never };
      await expect(client.findOpenChannels(query)).rejects.toThrow('voucherSigner');
    },
  );

  it.each([
    ['nodeOpenedAt is not a bigint', { nodeOpenedAt: undefined }],
    ['nodeOpenedAt is not a bigint', { nodeOpenedAt: 50 }],
    ['voucherSiger is not known', { voucherSiger: VOUCHER_KEY }],
    ['minContextSlot is not a bigint', { minContextSlot: null }],
  ])('%s: an error, and not an empty list', async (text, change) => {
    fake.set(addressOf(20), PROGRAM, channel());
    await expect(client.findOpenChannels({ ...channelQuery, ...change } as never)).rejects.toThrow(text);
    expect(fake.requests).toEqual([]);
  });

  it('the signer of the vouchers has to be named, also when there is none', async () => {
    const { voucherSigner, ...unnamed } = channelQuery;
    expect(voucherSigner).toBeDefined();
    await expect(client.findOpenChannels(unnamed as never)).rejects.toThrow('voucherSigner required');
    await expect(client.findOpenChannels({ ...unnamed, voucherSigner: undefined })).resolves.toEqual([]);
  });

  it('a grant is not looked for at a slot that is none', async () => {
    await expect(client.findGrant({ ...query(NODE), minContextSlot: null as never })).rejects.toThrow(
      'minContextSlot is not a bigint',
    );
  });
});

describe('T4/client-keeps-its-settings', () => {
  it.each(['processed', 'Confirmed', '', null])('the commitment %j is refused', (commitment) => {
    expect(() => new program.Client({ commitment: commitment as never, network: NETWORK, rpc: fake.rpc })).toThrow(
      'commitment oneof=confirmed finalized',
    );
  });

  it('a network that the app changes later changes nothing', async () => {
    const network = { ...NETWORK };
    const own = new program.Client({ network, rpc: fake.rpc });
    Object.assign(network, { mint: OPERATOR, programId: OPERATOR });
    expect(own.network).toEqual(NETWORK);
    expect(await own.vaultAddress()).toBe(await client.vaultAddress());
  });

  it('a grant is looked for as it was asked', async () => {
    await setGrant(NODE);
    const asked = { ...query(NODE) };
    const found = client.findGrant(asked);
    Object.assign(asked, { owner: OPERATOR, permission: dvpn.PERM_OPEN_CHANNEL });
    expect(await found).toBeDefined();
  });
});
