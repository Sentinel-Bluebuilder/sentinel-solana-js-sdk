// The wallet of a browser with this SDK: examples/browser-wallet.ts beside a wallet that speaks the Wallet Standard. The
// same wallet pays in real browsers in T8/two-tabs.
import { address, generateKeyPairSigner } from '@solana/kit';
import type { Blockhash } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { connect, findWallets, WalletError } from '../../examples/browser-wallet.js';
import type { BrowserWallet, ConnectedWallet } from '../../examples/browser-wallet.js';
import { findCause } from '../../src/core/wrap-error.js';
import { IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight } from '../../src/tx/inflight.js';
import { voucher } from '../../src/index.js';
import { blockhashOf } from '../support/fake-rpc.js';
import { failure, setUp, SYSTEM, transfer } from '../support/sender.js';
import { announce, newTestWallet } from '../support/test-wallet.js';
import type { TestWallet, WalletHabits } from '../support/test-wallet.js';

const SEED = 7;

let wallets = SEED;

/** Another wallet each time: equal payments with the same blockhash would have to wait for the next one. */
async function connected(habits: WalletHabits = {}): Promise<ConnectedWallet & TestWallet> {
  wallets += 1;
  const made = await newTestWallet(wallets, habits);
  return { ...made, ...(await connect(made.wallet, 'devnet')) };
}

describe('T8/browser-wallet: finding one', () => {
  // Node has no window, so the page is a target of its own.
  beforeEach(() => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('dispatchEvent', page.dispatchEvent.bind(page));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('finds a wallet that is there before the page, and one that comes later, each once', async () => {
    const [{ wallet: early }, { wallet: late }] = [await newTestWallet(1), await newTestWallet(2)];
    const found: BrowserWallet[] = [];
    const stop = new AbortController();
    announce(early);
    findWallets((wallet) => found.push(wallet), stop.signal);
    expect(found).toEqual([early]);
    announce(late);
    expect(found).toEqual([early, late]);
    stop.abort();
    announce((await newTestWallet(3)).wallet);
    expect(found).toHaveLength(2);
  });
});

describe('T8/browser-wallet: connecting', () => {
  it.each([
    [['legacy', 0, 1], 1],
    [['legacy', 0], 0],
    [[1], 1],
  ] as const)('a wallet that knows %j gets version %d', async (versions, version) => {
    const { fake, newSender } = await setUp();
    const wallet = await connected({ versions });
    expect(wallet.version).toBe(version);
    const { signer } = wallet;
    const receipt = await newSender().send(signer, [transfer(signer.address, signer.address)], { version });
    expect(fake.signatures).toEqual([receipt.signature]);
    expect(wallet.asked).toEqual([{ chain: 'solana:devnet', version }]);
    expect(receipt.feePayer).toBe(wallet.address);
  });

  it('refuses a wallet that knows neither form, or cannot sign without sending', async () => {
    const { wallet } = await newTestWallet(SEED, { versions: ['legacy'] });
    expect(await failure(connect(wallet, 'devnet'))).toBeInstanceOf(WalletError);
    const { 'standard:connect': connecting } = wallet.features;
    if (connecting === undefined) throw new Error('the test wallet can connect');
    const sendsItself = { features: { 'standard:connect': connecting }, name: 'Sends by itself' };
    expect(await failure(connect(sendsItself, 'devnet'))).toBeInstanceOf(WalletError);
  });

  it('refuses a wallet without an account on the network', async () => {
    const { wallet } = await newTestWallet(SEED, { chains: ['solana:mainnet'] });
    expect((await failure(connect(wallet, 'devnet'))).message).toBe('Test wallet shows no account on solana:devnet');
    expect((await connect(wallet, 'mainnet')).version).toBe(1);
  });
});

describe('T8/browser-wallet: paying', () => {
  it.each([
    ['the user says no', { refuses: true }, 'User rejected the request.'],
    ['the wallet gives nothing back', { silent: true }, 'did not sign every transaction'],
  ])('nothing is sent when %s', async (_, habits, text) => {
    const { fake, newSender } = await setUp();
    const { signer } = await connected(habits);
    const beforeSend = vi.fn();
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend }));
    expect(findCause(error, UnsentError)).toBeDefined();
    expect(error.message).toContain(text);
    expect(fake.signatures).toEqual([]);
    expect(beforeSend).not.toHaveBeenCalled();
  });

  it('a wallet that puts in another blockhash pays once, and its payment never counts as expired', async () => {
    const { fake, newSender } = await setUp();
    const { signer } = await connected({ blockhash: blockhashOf(99) as Blockhash });
    const records: InFlight[] = [];
    // Our own blockhash is over, but nobody knows that of the one in the payment.
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    const beforeSend = (sent: InFlight): void => void records.push(sent);
    const sent = newSender({ confirmTimeoutMs: 1_500, retries: 1 }).send(
      signer,
      [transfer(signer.address, signer.address)],
      { beforeSend },
    );
    expect(await failure(sent)).toBeInstanceOf(IndeterminateError);
    expect(fake.sent.map(({ message }) => message)).toMatchObject([{ lifetimeToken: blockhashOf(99) }]);
    expect(records.map(({ signature }) => signature)).toEqual(fake.signatures);
  });
  it('others can sign beside the wallet', async () => {
    const { fake, newSender } = await setUp();
    const { signer } = await connected();
    const other = await generateKeyPairSigner();
    const both = [transfer(signer.address, other.address), transfer(other.address, signer.address)];
    const { signature } = await newSender().send(signer, both, { signers: [other] });
    expect(fake.signatures).toEqual([signature]);
  });
});

describe('T8/browser-wallet: vouchers', () => {
  const message = voucher.channelMessage(SYSTEM, 5n, 2n ** 63n);

  it('signs a voucher that a node takes', async () => {
    const { signer } = await connected();
    const { signature } = await voucher.sign(signer, message);
    await expect(voucher.verify(address(signer.address), message, signature)).resolves.toBeUndefined();
  });

  it.each([{ prefix: 'Sign in: ' }, { alters: true }])('refuses a signature over other bytes: %j', async (habits) => {
    const { signer } = await connected(habits);
    expect(await failure(voucher.sign(signer, message))).toBeInstanceOf(WalletError);
  });

  it('says so when the wallet cannot sign a message', async () => {
    const { wallet } = await newTestWallet(SEED);
    const features = { ...wallet.features, 'solana:signMessage': undefined };
    const { signer } = await connect({ ...wallet, features } as unknown as BrowserWallet, 'devnet');
    expect((await failure(voucher.sign(signer, message))).message).toBe('Test wallet cannot sign a message');
  });
});
