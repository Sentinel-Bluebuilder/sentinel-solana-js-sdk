// A real client and a real node on a new local chain: the client opens a channel and a session, and ends it again. The two
// are in network namespaces without a way out of the computer, so the client's check of its tunnel is switched off: this
// test does NOT prove that the tunnel carries traffic. Only the workflow local-session has all that it needs.
import type { Address } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Code, ConnectError, type Session } from '../../src/daemon/daemon.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { PROGRAM_ID, SETTINGS } from '../support/chain.js';
import { LAB_DAEMON, LocalDaemon, openLocalChain, until, type LocalChain } from '../support/local-lab.js';

/** The namespace of the client: its tunnel must not take the routes of the node. */
const CLIENT_NAMESPACE = process.env['SENTINEL_LOCAL_CLIENT'];
/** Where the client finds the node and the chain. */
const HOST = process.env['SENTINEL_LOCAL_HOST'] ?? '';

const ESCROW = 2_000_000n;
const NODE_PORT = 28_443;
const PRICES = { channelPricePerGb: 1_000_000n, channelPricePerHour: 3_600n, leasePricePerHour: 3_600n };
const START_MS = 60_000;
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

let chain: LocalChain;
let client: LocalDaemon | undefined;
/** How the start of the client ended. */
let clientStart: PromiseSettledResult<void>;
let node: LocalDaemon | undefined;
let nodeAddress: Address;

const text = (value: string): Uint8Array => new TextEncoder().encode(value);

async function startNode(): Promise<void> {
  const { owner, sdk, send } = chain;
  const daemon = new LocalDaemon({
    // It would ask servers of others how fast the line is.
    environment: { SENTINEL_DVPND_SPEEDTEST_ENABLED: 'false' },
    init: [
      ...['--api-hosts', HOST, '--api-port', String(NODE_PORT), '--country', 'DE', '--peer-allow-private'],
      `--prices.channel-per-gb=${String(PRICES.channelPricePerGb)}`,
      `--prices.channel-per-hour=${String(PRICES.channelPricePerHour)}`,
      `--prices.lease-per-hour=${String(PRICES.leasePricePerHour)}`,
    ],
    owner: owner.address,
    tag: 'n8',
  });
  node = daemon;
  const nodeId = Uint8Array.from(Buffer.from(daemon.id, 'hex'));
  [nodeAddress] = await dvpn.findNodePda({ nodeId, owner: owner.address }, { programAddress: PROGRAM_ID });
  const about = { bond: SETTINGS.minNodeBond, country: text('DE'), nodeId, prices: PRICES, protocols: 1 };
  const uri = text(`https://${HOST}:${String(NODE_PORT)}`);
  await send(
    await sdk.operator.openNode({ ...about, owner: owner.address, signer: owner, uri }),
    await sdk.operator.listNode({ node: nodeAddress, signer: owner }),
  );
  await daemon.start(async (api) => (await api.node.getNodeInfo({})).info?.address === nodeAddress);
}

async function startClient(): Promise<void> {
  client = new LocalDaemon({
    environment: {
      // The resolver of the computer is one for all namespaces.
      SENTINEL_DVPND_NETWORK_DNS_BACKEND: 'none',
      // It asks public servers, and there is no way to them.
      SENTINEL_DVPND_NETWORK_TUNNEL_CHECK: 'false',
      SENTINEL_DVPND_RPC_URL: `http://${HOST}:8899`,
      SENTINEL_DVPND_RPC_WS_URL: `ws://${HOST}:8900`,
    },
    init: ['--peer-allow-private'],
    namespace: CLIENT_NAMESPACE,
    owner: chain.owner.address,
    tag: 'c8',
  });
  // It answers before it is ready for a session. This call is refused until then, and changes nothing.
  await client.start(async ({ client: api }) => {
    try {
      await api.stopSession({ id: UNKNOWN });
      return false;
    } catch (error) {
      if (ConnectError.from(error).code === Code.NotFound) return true;
      throw error;
    }
  });
}

/**
 * The client, once it has started. Its start already needs a call of the SDK, so a fault there has to fail the tests: an
 * error before all tests would leave none that can.
 */
function startedClient(): LocalDaemon {
  if (clientStart.status === 'rejected') throw new Error('the client did not start', { cause: clientStart.reason });
  if (client === undefined) throw new Error('not started');
  return client;
}

describe.skipIf(LAB_DAEMON === undefined || CLIENT_NAMESPACE === undefined)(
  'T7/local-session',
  { timeout: 150_000 },
  () => {
    beforeAll(async () => {
      chain = await openLocalChain();
      await startNode();
      [clientStart] = await Promise.allSettled([startClient()]);
    }, 240_000);

    afterAll(async () => {
      await client?.stop();
      await node?.stop();
    }, 90_000);

    // From the start to the end it takes far less than 30 seconds. After that the client would take a tunnel through
    // which no public server answers for a dead one.
    it('starts a session, watches it, reads it and ends it', async () => {
      const { client: api } = startedClient().api;
      if (node === undefined) throw new Error('not started');

      const newChannel = { escrow: ESCROW, mode: dvpn.POSITION_MODE_VOUCHER };
      const { session: started } = await api.startSession(
        { credential: { kind: { case: 'newChannel', value: newChannel } }, node: nodeAddress },
        { timeoutMs: START_MS },
      );
      expect(started).toMatchObject({ error: '', node: nodeAddress, service: 'wireguard', status: 'active' });
      const { channel = '', id = '' } = started ?? {};

      const updates = api.watchSession({ id }, { timeoutMs: START_MS });
      const seen: Session[] = [];
      const watch = async (): Promise<void> => {
        for await (const { session } of updates) if (session) seen.push(session);
      };
      // Kept, not thrown, so that a failure below is the one that is shown.
      const watched = watch().catch((error: unknown) => error);
      await until('the first word of the watch', () => seen.length > 0);

      expect((await api.getSession({ id })).session).toMatchObject({
        channel,
        id,
        node: nodeAddress,
        status: 'active',
      });
      // The other two sides know it too.
      const { session: atNode } = await node.api.node.getNodeSession({ id });
      expect(atNode).toMatchObject({ id, status: 'active', subject: channel });
      const { value: deposit } = await chain.sdk.read.channels.fetch(channel as Address);
      expect(deposit).toMatchObject({ escrow: ESCROW, node: nodeAddress, owner: chain.owner.address });

      const ended = { error: 'stopped by user', id, status: 'ended' };
      expect(await api.stopSession({ id })).toMatchObject({
        dnsRevertFailed: false,
        killSwitchReleased: true,
        session: ended,
      });
      // The watch ends by itself, after it has told how the session ended.
      expect(await watched).toBeUndefined();
      expect(seen[0]).toMatchObject({ channel, id, status: 'active' });
      expect(seen.at(-1)).toMatchObject(ended);
      expect((await api.getSession({ id })).session).toMatchObject(ended);
      expect((await node.api.node.getNodeSession({ id })).session?.status).not.toBe('active');
    });

    it('knows no session with another id', async () => {
      const { client: api } = startedClient().api;
      await expect(api.getSession({ id: UNKNOWN })).rejects.toMatchObject({ code: Code.NotFound });
      await expect(api.stopSession({ id: UNKNOWN })).rejects.toMatchObject({ code: Code.NotFound });
    });
  },
);
