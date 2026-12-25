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
  createNoopSigner,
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
  type Signature,
} from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { findAssociatedTokenAddress } from '../../src/core/pda.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, findCause, Sender, UnsentError } from '../../src/index.js';
import type { ConnectedRpcClient } from '../../src/index.js';
import { FEE_TRANSFER_COMPUTE_UNITS, FeeExceedsMaxError, Kora } from '../../src/paymaster/kora.js';
import { newSentinel } from '../../src/sdk/sdk.js';
import type { Network } from '../../src/version/version.js';
import { PROGRAM_ID } from '../support/chain.js';
import { createMint, createTokenAccount, mintTo, sendSol, TOKEN_2022, transferTokens } from '../support/token.js';

const IMAGE = process.env['SENTINEL_LIVE_KORA'];
const AIRDROP = lamports(2_000_000_000n);
const AMOUNT = 5_000n;
const CONTAINER = 'sentinel-kora';
const KORA_URL = 'http://127.0.0.1:8080';
const RPC_URLS = { url: 'http://127.0.0.1:8899', wsUrl: 'ws://127.0.0.1:8900' };
const START_TRIES = 60;
/** A grant with this target is for everything. */
const NOTHING = '11111111111111111111111111111111' as Address;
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
const network = (): Network => ({ mint, name: 'localnet', programId: PROGRAM_ID });
const newKora = (maxFeeBaseUnits = 0n): Kora =>
  new Kora(client.rpc, { endpoint: KORA_URL, feeToken: mint, maxFeeBaseUnits });
const newSender = (paymaster?: Kora): Sender =>
  new Sender({
    client,
    network: network(),
    ...(paymaster && { paymaster }),
  });

async function unitsOf(signature: Signature): Promise<number> {
  const config = { commitment: 'confirmed', encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
  const landed = await client.rpc.getTransaction(signature, config as never).send();
  return Number((landed as { readonly meta: { readonly computeUnitsConsumed: bigint } }).meta.computeUnitsConsumed);
}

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
max_allowed_lamports = 10000000
max_signatures = 10
price_source = "Mock"
allowed_programs = ["11111111111111111111111111111111", "ComputeBudget111111111111111111111111111111", "${TOKEN_2022}", "${PROGRAM_ID}"]
allowed_tokens = ["${mint}"]
allowed_spl_paid_tokens = ["${mint}"]
disallowed_accounts = []

[validation.fee_payer_policy.system]
allow_create_account = true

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

  it('T5/kora/grant T1/go/paymaster/integration/TestSender_Send_OpensAndClosesGrantWithoutSOL: a wallet without SOL', async () => {
    const wallet = await generateKeyPairSigner();
    const grantee = (await generateKeyPairSigner()).address;
    const [from, to] = [await accountOf(user.address), await accountOf(wallet.address)];
    await newSender().send(user, [
      await createTokenAccount(user, wallet.address, mint),
      transferTokens(mint, { amount: TOKENS / 2n, from, owner: user, to }),
    ]);
    const sender = newSender(newKora());
    const { user: calls } = newSentinel({ network: network(), rpc: client.rpc });
    const open = (granter: KeyPairSigner, rentPayer: Address): Promise<Instruction> =>
      calls.openGrant({
        allowance: dvpn.ALLOWANCE_UNLIMITED,
        expiresAt: 0n,
        grantee,
        granter,
        grantRentRecipient: granter.address,
        permissions: dvpn.PERM_OPEN_CHANNEL,
        rentPayer: createNoopSigner(rentPayer),
        target: NOTHING,
      });

    const payer = await sender.rentPayer(wallet.address);
    expect(payer).toBe(server.address);
    const { feePayer, signature, tokenFee } = await sender.send(wallet, [await open(wallet, payer)]);
    expect([feePayer, tokenFee?.feeToken]).toEqual([server.address, mint]);
    expect(tokenFee?.baseUnits).toBeGreaterThan(0n);
    expect(await solOf(wallet.address)).toBe(0n);
    expect(await tokensOf(wallet.address)).toBe(TOKENS / 2n - (tokenFee?.baseUnits ?? 0n));

    const [grant] = await dvpn.findGrantPda(
      { grantee, granter: wallet.address, target: NOTHING },
      { programAddress: PROGRAM_ID },
    );
    const rent = await solOf(grant);
    expect(rent).toBeGreaterThan(0n);
    const close = await calls.closeGrant({ grant, rentRecipient: wallet.address, signer: wallet });
    expect((await sender.send(wallet, [close])).feePayer).toBe(server.address);
    expect(await solOf(wallet.address)).toBe(rent);

    // The same grant, paid by the wallet itself: the transfer to the server is all that a paymaster adds.
    await newSender().send(user, [sendSol(user, wallet.address, AIRDROP / 10n)]);
    const alone = await newSender().send(wallet, [await open(wallet, wallet.address)]);
    const extra = (await unitsOf(signature)) - (await unitsOf(alone.signature));
    expect(extra).toBeGreaterThan(0);
    expect(extra).toBeLessThanOrEqual(FEE_TRANSFER_COMPUTE_UNITS);
  });
});
