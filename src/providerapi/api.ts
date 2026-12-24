// Written by tools/generate-api.mjs from openapi/providerapi.yaml. Do not edit.
/* eslint-disable -- the generator does not follow the order and the limits of hand-written files */

import type { Address } from '@solana/kit';

import { encodeJson } from '../api/schema.js';
import type { Schema } from '../api/schema.js';
import type { ApiCaller, CallOptions } from '../api/validated-transport.js';
import type { SignedMessage } from '../auth/auth.js';

/** The rules for `PublicKey` on the wire. */
export const publicKeySchema: Schema<Address> = {
  type: 'string',
  as: 'address',
  pattern: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
};

/** The rules for `SignedMessage` on the wire. */
export const signedMessageSchema: Schema<SignedMessage> = {
  type: 'object',
  isClosed: true,
  required: ['payload', 'signature', 'signer'],
  properties: {
    payload: { type: 'json', isRaw: true, maxProperties: 32 },
    signature: { type: 'string', as: 'bytes', minLength: 88, maxLength: 88 },
    signer: publicKeySchema,
  },
};

/** The rules for `Health` on the wire. */
export const healthSchema: Schema<Health> = {
  type: 'object',
  isClosed: true,
  required: ['status', 'version'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
    version: { type: 'string', maxLength: 64, pattern: /^[\x20-\x7e]*$/ },
  },
};

/** The rules for `APIInfo` on the wire. */
export const apiInfoSchema: Schema<APIInfo> = {
  type: 'object',
  isClosed: true,
  required: ['urls', 'tls_sha256'],
  properties: {
    urls: {
      type: 'array',
      items: { type: 'string', maxLength: 128, pattern: /^https:\/\/[A-Za-z0-9.:\[\]-]+$/ },
      minItems: 1,
      maxItems: 4,
    },
    tls_sha256: { type: 'string', pattern: /^[0-9a-f]{64}$/ },
  },
};

/** The rules for `Metadata` on the wire. */
export const metadataSchema: Schema<Metadata> = {
  type: 'object',
  isClosed: true,
  required: [
    'version',
    'program_id',
    'provider',
    'owner',
    'operator',
    'issued_at',
    'expires_at',
    'api',
    'nodes',
    'plans',
    'sdk_version',
  ],
  properties: {
    version: { type: 'integer', as: 'number', minimum: 1n, maximum: 1n },
    program_id: publicKeySchema,
    provider: publicKeySchema,
    owner: publicKeySchema,
    operator: publicKeySchema,
    issued_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    expires_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    api: apiInfoSchema,
    nodes: { type: 'array', items: publicKeySchema, maxItems: 4096 },
    plans: { type: 'array', items: publicKeySchema, maxItems: 1024 },
    sdk_version: { type: 'string', maxLength: 64, pattern: /^[\x20-\x7e]*$/ },
  },
};

/** The rules for `RosterNode` on the wire. */
export const rosterNodeSchema: Schema<RosterNode> = {
  type: 'object',
  isClosed: true,
  required: ['node', 'live', 'probed_at'],
  properties: {
    node: publicKeySchema,
    live: { type: 'boolean' },
    probed_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    lease: publicKeySchema,
  },
};

/** The rules for `Nodes` on the wire. */
export const nodesSchema: Schema<Nodes> = {
  type: 'object',
  isClosed: true,
  required: ['nodes'],
  properties: { nodes: { type: 'array', items: rosterNodeSchema, maxItems: 4096 } },
};

/** The rules for `IssueTicketRequest` on the wire. */
export const issueTicketRequestSchema: Schema<IssueTicketRequest> = {
  type: 'object',
  isClosed: true,
  required: ['ticket_request'],
  properties: { ticket_request: { type: 'string', maxLength: 512, pattern: /^[A-Za-z0-9+/]+={0,2}$/ } },
};

/** The rules for `IssueTicketResponse` on the wire. */
export const issueTicketResponseSchema: Schema<IssueTicketResponse> = {
  type: 'object',
  isClosed: true,
  required: ['ticket', 'expires_at', 'data_cap_bytes'],
  properties: {
    ticket: { type: 'string', maxLength: 512, pattern: /^[A-Za-z0-9+/]+={0,2}$/ },
    expires_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    data_cap_bytes: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
  },
};

/** `APIInfo` of the provider API. What is taken for one is in `apiInfoSchema`. */
export interface APIInfo {
  readonly urls: readonly string[];
  readonly tlsSha256: string;
}

/** `Health` of the provider API. What is taken for one is in `healthSchema`. */
export interface Health {
  readonly status: 'ok';
  readonly version: string;
}

/** `IssueTicketRequest` of the provider API. What is taken for one is in `issueTicketRequestSchema`. */
export interface IssueTicketRequest {
  readonly ticketRequest: string;
}

/** `IssueTicketResponse` of the provider API. What is taken for one is in `issueTicketResponseSchema`. */
export interface IssueTicketResponse {
  readonly ticket: string;
  readonly expiresAt: bigint;
  readonly dataCapBytes: bigint;
}

/** `Metadata` of the provider API. What is taken for one is in `metadataSchema`. */
export interface Metadata {
  readonly version: number;
  readonly programId: Address;
  readonly provider: Address;
  readonly owner: Address;
  readonly operator: Address;
  readonly issuedAt: bigint;
  readonly expiresAt: bigint;
  readonly api: APIInfo;
  readonly nodes: readonly Address[];
  readonly plans: readonly Address[];
  readonly sdkVersion: string;
}

/** `Nodes` of the provider API. What is taken for one is in `nodesSchema`. */
export interface Nodes {
  readonly nodes: readonly RosterNode[];
}

/** `RosterNode` of the provider API. What is taken for one is in `rosterNodeSchema`. */
export interface RosterNode {
  readonly node: Address;
  readonly live: boolean;
  readonly probedAt: bigint;
  readonly lease?: Address;
}

/** The calls of the provider API. Each one gives the answer, or throws an `ApiError` with what the server said. */
export class ProviderApi {
  readonly #caller: ApiCaller;

  constructor(caller: ApiCaller) {
    this.#caller = caller;
  }

  /** GET /v1/health */
  getHealth(options?: CallOptions): Promise<Health> {
    return this.#caller.call({ name: 'getHealth', method: 'GET', path: '/v1/health', response: healthSchema }, options);
  }

  /** GET /v1/metadata */
  getMetadata(options?: CallOptions): Promise<SignedMessage> {
    return this.#caller.call(
      { name: 'getMetadata', method: 'GET', path: '/v1/metadata', response: signedMessageSchema },
      options,
    );
  }

  /** GET /v1/nodes */
  getNodes(options?: CallOptions): Promise<Nodes> {
    return this.#caller.call({ name: 'getNodes', method: 'GET', path: '/v1/nodes', response: nodesSchema }, options);
  }

  /** GET /v1/plans/{plan}/nodes */
  getPlanNodes(plan: Address, options?: CallOptions): Promise<Nodes> {
    return this.#caller.call(
      {
        name: 'getPlanNodes',
        method: 'GET',
        path: `/v1/plans/${encodeURIComponent(plan)}/nodes`,
        response: nodesSchema,
      },
      options,
    );
  }

  /** POST /v1/tickets */
  issueTicket(body: IssueTicketRequest, options?: CallOptions): Promise<IssueTicketResponse> {
    return this.#caller.call(
      {
        name: 'issueTicket',
        method: 'POST',
        path: '/v1/tickets',
        body: encodeJson(issueTicketRequestSchema, body),
        response: issueTicketResponseSchema,
      },
      options,
    );
  }
}
