// Devnet, a real provider and a real node: a plan is bought, the provider gives a ticket, and the node takes it.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

import type { Address } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import {
  decodeTicket,
  encodeSignedTicketRequest,
  signTicketRequest,
  TICKET_VERSION,
  verifyTicket,
} from '../../src/auth/ticket.js';
import { planProviderFilter } from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import type { Keyed } from '../../src/index.js';
import * as nodeapi from '../../src/nodeapi/index.js';
import * as providerapi from '../../src/providerapi/index.js';
import { AT, KEY_FILE, Live, nowSeconds, PROGRAM } from '../support/live.js';

const MOST_PRICE = 50_000_000n;
const NONCE_BYTES = 16;
const TIMEOUT_MS = 6_000;

interface Offer {
  readonly api: providerapi.ProviderApi;
  readonly metadata: providerapi.Metadata;
  readonly provider: Keyed<dvpn.Provider>;
}

const transport = newNodeTransport();

let live: Live;
let nodes: readonly Address[];
let offer: Offer;
let plan: Keyed<dvpn.Plan>;
let ticket: string;

/** Every provider that answers now. */
async function findOffers(): Promise<Offer[]> {
  const { read } = live.sdk;
  const listed = (await read.providers.find()).filter(({ value }) => value.status === dvpn.LISTING_STATUS_LISTED);
  const asked = listed.map(async (provider): Promise<Offer | undefined> => {
    const { address: providerAddress, value } = provider;
    try {
      const about = { grants: read, programId: PROGRAM, provider: value, providerAddress };
      const { metadata } = await providerapi.discover({ ...about, timeoutMs: TIMEOUT_MS, transport });
      const [url = ''] = metadata.api.urls;
      const api = providerapi.newPinnedClient(url, { fingerprint: metadata.api.tlsSha256, transport });
      return { api, metadata, provider };
    } catch (error) {
      process.stdout.write(`no answer from ${providerAddress}: ${(error as Error).name}\n`);
      return undefined;
    }
  });
  return (await Promise.all(asked)).filter((found) => found !== undefined);
}

/** The subscription of the test wallet to a plan, when it has one that still runs. */
async function given(to: Address): Promise<Address | undefined> {
  const [address] = await dvpn.findSubscriptionPda({ owner: live.owner, plan: to }, AT);
  const [found] = await live.sdk.read.subscriptions.fetchMaybeBatch([address]);
  return found && found.value.expiresAt > nowSeconds() ? address : undefined;
}

/** The first plan with a node that works, that the wallet has already or that is not too dear. */
async function choose(offers: readonly Offer[]): Promise<void> {
  for (const candidate of offers) {
    const plans = await live.sdk.read.plans.find([planProviderFilter(candidate.provider.address)]);
    for (const found of plans) {
      const { price, status } = found.value;
      const isForSale = status === dvpn.LISTING_STATUS_LISTED && price > 0n && price <= MOST_PRICE;
      if (!isForSale && (await given(found.address)) === undefined) continue;

      const roster = (await candidate.api.getPlanNodes(found.address)).nodes;
      nodes = roster.filter((entry) => entry.live).map(({ node }) => node);
      if (nodes.length === 0) continue;
      [offer, plan] = [candidate, found];
      return;
    }
  }
  throw new Error('no provider with a plan and a node that work');
}

async function buy(): Promise<Address> {
  const { owner, sdk, signer } = live;
  const checked = await sdk.user.checkSubscription({ maxPrice: MOST_PRICE, plan: plan.address, signer });
  const { slot } = await live.send('open_subscription', sdk.user.openSubscription(checked));
  const [subscription] = await dvpn.findSubscriptionPda({ owner, plan: plan.address }, AT);
  const { price } = (await sdk.read.subscriptions.fetch(subscription, { minContextSlot: slot })).value;
  expect(price).toBe(plan.value.price);
  return subscription;
}

describe.skipIf(KEY_FILE === undefined)('T6/live-ticket', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    live = await Live.start();
    await live.sweep();
    await choose(await findOffers());
  }, 300_000);

  afterAll(() => live.sweep(), 300_000);

  it('the provider answers', async () => {
    expect(await offer.api.getHealth()).toBeTypeOf('object');
    const { nodes: all } = await offer.api.getNodes();
    expect(all.map(({ node }) => node)).toEqual(expect.arrayContaining([...nodes]));
    expect(offer.metadata.plans).toContain(plan.address);
  });

  it('gives a ticket for one node to who has its plan', async () => {
    const { owner, sdk, signer } = live;
    const subscription = (await given(plan.address)) ?? (await buy());

    const [node] = nodes;
    if (node === undefined) throw new Error('no node');
    const provider = offer.provider.address;
    const nonce = randomBytes(NONCE_BYTES);
    const request = { node, nonce, provider, requestedUnix: nowSeconds(), subscription, version: TICKET_VERSION };
    const ticketRequest = encodeSignedTicketRequest(await signTicketRequest(signer, request));
    const issued = await offer.api.issueTicket({ ticketRequest });
    const signed = decodeTicket(issued.ticket);
    expect(signed.ticket).toMatchObject({ expiresUnix: issued.expiresAt, node, provider, subscription, user: owner });
    const { owner: providerOwner } = offer.provider.value;
    await verifyTicket(signed, { grants: sdk.read, node, now: new Date(), providerOwner });
    ({ ticket } = issued);
  });

  it('the node opens a session for the ticket', async () => {
    const { read } = live.sdk;
    const { node: nodeAddress } = decodeTicket(ticket).ticket;
    const { value: node } = await read.nodes.fetch(nodeAddress);
    const about = { grants: read, node, nodeAddress, programId: PROGRAM };
    const { metadata } = await nodeapi.discover({ ...about, timeoutMs: TIMEOUT_MS, transport });
    const [url = ''] = metadata.api.urls;
    const pinned = { fingerprint: metadata.api.tlsSha256, signer: live.signer, transport };
    const api = nodeapi.newPinnedClient(url, pinned);

    expect(metadata.service.type).toBe('wireguard');
    const { publicKey } = generateKeyPairSync('x25519');
    const key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
    const payload = nodeapi.encodeValue(nodeapi.wireGuardPeerRequestSchema, { publicKey: key }) as nodeapi.JsonObject;
    const opened = await api.openSession({
      credential: { ticket, type: 'ticket' },
      peer: { payload, type: 'wireguard' },
    });
    const peer = nodeapi.decodeValue(nodeapi.wireGuardPeerResponseSchema, opened.peer.payload);
    expect(peer.addresses.length).toBeGreaterThan(0);
    await api.closeSession(opened.sessionId);
    expect((await api.getSession(opened.sessionId)).status).not.toBe('active');
  });
});
