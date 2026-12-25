// A real node on a new local chain, paid by the payer of the SDK while the session runs: by the hour, and by the GB with a
// WireGuard tunnel that this test builds with the tools of Linux. The tunnel is no part of the SDK. Only the workflow
// local-session has all that this needs. All money is play money.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

import type { Address } from '@solana/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { payAsYouGo } from '../../examples/pay-as-you-go.js';
import { newNodeTransport } from '../../src/api/node-transport.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import * as nodeapi from '../../src/nodeapi/index.js';
import { Checked } from '../../src/sdk/check.js';
import { Payer } from '../../src/session/index.js';
import { amountOf, owed, termsOf, type Basis, type Usage } from '../../src/session/session.js';
import { channelMessage, sign } from '../../src/voucher/voucher.js';
import { PROGRAM_ID, SETTINGS } from '../support/chain.js';
import { LAB_DAEMON, LocalDaemon, openLocalChain, until, type LocalChain } from '../support/local-lab.js';
import { AT, textOf } from '../support/market.js';

const CLIENT_NAMESPACE = process.env['SENTINEL_LOCAL_CLIENT'];
const HOST = process.env['SENTINEL_LOCAL_HOST'] ?? '';
const NODE_PORT = 28_444;

const BLOCK_SECONDS = 10n;
const ESCROW = 2_000_000n;
const MOST_AHEAD_BYTES = 256_000_000n;
/** A hundred base units for a second, and one for a thousand bytes. */
const PRICES = { channelPricePerGb: 1_000_000n, channelPricePerHour: 360_000n, leasePricePerHour: 3_600n };
const PRIVATE = { allowPrivateAddress: true } as const;
const TOLERANCE_PERCENT = 5;

const DEVICE = 'sdkwg';
/** An address of nobody, behind the tunnel. */
const NOWHERE = '198.51.100';
/** Sends about 10 MB a second to nobody. */
const FLOOD = `const socket = require('node:dgram').createSocket('udp4'); const packet = Buffer.alloc(1200);
setInterval(() => { for (let i = 0; i < 84; i += 1) socket.send(packet, 9, '${NOWHERE}.1', () => undefined); }, 10);`;

interface Paid {
  readonly api: nodeapi.NodeApi;
  readonly channel: Address;
  readonly openedAt: bigint;
  readonly payer: Payer;
  readonly peer: {
    readonly addresses: readonly string[];
    readonly mtu: number;
    readonly port: number;
    readonly public_key: string;
  };
  readonly sessionId: string;
  readonly startedMs: number;
  /** Every amount that was signed and sent. */
  readonly vouchers: bigint[];
}

let chain: LocalChain;
let flood: ChildProcess | undefined;
let node: LocalDaemon | undefined;
let nodeAddress: Address;
let wireGuard: { readonly privateKey: string; readonly publicKey: string };

const inClient = (file: string, ...args: readonly string[]): string =>
  execFileSync('ip', ['netns', 'exec', CLIENT_NAMESPACE ?? '', file, ...args], { encoding: 'utf8' });

async function startNode(): Promise<void> {
  const { owner, sdk, send } = chain;
  const daemon = new LocalDaemon({
    environment: {
      SENTINEL_DVPND_SESSIONS_MIN_PREPAY_SECONDS: String(BLOCK_SECONDS),
      SENTINEL_DVPND_SPEEDTEST_ENABLED: 'false',
    },
    init: [
      ...['--api-hosts', HOST, '--api-port', String(NODE_PORT), '--country', 'DE', '--peer-allow-private'],
      `--prices.channel-per-gb=${String(PRICES.channelPricePerGb)}`,
      `--prices.channel-per-hour=${String(PRICES.channelPricePerHour)}`,
      `--prices.lease-per-hour=${String(PRICES.leasePricePerHour)}`,
    ],
    owner: owner.address,
    tag: 'n9',
  });
  node = daemon;
  const nodeId = Uint8Array.from(Buffer.from(daemon.id, 'hex'));
  [nodeAddress] = await dvpn.findNodePda({ nodeId, owner: owner.address }, AT);
  const about = { bond: SETTINGS.minNodeBond, country: textOf('DE'), nodeId, prices: PRICES, protocols: 1 };
  const uri = textOf(`https://${HOST}:${String(NODE_PORT)}`);
  await send(
    await sdk.operator.openNode({ ...about, owner: owner.address, signer: owner, uri }),
    await sdk.operator.listNode({ node: nodeAddress, signer: owner }),
  );
  await daemon.start(async (api) => (await api.node.getNodeInfo({})).info?.address === nodeAddress);
}

/** Pays into a new channel, and opens a session with the first voucher of a payer. */
async function openPaid(basis: Basis): Promise<Paid> {
  const { owner: signer, sdk } = chain;
  const { address: owner } = signer;
  const channelId = Uint8Array.from(randomBytes(32));
  const forVouchers = { __kind: 'Voucher', voucherSigner: owner } as const;
  const deposit = { channelId, escrow: ESCROW, grant: undefined, node: nodeAddress, owner, terms: forVouchers };
  await chain.send(await sdk.user.openChannel(new Checked({ ...deposit, rentPayer: signer, signer })));
  const [channel] = await dvpn.findChannelPda({ channelId, owner }, AT);
  const { openedAt } = (await sdk.read.channels.fetch(channel)).value;

  const transport = newNodeTransport(PRIVATE);
  const { value } = await sdk.read.nodes.fetch(nodeAddress);
  const about = { ...PRIVATE, grants: sdk.read, node: value, nodeAddress, programId: PROGRAM_ID, transport };
  const { metadata } = await nodeapi.discover(about);
  const { settlement } = metadata;
  const [url = ''] = metadata.api.urls;
  const api = nodeapi.newPinnedClient(url, { ...PRIVATE, fingerprint: metadata.api.tlsSha256, signer, transport });
  const vouchers: bigint[] = [];
  const send = api.sendChannelVoucher.bind(api);
  // On the client itself: a copy of it would not have its private fields.
  api.sendChannelVoucher = async (to, body, options) => {
    const answer = await send(to, body, options);
    vouchers.push(body.voucher.cumulative);
    return answer;
  };

  const isByHour = basis === 'per_hour';
  const terms = termsOf(basis, settlement.prices);
  const block = isByHour ? settlement.minChannelPrepaySeconds : settlement.minChannelPrepayBytes;
  const payer = new Payer({ block, escrow: ESCROW, terms, tolerancePercent: TOLERANCE_PERCENT });
  if (!isByHour) payer.capLead(block, MOST_AHEAD_BYTES);
  payer.setVoucherRate(settlement.voucherRatePerSecond ?? 0n);
  const cumulative = payer.opening(0n, block);
  const { signature } = await sign(signer, channelMessage(channel, openedAt, cumulative));
  // Before the request: the node can have begun to count when its answer arrives.
  const startedMs = performance.now();
  const opened = await api.openSession({
    credential: { channel, type: 'channel' },
    peer: { payload: { public_key: wireGuard.publicKey }, type: 'wireguard' },
    terms,
    voucher: { cumulative, signature },
  });
  payer.recordIssued(cumulative);
  vouchers.push(cumulative);
  const { sessionId } = opened;
  return { api, channel, openedAt, payer, peer: opened.peer.payload as Paid['peer'], sessionId, startedMs, vouchers };
}

/** What the node has cashed of a channel, once it was told to. */
async function redeemed(channel: Address): Promise<bigint> {
  await node?.api.node.redeemNow({});
  return (await chain.sdk.read.channels.fetch(channel)).value.redeemed;
}

/** The own end of the tunnel. Its address goes to nobody but the node. */
function openTunnel({ peer }: Paid): void {
  inClient('ip', 'link', 'add', DEVICE, 'type', 'wireguard');
  const key = ['private-key', '/dev/stdin'];
  const end = ['endpoint', `${HOST}:${String(peer.port)}`, 'allowed-ips', '0.0.0.0/0', 'persistent-keepalive', '5'];
  const args = ['netns', 'exec', CLIENT_NAMESPACE ?? '', 'wg', 'set', DEVICE, ...key, 'peer', peer.public_key, ...end];
  execFileSync('ip', args, { input: wireGuard.privateKey });
  const own = peer.addresses.find((one) => !one.includes(':')) ?? '';
  inClient('ip', 'addr', 'add', own, 'dev', DEVICE);
  inClient('ip', 'link', 'set', DEVICE, 'mtu', String(peer.mtu), 'up');
  inClient('ip', 'route', 'add', `${NOWHERE}.0/24`, 'dev', DEVICE);
}

/** What the own end of the tunnel has counted. */
function tunnelUsage(): Usage {
  const [, rx = '0', tx = '0'] = inClient('wg', 'show', DEVICE, 'transfer').trim().split(/\s+/);
  return { rxBytes: BigInt(rx), seconds: 0n, txBytes: BigInt(tx) };
}

function stopTraffic(): void {
  flood?.kill('SIGKILL');
  flood = undefined;
}

const clockUsage = (startedMs: number) => (): Usage => ({
  rxBytes: 0n,
  seconds: BigInt(Math.floor((performance.now() - startedMs) / 1_000)),
  txBytes: 0n,
});

describe.skipIf(LAB_DAEMON === undefined || CLIENT_NAMESPACE === undefined)(
  'T6/local-payer',
  { timeout: 180_000 },
  () => {
    beforeAll(async () => {
      chain = await openLocalChain();
      const privateKey = execFileSync('wg', ['genkey'], { encoding: 'utf8' });
      wireGuard = {
        privateKey,
        publicKey: execFileSync('wg', ['pubkey'], { encoding: 'utf8', input: privateKey }).trim(),
      };
      await startNode();
    }, 240_000);

    afterEach(stopTraffic);

    afterAll(async () => {
      await node?.stop();
    }, 60_000);

    it('by the hour: the node never ends it, also after a burst of vouchers, and cashes what was used', async () => {
      const { owner: signer } = chain;
      const paid = await openPaid('per_hour');
      const { api, channel, openedAt, payer, sessionId, vouchers } = paid;
      const usage = clockUsage(paid.startedMs);
      const stop = new AbortController();
      const paying = payAsYouGo({ api, channel, openedAt, payer, sessionId, signer, usage }, stop.signal);
      const failed = paying.then(
        () => undefined,
        (error: unknown) => error,
      );

      await wait(15_000);
      // More at once than a node takes. It may refuse some for now, and nothing else may come of it.
      const cumulative = payer.paid;
      const { signature } = await sign(signer, channelMessage(channel, openedAt, cumulative));
      const again = Array.from({ length: 40 }, () =>
        api.sendChannelVoucher(channel, { voucher: { cumulative, signature } }),
      );
      for (const one of await Promise.allSettled(again)) {
        if (one.status === 'fulfilled') continue;
        expect(one.reason).toBeInstanceOf(nodeapi.ApiError);
        expect(one.reason).toMatchObject({ code: 'rate_limited' });
      }
      await wait(25_000);
      expect((await api.getSession(sessionId)).status).toBe('active');
      stop.abort();
      expect(await failed).toBeUndefined();

      const used = usage().seconds;
      const last = vouchers.at(-1) ?? 0n;
      expect(new Set(vouchers).size).toBeGreaterThan(4);
      expect(last).toBeLessThanOrEqual(owed('per_hour', PRICES.channelPricePerHour, used));
      // The last voucher takes back what was signed ahead, so the node gets that one: what was used, to a few seconds.
      const got = await redeemed(channel);
      expect(vouchers).toContain(got);
      expect(got).toBeLessThanOrEqual(last);
      expect(got).toBeGreaterThanOrEqual(owed('per_hour', PRICES.channelPricePerHour, used - 5n));
    });

    it('by the GB: real traffic through a tunnel is paid as it flows', async () => {
      const { owner: signer } = chain;
      const paid = await openPaid('per_gb');
      const { api, channel, openedAt, payer, sessionId, vouchers } = paid;
      openTunnel(paid);
      const stop = new AbortController();
      const session = { api, channel, openedAt, payer, sessionId, signer, usage: tunnelUsage };
      const failed = payAsYouGo(session, stop.signal).then(
        () => undefined,
        (error: unknown) => error,
      );
      flood = spawn('ip', ['netns', 'exec', CLIENT_NAMESPACE ?? '', process.execPath, '-e', FLOOD], {
        stdio: 'inherit',
      });

      await wait(40_000);
      expect((await api.getSession(sessionId)).status).toBe('active');
      stopTraffic();
      await wait(1_000);
      stop.abort();
      expect(await failed).toBeUndefined();

      const used = amountOf(tunnelUsage(), 'per_gb');
      // Far more than the first voucher paid for, or this would prove nothing.
      expect(owed('per_gb', PRICES.channelPricePerGb, used)).toBeGreaterThan(2n * (vouchers[0] ?? 0n));
      const got = await redeemed(channel);
      expect(vouchers).toContain(got);
      expect(got).toBeLessThanOrEqual(owed('per_gb', PRICES.channelPricePerGb, used));
      expect(got).toBeGreaterThan(owed('per_gb', PRICES.channelPricePerGb, (used * 9n) / 10n));
    });

    it('without new vouchers the node ends it, and gets no more than was signed', async () => {
      const { api, channel, sessionId, vouchers } = await openPaid('per_hour');
      await until('the end of the credit', async () => {
        try {
          const { closeReason, status } = await api.getSession(sessionId);
          if (closeReason !== undefined) expect(closeReason).toBe(nodeapi.REASON_CREDIT_EXHAUSTED);
          return status !== 'active';
        } catch (error) {
          // It may have forgotten the session by now.
          if (nodeapiCode(error) === 'session_not_found') return true;
          throw error;
        }
      });
      const [only = 0n] = vouchers;
      expect(vouchers).toHaveLength(1);
      expect(await redeemed(channel)).toBeLessThanOrEqual(only);
    });
  },
);

function nodeapiCode(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}
