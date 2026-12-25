import { readFileSync } from 'node:fs';

import { type Address, generateKeyPairSigner, getBase64Decoder } from '@solana/kit';
import { describe, expect, it, onTestFinished } from 'vitest';

import { parseError } from '../../src/api/error.js';
import { FingerprintMismatchError, newNodeTransport } from '../../src/api/node-transport.js';
import { InvalidPeerUrlError, peerUrlText } from '../../src/api/peer-url.js';
import { AddrNotPublicError } from '../../src/api/public-addr.js';
import { decodeJson, encodeValue, InvalidResponseError, type Schema } from '../../src/api/schema.js';
import type { HttpRequest } from '../../src/api/validated-transport.js';
import * as auth from '../../src/auth/auth.js';
import { findCause } from '../../src/core/wrap-error.js';
import { PERM_SIGN_PROVIDER_METADATA } from '../../src/program/program.js';
import * as generated from '../../src/providerapi/api.js';
import * as providerapi from '../../src/providerapi/providerapi.js';
import { signMessage, signNodeMetadata, signProviderMetadata } from '../../src/testing/auth.js';
import { ApiServer, errorReply, jsonReply, plainTransport, type Reply } from '../api/server.js';
import { metadataOf as nodeMetadataOf, uriField } from '../nodeapi/fixtures.js';
import { causedBy } from '../support/cause.js';
import { newCertificate } from '../support/certificate.js';
import { damaged } from '../support/damage.js';
import { addressOf } from '../support/fake-accounts.js';

const { discover, newInsecureClient, newPinnedClient, verifyMetadata } = providerapi;

const OWNER = addressOf(1);
const PROGRAM = addressOf(77);
const PROVIDER = addressOf(2);
const SPEC = readFileSync(new URL('../../openapi/providerapi.yaml', import.meta.url), 'utf8');
const TICKET = '{"data_cap_bytes":18446744073709551615,"expires_at":2,"ticket":"dA=="}';

const grantsTo = (operator: Address): auth.GrantSource => ({
  hasGrant: ({ owner, permission, signer, subjects }) =>
    Promise.resolve(
      signer === operator &&
        owner === OWNER &&
        permission === PERM_SIGN_PROVIDER_METADATA &&
        subjects.join() === PROVIDER,
    ),
});

function metadataOf(operator: Address, now: Date, change: Partial<generated.Metadata> = {}): generated.Metadata {
  const issuedAt = BigInt(Math.floor(now.getTime() / 1000));
  return {
    api: { tlsSha256: '0'.repeat(64), urls: ['https://127.0.0.1:8443'] },
    expiresAt: issuedAt + 3600n,
    issuedAt,
    nodes: [],
    operator,
    owner: OWNER,
    plans: [],
    programId: PROGRAM,
    provider: PROVIDER,
    sdkVersion: '0.0.0',
    version: 1,
    ...change,
  };
}

function signedReply({ payload, signature, signer }: auth.SignedMessage): Reply {
  const text = new TextDecoder().decode(new Uint8Array(payload));
  return jsonReply(`{"payload":${text},"signature":"${getBase64Decoder().decode(signature)}","signer":"${signer}"}`);
}

async function serve(...replies: Reply[]): Promise<ApiServer> {
  const server = await new ApiServer(...replies).listen();
  onTestFinished(() => server.close());
  return server;
}

describe('T1/go/providerapi/providerapi/TestDiscover', () => {
  interface Case {
    readonly allowPrivateAddress?: boolean;
    readonly change?: Partial<generated.Metadata>;
    readonly extra?: object;
    readonly signal?: AbortSignal;
    readonly uri?: string;
    readonly uriLen?: number;
  }

  async function run(given: Case = {}): Promise<{
    found: Promise<providerapi.Discovered>;
    metadata: generated.Metadata;
    port: number;
    server: ApiServer;
  }> {
    const operator = await generateKeyPairSigner();
    const metadata = metadataOf(operator.address, new Date(), given.change);
    const wire = { ...(encodeValue(generated.metadataSchema, metadata) as object), ...given.extra };
    const signed = await signMessage(operator, auth.DOMAIN_PROVIDER_METADATA, wire);
    const server = await serve(signedReply(signed));
    const url = server.url.replace('http:', 'https:');
    const found = discover({
      allowPrivateAddress: given.allowPrivateAddress ?? true,
      grants: grantsTo(operator.address),
      programId: PROGRAM,
      provider: { owner: OWNER, ...uriField(given.uri ?? url, given.uriLen) },
      providerAddress: PROVIDER,
      signal: given.signal,
      transport: plainTransport,
    });
    return { found, metadata, port: Number(url.split(':').at(-1)), server };
  }

  it('valid', async () => {
    const { found, metadata, port } = await run({ change: { nodes: Array<Address>(4096).fill(PROVIDER) } });
    await expect(found).resolves.toEqual({ metadata, url: { host: '127.0.0.1', port } });
  });

  it.each<[string, Case]>([
    ['empty uri', { uri: '' }],
    ['invalid api url', { change: { api: { tlsSha256: '0'.repeat(64), urls: ['https://x:0'] } } }],
    ['uri length over the uri field', { uriLen: 200 }],
  ])('%s', async (_, given) => {
    const { found } = await run(given);
    await expect(found).rejects.toHaveProperty('cause', expect.any(InvalidPeerUrlError));
  });

  it.each<[string, Case]>([
    ['case variant payload key', { extra: { SDK_VERSION: '\u001b[31mpwned' } }],
    ['too many nodes', { change: { nodes: Array<Address>(4097).fill(PROVIDER) } }],
  ])('%s', async (_, given) => {
    const { found } = await run(given);
    const error: unknown = await found.catch((reason: unknown) => reason);
    expect(findCause(error, InvalidResponseError)).toBeDefined();
  });

  it('says at which step it stopped', async () => {
    await expect((await run({ uri: '' })).found).rejects.toThrow(/^parsing provider uri: /);
    const { found, port } = await run({ allowPrivateAddress: false });
    await expect(found).rejects.toThrow(`fetching provider metadata from https://127.0.0.1:${port.toString()}: `);
    const other = await run({ change: { owner: PROVIDER } });
    await expect(other.found).rejects.toThrow(/^verifying provider metadata: /);
  });

  it('asks nothing after the caller has stopped', async () => {
    const reason = new Error('stopped');
    const { found, server } = await run({ signal: AbortSignal.abort(reason) });
    await expect(found).rejects.toThrow('stopped');
    expect(server.received).toEqual([]);
  });

  it('says which api url is wrong', async () => {
    const urls = ['https://provider.example', 'https://x:0'];
    const { found } = await run({ change: { api: { tlsSha256: '0'.repeat(64), urls } } });
    await expect(found).rejects.toThrow('parsing api url 1: invalid peer url: port');
  });

  it('asks nothing of a provider in a private network', async () => {
    const { found, server } = await run({ allowPrivateAddress: false });
    await expect(found).rejects.toHaveProperty('cause', expect.any(AddrNotPublicError));
    expect(server.received).toEqual([]);
  });
});

describe('T1/go/providerapi/providerapi/TestGetSpec_Constraints', () => {
  const key = addressOf(1);
  const metadata = encodeValue(generated.metadataSchema, metadataOf(key, new Date(0))) as object;
  const ticket = { data_cap_bytes: 1, expires_at: 2, ticket: 'dA==' };
  const roster = { live: true, node: key, probed_at: 1 };

  it.each<[string, Schema, object, object]>([
    ['metadata nodes', generated.metadataSchema, metadata, { nodes: Array<string>(4097).fill(key) }],
    ['negative metadata issued_at', generated.metadataSchema, metadata, { issued_at: -1 }],
    ['ticket length', generated.issueTicketResponseSchema, ticket, { ticket: 'A'.repeat(513) }],
    [
      'ticket request length',
      generated.issueTicketRequestSchema,
      { ticket_request: 'A'.repeat(512) },
      { ticket_request: 'A'.repeat(513) },
    ],
    ['negative probed_at', generated.rosterNodeSchema, roster, { probed_at: -1 }],
  ])('%s', (_, schema, value, change) => {
    const read = (json: object) => (): unknown =>
      decodeJson(
        schema,
        new TextEncoder().encode(
          JSON.stringify(json, (_key, item: unknown) => (typeof item === 'bigint' ? Number(item) : item)),
        ),
      );
    expect(read(value)).not.toThrow();
    expect(read({ ...value, ...change })).toThrow(InvalidResponseError);
  });
});

describe('T1/go/providerapi/providerapi/TestGetSpec_NoServers', () => {
  it('names no server', () => {
    expect(SPEC).not.toMatch(/^servers:/m);
  });
});

describe('T1/go/providerapi/providerapi/TestGetSpec_SchemaProperties', () => {
  it.each<[string, Schema]>([['SignedMessage', generated.signedMessageSchema]])(
    '%s has the names of the public file',
    (name, schema) => {
      const text = SPEC.replaceAll('\r', '');
      const block =
        new RegExp(`\\n {4}${name}:\\n(?: {6}.*\\n)*? {6}properties:\\n((?: {8}.*\\n)+)`).exec(text)?.[1] ?? '';
      const names = [...block.matchAll(/^ {8}(\w+):/gm)].map(([, found]) => found);
      expect(names.length).toBeGreaterThan(0);
      expect(Object.keys((schema as unknown as { properties: object }).properties).sort()).toEqual(names.sort());
    },
  );

  it('ErrorResponse has the names that parseError reads', () => {
    const text = SPEC.replaceAll('\r', '');
    const block = /\n {4}ErrorResponse:\n((?: {6}.*\n)+)/.exec(text)?.[1] ?? '';
    const names = [...block.matchAll(/^(?: {8}| {12})(\w+):$/gm)].map(([, found]) => found);
    expect(names).toEqual(['error', 'code', 'message']);
    const wire = new TextEncoder().encode('{"error":{"code":"internal","message":"a"}}');
    expect(parseError(500, wire)).toMatchObject({ code: 'internal', detail: 'a' });
  });
});

describe('T1/go/providerapi/fuzz/FuzzProviderAnswers', () => {
  const read = (schema: Schema, json: string): unknown => decodeJson(schema, new TextEncoder().encode(json));

  it.each<[string, Schema, string]>([
    ['IssueTicketResponse', generated.issueTicketResponseSchema, TICKET],
    ['RosterNode', generated.rosterNodeSchema, `{"live":true,"node":"${PROVIDER}","probed_at":7}`],
  ])('%s: a damaged answer is read or refused with its own error', (_, schema, json) => {
    expect(() => read(schema, json)).not.toThrow();
    for (let round = 0; round < 3000; round += 1) {
      const text = damaged(json);
      try {
        const { ticket = '' } = read(schema, text) as Partial<generated.IssueTicketResponse>;
        if (ticket.length > 512) expect.fail(text);
      } catch (error) {
        if (!(error instanceof InvalidResponseError)) throw new Error(text, { cause: error });
      }
    }
  });

  it.each<[string, Schema, string]>([
    ['a negative cap', generated.issueTicketResponseSchema, '{"data_cap_bytes":-1,"expires_at":2,"ticket":"dA=="}'],
    [
      'a cap over 64 bits',
      generated.issueTicketResponseSchema,
      '{"data_cap_bytes":18446744073709551616,"expires_at":2,"ticket":"dA=="}',
    ],
    [
      'a name given twice',
      generated.issueTicketResponseSchema,
      '{"data_cap_bytes":1,"data_cap_bytes":2,"expires_at":2,"ticket":"dA=="}',
    ],
    ['a negative time', generated.metadataSchema, '{"issued_at":-1}'],
    ['a name missing', generated.rosterNodeSchema, '{"live":true}'],
  ])('refuses: %s', (_, schema, json) => {
    expect(() => read(schema, json)).toThrow(InvalidResponseError);
  });
});

describe('T1/go/providerapi/providerapi/TestNewPinnedClient_RejectsInvalidResponse', () => {
  it.each([
    ['off schema', '"probed_at":-1'],
    ['case variant key', '"probed_at":1,"PROBED_AT":-1'],
  ])('%s', async (_, probed) => {
    const { url } = await serve(jsonReply(`{"nodes":[{"live":true,"node":"${PROVIDER}",${probed}}]}`));
    const client = newPinnedClient(url, {
      allowPrivateAddress: true,
      fingerprint: '00'.repeat(32),
      transport: plainTransport,
    });
    await expect(client.getNodes()).rejects.toThrow(InvalidResponseError);
  });
});

describe('T1/go/providerapi/providerapi/TestNewPinnedClient_Retry', () => {
  it('asks again after a 429, names the certificate and signs nothing', async () => {
    const server = await serve(errorReply(429, 'rate_limited', 'x', { 'retry-after': '0' }), jsonReply(TICKET));
    const requests: HttpRequest[] = [];
    const client = newPinnedClient(server.url, {
      allowPrivateAddress: true,
      fingerprint: 'ab'.repeat(32),
      transport: (request) => {
        requests.push(request);
        return plainTransport(request);
      },
    });

    await expect(client.issueTicket({ ticketRequest: 'dA==' })).resolves.toEqual({
      dataCapBytes: 18_446_744_073_709_551_615n,
      expiresAt: 2n,
      ticket: 'dA==',
    });
    const body = '{"ticket_request":"dA=="}';
    expect(server.received).toMatchObject([
      { body, method: 'POST', path: '/v1/tickets' },
      { body, method: 'POST', path: '/v1/tickets' },
    ]);
    expect(requests.map(({ fingerprint }) => fingerprint)).toEqual(['ab'.repeat(32), 'ab'.repeat(32)]);
    expect(requests.some(({ headers }) => headers.has('x-sentinel-signature'))).toBe(false);
  });
});

describe('T1/go/providerapi/providerapi/TestRegisterRoutes', () => {
  it('reads the nodes, and the refusal of a ticket', async () => {
    const roster = `{"nodes":[{"lease":"${OWNER}","live":true,"node":"${PROVIDER}","probed_at":7}]}`;
    const { url } = await serve(jsonReply(roster), errorReply(403, 'invalid_ticket', 'no'));
    const client = newInsecureClient(url, { allowPrivateAddress: true });
    await expect(client.getNodes()).resolves.toEqual({
      nodes: [{ lease: OWNER, live: true, node: PROVIDER, probedAt: 7n }],
    });
    await expect(client.issueTicket({ ticketRequest: 'bad' })).rejects.toMatchObject({
      code: 'invalid_ticket',
      httpStatus: 403,
    });
  });
});

describe('T6/node-transport/providerapi', () => {
  const local = newNodeTransport({ allowPrivateAddress: true });

  /** A provider with a certificate of its own, whose signed metadata names the certificate `pin`. */
  async function startProvider(pin?: string): Promise<{ options: providerapi.DiscoverOptions; server: ApiServer }> {
    const [certificate, operator] = [newCertificate(), await generateKeyPairSigner()];
    const api = { tlsSha256: pin ?? certificate.fingerprint, urls: ['https://provider.example'] };
    const signed = await signProviderMetadata(operator, metadataOf(operator.address, new Date(), { api }));
    const server = await new ApiServer(signedReply(signed), jsonReply('{"nodes":[]}')).listen(certificate);
    onTestFinished(() => server.close());
    return {
      options: {
        allowPrivateAddress: true,
        grants: grantsTo(operator.address),
        programId: PROGRAM,
        provider: { owner: OWNER, ...uriField(server.url) },
        providerAddress: PROVIDER,
        transport: local,
      },
      server,
    };
  }

  it('takes the certificate that the signed metadata names', async () => {
    const { options, server } = await startProvider();
    const { metadata, url } = await discover(options);
    const fingerprint = metadata.api.tlsSha256;
    const client = newPinnedClient(peerUrlText(url), { allowPrivateAddress: true, fingerprint, transport: local });
    await expect(client.getNodes()).resolves.toEqual({ nodes: [] });
    expect(server.received).toHaveLength(2);
  });

  it('sends nothing to a provider with another certificate', async () => {
    const { options, server } = await startProvider('ab'.repeat(32));
    const { metadata, url } = await discover(options);
    const fingerprint = metadata.api.tlsSha256;
    const client = newPinnedClient(peerUrlText(url), { allowPrivateAddress: true, fingerprint, transport: local });
    await expect(client.getNodes()).rejects.toThrow(FingerprintMismatchError);
    expect(server.received).toMatchObject([{ path: '/v1/metadata' }]);
  });

  it('asks nothing of a provider in a private network, by its address or by its name', async () => {
    const { options, server } = await startProvider();
    await expect(discover({ ...options, allowPrivateAddress: false })).rejects.toHaveProperty(
      'cause',
      expect.any(AddrNotPublicError),
    );

    const provider = { owner: OWNER, ...uriField(server.url.replace('127.0.0.1', 'provider.example')) };
    const transport = newNodeTransport({ lookup: () => Promise.resolve(['127.0.0.1']) });
    await expect(discover({ ...options, allowPrivateAddress: false, provider, transport })).rejects.toHaveProperty(
      'cause',
      expect.any(AddrNotPublicError),
    );
    expect(server.received).toEqual([]);
  });
});

describe('T1/go/providerapi/providerapi/TestVerifyMetadata', () => {
  it('takes good metadata, and refuses it when a part is not as expected', async () => {
    const operator = await generateKeyPairSigner();
    const metadata = metadataOf(operator.address, new Date(0));
    const signed = await signProviderMetadata(operator, metadata);
    const good = {
      grants: grantsTo(operator.address),
      now: new Date(60_000),
      owner: OWNER,
      programId: PROGRAM,
      providerAddress: PROVIDER,
    };

    await expect(verifyMetadata(signed, good)).resolves.toEqual(metadata);
    await expect(verifyMetadata(signed, { ...good, now: new Date(7_200_000) })).rejects.toThrow(
      auth.MetadataExpiredError,
    );
    for (const change of [{ providerAddress: OWNER }, { owner: PROVIDER }, { programId: OWNER }]) {
      await expect(verifyMetadata(signed, { ...good, ...change })).rejects.toThrow(auth.MetadataMismatchError);
    }
    const nobody = { hasGrant: () => Promise.resolve(false) };
    await expect(verifyMetadata(signed, { ...good, grants: nobody })).rejects.toSatisfy(
      causedBy(auth.UnauthorizedError),
    );
  });

  it('does not take what was signed as the metadata of a node', async () => {
    const operator = await generateKeyPairSigner();
    const signed = await signNodeMetadata(operator, nodeMetadataOf(operator.address, new Date(0)));
    const options = {
      grants: grantsTo(operator.address),
      now: new Date(0),
      owner: OWNER,
      programId: PROGRAM,
      providerAddress: PROVIDER,
    };
    await expect(verifyMetadata(signed, options)).rejects.toSatisfy(causedBy(auth.InvalidSignatureError));
  });
});

describe('T1/go/providerapi/providerapi/TestVerifyMetadata_FutureAndOverlong', () => {
  it.each([
    ['future', { issuedAt: 120n }, auth.MetadataNotYetValidError],
    ['overlong', { expiresAt: 7200n }, auth.MetadataWindowTooLongError],
  ])('%s', async (_, change, type) => {
    const operator = await generateKeyPairSigner();
    const signed = await signProviderMetadata(operator, metadataOf(operator.address, new Date(0), change));
    const options = {
      grants: grantsTo(operator.address),
      now: new Date(0),
      owner: OWNER,
      programId: PROGRAM,
      providerAddress: PROVIDER,
    };
    await expect(verifyMetadata(signed, options)).rejects.toThrow(type);
  });
});

describe('newPinnedClient', () => {
  it.each([undefined, '', '00', 'AB'.repeat(32), 'ab'.repeat(33)])('refuses the fingerprint %j', (fingerprint) => {
    // Without it any certificate would be taken.
    const options = { fingerprint, transport: plainTransport } as unknown as providerapi.PinnedClientOptions;
    expect(() => newPinnedClient('https://peer.example', options)).toThrow('invalid configuration: fingerprint ');
  });
});

describe('the options of the clients', () => {
  const wrong = { timeoutMS: 5 } as object;
  const want = 'invalid configuration: timeoutMS is not known';

  it('a name that is not known is refused, or a misspelled time limit would be none', async () => {
    const pinned = { ...wrong, fingerprint: 'ab'.repeat(32), transport: plainTransport };
    expect(() => newInsecureClient('https://peer.example', wrong)).toThrow(want);
    expect(() => newPinnedClient('https://peer.example', pinned)).toThrow(want);
    await expect(discover(wrong as providerapi.DiscoverOptions)).rejects.toThrow(want);
    const checking = verifyMetadata({} as auth.SignedMessage, wrong as providerapi.VerifyMetadataOptions);
    await expect(checking).rejects.toThrow(want);
  });
});
