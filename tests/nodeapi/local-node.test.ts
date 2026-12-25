// A real node on a new local chain, with the program as it runs on devnet. All money is play money, and every key is made
// in the run. The daemon needs root, WireGuard and a validator on this computer, and knows its mint from the build, so the
// test runs only where the workflow local-node names the daemon and the two key files.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { lamports, type Address, type Instruction, type KeyPairSigner } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import { findAssociatedTokenAddress, findProgramDataAddress } from '../../src/core/pda.js';
import { Code, ConnectError, connectDaemon } from '../../src/daemon/daemon.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, Sender } from '../../src/index.js';
import type { ConnectedRpcClient } from '../../src/index.js';
import { load } from '../../src/key/key.js';
import * as nodeapi from '../../src/nodeapi/index.js';
import { newSentinel, type Sentinel } from '../../src/sdk/sdk.js';
import { PROGRAM_ID, SETTINGS } from '../support/chain.js';
import { createMint, createTokenAccount, mintTo, sealMint, TOKEN_2022 } from '../support/token.js';

const DAEMON = process.env['SENTINEL_LOCAL_NODE'];
const MINT_KEY = process.env['SENTINEL_LOCAL_MINT'] ?? '';
const OWNER_KEY = process.env['SENTINEL_LOCAL_OWNER'] ?? '';

const AT = { programAddress: PROGRAM_ID };
const AIRDROP = lamports(100_000_000_000n);
const API_PORT = 28_443;
const ESCROW = 10_000n;
const HOST = '127.0.0.1';
const MINT_BYTES = 82n;
const PRICES = { channelPricePerGb: 1_000_000n, channelPricePerHour: 3_600n, leasePricePerHour: 3_600n };
const PRIVATE = { allowPrivateAddress: true } as const;
const START_TRIES = 60;
const STOP_MS = 15_000;
const TAG = 'n7';
const TOKENS = 1_000_000_000_000n;
// The speed test would load the line for minutes.
const ENVIRONMENT = { ...process.env, SENTINEL_DVPND_SPEEDTEST_ENABLED: 'false' };

let api: nodeapi.NodeApi;
let chain: ConnectedRpcClient;
let child: ChildProcess | undefined;
let folder: string | undefined;
let lease: Address;
let mint: KeyPairSigner;
let owner: KeyPairSigner;
let provider: Address;
let sdk: Sentinel;
let sender: Sender;

const hasEnded = ({ exitCode, signalCode }: ChildProcess): boolean => exitCode !== null || signalCode !== null;
const send = (...instructions: readonly Instruction[]): Promise<unknown> => sender.send(owner, instructions);
const text = (value: string): Uint8Array => new TextEncoder().encode(value);

/** Asks again until it is there. */
async function until(what: string, isDone: () => Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < START_TRIES; tries += 1) {
    if (await isDone()) return;
    await wait(1_000);
  }
  throw new Error(`${what} did not come`);
}

/** Makes the token and the settings of the program, unless a run before this one did. */
async function prepareChain(): Promise<void> {
  const [config] = await dvpn.findConfigPda(AT);
  const [known] = await sdk.read.accountInfos([config]);
  if (known?.data !== undefined) return;

  // eslint-disable-next-line no-restricted-syntax -- the faucet of the local chain, not the public one
  await chain.rpc.requestAirdrop(owner.address, AIRDROP).send();
  await until('the money of the faucet', async () => {
    const { value } = await chain.rpc.getBalance(owner.address).send();
    return value === AIRDROP;
  });
  const rent = await chain.rpc.getMinimumBalanceForRentExemption(MINT_BYTES).send();
  const [treasury] = await findAssociatedTokenAddress({
    mint: mint.address,
    owner: owner.address,
    tokenProgram: TOKEN_2022,
  });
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
}

/** Sets a node up, opens it on the chain, starts it, and gives its address when it answers. */
async function startNode(home: string): Promise<Address> {
  mkdirSync(join(home, 'keys'), { mode: 0o700 });
  copyFileSync(OWNER_KEY, join(home, 'keys', 'operator.json'));
  const place = ['--home', home, '--instance', TAG];
  const prices = [
    `--prices.channel-per-gb=${String(PRICES.channelPricePerGb)}`,
    `--prices.channel-per-hour=${String(PRICES.channelPricePerHour)}`,
    `--prices.lease-per-hour=${String(PRICES.leasePricePerHour)}`,
  ];
  const about = ['--country', 'DE', '--api-hosts', HOST, '--api-port', String(API_PORT), '--peer-allow-private'];
  const init = [...place, 'init', '--owner', owner.address, '--plain-key', ...about, ...prices];
  const made = JSON.parse(execFileSync(DAEMON ?? '', init, { encoding: 'utf8', env: ENVIRONMENT })) as { id: string };
  const nodeId = Uint8Array.from(Buffer.from(made.id, 'hex'));

  const [node] = await dvpn.findNodePda({ nodeId, owner: owner.address }, AT);
  const shared = { bond: SETTINGS.minNodeBond, country: text('DE'), prices: PRICES, protocols: 1 };
  const uri = text(`https://${HOST}:${String(API_PORT)}`);
  await send(
    await sdk.operator.openNode({ ...shared, nodeId, owner: owner.address, signer: owner, uri }),
    await sdk.operator.listNode({ node, signer: owner }),
  );

  const daemon = spawn(DAEMON ?? '', [...place, 'run'], { env: ENVIRONMENT, stdio: ['ignore', 'inherit', 'inherit'] });
  child = daemon;
  const control = connectDaemon(join(home, 'daemon.sock'), { defaultTimeoutMs: 5_000 });
  try {
    await until('the node', async () => {
      if (hasEnded(daemon)) throw new Error('the node ended');
      try {
        const { info } = await control.node.getNodeInfo({});
        return info?.address === node;
      } catch (error) {
        if (ConnectError.from(error).code === Code.Unavailable) return false;
        throw error;
      }
    });
  } finally {
    control.close();
  }
  return node;
}

/** Opens a provider, and rents the node for it. */
async function rent(node: Address): Promise<void> {
  const [leaseId, providerId] = [Uint8Array.from(randomBytes(32)), Uint8Array.from(randomBytes(32))];
  [provider] = await dvpn.findProviderPda({ owner: owner.address, providerId }, AT);
  [lease] = await dvpn.findLeasePda({ leaseId, provider }, AT);
  const shared = { owner: owner.address, signer: owner };
  const uri = text('https://provider.example.invalid');
  await send(
    await sdk.operator.openProvider({ ...shared, bond: SETTINGS.minProviderBond, providerId, uri }),
    await sdk.operator.listProvider({ provider, signer: owner }),
  );
  const terms = { __kind: 'Voucher', voucherSigner: owner.address } as const;
  await send(await sdk.operator.openLease({ ...shared, escrow: ESCROW, leaseId, node, provider, terms }));
}

/** The next event of this name. The node may ask for its voucher again before that. */
async function nextOf(
  events: ReturnType<typeof nodeapi.decodeEvents>,
  name: nodeapi.NodeEvent['name'],
): Promise<nodeapi.NodeEvent> {
  for (;;) {
    const { done, value } = await events.next();
    if (done === true) throw new Error(`the node told no ${name}`);
    const event = nodeapi.decodeEvent(value);
    if (event?.name === name) return event;
    if (event !== undefined) expect(event.name).toBe(nodeapi.EVENT_VOUCHER_REQUEST);
  }
}

async function talkTo(nodeAddress: Address): Promise<nodeapi.NodeApi> {
  const transport = newNodeTransport(PRIVATE);
  const { value: node } = await sdk.read.nodes.fetch(nodeAddress);
  const about = { ...PRIVATE, grants: sdk.read, node, nodeAddress, programId: PROGRAM_ID, transport };
  const { metadata } = await nodeapi.discover(about);
  const [url = ''] = metadata.api.urls;
  return nodeapi.newPinnedClient(url, {
    ...PRIVATE,
    fingerprint: metadata.api.tlsSha256,
    signer: owner,
    transport,
  });
}

describe.skipIf(DAEMON === undefined)('T6/local-node', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    [mint, owner] = [await load(MINT_KEY), await load(OWNER_KEY)];
    const network = { mint: mint.address, name: 'localnet', programId: PROGRAM_ID } as const;
    chain = connect(defaultRpcConfig('localnet'));
    sdk = newSentinel({ network, rpc: chain.rpc });
    sender = new Sender({ client: chain, network });
    await prepareChain();
    folder = mkdtempSync(join(tmpdir(), 'local-node-'));
    const node = await startNode(folder);
    await rent(node);
    api = await talkTo(node);
  }, 180_000);

  afterAll(async () => {
    if (child !== undefined && !hasEnded(child)) {
      const ended = once(child, 'exit');
      child.kill('SIGTERM');
      await Promise.race([ended, wait(STOP_MS)]);
      // Does nothing when it has ended by now.
      child.kill('SIGKILL');
      await ended;
    }
    if (folder !== undefined) rmSync(folder, { force: true, recursive: true });
  }, 60_000);

  it('takes a ticket back that opened no session, and gives the same answer when it is asked again', async () => {
    const ticket = randomBytes(32).toString('hex');
    const first = await api.releaseTickets(lease, { tickets: [ticket] });
    expect(first).toEqual({ tickets: [{ consumedBytes: 0n, ticket }] });
    expect(await api.releaseTickets(lease, { tickets: [ticket] })).toEqual(first);
  });

  it('asks for a voucher when a lease is not paid, and tells when it closes and why', async () => {
    const events = nodeapi.decodeEvents(await api.getLeaseEvents(lease, { signal: AbortSignal.timeout(45_000) }));
    const { ledger } = await api.getLease(lease);
    const asked = await nextOf(events, nodeapi.EVENT_VOUCHER_REQUEST);
    expect(ledger).toMatchObject({ basis: 'per_hour', cumulativeBaseUnits: 0n, status: 'open' });
    expect(asked).toMatchObject({ data: { ledger }, name: nodeapi.EVENT_VOUCHER_REQUEST });

    await send(await sdk.operator.startCloseLease({ lease, provider, signer: owner }));
    // The node looks at the chain when it is asked.
    expect((await api.getLease(lease)).ledger.status).toBe('closing');
    expect(await nextOf(events, nodeapi.EVENT_CLOSED)).toEqual({
      data: { reason: nodeapi.REASON_POSITION_CLOSING },
      name: nodeapi.EVENT_CLOSED,
    });
    await events.return();
  });
});
