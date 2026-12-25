// A local chain with the program as it runs on devnet, and real daemons on it. The workflows make the keys and start the
// validator; all money is play money.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { lamports, type Address, type Instruction, type KeyPairSigner } from '@solana/kit';

import { findAssociatedTokenAddress, findProgramDataAddress } from '../../src/core/pda.js';
import { Code, ConnectError, connectDaemon, type Daemon } from '../../src/daemon/daemon.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, Sender, type ConnectedRpcClient } from '../../src/index.js';
import { load } from '../../src/key/key.js';
import { newSentinel, type Sentinel } from '../../src/sdk/sdk.js';
import type { Network } from '../../src/version/version.js';
import { PROGRAM_ID, SETTINGS } from './chain.js';
import { createMint, createTokenAccount, mintTo, sealMint, TOKEN_2022 } from './token.js';

export const LAB_DAEMON = process.env['SENTINEL_LOCAL_NODE'];
const MINT_KEY = process.env['SENTINEL_LOCAL_MINT'] ?? '';
const OWNER_KEY = process.env['SENTINEL_LOCAL_OWNER'] ?? '';
/** The workflow has started a chain. */
export const HAS_CHAIN = OWNER_KEY !== '';

const AIRDROP = lamports(100_000_000_000n);
const MINT_BYTES = 82n;
const START_TRIES = 60;
const STOP_MS = 15_000;
const TOKENS = 1_000_000_000_000n;

/** Asks again until it is there. */
export async function until(what: string, isDone: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < START_TRIES; tries += 1) {
    if (await isDone()) return;
    await wait(1_000);
  }
  throw new Error(`${what} did not come`);
}

export interface LocalChain {
  readonly client: ConnectedRpcClient;
  readonly network: Network;
  readonly owner: KeyPairSigner;
  readonly sdk: Sentinel;
  /** Where the fees of the program go: the tokens of the owner. */
  readonly treasury: Address;
  readonly send: (...instructions: readonly Instruction[]) => Promise<unknown>;
}

/** Connects to the chain. Makes the token and the settings of the program, unless a run before this one did. */
export async function openLocalChain(): Promise<LocalChain> {
  const [mint, owner] = [await load(MINT_KEY), await load(OWNER_KEY)];
  const network = { mint: mint.address, name: 'localnet', programId: PROGRAM_ID } as const;
  const client = connect(defaultRpcConfig('localnet'));
  const sdk = newSentinel({ network, rpc: client.rpc });
  const sender = new Sender({ client, network });
  const send = (...instructions: readonly Instruction[]): Promise<unknown> => sender.send(owner, instructions);
  const place = { mint: mint.address, owner: owner.address, tokenProgram: TOKEN_2022 };
  const [treasury] = await findAssociatedTokenAddress(place);
  const chain = { client, network, owner, sdk, send, treasury };

  const [config] = await dvpn.findConfigPda({ programAddress: PROGRAM_ID });
  const [known] = await sdk.read.accountInfos([config]);
  if (known?.data !== undefined) return chain;

  // eslint-disable-next-line no-restricted-syntax -- the faucet of the local chain, not the public one
  await client.rpc.requestAirdrop(owner.address, AIRDROP).send();
  await until('the money of the faucet', async () => {
    const { value } = await client.rpc.getBalance(owner.address).send();
    return value === AIRDROP;
  });
  const rent = await client.rpc.getMinimumBalanceForRentExemption(MINT_BYTES).send();
  await send(
    ...createMint(mint, owner, () => rent),
    await createTokenAccount(owner, owner.address, mint.address),
    await createTokenAccount(owner, config, mint.address),
    mintTo(mint.address, treasury, { amount: TOKENS, authority: owner }),
    sealMint(mint.address, owner),
  );
  const programData = await findProgramDataAddress(PROGRAM_ID);
  await send(
    await sdk.admin.initializeConfig({ ...SETTINGS, authority: owner, program: PROGRAM_ID, programData, treasury }),
  );
  return chain;
}

interface LabDaemonOptions {
  /** Settings, each under its name in the environment. */
  readonly environment: Readonly<Record<string, string>>;
  /** More for `init`. */
  readonly init: readonly string[];
  /** The network namespace that it runs in; without it, the one of the test. */
  readonly namespace?: string | undefined;
  readonly owner: Address;
  /** Its first letter says the role. */
  readonly tag: string;
}

/** A daemon with a folder of its own. The owner of the chain is its operator too. */
export class LocalDaemon {
  readonly api: Daemon;
  /** What a node calls itself on the chain. */
  readonly id: string;
  #child: ChildProcess | undefined;
  readonly #environment: NodeJS.ProcessEnv;
  readonly #folder: string;
  readonly #run: readonly string[];

  constructor({ environment, init, namespace, owner, tag }: LabDaemonOptions) {
    this.#folder = mkdtempSync(join(tmpdir(), 'local-lab-'));
    this.#environment = { ...process.env, ...environment };
    mkdirSync(join(this.#folder, 'keys'), { mode: 0o700 });
    copyFileSync(OWNER_KEY, join(this.#folder, 'keys', 'operator.json'));
    const place = ['--home', this.#folder, '--instance', tag];
    const made = execFileSync(LAB_DAEMON ?? '', [...place, 'init', '--owner', owner, '--plain-key', ...init], {
      encoding: 'utf8',
      env: this.#environment,
    });
    this.id = (JSON.parse(made) as { id?: string }).id ?? '';
    // `ip` becomes the daemon, so the signals of `stop` reach it.
    const inside = namespace === undefined ? [] : ['ip', 'netns', 'exec', namespace];
    this.#run = [...inside, LAB_DAEMON ?? '', ...place, 'run'];
    this.api = connectDaemon(join(this.#folder, 'daemon.sock'));
  }

  /** Starts it, and waits until it does what `isReady` asks for. */
  async start(isReady: (api: Daemon) => Promise<boolean>): Promise<void> {
    const [file = '', ...rest] = this.#run;
    const child = spawn(file, rest, { env: this.#environment, stdio: ['ignore', 'inherit', 'inherit'] });
    this.#child = child;
    await until('the daemon', async () => {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('the daemon ended');
      try {
        return await isReady(this.api);
      } catch (error) {
        if (ConnectError.from(error).code === Code.Unavailable) return false;
        throw error;
      }
    });
  }

  async stop(): Promise<void> {
    this.api.close();
    const child = this.#child;
    if (child?.exitCode === null && child.signalCode === null) {
      const ended = once(child, 'exit');
      child.kill('SIGTERM');
      await Promise.race([ended, wait(STOP_MS)]);
      // Does nothing when it has ended by now.
      child.kill('SIGKILL');
      await ended;
    }
    rmSync(this.#folder, { force: true, recursive: true });
  }
}
