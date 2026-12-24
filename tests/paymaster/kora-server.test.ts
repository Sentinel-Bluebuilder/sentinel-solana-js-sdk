// A real Kora server on a new local chain. Every key is made here and has only play money. It needs Docker and a
// validator on this computer, so it runs only where SENTINEL_LIVE_KORA names the image of the server.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import {
  appendTransactionMessageInstructions,
  assertIsFullySignedTransaction,
  compileTransaction,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase58Decoder,
  lamports,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { findAssociatedTokenAddress } from '../../src/core/pda.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, findCause, Sender, UnsentError } from '../../src/index.js';
import type { ConnectedRpcClient } from '../../src/index.js';
import { FeeExceedsMaxError, Kora } from '../../src/paymaster/kora.js';
import { createMint, createTokenAccount, mintTo, TOKEN_2022, transferTokens } from '../support/token.js';

const IMAGE = process.env['SENTINEL_LIVE_KORA'];
const AIRDROP = lamports(2_000_000_000n);
const AMOUNT = 5_000n;
const CONTAINER = 'sentinel-kora';
const KORA_URL = 'http://127.0.0.1:8080';
const RPC_URLS = { url: 'http://127.0.0.1:8899', wsUrl: 'ws://127.0.0.1:8900' };
const START_TRIES = 60;
const TOKENS = 1_000_000_000_000n;

let client: ConnectedRpcClient;
let folder: string | undefined;
let friend: Address;
let mint: Address;
let server: KeyPairSigner;
let user: KeyPairSigner;

const accountOf = async (owner: Address): Promise<Address> =>
  (await findAssociatedTokenAddress({ mint, owner, tokenProgram: TOKEN_2022 }))[0];
const tokensOf = async (owner: Address): Promise<bigint> =>
  BigInt((await client.rpc.getTokenAccountBalance(await accountOf(owner)).send()).value.amount);
const solOf = async (owner: Address): Promise<bigint> => (await client.rpc.getBalance(owner).send()).value;
const newKora = (maxFeeBaseUnits = 0n): Kora =>
  new Kora(client.rpc, { endpoint: KORA_URL, feeToken: mint, maxFeeBaseUnits });
const newSender = (paymaster?: Kora): Sender =>
  new Sender({
    client,
    network: { mint, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS },
    ...(paymaster && { paymaster }),
  });

/** Asks again until it is there. */
async function until(what: string, isDone: () => Promise<boolean>): Promise<void> {
  let last: unknown;
  for (let i = 0; i < START_TRIES; i++) {
    try {
      if (await isDone()) return;
    } catch (error) {
      last = error;
    }
    await wait(1_000);
  }
  throw new Error(`${what} did not come`, { cause: last });
}

const settings = (): string => `[kora]
rate_limit = 100

[kora.enabled_methods]
estimate_transaction_fee = true
get_config = true
get_payer_signer = true
sign_transaction = true

[validation]
max_allowed_lamports = 1000000
max_signatures = 10
price_source = "Mock"
allowed_programs = ["11111111111111111111111111111111", "ComputeBudget111111111111111111111111111111", "${TOKEN_2022}"]
allowed_tokens = ["${mint}"]
allowed_spl_paid_tokens = ["${mint}"]
disallowed_accounts = []

[validation.price]
type = "margin"
margin = 0.0
`;

const SIGNERS = `[signer_pool]
strategy = "round_robin"

[[signers]]
name = "local"
type = "memory"
private_key_env = "KORA_PRIVATE_KEY"
weight = 1
`;

describe.skipIf(IMAGE === undefined)('T5/kora', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    client = connect(defaultRpcConfig('localnet', RPC_URLS));
    const seed = randomBytes(32);
    server = await createKeyPairSignerFromPrivateKeyBytes(seed);
    user = await generateKeyPairSigner();
    friend = (await generateKeyPairSigner()).address;
    for (const { address } of [server, user]) {
      // eslint-disable-next-line no-restricted-syntax -- the faucet of the local chain, not the public one
      await client.rpc.requestAirdrop(address, AIRDROP).send();
      await until('the money of the faucet', async () => (await solOf(address)) === AIRDROP);
    }

    const newMint = await generateKeyPairSigner();
    mint = newMint.address;
    const rents = new Map([[82n, await client.rpc.getMinimumBalanceForRentExemption(82n).send()]]);
    await newSender().send(user, [
      ...createMint(newMint, user, (space) => rents.get(space) ?? 0n),
      await createTokenAccount(user, user.address, mint),
      await createTokenAccount(user, server.address, mint),
      await createTokenAccount(user, friend, mint),
      mintTo(mint, await accountOf(user.address), { amount: TOKENS, authority: user }),
    ]);

    folder = await mkdtemp(join(tmpdir(), 'kora-'));
    await writeFile(join(folder, 'kora.toml'), settings());
    await writeFile(join(folder, 'signers.toml'), SIGNERS);
    const key = getBase58Decoder().decode(Uint8Array.of(...seed, ...getAddressEncoder().encode(server.address)));
    const start = ['--config', '/kora/kora.toml', '--rpc-url', RPC_URLS.url, 'rpc', 'start'];
    const container = ['--rm', '--name', CONTAINER, '--network', 'host', '-v', `${folder}:/kora:ro`];
    // Only the name of the variable stands in the command.
    const args = ['run', ...container, '-e', 'KORA_PRIVATE_KEY', IMAGE ?? '', 'kora', ...start];
    spawn('docker', [...args, '--signers-config', '/kora/signers.toml'], {
      env: { ...process.env, KORA_PRIVATE_KEY: key },
      stdio: 'inherit',
    });
    await until('the server', async () => (await newKora().address()) === server.address);
  }, 240_000);

  afterAll(async () => {
    spawnSync('docker', ['stop', CONTAINER], { stdio: 'inherit' });
    if (folder !== undefined) await rm(folder, { force: true, recursive: true });
  }, 60_000);

  it('names the key that pays', async () => {
    expect(await newKora().address()).toBe(server.address);
  });

  it('is paid back with a transfer from the user to the server', async () => {
    const transfer = await newKora().feeTransfer(user.address);
    const [instruction] = transfer?.instructions ?? [];
    expect(instruction?.programAddress).toBe(TOKEN_2022);
    expect(instruction?.accounts?.map(({ address }) => address)).toEqual([
      await accountOf(user.address),
      mint,
      await accountOf(server.address),
      user.address,
    ]);
  });

  it.each([1, 0] as const)('pays a transaction of version %i, and gets what it asked for', async (version) => {
    const [solBefore, userBefore, serverBefore, friendBefore] = [
      await solOf(user.address),
      await tokensOf(user.address),
      await tokensOf(server.address),
      await tokensOf(friend),
    ];
    const [from, to] = [await accountOf(user.address), await accountOf(friend)];
    const payment = transferTokens(mint, { amount: AMOUNT, from, owner: user, to });
    const { feePayer, signature, tokenFee } = await newSender(newKora()).send(user, [payment], { version });

    const fee = tokenFee?.baseUnits ?? 0n;
    expect(feePayer).toBe(server.address);
    expect(tokenFee?.feeToken).toBe(mint);
    expect(fee).toBeGreaterThan(0n);
    expect(await solOf(user.address)).toBe(solBefore);
    expect(await tokensOf(user.address)).toBe(userBefore - AMOUNT - fee);
    expect(await tokensOf(server.address)).toBe(serverBefore + fee);
    expect(await tokensOf(friend)).toBe(friendBefore + AMOUNT);

    const config = { encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
    const landed = await client.rpc.getTransaction(signature, config as never).send();
    expect(Number((landed as { version: bigint | number } | null)?.version)).toBe(version);
  });

  it('T5/kora/sign: signs as the payer what the user has signed, changes no byte of it, and sends nothing', async () => {
    const kora = newKora();
    const { value: lifetime } = await client.rpc.getLatestBlockhash().send();
    const compiled = (instructions: readonly Instruction[]): ReturnType<typeof compileTransaction> =>
      compileTransaction(
        pipe(
          createTransactionMessage({ version: 0 }),
          (message) => setTransactionMessageFeePayer(server.address, message),
          (message) => setTransactionMessageLifetimeUsingBlockhash(lifetime, message),
          (message) => appendTransactionMessageInstructions(instructions, message),
        ),
      );
    const transfer = await kora.feeTransfer(user.address);
    if (transfer === undefined) throw new Error('this server is not free');
    const { instructions } = await transfer.quote(compiled(transfer.instructions));
    const before = await tokensOf(user.address);
    const mine = await partiallySignTransaction([user.keyPair], compiled(instructions));
    expect(mine.signatures[server.address]).toBeNull();

    const signed = await kora.sign(mine);
    assertIsFullySignedTransaction(signed);
    expect(signed.messageBytes).toEqual(mine.messageBytes);
    expect(signed.signatures[user.address]).toEqual(mine.signatures[user.address]);
    const signature = Uint8Array.from(signed.signatures[server.address] ?? []);
    const message = Uint8Array.from(signed.messageBytes);
    expect(await crypto.subtle.verify('Ed25519', server.keyPair.publicKey, signature, message)).toBe(true);
    expect(await tokensOf(user.address)).toBe(before);
  });

  it('pays nothing when the server asks for more than the user allows', async () => {
    const before = [await solOf(user.address), await tokensOf(user.address), await tokensOf(server.address)];
    const [from, to] = [await accountOf(user.address), await accountOf(friend)];
    const payment = transferTokens(mint, { amount: AMOUNT, from, owner: user, to });
    const error: unknown = await newSender(newKora(1n))
      .send(user, [payment])
      .then(
        () => undefined,
        (thrown: unknown) => thrown,
      );
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, FeeExceedsMaxError)).toBeDefined();
    expect([await solOf(user.address), await tokensOf(user.address), await tokensOf(server.address)]).toEqual(before);
  });
});
