// Devnet and a real node: a channel is opened and paid for, a session is held without any traffic, and all is closed.
// It runs only when SENTINEL_LIVE_KEY names the key file of a test wallet with some tokens.
import { generateKeyPairSync } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { decodeEvents } from '../../src/api/event.js';
import { newNodeTransport } from '../../src/api/node-transport.js';
import { encodeValue } from '../../src/api/schema.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { live as isLive, session, voucher } from '../../src/index.js';
import type { Keyed } from '../../src/index.js';
import { wireGuardPeerRequestSchema, type NodeApi, type Voucher } from '../../src/nodeapi/api.js';
import { discover, newPinnedClient, type Discovered } from '../../src/nodeapi/nodeapi.js';
import { AT, KEY_FILE, Live, nowSeconds, PROGRAM } from '../support/live.js';

const MOST_ESCROW = 50_000_000n;

const transport = newNodeTransport();

let api: NodeApi;
/** What has to be paid ahead, in base units. */
let block: bigint;
let channel: Keyed<dvpn.Channel>;
let escrow: bigint;
let found: Discovered & { readonly node: Keyed<dvpn.Node> };
let live: Live;

/** The first node with WireGuard that answers. Which one it is does not matter. */
async function findNode(): Promise<typeof found> {
  const config = await live.sdk.read.config();
  const nodes = (await live.sdk.read.nodes.find()).filter(
    ({ value }) => value.status === dvpn.LISTING_STATUS_LISTED && isLive(value, config, nowSeconds()),
  );
  for (const node of nodes) {
    try {
      const options = { grants: live.sdk.read, node: node.value, nodeAddress: node.address, programId: PROGRAM };
      const answer = await discover({ ...options, timeoutMs: 6_000, transport });
      if (answer.metadata.service.type === 'wireguard') return { ...answer, node };
    } catch (error) {
      process.stdout.write(`no answer from ${node.address}: ${(error as Error).name}\n`);
    }
  }
  throw new Error('no node answers');
}

async function sign(cumulative: bigint): Promise<Voucher> {
  const message = voucher.channelMessage(channel.address, channel.value.openedAt, cumulative);
  return { cumulative, signature: (await voucher.sign(live.signer, message)).signature };
}

describe.skipIf(KEY_FILE === undefined)('T6/live-session', { timeout: 180_000 }, () => {
  beforeAll(async () => {
    live = await Live.start();
    await live.sweep();
    found = await findNode();

    const { settlement } = found.metadata;
    const terms = session.termsOf('per_gb', settlement.prices);
    const limits = { configured: 0n, maximum: 1_000_000_000n, minimum: settlement.minChannelPrepayBytes };
    const bytes = session.prepayBlock(terms, limits);
    block = session.owed(terms.basis, terms.price, bytes);
    escrow = block * 2n;
    expect(escrow).toBeLessThanOrEqual(MOST_ESCROW);
  }, 180_000);

  afterAll(() => live.sweep(), 120_000);

  it('opens a channel after the free checks, and only one', async () => {
    const terms = { kind: 'voucher', voucherSigner: live.owner } as const;
    const query = { escrow, node: found.node.address, signer: live.signer, terms };
    const checked = await live.sdk.user.checkChannel(query);
    const { slot } = await live.send('open_channel', live.sdk.user.openChannel(checked));

    const [address] = await dvpn.findChannelPda({ channelId: checked.plan.channelId, owner: live.owner }, AT);
    channel = await live.sdk.read.channels.fetch(address, { minContextSlot: slot });
    expect(channel.value).toMatchObject({ escrow, node: found.node.address, redeemed: 0n });
    await expect(live.sdk.user.checkChannel(query)).rejects.toMatchObject({ reason: 'channelExists' });
  });

  it('holds a session with vouchers that the node accepts', async () => {
    const { api: info, settlement } = found.metadata;
    const url = info.urls[0] ?? '';
    api = newPinnedClient(url, { fingerprint: info.tlsSha256, signer: live.signer, transport });

    const { publicKey } = generateKeyPairSync('x25519');
    const key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
    const payload = encodeValue(wireGuardPeerRequestSchema, { publicKey: key }) as Record<string, never>;
    const opened = await api.openSession({
      credential: { channel: channel.address, type: 'channel' },
      peer: { payload, type: 'wireguard' },
      terms: session.termsOf('per_gb', settlement.prices),
      voucher: await sign(block),
    });
    expect(opened.ledger).toMatchObject({ cumulativeBaseUnits: block, escrowBaseUnits: escrow });

    const { ledger } = await api.sendChannelVoucher(channel.address, { voucher: await sign(escrow) });
    expect(ledger.cumulativeBaseUnits).toBe(escrow);
    expect(await api.getSession(opened.sessionId)).toMatchObject({ status: 'active' });
    expect((await api.getChannel(channel.address)).ledger.cumulativeBaseUnits).toBe(escrow);
    expect(await api.getHealth()).toBeTypeOf('object');

    const events = decodeEvents(await api.getSessionEvents(opened.sessionId));
    await api.closeSession(opened.sessionId);
    const names: string[] = [];
    for await (const { isComment, name } of events) if (!isComment) names.push(name);
    expect(names.at(-1)).toBe('closed');
    expect((await api.getSession(opened.sessionId)).status).not.toBe('active');
  });

  it('a voucher over the escrow is refused with a code', async () => {
    await expect(api.sendChannelVoucher(channel.address, { voucher: await sign(escrow + 1n) })).rejects.toHaveProperty(
      'code',
    );
  });
});
