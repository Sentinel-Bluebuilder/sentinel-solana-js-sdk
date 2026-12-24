import { readFileSync } from 'node:fs';

import { generateKeyPairSigner } from '@solana/kit';
import { describe, expect, it, onTestFinished } from 'vitest';

import { decodeEvents } from '../../src/api/event.js';
import { FingerprintMismatchError, newNodeTransport } from '../../src/api/node-transport.js';
import { InvalidResponseError } from '../../src/api/schema.js';
import { UnexpectedRedirectError } from '../../src/api/transport.js';
import { ApiTimeoutError, type ClientOptions, ResponseTooLargeError } from '../../src/api/validated-transport.js';
import type { NodeApi } from '../../src/nodeapi/api.js';
import { decodeEvent, type NodeEvent } from '../../src/nodeapi/events.js';
import { newInsecureClient as newNodeClient, newPinnedClient } from '../../src/nodeapi/nodeapi.js';
import type { ProviderApi } from '../../src/providerapi/api.js';
import {
  newInsecureClient as newProviderClient,
  newPinnedClient as newPinnedProvider,
} from '../../src/providerapi/providerapi.js';
import { CONSUMPTION, LARGE, NODE, POSITION, SESSION_ID } from '../nodeapi/fixtures.js';
import { causedBy } from '../support/cause.js';
import { newCertificate } from '../support/certificate.js';
import { ApiServer, errorReply, EVENT_STREAM, JSON_TYPE, jsonReply, plainTransport, type Reply } from './server.js';

/** One operation: how it is called, what goes out, and a good answer to it. */
interface Operation<TApi> {
  readonly answer?: string;
  readonly call: (api: TApi) => Promise<unknown>;
  readonly isSigned?: boolean;
  readonly isStream?: boolean;
  /** Where the good answer holds the number above 2^53. */
  readonly large?: (answer: never) => unknown;
  readonly request: string;
}

const signature = 'A'.repeat(88);
const voucher = { cumulative: 1n, signature: new Uint8Array(64) };
const events = `: ping\n\nevent: voucher_request\ndata: ${POSITION}\n\nevent: closed\ndata: {"reason":"idle"}\n\n`;
const message = `{"payload":{"a": ${LARGE.toString()}},"signature":"${signature}","signer":"${NODE}"}`;
const nodes = `{"nodes":[{"live":true,"node":"${NODE}","probed_at":${LARGE.toString()}}]}`;
const health = '{"status":"ok","version":"0.0.0"}';
const TICKETS = ['a'.repeat(64), 'b'.repeat(64)];
const ticketsUsed = `[{"consumed_bytes":${LARGE.toString()},"ticket":"${'a'.repeat(64)}"}]`;

const owedOf = (answer: { consumption: { owedBaseUnits: bigint } }): bigint => answer.consumption.owedBaseUnits;
const consumedOf = ({ tickets }: { tickets: { consumedBytes: bigint }[] }): unknown => tickets[0]?.consumedBytes;
const payloadOf = ({ payload }: { payload: Uint8Array }): bigint =>
  BigInt(/\d+/.exec(new TextDecoder().decode(payload))?.[0] ?? 0);

async function readEvents(stream: Promise<ReadableStream<Uint8Array>>): Promise<NodeEvent[]> {
  const found: NodeEvent[] = [];
  for await (const event of decodeEvents(await stream)) {
    const decoded = decodeEvent(event);
    if (decoded) found.push(decoded);
  }
  return found;
}
const owedOfFirst = ([event]: { data: { consumption: { owedBaseUnits: bigint } } }[]): unknown =>
  event && owedOf(event.data);

const NODE_OPERATIONS: Record<string, Operation<NodeApi>> = {
  closeSession: {
    call: (api) => api.closeSession(SESSION_ID),
    isSigned: true,
    request: `DELETE /v1/sessions/${SESSION_ID}`,
  },
  getChannel: {
    answer: POSITION,
    call: (api) => api.getChannel(NODE),
    isSigned: true,
    large: owedOf,
    request: `GET /v1/channels/${NODE}`,
  },
  getHealth: { answer: health, call: (api) => api.getHealth(), request: 'GET /v1/health' },
  getLease: {
    answer: `${POSITION.slice(0, -1)},"tickets":${ticketsUsed}}`,
    call: (api) => api.getLease(NODE, { tickets: TICKETS.join() }),
    isSigned: true,
    large: consumedOf,
    request: `GET /v1/leases/${NODE}?tickets=${TICKETS.join('%2C')}`,
  },
  getLeaseEvents: {
    answer: events,
    call: (api) => readEvents(api.getLeaseEvents(NODE)),
    isSigned: true,
    isStream: true,
    large: owedOfFirst,
    request: `GET /v1/leases/${NODE}/events`,
  },
  getMetadata: { answer: message, call: (api) => api.getMetadata(), large: payloadOf, request: 'GET /v1/metadata' },
  getSession: {
    answer: `{"consumption":${CONSUMPTION},"status":"active"}`,
    call: (api) => api.getSession(SESSION_ID),
    isSigned: true,
    large: owedOf,
    request: `GET /v1/sessions/${SESSION_ID}`,
  },
  getSessionEvents: {
    answer: events,
    call: (api) => readEvents(api.getSessionEvents(SESSION_ID)),
    isSigned: true,
    isStream: true,
    large: owedOfFirst,
    request: `GET /v1/sessions/${SESSION_ID}/events`,
  },
  openSession: {
    answer:
      `{"consumption":${CONSUMPTION},"peer":{"id":"a","payload":{},"type":"wireguard"},` +
      `"session_id":"${SESSION_ID}"}`,
    call: (api) =>
      api.openSession({
        credential: { channel: NODE, type: 'channel' },
        peer: { payload: { public_key: 'x' }, type: 'wireguard' },
        terms: { basis: 'per_gb', price: LARGE },
        voucher,
      }),
    isSigned: true,
    large: owedOf,
    request:
      `POST /v1/sessions {"credential":{"type":"channel","channel":"${NODE}"},` +
      `"terms":{"basis":"per_gb","price":${LARGE.toString()}},` +
      `"voucher":{"cumulative":1,"signature":"${'A'.repeat(86)}=="},` +
      '"peer":{"type":"wireguard","payload":{"public_key":"x"}}}',
  },
  releaseTickets: {
    answer: `{"tickets":${ticketsUsed}}`,
    call: (api) => api.releaseTickets(NODE, { tickets: TICKETS }),
    isSigned: true,
    large: consumedOf,
    request: `POST /v1/leases/${NODE}/tickets/release {"tickets":["${TICKETS.join('","')}"]}`,
  },
  sendChannelVoucher: {
    answer: POSITION,
    call: (api) => api.sendChannelVoucher(NODE, { voucher }),
    isSigned: true,
    large: owedOf,
    request: `POST /v1/channels/${NODE}/vouchers ` + `{"voucher":{"cumulative":1,"signature":"${'A'.repeat(86)}=="}}`,
  },
  sendLeaseVoucher: {
    answer: POSITION,
    call: (api) => api.sendLeaseVoucher(NODE, { voucher }),
    isSigned: true,
    large: owedOf,
    request: `POST /v1/leases/${NODE}/vouchers ` + `{"voucher":{"cumulative":1,"signature":"${'A'.repeat(86)}=="}}`,
  },
};

const probedOf = (answer: { nodes: { probedAt: bigint }[] }): unknown => answer.nodes[0]?.probedAt;

const PROVIDER_OPERATIONS: Record<string, Operation<ProviderApi>> = {
  getHealth: { answer: health, call: (api) => api.getHealth(), request: 'GET /v1/health' },
  getMetadata: { answer: message, call: (api) => api.getMetadata(), large: payloadOf, request: 'GET /v1/metadata' },
  getNodes: { answer: nodes, call: (api) => api.getNodes(), large: probedOf, request: 'GET /v1/nodes' },
  getPlanNodes: {
    answer: nodes,
    call: (api) => api.getPlanNodes(NODE),
    large: probedOf,
    request: `GET /v1/plans/${NODE}/nodes`,
  },
  issueTicket: {
    answer: `{"data_cap_bytes":${LARGE.toString()},"expires_at":2,"ticket":"dA=="}`,
    call: (api) => api.issueTicket({ ticketRequest: 'dA==' }),
    large: ({ dataCapBytes }: { dataCapBytes: bigint }) => dataCapBytes,
    request: 'POST /v1/tickets {"ticket_request":"dA=="}',
  },
};

type Connect<TApi> = (url: string, options: ClientOptions & { fingerprint?: string }) => Promise<TApi>;

const connectNode: Connect<NodeApi> = async (
  url,
  { fingerprint = '00'.repeat(32), transport = plainTransport, ...options },
) => newPinnedClient(url, { ...options, fingerprint, signer: await generateKeyPairSigner(), transport });
const connectProvider: Connect<ProviderApi> = (url, { fingerprint, transport = plainTransport, ...options }) =>
  Promise.resolve(
    fingerprint === undefined
      ? newProviderClient(url, options)
      : newPinnedProvider(url, { ...options, fingerprint, transport }),
  );

function runAll<TApi>(name: string, operations: Record<string, Operation<TApi>>, connect: Connect<TApi>): void {
  describe.each(Object.entries(operations))(`T6/${name}/%s`, (_, operation) => {
    const { answer, call, isStream = false, large, request } = operation;
    const good = (body = answer): Reply => {
      if (body === undefined) return { status: 204 };
      return isStream ? { body, headers: EVENT_STREAM, status: 200 } : jsonReply(body);
    };

    const run = async (reply: Reply, timeoutMs = 5000): Promise<{ result: unknown; server: ApiServer }> => {
      const server = await new ApiServer(reply).listen();
      onTestFinished(() => server.close());
      const api = await connect(server.url, { allowPrivateAddress: true, timeoutMs });
      return { result: await call(api).catch((error: unknown) => error), server };
    };

    it('ok', async () => {
      const { result, server } = await run(good());
      expect(result).not.toBeInstanceOf(Error);
      if (answer === undefined) expect(result).toBeUndefined();
      else expect(result).toBeDefined();

      const [sent] = server.received;
      const text = `${sent?.method ?? ''} ${sent?.path ?? ''} ${sent?.body ?? ''}`.trim();
      expect(text).toBe(request);
    });

    it('error-envelope', async () => {
      const { result } = await run(errorReply(404, 'not_found', 'gone'));
      expect(result).toMatchObject({ code: 'not_found', detail: 'gone', httpStatus: 404, name: 'ApiError' });
    });

    it('unknown-error-code', async () => {
      const { result } = await run(errorReply(418, 'made_up_later', 'x'));
      expect(result).toMatchObject({ code: 'made_up_later', httpStatus: 418, name: 'ApiError' });
    });

    it.each(['{"error":{"code":"internal"}}', '{"error":"internal"}', '<html>', ''])(
      'broken-envelope: %j',
      async (body) => {
        const { result } = await run({ body, headers: JSON_TYPE, status: 500 });
        expect(result).toSatisfy(causedBy(InvalidResponseError));
      },
    );

    it('too-large', async () => {
      const spaces = ' '.repeat(1_048_577);
      const body = isStream ? `data: ${'a'.repeat(65_536)}\n\n` : `${answer ?? ''}${spaces}`;
      const { result } = await run(answer === undefined ? { ...errorReply(500, 'internal'), body } : good(body));
      expect(result).toSatisfy(causedBy(ResponseTooLargeError));
    });

    it('duplicate-json-name', async () => {
      const twice = (json: string): string => json.replace('{', '{"later":1,"later":2,');
      const reply =
        answer === undefined
          ? jsonReply(twice('{"error":{"code":"internal","message":"x"}}'), 500)
          : good(twice(answer));
      const { result } = await run(reply);
      expect(result).toSatisfy(causedBy(InvalidResponseError));
      expect(String(result)).toContain('property "later" is given twice');
    });

    // Three operations have no integer in their answer.
    if (large) {
      it('integer-above-2^53', async () => {
        const { result } = await run(good());
        expect(large(result as never)).toBe(LARGE);
      });
    }

    it('redirect-refused', async () => {
      const { result, server } = await run({ headers: { location: '/v1/health' }, status: 307 });
      expect(result).toSatisfy(causedBy(UnexpectedRedirectError));
      expect(server.received).toHaveLength(1);
    });

    it('wrong-certificate', async () => {
      const server = await new ApiServer(good()).listen(newCertificate());
      onTestFinished(() => server.close());
      const transport = newNodeTransport({ allowPrivateAddress: true });
      const api = await connect(server.url, { allowPrivateAddress: true, fingerprint: 'ab'.repeat(32), transport });
      await expect(call(api)).rejects.toSatisfy(causedBy(FingerprintMismatchError));
      expect(server.received).toEqual([]);
    });

    it('timeout', async () => {
      const { result } = await run({}, 50);
      expect(result).toBeInstanceOf(ApiTimeoutError);
    });
  });

  it(`has every operation of ${name}`, () => {
    const spec = readFileSync(new URL(`../../openapi/${name}.yaml`, import.meta.url), 'utf8');
    const names = [...spec.matchAll(/operationId:\s*(\S+)/g)].map(([, found]) => found);
    expect(Object.keys(operations).sort()).toEqual(names.sort());
  });
}

runAll('nodeapi', NODE_OPERATIONS, connectNode);
runAll('providerapi', PROVIDER_OPERATIONS, connectProvider);

describe('T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned', () => {
  it('a pinned client signs every call, an insecure one signs none', async () => {
    const server = await new ApiServer(jsonReply(health)).listen();
    onTestFinished(() => server.close());
    await (await connectNode(server.url, { allowPrivateAddress: true })).getHealth();
    await newNodeClient(server.url, { allowPrivateAddress: true }).getHealth();
    expect(server.received.map(({ headers }) => 'x-sentinel-signature' in headers)).toEqual([true, false]);
  });
});
