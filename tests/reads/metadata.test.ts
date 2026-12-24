// Devnet, reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_READS is set.
//
// A real node and a real provider sign their metadata, and each step of the check is done by its own function. They
// belong to other people: each is asked once, 30 at most, and the first that proves who it is ends the search. What is
// printed are counts and names of errors, and no address, also when a test fails.
import { generateKeyPairSigner, type Address } from '@solana/kit';
import { beforeAll, describe, expect, it } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import * as auth from '../../src/auth/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import {
  Client,
  defaultRpcConfig,
  live as isLive,
  newClient,
  nodeUri,
  PERM_SIGN_NODE_METADATA,
  PERM_SIGN_PROVIDER_METADATA,
  providerUri,
} from '../../src/index.js';
import * as nodeapi from '../../src/nodeapi/index.js';
import * as providerapi from '../../src/providerapi/index.js';

// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
const MOST_ASKED = 30;
const PAUSE_MS = 3_000;
const SEARCH_MS = 300_000;
const TIMEOUT_MS = 6_000;

const transport = newNodeTransport();

interface Found<TMetadata> {
  readonly address: Address;
  readonly metadata: TMetadata;
  readonly now: Date;
  readonly owner: Address;
  readonly signed: auth.SignedMessage;
}

let client: Client;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
const nameOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);
/** The name of the error, or `none`. The text of an error may hold an address. */
const refusal = (promise: Promise<unknown>): Promise<string> => promise.then(() => 'none', nameOf);

/** The first of them that proves who it is. */
async function firstThatProves<TItem, TMetadata>(
  kind: string,
  items: readonly TItem[],
  ask: (item: TItem) => Promise<Found<TMetadata>>,
): Promise<Found<TMetadata>> {
  const refusals = new Map<string, number>();
  let found: Found<TMetadata> | undefined;
  for (const item of items.slice(0, MOST_ASKED)) {
    try {
      found = await ask(item);
      break;
    } catch (error) {
      refusals.set(nameOf(error), (refusals.get(nameOf(error)) ?? 0) + 1);
    }
  }
  const counts = [...refusals].map(([name, count]) => `${name} ${String(count)}`).join(', ');
  const text = `${kind}: ${String(items.length)} listed, before the first that proves itself: ${counts || 'none'}`;
  process.stdout.write(`\n${text}\n`);
  if (found === undefined) throw new Error(`no ${kind} proves who it is; ${text}`);
  return found;
}

async function findNode(): Promise<Found<nodeapi.Metadata>> {
  const config = await client.config();
  await pause();
  const now = BigInt(Math.floor(Date.now() / 1_000));
  const nodes = (await client.nodes.find()).filter(
    ({ value }) => value.status === dvpn.LISTING_STATUS_LISTED && isLive(value, config, now),
  );
  return firstThatProves('node', nodes, async ({ address, value }) => {
    const insecure = nodeapi.newInsecureClient(nodeUri(value), { timeoutMs: TIMEOUT_MS, transport });
    const signed = await insecure.getMetadata();
    const [asked, { owner }] = [new Date(), value];
    const about = { grants: client, nodeAddress: address, now: asked, owner, programId: PROGRAM };
    return { address, metadata: await nodeapi.verifyMetadata(signed, about), now: asked, owner, signed };
  });
}

async function findProvider(): Promise<Found<providerapi.Metadata>> {
  await pause();
  const listed = (await client.providers.find()).filter(({ value }) => value.status === dvpn.LISTING_STATUS_LISTED);
  return firstThatProves('provider', listed, async ({ address, value }) => {
    const insecure = providerapi.newInsecureClient(providerUri(value), { timeoutMs: TIMEOUT_MS, transport });
    const signed = await insecure.getMetadata();
    const [now, { owner }] = [new Date(), value];
    const about = { grants: client, now, owner, programId: PROGRAM, providerAddress: address };
    return { address, metadata: await providerapi.verifyMetadata(signed, about), now, owner, signed };
  });
}

/** The same bytes with one bit changed. */
function changed(bytes: ArrayLike<number>): Uint8Array {
  const copy = Uint8Array.from(bytes);
  copy[0] = (copy[0] ?? 0) ^ 1;
  return copy;
}

/** What the metadata of a node claims, read by its names in the JSON. */
function claims(value: unknown): auth.MetadataClaims {
  const raw = value as Record<'expires_at' | 'issued_at', bigint> & Record<string, Address>;
  const { expires_at: expiresUnix, issued_at: issuedUnix } = raw;
  const { node: subject = PROGRAM, operator = PROGRAM, owner = PROGRAM, program_id: programId = PROGRAM } = raw;
  return { expiresUnix, issuedUnix, operator, owner, programId, subject, version: Number(raw['version']) };
}

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T6/live-metadata', { timeout: 60_000 }, () => {
  let node: Found<nodeapi.Metadata>;

  beforeAll(async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    // The token is not looked at here.
    client = new Client({ network: { mint: PROGRAM, name: 'devnet', programId: PROGRAM }, rpc });
    node = await findNode();
  }, SEARCH_MS);

  it('a node says which one it is, and for how long', () => {
    const { address, metadata, now, owner, signed } = node;
    expect(metadata.node === address, 'the node').toBe(true);
    expect(metadata.operator === signed.signer, 'the operator').toBe(true);
    expect(metadata.owner === owner, 'the owner').toBe(true);
    expect(metadata.programId).toBe(PROGRAM);
    expect(metadata.expiresAt).toBeGreaterThan(auth.unixSeconds(now));
    expect(metadata.expiresAt - metadata.issuedAt).toBeLessThanOrEqual(auth.METADATA_TTL_SECONDS);
  });

  it('its signature is good for these bytes and this purpose only', async () => {
    const { payload, signature, signer } = node.signed;
    const message = await auth.sha256(payload);
    const { DOMAIN_NODE_METADATA: domain, DOMAIN_PROVIDER_METADATA: otherDomain } = auth;
    expect(await refusal(auth.verify(signer, domain, { message, signature }))).toBe('none');
    expect(await refusal(auth.verifySignedMessage(node.signed, domain))).toBe('none');

    const other = { message: changed(message), signature };
    expect(await refusal(auth.verify(signer, domain, other))).toBe('InvalidSignatureError');
    expect(await refusal(auth.verifySignedMessage(node.signed, otherDomain))).toBe('InvalidSignatureError');
  });

  it('the general check gives the same, and refuses it for another node', async () => {
    const { address, now, owner, signed } = node;
    const decode = (value: unknown): unknown => value;
    expect(claims(auth.decodeSignedMessage(signed, decode)).subject === address, 'the node').toBe(true);

    const check = (subject: Address): Promise<unknown> => {
      const expected = { operator: signed.signer, owner, programId: PROGRAM, subject, version: auth.METADATA_VERSION };
      const permission = PERM_SIGN_NODE_METADATA;
      const about = { domain: auth.DOMAIN_NODE_METADATA, expected, now, permission };
      const full = { ...about, ttlSeconds: auth.METADATA_TTL_SECONDS };
      return auth.verifyMetadata(signed, { check: full, claims, decode, grants: client });
    };
    expect(await refusal(check(address))).toBe('none');
    expect(await refusal(check(PROGRAM))).toBe('MetadataMismatchError');
  });

  it('the chain says who may sign for the owner', async () => {
    const { address, owner, signed } = node;
    const query = { owner, permission: PERM_SIGN_NODE_METADATA, subjects: [address] };
    expect(await refusal(auth.authorize(client, { ...query, signer: signed.signer }))).toBe('none');
    const { address: stranger } = await generateKeyPairSigner();
    expect(await refusal(auth.authorize(client, { ...query, signer: stranger }))).toBe('UnauthorizedError');
  });
});

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T6/live-provider-metadata', () => {
  it('a provider says which one it is, and a stranger may not sign for it', { timeout: SEARCH_MS }, async () => {
    const { address, metadata, now, owner, signed } = await findProvider();
    expect(metadata.provider === address, 'the provider').toBe(true);
    expect(metadata.operator === signed.signer, 'the operator').toBe(true);
    expect(metadata.owner === owner, 'the owner').toBe(true);
    expect(metadata.programId).toBe(PROGRAM);
    expect(metadata.expiresAt).toBeGreaterThan(auth.unixSeconds(now));

    const { address: stranger } = await generateKeyPairSigner();
    const about = { grants: client, now, owner, programId: PROGRAM, providerAddress: address };
    const another = providerapi.verifyMetadata({ ...signed, signer: stranger }, about);
    expect(await refusal(another)).not.toBe('none');
    const query = { owner, permission: PERM_SIGN_PROVIDER_METADATA, signer: stranger, subjects: [address] };
    expect(await refusal(auth.authorize(client, query))).toBe('UnauthorizedError');
  });
});
