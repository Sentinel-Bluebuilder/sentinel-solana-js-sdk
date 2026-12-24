// Devnet, reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_LIVE_READS is set.
//
// A real node and a real provider sign their metadata, and each step of the check is done by its own function. One that
// does not answer, or answers wrongly, is named in the output, and the next one is asked.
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
import { nowSeconds, PROGRAM } from '../support/live.js';

const MOST_ASKED = 30;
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

/** The first of them that proves who it is. */
async function firstThatAnswers<TItem extends { readonly address: Address }, TMetadata>(
  items: readonly TItem[],
  ask: (item: TItem) => Promise<TMetadata>,
): Promise<TMetadata | undefined> {
  for (const item of items.slice(0, MOST_ASKED)) {
    try {
      return await ask(item);
    } catch (error) {
      const { message, name } = error as Error;
      process.stdout.write(`${item.address} did not prove itself: ${name}: ${message}\n`);
    }
  }
  return undefined;
}

async function findNode(): Promise<Found<nodeapi.Metadata> | undefined> {
  const config = await client.config();
  const nodes = (await client.nodes.find()).filter(
    ({ value }) => value.status === dvpn.LISTING_STATUS_LISTED && isLive(value, config, nowSeconds()),
  );
  return firstThatAnswers(nodes, async ({ address, value }) => {
    const insecure = nodeapi.newInsecureClient(nodeUri(value), { timeoutMs: TIMEOUT_MS, transport });
    const signed = await insecure.getMetadata();
    const [now, { owner }] = [new Date(), value];
    const about = { grants: client, nodeAddress: address, now, owner, programId: PROGRAM };
    return { address, metadata: await nodeapi.verifyMetadata(signed, about), now, owner, signed };
  });
}

async function findProvider(): Promise<Found<providerapi.Metadata> | undefined> {
  const listed = (await client.providers.find()).filter(({ value }) => value.status === dvpn.LISTING_STATUS_LISTED);
  return firstThatAnswers(listed, async ({ address, value }) => {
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

describe.skipIf(process.env['SENTINEL_LIVE_READS'] === undefined)('T6/live-metadata', { timeout: 60_000 }, () => {
  let node: Found<nodeapi.Metadata>;

  beforeAll(async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    const unknownMint = { mint: PROGRAM, name: 'devnet', programId: PROGRAM } as const;
    const { mint } = await new Client({ network: unknownMint, rpc }).config();
    client = new Client({ network: { ...unknownMint, mint }, rpc });
    const found = await findNode();
    if (found === undefined) throw new Error('no node proves who it is');
    node = found;
  }, 300_000);

  it('a node says which one it is, and for how long', () => {
    const { address, metadata, now, owner, signed } = node;
    expect(metadata).toMatchObject({ node: address, operator: signed.signer, owner, programId: PROGRAM });
    expect(metadata.expiresAt).toBeGreaterThan(auth.unixSeconds(now));
    expect(metadata.expiresAt - metadata.issuedAt).toBeLessThanOrEqual(auth.METADATA_TTL_SECONDS);
  });

  it('its signature is good for these bytes and this purpose only', async () => {
    const { payload, signature, signer } = node.signed;
    const message = await auth.sha256(payload);
    await expect(auth.verify(signer, auth.DOMAIN_NODE_METADATA, { message, signature })).resolves.toBeUndefined();
    await expect(auth.verifySignedMessage(node.signed, auth.DOMAIN_NODE_METADATA)).resolves.toBeUndefined();

    const other = auth.verify(signer, auth.DOMAIN_NODE_METADATA, { message: changed(message), signature });
    await expect(other).rejects.toBeInstanceOf(auth.InvalidSignatureError);
    const otherPurpose = auth.verifySignedMessage(node.signed, auth.DOMAIN_PROVIDER_METADATA);
    await expect(otherPurpose).rejects.toBeInstanceOf(auth.InvalidSignatureError);
  });

  it('the general check gives the same, and refuses it for another node', async () => {
    const { address, now, owner, signed } = node;
    const claims = (value: unknown): auth.MetadataClaims => {
      const raw = value as Record<'expires_at' | 'issued_at', bigint> & Record<string, Address>;
      const { expires_at: expiresUnix, issued_at: issuedUnix } = raw;
      const { node: subject = PROGRAM, operator = PROGRAM, owner: by = PROGRAM, program_id: programId = PROGRAM } = raw;
      return { expiresUnix, issuedUnix, operator, owner: by, programId, subject, version: Number(raw['version']) };
    };
    const decode = (value: unknown): unknown => value;
    expect(claims(auth.decodeSignedMessage(signed, decode))).toMatchObject({ owner, subject: address });

    const check = (subject: Address): Promise<unknown> => {
      const expected = { operator: signed.signer, owner, programId: PROGRAM, subject, version: auth.METADATA_VERSION };
      const permission = PERM_SIGN_NODE_METADATA;
      const about = { domain: auth.DOMAIN_NODE_METADATA, expected, now, permission };
      return auth.verifyMetadata(signed, {
        check: { ...about, ttlSeconds: auth.METADATA_TTL_SECONDS },
        claims,
        decode,
        grants: client,
      });
    };
    expect(await check(address)).toMatchObject({ node: address });
    await expect(check(PROGRAM)).rejects.toBeInstanceOf(auth.MetadataMismatchError);
  });

  it('the chain says who may sign for the owner', async () => {
    const { address, owner, signed } = node;
    const query = { owner, permission: PERM_SIGN_NODE_METADATA, subjects: [address] };
    await expect(auth.authorize(client, { ...query, signer: signed.signer })).resolves.toBeUndefined();
    const { address: stranger } = await generateKeyPairSigner();
    const refused = auth.authorize(client, { ...query, signer: stranger });
    await expect(refused).rejects.toBeInstanceOf(auth.UnauthorizedError);
  });
});

describe.skipIf(process.env['SENTINEL_LIVE_READS'] === undefined)('T6/live-provider-metadata', () => {
  it('a provider says which one it is, and a stranger may not sign for it', { timeout: 300_000 }, async () => {
    const found = await findProvider();
    if (found === undefined) throw new Error('no provider proves who it is');
    const { address, metadata, now, owner, signed } = found;
    expect(metadata).toMatchObject({ operator: signed.signer, owner, programId: PROGRAM, provider: address });
    expect(metadata.expiresAt).toBeGreaterThan(auth.unixSeconds(now));

    const { address: stranger } = await generateKeyPairSigner();
    const about = { grants: client, now, owner, programId: PROGRAM, providerAddress: address };
    const another = providerapi.verifyMetadata({ ...signed, signer: stranger }, about);
    await expect(another).rejects.toThrow('invalid signature');
    const query = { owner, permission: PERM_SIGN_PROVIDER_METADATA, signer: stranger, subjects: [address] };
    await expect(auth.authorize(client, query)).rejects.toBeInstanceOf(auth.UnauthorizedError);
  });
});
