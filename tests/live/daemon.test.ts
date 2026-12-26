// Devnet and the public Go daemon in all its roles on this computer. This SDK opens the node, the provider and the plan,
// controls the daemons, asks for a ticket, opens sessions and signs vouchers; the Go side checks and redeems them.
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

import type { Address } from '@solana/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import {
  decodeTicket,
  encodeSignedTicketRequest,
  hashTicket,
  signTicketRequest,
  TICKET_VERSION,
} from '../../src/auth/ticket.js';
import { Code, type Session } from '../../src/daemon/daemon.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { session, voucher } from '../../src/index.js';
import * as nodeapi from '../../src/nodeapi/index.js';
import * as providerapi from '../../src/providerapi/index.js';
import { DAEMON_FILE, LabDaemon } from '../support/daemon-lab.js';
import { AT, KEY_FILE, Live, nowSeconds, PROGRAM } from '../support/live.js';

/** The namespace of the client, from tools/test-daemon.sh: its tunnel must not take the routes of the node. */
const CLIENT_NAMESPACE = process.env['SENTINEL_LAB_CLIENT'];
/** Where the client finds the node. */
const HOST = process.env['SENTINEL_LAB_HOST'] ?? '127.0.0.1';
/** Sends about 5 MB a second through the tunnel to an address of nobody. */
const FLOOD = `const socket = require('node:dgram').createSocket('udp4'); const packet = Buffer.alloc(1200);
setInterval(() => { for (let i = 0; i < 42; i += 1) socket.send(packet, 9, '198.51.100.1', () => undefined); }, 10);`;
const FLOOD_BYTES = 130_000_000n;
const NODE_PORT = 28_443;
const PLAN_PRICE = 1_000_000n;
const PRICES = { channelPricePerGb: 1_000_000n, channelPricePerHour: 3_600n, leasePricePerHour: 3_600n };
const PRIVATE = { allowPrivateAddress: true } as const;
const PROVIDER_PORT = 28_444;
const REST_MS = 20_000;
const TUNNEL_MS = 120_000;
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

const transport = newNodeTransport(PRIVATE);

const running: LabDaemon[] = [];

let client: LabDaemon;
let live: Live;
let nodeAddress: Address;
let nodeDaemon: LabDaemon;
let plan: Address;
let providerAddress: Address;
let providerDaemon: LabDaemon;

/** Runs a program where the client daemon runs, and gives what it writes. */
const inClient = (...command: string[]): string =>
  execFileSync('ip', ['netns', 'exec', CLIENT_NAMESPACE ?? '', ...command], { encoding: 'utf8', timeout: 60_000 });

/** The interface that a packet of the client to the internet leaves by. */
const wayOut = (): string | undefined => /\bdev (\S+)/.exec(inClient('ip', 'route', 'get', '1.1.1.1'))?.[1];

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

/** Asks again until the answer is right: a daemon sees the chain a moment later. */
async function eventually<T>(ask: () => Promise<T>, isRight: (answer: T) => boolean): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    const answer = await ask();
    if (isRight(answer) || tries === 20) return answer;
    await wait(3_000);
  }
}

async function nodeClient(): Promise<{ api: nodeapi.NodeApi; metadata: nodeapi.Metadata }> {
  const { read } = live.sdk;
  const { value: node } = await read.nodes.fetch(nodeAddress);
  const { metadata } = await nodeapi.discover({
    ...PRIVATE,
    grants: read,
    node,
    nodeAddress,
    programId: PROGRAM,
    transport,
  });
  const [url = ''] = metadata.api.urls;
  const pinned = { ...PRIVATE, fingerprint: metadata.api.tlsSha256, signer: live.signer, transport };
  return { api: nodeapi.newPinnedClient(url, pinned), metadata };
}

async function openMarket(): Promise<void> {
  const { owner, sdk, signer } = live;
  const { minNodeBond, minProviderBond } = await sdk.read.config();
  const planId = randomBytes(32);
  const [nodeId, providerId] = [nodeDaemon.id, providerDaemon.id];
  [nodeAddress] = await dvpn.findNodePda({ nodeId, owner }, AT);
  [providerAddress] = await dvpn.findProviderPda({ owner, providerId }, AT);
  [plan] = await dvpn.findPlanPda({ planId, provider: providerAddress }, AT);
  const node = { bond: minNodeBond, country: text('DE'), nodeId, owner, prices: PRICES, protocols: 1, signer };
  const provider = { bond: minProviderBond, owner, providerId, signer };
  const terms = { dataCapGb: 1, durationSeconds: 86_400, maxConnections: 2, planId, price: PLAN_PRICE };
  await live.send(
    'open_node',
    sdk.operator.openNode({ ...node, uri: text(`https://${HOST}:${String(NODE_PORT)}`) }),
    sdk.operator.listNode({ node: nodeAddress, signer }),
  );
  await live.send(
    'open_provider',
    sdk.operator.openProvider({ ...provider, uri: text(`https://${HOST}:${String(PROVIDER_PORT)}`) }),
    sdk.operator.listProvider({ provider: providerAddress, signer }),
  );
  await live.send(
    'open_plan',
    sdk.operator.openPlan({ ...terms, provider: providerAddress, signer }),
    sdk.operator.listPlan({ plan, provider: providerAddress, signer }),
  );
}

function wireGuardPeer(): nodeapi.PeerRequest {
  const { publicKey } = generateKeyPairSync('x25519');
  const key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const payload = nodeapi.encodeValue(nodeapi.wireGuardPeerRequestSchema, { publicKey: key }) as nodeapi.JsonObject;
  return { payload, type: 'wireguard' };
}

describe.skipIf(KEY_FILE === undefined || DAEMON_FILE === undefined)('T7/live-daemon', { timeout: 240_000 }, () => {
  beforeAll(async () => {
    live = await Live.start();
    await live.sweep();
    const shared = { keyFile: KEY_FILE ?? '', owner: live.owner };
    const prices = Object.entries({ gb: PRICES.channelPricePerGb, hour: PRICES.channelPricePerHour });
    nodeDaemon = new LabDaemon('n91', {
      ...shared,
      more: [
        ...['--api-hosts', HOST, '--api-port', String(NODE_PORT), '--country', 'DE', '--peer-allow-private'],
        ...prices.map(([unit, price]) => `--prices.channel-per-${unit}=${String(price)}`),
        `--prices.lease-per-hour=${String(PRICES.leasePricePerHour)}`,
      ],
    });
    running.push(nodeDaemon);
    providerDaemon = new LabDaemon('p91', {
      ...shared,
      more: ['--api-hosts', HOST, '--api-port', String(PROVIDER_PORT), '--peer-allow-private'],
    });
    running.push(providerDaemon);
    client = new LabDaemon('c91', { ...shared, more: ['--peer-allow-private'], namespace: CLIENT_NAMESPACE });
    running.push(client);
    await openMarket();
    for (const daemon of running) {
      await daemon.start();
      await wait(REST_MS);
    }
  }, 600_000);

  // Four programs ask the public chain server from one address, and it counts them together.
  beforeEach(() => wait(REST_MS), 2 * REST_MS);

  afterAll(async () => {
    for (const daemon of running.reverse()) await daemon.stop();
    await wait(REST_MS);
    await live.sweep();
  }, 300_000);

  it('T7/GetVersion, T7/GetNodeInfo, T7/GetProviderInfo', async () => {
    const { version } = await nodeDaemon.api.daemon.getVersion({});
    expect(version).toMatchObject({ network: 'devnet', programId: PROGRAM });
    expect((await nodeDaemon.api.node.getNodeInfo({})).info).toMatchObject({ address: nodeAddress });
    expect((await providerDaemon.api.provider.getProviderInfo({})).info).toMatchObject({ address: providerAddress });
  });

  it('T7/HeartbeatNow, T7/SyncConfigNow', async () => {
    await nodeDaemon.api.node.heartbeatNow({});
    await nodeDaemon.api.node.syncConfigNow({});
    const { value } = await live.sdk.read.nodes.fetch(nodeAddress);
    expect(value).toMatchObject({ ...PRICES, status: dvpn.LISTING_STATUS_LISTED });
  });

  it('T6/nodeapi/*/live, T7/ListNodeSessions, T7/GetNodeSession, T7/CloseNodeSession, T7/ListPositions: a session by vouchers, and the node takes nothing for what it did not deliver', async () => {
    const { owner, sdk, signer } = live;
    const { api, metadata } = await nodeClient();
    const { settlement } = metadata;
    const terms = session.termsOf('per_gb', settlement.prices);
    const limits = { configured: 0n, maximum: session.BYTES_PER_GB, minimum: settlement.minChannelPrepayBytes };
    const block = session.owed(terms.basis, terms.price, session.prepayBlock(terms, limits));
    const byVoucher = { kind: 'voucher', voucherSigner: owner } as const;
    const checked = await sdk.user.checkChannel({ escrow: 2n * block, node: nodeAddress, signer, terms: byVoucher });
    const { slot } = await live.send('open_channel', sdk.user.openChannel(checked));
    const [channel] = await dvpn.findChannelPda({ channelId: checked.plan.channelId, owner }, AT);
    const { openedAt } = (await sdk.read.channels.fetch(channel, { minContextSlot: slot })).value;
    const sign = async (cumulative: bigint): Promise<nodeapi.Voucher> => {
      const { signature } = await voucher.sign(signer, voucher.channelMessage(channel, openedAt, cumulative));
      return { cumulative, signature };
    };

    const credential = { channel, type: 'channel' } as const;
    const opened = await api.openSession({ credential, peer: wireGuardPeer(), terms, voucher: await sign(block) });
    await api.sendChannelVoucher(channel, { voucher: await sign(2n * block) });
    expect((await api.getChannel(channel)).ledger.cumulativeBaseUnits).toBe(2n * block);

    const { node } = nodeDaemon.api;
    expect((await node.listNodeSessions({})).sessions.map(({ id }) => id)).toContain(opened.sessionId);
    const { session: known } = await node.getNodeSession({ id: opened.sessionId });
    expect(known).toMatchObject({ id: opened.sessionId, subject: channel });
    const { positions } = await node.listPositions({});
    expect(positions).toContainEqual(expect.objectContaining({ address: channel, escrow: 2n * block, owner }));

    // The node tells the client why, by an event that was asked for before.
    const stream = await api.getSessionEvents(opened.sessionId, { signal: AbortSignal.timeout(60_000) });
    await node.closeNodeSession({ id: opened.sessionId });
    const told: (nodeapi.NodeEvent | undefined)[] = [];
    for await (const event of nodeapi.decodeEvents(stream)) {
      told.push(nodeapi.decodeEvent(event));
      if (told.at(-1)?.name === nodeapi.EVENT_CLOSED) break;
    }
    expect(told.at(-1)).toEqual({ data: { reason: nodeapi.REASON_OPERATOR }, name: nodeapi.EVENT_CLOSED });
    expect((await api.getSession(opened.sessionId)).status).not.toBe('active');
    const { signatures } = await node.redeemNow({});
    // It holds both vouchers, and nothing went through the tunnel.
    expect(signatures).toEqual([]);
    expect((await sdk.read.channels.fetch(channel)).value.redeemed).toBe(0n);
  });

  it('T6/providerapi/*/live, T7/AddRosterNodes, T7/ListRosterNodes, T7/RemoveRosterNodes, T7/ListLeases, T7/ListIssuedTickets, T7/ProbeNow, T7/KeepNow: a plan, its nodes, a ticket, and a session for it', async () => {
    const { owner, sdk, signer } = live;
    const { provider } = providerDaemon.api;
    await provider.addRosterNodes({ nodes: [nodeAddress], plan });
    await provider.probeNow({});
    await provider.keepNow({});
    const { nodes } = await eventually(
      () => provider.listRosterNodes({}),
      ({ nodes: [first] }) => first?.live === true && first.lease !== '',
    );
    expect(nodes).toMatchObject([{ live: true, node: nodeAddress, plan }]);
    expect((await provider.listLeases({})).leases).toMatchObject([{ node: nodeAddress }]);

    const lease = nodes[0]?.lease as Address;
    const { api: node } = await nodeClient();
    // The daemon of the provider pays the same lease; the test goes one unit above it.
    const paid = async (): Promise<bigint> => (await node.getLease(lease)).ledger.cumulativeBaseUnits;
    await expect.poll(paid, { interval: 2_000, timeout: 30_000 }).toBeGreaterThan(0n);
    const { ledger } = await node.getLease(lease);
    const { openedAt } = (await sdk.read.leases.fetch(lease)).value;
    expect(ledger).toMatchObject({ basis: 'per_hour', openedAt, status: 'open' });
    const cumulative = ledger.cumulativeBaseUnits + 1n;
    const { signature } = await voucher.sign(signer, voucher.leaseMessage(lease, openedAt, cumulative));
    const answer = await node.sendLeaseVoucher(lease, { voucher: { cumulative, signature } });
    expect(answer.ledger.cumulativeBaseUnits).toBe(cumulative);
    const events = nodeapi.decodeEvents(await node.getLeaseEvents(lease));
    expect((await events.next()).done).toBe(false);
    await events.return();

    const { value: account } = await sdk.read.providers.fetch(providerAddress);
    const about = { ...PRIVATE, grants: sdk.read, programId: PROGRAM, provider: account, providerAddress, transport };
    const { metadata } = await providerapi.discover(about);
    const [url = ''] = metadata.api.urls;
    const api = providerapi.newPinnedClient(url, { ...PRIVATE, fingerprint: metadata.api.tlsSha256, transport });
    expect(await api.getHealth()).toBeTypeOf('object');
    expect((await api.getNodes()).nodes).toMatchObject([{ live: true, node: nodeAddress }]);
    expect((await api.getPlanNodes(plan)).nodes).toMatchObject([{ live: true, node: nodeAddress }]);

    const checked = await sdk.user.checkSubscription({ maxPrice: PLAN_PRICE, plan, signer });
    await live.send('open_subscription', sdk.user.openSubscription(checked));
    const [subscription] = await dvpn.findSubscriptionPda({ owner, plan }, AT);
    const signed = await signTicketRequest(signer, {
      node: nodeAddress,
      nonce: randomBytes(16),
      provider: providerAddress,
      requestedUnix: nowSeconds(),
      subscription,
      version: TICKET_VERSION,
    });
    const { ticket } = await api.issueTicket({ ticketRequest: encodeSignedTicketRequest(signed) });
    expect(decodeTicket(ticket).ticket).toMatchObject({ node: nodeAddress, subscription, user: owner });
    expect((await provider.listIssuedTickets({})).tickets).toMatchObject([{ subscription }]);

    const opened = await node.openSession({ credential: { ticket, type: 'ticket' }, peer: wireGuardPeer() });
    const peer = nodeapi.decodeValue(nodeapi.wireGuardPeerResponseSchema, opened.peer.payload);
    expect(peer.addresses.length).toBeGreaterThan(0);
    await node.closeSession(opened.sessionId);

    // A ticket that is given back opens no session any more. Asked again, the node gives the same answer.
    const hash = Buffer.from(await hashTicket(decodeTicket(ticket).ticket)).toString('hex');
    const release = (): Promise<nodeapi.ReleasedTickets> => node.releaseTickets(lease, { tickets: [hash] });
    const first = await release().catch((error: unknown) => {
      // Only newer versions of the daemon have the call. The record of a run without it may not name it.
      if (!(error instanceof nodeapi.ApiError) || error.httpStatus !== 404) throw error;
      return undefined;
    });
    if (first === undefined) {
      process.stdout.write('releaseTickets: this node does not have the call\n');
    } else {
      expect(first.tickets).toEqual([{ consumedBytes: expect.any(BigInt) as bigint, ticket: hash }]);
      expect(await release()).toEqual(first);
      const again = node.openSession({ credential: { ticket, type: 'ticket' }, peer: wireGuardPeer() });
      await expect(again).rejects.toBeInstanceOf(nodeapi.ApiError);
      process.stdout.write('releaseTickets: the ticket was given back\n');
    }

    await provider.removeRosterNodes({ nodes: [nodeAddress], plan });
    expect((await provider.listRosterNodes({})).nodes).toEqual([]);
  });

  it('T7/ListSessions, T7/ListChannels, T7/ListTickets, and the refusals of a client', async () => {
    const { client: api } = client.api;
    expect((await api.listSessions({})).sessions).toEqual([]);
    expect((await api.listChannels({})).channels).toBeInstanceOf(Array);
    expect((await api.listTickets({})).tickets).toEqual([]);
    await expect(api.getSession({ id: UNKNOWN })).rejects.toMatchObject({ code: Code.NotFound });
    await expect(api.stopSession({ id: UNKNOWN })).rejects.toMatchObject({ code: Code.NotFound });
    await expect(api.startSession({ node: 'no address' })).rejects.toMatchObject({ code: Code.FailedPrecondition });
  });

  it.skipIf(CLIENT_NAMESPACE === undefined)(
    'T7/StartSession, T7/WatchSession, T7/GetSession, T7/StopSession, T7/ListRedemptions, T7/RedeemNow: traffic through a real tunnel, and the node redeems it',
    async () => {
      const { client: api } = client.api;
      const { node } = nodeDaemon.api;
      const direct = wayOut();
      // Two blocks of 100 MB at the price of the node are 200_000 units.
      const newChannel = { escrow: 2n * PRICES.channelPricePerGb, mode: dvpn.POSITION_MODE_VOUCHER };
      const request = { credential: { kind: { case: 'newChannel', value: newChannel } }, node: nodeAddress } as const;
      const { session: started } = await api.startSession(request, { timeoutMs: TUNNEL_MS });
      expect(started).toMatchObject({ error: '', node: nodeAddress, service: 'wireguard', status: 'active' });
      const { channel = '', id = '' } = started ?? {};
      process.stdout.write(`the client opened channel ${channel}\n`);

      const seen: Session[] = [];
      const watch = async (): Promise<void> => {
        for await (const { session: update } of api.watchSession({ id }, { timeoutMs: 2 * TUNNEL_MS })) {
          if (update) seen.push(update);
        }
      };
      // Kept, not thrown, so that a failure below is the one that is shown.
      const watched = watch().catch((error: unknown) => error);

      // One client has one tunnel.
      await expect(api.startSession(request)).rejects.toMatchObject({ code: Code.FailedPrecondition });

      const tunnel = wayOut();
      expect(tunnel).not.toBe(direct);
      expect(inClient('curl', '--silent', '--show-error', '--max-time', '30', 'http://1.1.1.1/')).not.toBe('');
      const { session: used } = await eventually(
        () => api.getSession({ id }),
        ({ session: now }) => (now?.usage?.rxBytes ?? 0n) > 0n && (now?.usage?.txBytes ?? 0n) > 0n,
      );
      expect(used).toMatchObject({ channel, id, status: 'active' });
      expect(used?.usage?.rxBytes).toBeGreaterThan(0n);
      expect(used?.usage?.txBytes).toBeGreaterThan(0n);
      expect((await node.getNodeSession({ id })).session).toMatchObject({ id, status: 'active', subject: channel });
      expect((await api.listChannels({})).channels).toContainEqual(expect.objectContaining({ address: channel }));

      // Enough for a voucher of one block, which is the least that the node can redeem.
      const flood = spawn('ip', ['netns', 'exec', CLIENT_NAMESPACE ?? '', process.execPath, '-e', FLOOD], {
        stdio: 'inherit',
      });
      const usage = async (): Promise<bigint> => {
        const { session: now } = await api.getSession({ id });
        return (now?.usage?.rxBytes ?? 0n) + (now?.usage?.txBytes ?? 0n);
      };
      try {
        await expect.poll(usage, { interval: 2_000, timeout: 90_000 }).toBeGreaterThan(FLOOD_BYTES);
      } finally {
        flood.kill('SIGKILL');
      }
      const { signatures } = await eventually(
        () => node.redeemNow({}),
        ({ signatures: sent }) => sent.length > 0,
      );
      process.stdout.write(`redeemed by the node: ${signatures.join(' ')}\n`);
      const { redeemed } = (await live.sdk.read.channels.fetch(channel as Address)).value;
      expect(redeemed).toBeGreaterThan(0n);
      expect(redeemed).toBeLessThanOrEqual(session.owed('per_gb', PRICES.channelPricePerGb, await usage()));
      expect((await node.listRedemptions({})).redemptions.flatMap(({ subjects }) => subjects)).toContain(channel);

      const stopped = await api.stopSession({ id });
      expect(stopped).toMatchObject({ dnsRevertFailed: false, killSwitchReleased: true });
      expect(stopped.session).toMatchObject({ error: 'stopped by user', id, status: 'ended' });

      // The watch ends by itself, after it has told how the session ended.
      expect(await watched).toBeUndefined();
      expect(seen[0]).toMatchObject({ id, status: 'active' });
      expect(seen.at(-1)).toMatchObject({ error: 'stopped by user', id, status: 'ended' });
      expect(seen.some(({ usage }) => (usage?.rxBytes ?? 0n) > 0n)).toBe(true);

      expect(wayOut()).toBe(direct);
      expect((await api.getSession({ id })).session).toMatchObject({ id, status: 'ended' });
      await expect(api.stopSession({ id })).rejects.toMatchObject({ code: Code.NotFound });
      expect((await node.getNodeSession({ id })).session?.status).not.toBe('active');
    },
  );
});
