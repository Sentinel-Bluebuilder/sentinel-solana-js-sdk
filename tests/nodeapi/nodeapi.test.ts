import { readFileSync } from 'node:fs';

import { type Address, generateKeyPairSigner, getBase64Decoder } from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';
import { describe, expect, it, onTestFinished } from 'vitest';

import { parseError } from '../../src/api/error.js';
import { FingerprintMismatchError, newNodeTransport } from '../../src/api/node-transport.js';
import { InvalidPeerUrlError, peerUrlText } from '../../src/api/peer-url.js';
import { AddrNotPublicError } from '../../src/api/public-addr.js';
import { decodeJson, encodeValue, InvalidResponseError, type Schema } from '../../src/api/schema.js';
import { type HttpRequest, ResponseTooLargeError } from '../../src/api/validated-transport.js';
import * as auth from '../../src/auth/auth.js';
import { findCause } from '../../src/core/wrap-error.js';
import * as generated from '../../src/nodeapi/api.js';
import * as nodeapi from '../../src/nodeapi/nodeapi.js';
import { PERM_SIGN_NODE_METADATA } from '../../src/program/program.js';
import { signMessage, signNodeMetadata } from '../../src/testing/auth.js';
import { ApiServer, errorReply, jsonReply, plainTransport, type Reply } from '../api/server.js';
import { causedBy } from '../support/cause.js';
import { newCertificate } from '../support/certificate.js';
import { damaged } from '../support/damage.js';
import { addressOf } from '../support/fake-accounts.js';
import { CONSUMPTION, LARGE, metadataOf, NODE, OWNER, POSITION, PROGRAM, SESSION_ID, uriField } from './fixtures.js';

const { discover, newInsecureClient, newPinnedClient, verifyMetadata } = nodeapi;

const SPEC = readFileSync(new URL('../../openapi/nodeapi.yaml', import.meta.url), 'utf8');

async function serve(...replies: Reply[]): Promise<ApiServer> {
  const server = await new ApiServer(...replies).listen();
  onTestFinished(() => server.close());
  return server;
}

const grantsTo = (operator: Address): auth.GrantSource => ({
  hasGrant: ({ owner, permission, signer, subjects }) =>
    Promise.resolve(
      signer === operator && owner === OWNER && permission === PERM_SIGN_NODE_METADATA && subjects.join() === NODE,
    ),
});

function signedReply({ payload, signature, signer }: auth.SignedMessage): Reply {
  const text = new TextDecoder().decode(new Uint8Array(payload));
  return jsonReply(`{"payload": ${text} ,"signature":"${getBase64Decoder().decode(signature)}","signer":"${signer}"}`);
}

describe('T1/go/nodeapi/nodeapi/TestDiscover', () => {
  interface Case {
    readonly allowPrivateAddress?: boolean;
    readonly change?: Partial<generated.Metadata>;
    readonly extra?: object;
    readonly signal?: AbortSignal;
    readonly uri?: (url: string) => string;
    readonly uriLen?: number;
  }

  const settlement = metadataOf(OWNER, new Date()).settlement;

  async function run(given: Case = {}): Promise<{
    found: Promise<nodeapi.Discovered>;
    metadata: generated.Metadata;
    port: number;
    server: ApiServer;
  }> {
    const operator = await generateKeyPairSigner();
    const metadata = metadataOf(operator.address, new Date(), given.change);
    const wire = { ...(encodeValue(generated.metadataSchema, metadata) as object), ...given.extra };
    const server = await serve(signedReply(await signMessage(operator, auth.DOMAIN_NODE_METADATA, wire)));
    const url = server.url.replace('http:', 'https:');
    const found = discover({
      allowPrivateAddress: given.allowPrivateAddress ?? true,
      grants: grantsTo(operator.address),
      node: { owner: OWNER, ...uriField(given.uri ? given.uri(url) : url, given.uriLen) },
      nodeAddress: NODE,
      programId: PROGRAM,
      signal: given.signal,
      transport: plainTransport,
    });
    return { found, metadata, port: Number(url.split(':').at(-1)), server };
  }

  it('valid', async () => {
    const { found, metadata, port, server } = await run();
    await expect(found).resolves.toEqual({ metadata, url: { host: '127.0.0.1', port } });
    expect(server.received).toMatchObject([{ method: 'GET', path: '/v1/metadata' }]);
  });

  it.each<[string, Case]>([
    ['empty uri', { uri: () => '' }],
    ['uri without scheme', { uri: (url) => url.replace('https://', '') }],
    ['uri length over the uri field', { uriLen: 200 }],
    ['invalid api url', { change: { api: { tlsSha256: '0'.repeat(64), urls: ['https://x:0'] } } }],
  ])('%s', async (_, given) => {
    const { found } = await run(given);
    await expect(found).rejects.toHaveProperty('cause', expect.any(InvalidPeerUrlError));
  });

  it.each<[string, Case]>([
    ['case variant payload key', { extra: { SDK_VERSION: '\u001b[31mpwned' } }],
    ['invalid metadata payload', { change: { settlement: { ...settlement, heartbeatSeconds: 0n } } }],
  ])('%s', async (_, given) => {
    const { found } = await run(given);
    const error: unknown = await found.catch((reason: unknown) => reason);
    expect(findCause(error, InvalidResponseError)).toBeDefined();
  });

  it('says that the address of the node is wrong', async () => {
    const { found } = await run({ uri: () => '' });
    await expect(found).rejects.toThrow(/^parsing node uri: invalid peer url: /);
  });

  it('asks nothing after the caller has stopped', async () => {
    const { found, server } = await run({ signal: AbortSignal.abort(new Error('stopped')) });
    await expect(found).rejects.toThrow('stopped');
    expect(server.received).toEqual([]);
  });

  it('says which api url is wrong', async () => {
    const urls = ['https://node.example', 'https://x:0'];
    const { found } = await run({ change: { api: { tlsSha256: '0'.repeat(64), urls } } });
    await expect(found).rejects.toThrow('parsing api url 1: invalid peer url: port');
  });

  it('takes a field of a newer node', async () => {
    const { found, metadata } = await run({ extra: { later: { a: 1n } } });
    await expect(found).resolves.toMatchObject({ metadata });
  });

  it.each(['https://127.0.0.1:1', 'https://0177.0.0.1', 'https://[::ffff:127.0.0.1]', 'https://169.254.169.254'])(
    'asks nothing of a node in a private network: %s',
    async (uri) => {
      const { found, server } = await run({ allowPrivateAddress: false, uri: () => uri });
      await expect(found).rejects.toHaveProperty('cause', expect.any(AddrNotPublicError));
      expect(server.received).toEqual([]);
    },
  );
});

describe('T1/go/nodeapi/nodeapi/TestGetSpec_ClosedReasons', () => {
  it('has a constant for each reason', () => {
    const names = Object.entries(nodeapi).filter(([name]) => name.startsWith('REASON_'));
    const { properties } = generated.closedEventSchema as unknown as {
      properties: { reason: { enum: readonly string[] } };
    };
    expect(names.map(([, reason]) => reason).sort()).toEqual([...properties.reason.enum].sort());
    expect(names).toHaveLength(13);
  });
});

describe('T1/go/nodeapi/nodeapi/TestGetSpec_Constraints', () => {
  const zeros = '0'.repeat(64);
  const key = `${'A'.repeat(43)}=`;
  const obfuscation = (h1: number): string =>
    `{"h1":${h1.toString()},"h2":6,"h3":7,"h4":8,"jc":1,"jmax":128,"jmin":64,"s1":1,"s2":2,"s3":3,"s4":4}`;
  const inbound = (transport: string): string =>
    `{"port":443,"protocol":"vless","security":"none","transport":"${transport}"}`;
  const openSession = (id: string): string =>
    `{"consumption":${CONSUMPTION},"peer":{"id":"a","payload":{},"type":"wireguard"},"session_id":"${id}"}`;
  const peer = (mtu: number): string =>
    `{"addresses":["10.0.0.2/32"],"mtu":${mtu.toString()},"port":1,"public_key":"${key}"}`;
  const settlement = (seconds: number): string =>
    `{"heartbeat_seconds":${seconds.toString()},"min_channel_prepay_bytes":1,"min_channel_prepay_seconds":1,` +
    '"min_lease_prepay_seconds":1,"prices":{"channel_price_per_gb":1,"channel_price_per_hour":1,' +
    '"lease_price_per_hour":1}}';
  const openVpn = (protocol: string): string => {
    const [begin, end] = ['BEGIN', 'END'].map((word) => `-----${word} OpenVPN Static key V1-----\\n`);
    const tlsCrypt = `${begin ?? ''}${`${'0'.repeat(32)}\\n`.repeat(16)}${end ?? ''}`;
    return `{"ca":"","port":1,"protocol":"${protocol}","tls_crypt":"${tlsCrypt}"}`;
  };
  const read = (schema: Schema, json: string) => (): unknown => decodeJson(schema, new TextEncoder().encode(json));

  it.each<[string, Schema, string]>([
    ['amneziawg obfuscation', generated.amneziaWGObfuscationSchema, obfuscation(5)],
    ['api info', generated.apiInfoSchema, `{"tls_sha256":"${zeros}","urls":["https://x"]}`],
    ['credential', generated.credentialSchema, `{"ticket":"${'A'.repeat(512)}","type":"ticket"}`],
    ['inbound info', generated.inboundInfoSchema, inbound('tcp')],
    ['location', generated.locationSchema, '{"country":"DE"}'],
    ['open session', generated.openSessionResponseSchema, openSession(SESSION_ID)],
    ['openvpn protocol', generated.openVPNMetadataSchema, openVpn('udp')],
    ['public key', generated.publicKeySchema, `"${addressOf()}"`],
    ['settlement', generated.settlementSchema, settlement(5)],
    ['terms', generated.termsSchema, '{"basis":"per_gb","price":1}'],
    ['voucher', generated.voucherSchema, `{"cumulative":1,"signature":"${'A'.repeat(88)}"}`],
    ['wireguard peer response', generated.wireGuardPeerResponseSchema, peer(1280)],
  ])('takes: %s', (_, schema, json) => {
    expect(read(schema, json)).not.toThrow();
  });

  it.each<[string, Schema, string]>([
    ['amneziawg obfuscation low header', generated.amneziaWGObfuscationSchema, obfuscation(4)],
    ['api info http url', generated.apiInfoSchema, `{"tls_sha256":"${zeros}","urls":["http://x"]}`],
    ['api info no urls', generated.apiInfoSchema, `{"tls_sha256":"${zeros}","urls":[]}`],
    ['api info short fingerprint', generated.apiInfoSchema, '{"tls_sha256":"00","urls":["https://x"]}'],
    ['credential long ticket', generated.credentialSchema, `{"ticket":"${'A'.repeat(513)}","type":"ticket"}`],
    ['hysteria2 short pin', generated.hysteria2MetadataSchema, '{"obfs_password":"","port":1,"tls_pin":"AA:BB"}'],
    ['inbound info unknown transport', generated.inboundInfoSchema, inbound('quic')],
    ['location lowercase country', generated.locationSchema, '{"country":"de"}'],
    ['open session bad id', generated.openSessionResponseSchema, openSession('abc')],
    ['openvpn protocol', generated.openVPNMetadataSchema, openVpn('sctp')],
    ['public key malformed', generated.publicKeySchema, '"not-a-key"'],
    ['settlement heartbeat over', generated.settlementSchema, settlement(61)],
    ['settlement heartbeat zero', generated.settlementSchema, settlement(0)],
    ['terms price over int64', generated.termsSchema, '{"basis":"per_gb","price":10000000000000000000}'],
    ['voucher short signature', generated.voucherSchema, `{"cumulative":1,"signature":"${'A'.repeat(87)}"}`],
    ['wireguard peer response low mtu', generated.wireGuardPeerResponseSchema, peer(1279)],
  ])('refuses: %s', (_, schema, json) => {
    expect(read(schema, json)).toThrow(InvalidResponseError);
  });
});

describe('T1/go/nodeapi/nodeapi/TestGetSpec_NoServers', () => {
  it('names no server', () => {
    expect(SPEC).not.toMatch(/^servers:/m);
  });
});

describe('T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties', () => {
  it.each<[string, Schema]>([
    ['Consumption', generated.consumptionSchema],
    ['Ledger', generated.ledgerSchema],
    ['PeerRequest', generated.peerRequestSchema],
    ['PeerResponse', generated.peerResponseSchema],
    ['ServiceMetadata', generated.serviceMetadataSchema],
    ['SignedMessage', generated.signedMessageSchema],
    ['Terms', generated.termsSchema],
    ['Usage', generated.usageSchema],
  ])('%s has the names of the public file', (name, schema) => {
    const text = SPEC.replaceAll('\r', '');
    const block =
      new RegExp(`\\n {4}${name}:\\n(?: {6}.*\\n)*? {6}properties:\\n((?: {8}.*\\n)+)`).exec(text)?.[1] ?? '';
    const names = [...block.matchAll(/^ {8}(\w+):/gm)].map(([, found]) => found);
    expect(names.length).toBeGreaterThan(0);
    expect(Object.keys((schema as unknown as { properties: object }).properties).sort()).toEqual(names.sort());
  });

  it('ErrorResponse has the names that parseError reads', () => {
    const text = SPEC.replaceAll('\r', '');
    const block = /\n {4}ErrorResponse:\n((?: {6}.*\n)+)/.exec(text)?.[1] ?? '';
    const names = [...block.matchAll(/^(?: {8}| {12})(\w+):$/gm)].map(([, found]) => found);
    expect(names).toEqual(['error', 'code', 'message']);
    const wire = new TextEncoder().encode('{"error":{"code":"internal","message":"a"}}');
    expect(parseError(500, wire)).toMatchObject({ code: 'internal', detail: 'a' });
  });
});

describe('T1/go/nodeapi/fuzz/FuzzNodeAnswers', () => {
  const usage = '"usage":{"rx_bytes":0,"seconds":0,"tx_bytes":0}';
  const consumption = `{"owed_base_units":0,"settled_base_units":0,${usage}}`;
  const peer = '{"id":"a","payload":{},"type":"wireguard"}';
  const HASH = 'a'.repeat(64);
  const METADATA = stringifyJsonWithBigInts(encodeValue(generated.metadataSchema, metadataOf(OWNER, new Date())));
  const leaseWith = (tickets: string): string => `${POSITION.slice(0, -1)},"tickets":${tickets}}`;

  it.each<[string, Schema, string]>([
    [
      'OpenSessionResponse',
      generated.openSessionResponseSchema,
      `{"consumption":${consumption},"peer":${peer},"session_id":"${SESSION_ID}"}`,
    ],
    ['Metadata', generated.metadataSchema, METADATA],
    ['Session', generated.sessionSchema, `{"consumption":${consumption},"status":"active"}`],
    ['LeaseState', generated.leaseStateSchema, leaseWith(`[{"consumed_bytes":1,"ticket":"${HASH}"}]`)],
  ])('%s: a damaged answer is read or refused with its own error', (_, schema, json) => {
    const read = (text: string): unknown => decodeJson(schema, new TextEncoder().encode(text));
    expect(() => read(json)).not.toThrow();
    for (let round = 0; round < 3000; round += 1) {
      const text = damaged(json);
      try {
        const { tickets = [] } = read(text) as Partial<generated.LeaseState>;
        if (tickets.length > 20 || tickets.some(({ ticket }) => !/^[0-9a-f]{64}$/.test(ticket))) expect.fail(text);
      } catch (error) {
        if (!(error instanceof InvalidResponseError)) throw new Error(text, { cause: error });
      }
    }
  });

  it.each<[string, Schema, string]>([
    ['a negative time', generated.metadataSchema, '{"version":1,"issued_at":-1}'],
    ['no end', generated.metadataSchema, '[[[[[[[[[['],
    ['null', generated.sessionSchema, '{"consumption":null,"status":null}'],
    [
      'a name given twice',
      generated.sessionSchema,
      `{"consumption":${consumption},"status":"active","status":"active"}`,
    ],
    ['tickets that are null', generated.leaseStateSchema, leaseWith('null')],
    ['tickets that are no list', generated.leaseStateSchema, leaseWith('{}')],
    ['a ticket that is null', generated.leaseStateSchema, leaseWith('[null]')],
    [
      'a use over 64 bits',
      generated.leaseStateSchema,
      leaseWith(`[{"consumed_bytes":18446744073709551616,"ticket":"${HASH}"}]`),
    ],
    ['a negative use', generated.leaseStateSchema, leaseWith(`[{"consumed_bytes":-1,"ticket":"${HASH}"}]`)],
    ['a ticket that is no hash', generated.leaseStateSchema, leaseWith('[{"consumed_bytes":1,"ticket":"A"}]')],
    [
      'more tickets than can be asked for',
      generated.leaseStateSchema,
      leaseWith(`[${Array(21).fill(`{"consumed_bytes":1,"ticket":"${HASH}"}`).join()}]`),
    ],
  ])('refuses: %s', (_, schema, json) => {
    expect(() => decodeJson(schema, new TextEncoder().encode(json))).toThrow(InvalidResponseError);
  });
});

describe('a node without the calls for tickets', () => {
  const ask = async (reply: Reply): Promise<{ readonly api: generated.NodeApi; readonly server: ApiServer }> => {
    const server = await new ApiServer(reply).listen();
    onTestFinished(() => server.close());
    return { api: newInsecureClient(server.url, { allowPrivateAddress: true }), server };
  };

  it('gives the state of a lease, and does not tell what tickets used', async () => {
    const { api } = await ask(jsonReply(POSITION));
    const state = await api.getLease(NODE, { tickets: 'a'.repeat(64) });
    expect(state.ledger).toBeDefined();
    // Not an empty list: that would say that the tickets are unknown there.
    expect(state).not.toHaveProperty('tickets');
  });

  it('is asked as before when no ticket is named', async () => {
    const { api, server } = await ask(jsonReply(POSITION));
    await api.getLease(NODE);
    await api.getLease(NODE, { signal: new AbortController().signal, tickets: undefined });
    expect(server.received.map(({ path }) => path)).toEqual([`/v1/leases/${NODE}`, `/v1/leases/${NODE}`]);
  });

  it('refuses to release tickets once, with the code of a call that is not there', async () => {
    const { api, server } = await ask(errorReply(404, 'not_found'));
    const released = api.releaseTickets(NODE, { tickets: ['a'.repeat(64)] });
    await expect(released).rejects.toMatchObject({ code: 'not_found', httpStatus: 404, name: 'ApiError' });
    expect(server.received).toHaveLength(1);
  });
});

describe('T1/go/nodeapi/nodeapi/TestNewInsecureClient_RejectsInvalidResponse', () => {
  it.each([
    ['off schema', '{"status":"nope","version":"0"}'],
    ['case variant key', '{"status":"ok","version":"0","VERSION":"\\u001b[31mpwned"}'],
  ])('%s', async (_, body) => {
    const { url } = await serve(jsonReply(body));
    await expect(newInsecureClient(url, { allowPrivateAddress: true }).getHealth()).rejects.toThrow(
      InvalidResponseError,
    );
  });
});

describe('T1/go/nodeapi/nodeapi/TestNewInsecureClient_Retry', () => {
  it('asks again after a 429', async () => {
    const busy = errorReply(429, 'rate_limited', 'slow down', { 'retry-after': '0' });
    const server = await serve(busy, jsonReply('{"status":"ok","version":"0.0.0"}'));
    const health = await newInsecureClient(server.url, { allowPrivateAddress: true }).getHealth();
    expect(health).toEqual({ status: 'ok', version: '0.0.0' });
    expect(server.received).toHaveLength(2);
  });
});

describe('T1/go/nodeapi/nodeapi/TestNewPinnedClient_FreshSignature', () => {
  it('sends the same voucher again with another signature, and names the certificate each time', async () => {
    const signer = await generateKeyPairSigner();
    const busy = errorReply(429, 'rate_limited', 'slow down', { 'retry-after': '0' });
    const server = await serve(busy, jsonReply(POSITION));
    const requests: HttpRequest[] = [];
    const client = newPinnedClient(server.url, {
      allowPrivateAddress: true,
      fingerprint: 'ab'.repeat(32),
      signer,
      transport: (request) => {
        requests.push(request);
        return plainTransport(request);
      },
    });

    const voucher = { cumulative: LARGE, signature: new Uint8Array(64) };
    const position = await client.sendChannelVoucher(signer.address, { voucher });
    expect(position.consumption.owedBaseUnits).toBe(LARGE);

    const signature = getBase64Decoder().decode(voucher.signature);
    const body = `{"voucher":{"cumulative":${LARGE.toString()},"signature":"${signature}"}}`;
    const path = `/v1/channels/${signer.address}/vouchers`;
    expect(server.received).toMatchObject([
      { body, method: 'POST', path },
      { body, method: 'POST', path },
    ]);
    const header = (name: string): unknown[] => server.received.map(({ headers }) => headers[name]);
    expect(header('x-sentinel-signer')).toEqual([signer.address, signer.address]);
    expect(new Set(header('x-sentinel-signature')).size).toBe(2);
    expect(requests.map(({ fingerprint }) => fingerprint)).toEqual(['ab'.repeat(32), 'ab'.repeat(32)]);
  });
});

describe('T1/go/nodeapi/nodeapi/TestNewPinnedClient_RejectsOversizedResponse', () => {
  it.each([262_144, 262_145, 1_048_577])('an answer of %i bytes', async (size) => {
    const { url } = await serve(jsonReply('{"status":"ok","version":"0.0.0"}'.padEnd(size)));
    const client = newPinnedClient(url, {
      allowPrivateAddress: true,
      fingerprint: '00'.repeat(32),
      signer: await generateKeyPairSigner(),
      transport: plainTransport,
    });
    if (size > 262_144) await expect(client.getHealth()).rejects.toSatisfy(causedBy(ResponseTooLargeError));
    else expect(await client.getHealth()).toEqual({ status: 'ok', version: '0.0.0' });
  });
});

describe('T6/node-transport/nodeapi', () => {
  const local = newNodeTransport({ allowPrivateAddress: true });

  /** A node with a certificate of its own, whose signed metadata names the certificate `pin`. */
  async function startNode(pin?: string): Promise<{ options: nodeapi.DiscoverOptions; server: ApiServer }> {
    const [certificate, operator] = [newCertificate(), await generateKeyPairSigner()];
    const api = { tlsSha256: pin ?? certificate.fingerprint, urls: ['https://node.example'] };
    const signed = await signNodeMetadata(operator, metadataOf(operator.address, new Date(), { api }));
    const server = await new ApiServer(signedReply(signed), jsonReply('{"status":"ok","version":"0.0.0"}')).listen(
      certificate,
    );
    onTestFinished(() => server.close());
    const node = { owner: OWNER, ...uriField(server.url) };
    const grants = grantsTo(operator.address);
    return {
      options: { allowPrivateAddress: true, grants, node, nodeAddress: NODE, programId: PROGRAM, transport: local },
      server,
    };
  }

  it('takes the certificate that the signed metadata names', async () => {
    const { options, server } = await startNode();
    const { metadata, url } = await discover(options);
    const client = newPinnedClient(peerUrlText(url), {
      allowPrivateAddress: true,
      fingerprint: metadata.api.tlsSha256,
      signer: await generateKeyPairSigner(),
      transport: local,
    });
    await expect(client.getHealth()).resolves.toEqual({ status: 'ok', version: '0.0.0' });
    expect(server.received).toHaveLength(2);
  });

  it('sends nothing to a node with another certificate', async () => {
    const { options, server } = await startNode('ab'.repeat(32));
    const { metadata, url } = await discover(options);
    const client = newPinnedClient(peerUrlText(url), {
      allowPrivateAddress: true,
      fingerprint: metadata.api.tlsSha256,
      signer: await generateKeyPairSigner(),
      transport: local,
    });
    await expect(client.getHealth()).rejects.toSatisfy(causedBy(FingerprintMismatchError));
    expect(server.received).toMatchObject([{ path: '/v1/metadata' }]);
  });

  it('asks nothing of a node in a private network, by its address or by its name', async () => {
    const { options, server } = await startNode();
    await expect(discover({ ...options, allowPrivateAddress: false })).rejects.toHaveProperty(
      'cause',
      expect.any(AddrNotPublicError),
    );

    const node = { owner: OWNER, ...uriField(server.url.replace('127.0.0.1', 'node.example')) };
    const transport = newNodeTransport({ lookup: () => Promise.resolve(['127.0.0.1']) });
    await expect(discover({ ...options, allowPrivateAddress: false, node, transport })).rejects.toHaveProperty(
      'cause',
      expect.any(AddrNotPublicError),
    );
    expect(server.received).toEqual([]);
  });
});

describe('T1/go/nodeapi/nodeapi/TestVerifyMetadata', () => {
  const now = new Date(0);
  const later = (seconds: number): Date => new Date(seconds * 1000);

  it('takes good metadata, and refuses it when a part is not as expected', async () => {
    const operator = await generateKeyPairSigner();
    const metadata = metadataOf(operator.address, now);
    const signed = await signNodeMetadata(operator, metadata);
    const good = {
      grants: grantsTo(operator.address),
      nodeAddress: NODE,
      now: later(60),
      owner: OWNER,
      programId: PROGRAM,
    };

    await expect(verifyMetadata(signed, good)).resolves.toEqual(metadata);
    await expect(verifyMetadata(signed, { ...good, now: later(7200) })).rejects.toThrow(auth.MetadataExpiredError);
    for (const change of [{ nodeAddress: OWNER }, { owner: NODE }, { programId: OWNER }]) {
      await expect(verifyMetadata(signed, { ...good, ...change })).rejects.toThrow(auth.MetadataMismatchError);
    }
    const nobody = { hasGrant: () => Promise.resolve(false) };
    await expect(verifyMetadata(signed, { ...good, grants: nobody })).rejects.toSatisfy(
      causedBy(auth.UnauthorizedError),
    );
    await expect(verifyMetadata(signed, { ...good, grants: undefined })).rejects.toSatisfy(
      causedBy(auth.UnauthorizedError),
    );
  });

  it('refuses a payload that gives a name twice, although it is signed', async () => {
    const operator = await generateKeyPairSigner();
    const wire = stringifyJsonWithBigInts(encodeValue(generated.metadataSchema, metadataOf(operator.address, now)));
    const payload = new TextEncoder().encode(wire.replace('{', '{"later":1,"later":2,'));
    const signature = await auth.sign(operator, auth.DOMAIN_NODE_METADATA, await auth.sha256(payload));
    const signed = { payload, signature, signer: operator.address };
    const options = { grants: grantsTo(operator.address), nodeAddress: NODE, now, owner: OWNER, programId: PROGRAM };
    const error: unknown = await verifyMetadata(signed, options).catch((reason: unknown) => reason);
    expect(findCause(error, InvalidResponseError)?.message).toContain('given twice');
  });
});

describe('T1/go/nodeapi/nodeapi/TestVerifyMetadata_FutureAndOverlong', () => {
  it.each([
    ['future', { issuedAt: 120n }, auth.MetadataNotYetValidError],
    ['overlong', { expiresAt: 7200n }, auth.MetadataWindowTooLongError],
  ])('%s', async (_, change, type) => {
    const operator = await generateKeyPairSigner();
    const signed = await signNodeMetadata(operator, metadataOf(operator.address, new Date(0), change));
    const options = {
      grants: grantsTo(operator.address),
      nodeAddress: NODE,
      now: new Date(0),
      owner: OWNER,
      programId: PROGRAM,
    };
    await expect(verifyMetadata(signed, options)).rejects.toThrow(type);
  });
});

describe('newPinnedClient', () => {
  it.each([undefined, '', '00', 'AB'.repeat(32), 'ab'.repeat(33)])('refuses the fingerprint %j', (fingerprint) => {
    // Without it any certificate would be taken.
    const options = { fingerprint, signer: {}, transport: plainTransport } as unknown as nodeapi.PinnedClientOptions;
    expect(() => newPinnedClient('https://peer.example', options)).toThrow('invalid configuration: fingerprint ');
  });
});

describe('the options of the clients', () => {
  const wrong = { timeoutMS: 5 } as object;
  const want = 'invalid configuration: timeoutMS is not known';

  it('a name that is not known is refused, or a misspelled time limit would be none', async () => {
    const pinned = { ...wrong, fingerprint: 'ab'.repeat(32), signer: {}, transport: plainTransport };
    expect(() => newInsecureClient('https://peer.example', wrong)).toThrow(want);
    expect(() => newPinnedClient('https://peer.example', pinned as unknown as nodeapi.PinnedClientOptions)).toThrow(
      want,
    );
    await expect(discover(wrong as nodeapi.DiscoverOptions)).rejects.toThrow(want);
    const checking = verifyMetadata({} as auth.SignedMessage, wrong as nodeapi.VerifyMetadataOptions);
    await expect(checking).rejects.toThrow(want);
  });
});
