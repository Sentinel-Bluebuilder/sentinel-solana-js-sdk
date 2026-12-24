// Written by tools/generate-api.mjs from openapi/nodeapi.yaml. Do not edit.
/* eslint-disable -- the generator does not follow the order and the limits of hand-written files */

import type { Address, ReadonlyUint8Array } from '@solana/kit';

import { encodeJson } from '../api/schema.js';
import type { JsonObject, Schema } from '../api/schema.js';
import type { ApiCaller, CallOptions } from '../api/validated-transport.js';
import type { SignedMessage } from '../auth/auth.js';
import type { Terms, Usage } from '../session/session.js';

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

/** The rules for `Terms` on the wire. */
export const termsSchema: Schema<Terms> = {
  type: 'object',
  isClosed: true,
  required: ['basis', 'price'],
  properties: {
    basis: { type: 'string', enum: ['per_gb', 'per_hour'] },
    price: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
  },
};

/** The rules for `Usage` on the wire. */
export const usageSchema: Schema<Usage> = {
  type: 'object',
  isClosed: true,
  required: ['rx_bytes', 'seconds', 'tx_bytes'],
  properties: {
    rx_bytes: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    seconds: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    tx_bytes: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
  },
};

/** The rules for `Ledger` on the wire. */
export const ledgerSchema: Schema<Ledger> = {
  type: 'object',
  isClosed: true,
  required: [
    'basis',
    'cumulative_base_units',
    'escrow_base_units',
    'opened_at',
    'price',
    'redeemed_base_units',
    'status',
  ],
  properties: {
    basis: { type: 'string', enum: ['per_gb', 'per_hour'] },
    cumulative_base_units: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    escrow_base_units: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    opened_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    price: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    redeemed_base_units: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    signature: { type: 'string', as: 'bytes', maxLength: 88 },
    status: { type: 'string', enum: ['open', 'closing', 'closed'] },
  },
};

/** The rules for `Consumption` on the wire. */
export const consumptionSchema: Schema<Consumption> = {
  type: 'object',
  isClosed: true,
  required: ['owed_base_units', 'settled_base_units', 'usage'],
  properties: {
    owed_base_units: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    settled_base_units: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    usage: usageSchema,
  },
};

/** The rules for `Position` on the wire. */
export const positionSchema: Schema<Position> = {
  type: 'object',
  isClosed: true,
  required: ['consumption', 'ledger'],
  properties: { consumption: consumptionSchema, ledger: ledgerSchema },
};

/** The rules for `TicketUse` on the wire. */
export const ticketUseSchema: Schema<TicketUse> = {
  type: 'object',
  isClosed: true,
  required: ['consumed_bytes', 'ticket'],
  properties: {
    consumed_bytes: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    ticket: { type: 'string', pattern: /^[0-9a-f]{64}$/ },
  },
};

/** The rules for `LeaseState` on the wire. */
export const leaseStateSchema: Schema<LeaseState> = {
  type: 'object',
  isClosed: true,
  required: ['consumption', 'ledger'],
  properties: {
    consumption: consumptionSchema,
    ledger: ledgerSchema,
    tickets: { type: 'array', items: ticketUseSchema, maxItems: 20 },
  },
};

/** The rules for `VoucherRequestEvent` on the wire. */
export const voucherRequestEventSchema: Schema<VoucherRequestEvent> = {
  type: 'object',
  isClosed: true,
  required: ['consumption', 'ledger'],
  properties: { consumption: consumptionSchema, ledger: ledgerSchema },
};

/** The rules for `ClosedReason` on the wire. */
export const closedReasonSchema: Schema<ClosedReason> = {
  type: 'string',
  enum: [
    'closed by client',
    'close grace elapsed',
    'credit exhausted',
    'data cap reached',
    'idle',
    'lease not funded',
    'no enforcer',
    'closed by operator',
    'position closed on chain',
    'position closing',
    'replaced',
    'retrying close',
    'ticket expired',
  ],
};

/** The rules for `ClosedEvent` on the wire. */
export const closedEventSchema: Schema<ClosedEvent> = {
  type: 'object',
  isClosed: true,
  required: ['reason'],
  properties: { reason: closedReasonSchema },
};

/** The rules for `ServiceType` on the wire. */
export const serviceTypeSchema: Schema<ServiceType> = {
  type: 'string',
  maxLength: 32,
  pattern: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/,
};

/** The rules for `WireGuardPeerRequest` on the wire. */
export const wireGuardPeerRequestSchema: Schema<WireGuardPeerRequest> = {
  type: 'object',
  required: ['public_key'],
  properties: { public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ } },
};

/** The rules for `WireGuardPeerResponse` on the wire. */
export const wireGuardPeerResponseSchema: Schema<WireGuardPeerResponse> = {
  type: 'object',
  required: ['addresses', 'mtu', 'port', 'public_key'],
  properties: {
    addresses: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
    mtu: { type: 'integer', as: 'number', minimum: 1280n, maximum: 65535n },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ },
  },
};

/** The rules for `WireGuardMetadata` on the wire. */
export const wireGuardMetadataSchema: Schema<WireGuardMetadata> = {
  type: 'object',
  required: ['port', 'public_key'],
  properties: {
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ },
  },
};

/** The rules for `RealityInfo` on the wire. */
export const realityInfoSchema: Schema<RealityInfo> = {
  type: 'object',
  required: ['fingerprint', 'public_key', 'server_name', 'short_id'],
  properties: {
    fingerprint: {
      type: 'string',
      enum: ['chrome', 'firefox', 'safari', 'ios', 'android', 'edge', '360', 'qq', 'random', 'randomized'],
    },
    public_key: { type: 'string', pattern: /^[A-Za-z0-9+/_-]{43}={0,1}$/ },
    server_name: { type: 'string', minLength: 1, maxLength: 253 },
    short_id: { type: 'string', maxLength: 16, pattern: /^([0-9a-f]{2}){0,8}$/ },
  },
};

/** The rules for `InboundExtensions` on the wire. */
export const inboundExtensionsSchema: Schema<InboundExtensions> = {
  type: 'object',
  required: [],
  properties: { reality: realityInfoSchema },
};

/** The rules for `InboundInfo` on the wire. */
export const inboundInfoSchema: Schema<InboundInfo> = {
  type: 'object',
  required: ['port', 'protocol', 'security', 'transport'],
  properties: {
    extensions: inboundExtensionsSchema,
    flow: { type: 'string', enum: ['', 'xtls-rprx-vision'] },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    protocol: { type: 'string', enum: ['trojan', 'vless', 'vmess'] },
    security: { type: 'string', enum: ['none', 'reality', 'tls'] },
    tls_pin: { type: 'string', pattern: /^([0-9a-f]{64})?$/ },
    transport: { type: 'string', enum: ['grpc', 'tcp', 'ws'] },
  },
};

/** The rules for `V2RayPeerRequest` on the wire. */
export const v2RayPeerRequestSchema: Schema<V2RayPeerRequest> = {
  type: 'object',
  required: ['uuid'],
  properties: { uuid: { type: 'string', minLength: 32, maxLength: 45 } },
};

/** The rules for `V2RayPeerResponse` on the wire. */
export const v2RayPeerResponseSchema: Schema<V2RayPeerResponse> = {
  type: 'object',
  required: ['inbounds', 'uuid'],
  properties: {
    inbounds: { type: 'array', items: inboundInfoSchema, minItems: 1, maxItems: 16 },
    uuid: { type: 'string', minLength: 32, maxLength: 45 },
  },
};

/** The rules for `V2RayMetadata` on the wire. */
export const v2RayMetadataSchema: Schema<V2RayMetadata> = {
  type: 'object',
  required: ['inbounds'],
  properties: { inbounds: { type: 'array', items: inboundInfoSchema, minItems: 1, maxItems: 16 } },
};

/** The rules for `OpenVPNPeerRequest` on the wire. */
export const openVPNPeerRequestSchema: Schema<OpenVPNPeerRequest> = {
  type: 'object',
  required: ['uuid'],
  properties: { uuid: { type: 'string', minLength: 32, maxLength: 45 } },
};

/** The rules for `OpenVPNPeerResponse` on the wire. */
export const openVPNPeerResponseSchema: Schema<OpenVPNPeerResponse> = {
  type: 'object',
  required: ['ca', 'password', 'port', 'protocol', 'tls_crypt', 'username'],
  properties: {
    ca: { type: 'string', maxLength: 8192 },
    password: { type: 'string', pattern: /^[0-9a-f]{64}$/ },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    protocol: { type: 'string', enum: ['udp', 'tcp'] },
    tls_crypt: {
      type: 'string',
      maxLength: 2048,
      pattern:
        /^(#[\x20-\x7e]{0,119}\n){0,8}-----BEGIN OpenVPN Static key V1-----\n([0-9a-f]{32}\n){16}-----END OpenVPN Static key V1-----\n$/,
    },
    username: { type: 'string', minLength: 32, maxLength: 45 },
  },
};

/** The rules for `OpenVPNMetadata` on the wire. */
export const openVPNMetadataSchema: Schema<OpenVPNMetadata> = {
  type: 'object',
  required: ['ca', 'port', 'protocol', 'tls_crypt'],
  properties: {
    ca: { type: 'string', maxLength: 8192 },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    protocol: { type: 'string', enum: ['udp', 'tcp'] },
    tls_crypt: {
      type: 'string',
      maxLength: 2048,
      pattern:
        /^(#[\x20-\x7e]{0,119}\n){0,8}-----BEGIN OpenVPN Static key V1-----\n([0-9a-f]{32}\n){16}-----END OpenVPN Static key V1-----\n$/,
    },
  },
};

/** The rules for `AmneziaWGObfuscation` on the wire. */
export const amneziaWGObfuscationSchema: Schema<AmneziaWGObfuscation> = {
  type: 'object',
  required: ['jc', 'jmin', 'jmax', 's1', 's2', 's3', 's4', 'h1', 'h2', 'h3', 'h4'],
  properties: {
    jc: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 10n },
    jmin: { type: 'integer', as: 'bigint', minimum: 64n, maximum: 1024n },
    jmax: { type: 'integer', as: 'bigint', minimum: 64n, maximum: 1024n },
    s1: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 64n },
    s2: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 64n },
    s3: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 64n },
    s4: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 32n },
    h1: { type: 'integer', as: 'bigint', minimum: 5n, maximum: 4294967295n },
    h2: { type: 'integer', as: 'bigint', minimum: 5n, maximum: 4294967295n },
    h3: { type: 'integer', as: 'bigint', minimum: 5n, maximum: 4294967295n },
    h4: { type: 'integer', as: 'bigint', minimum: 5n, maximum: 4294967295n },
    i1: {
      type: 'string',
      maxLength: 4096,
      pattern: /^(<(b 0x([0-9a-fA-F]{2})+|t|(r|rc|rd) (1000|[1-9][0-9]{0,2}))>)*$/,
    },
    i2: {
      type: 'string',
      maxLength: 4096,
      pattern: /^(<(b 0x([0-9a-fA-F]{2})+|t|(r|rc|rd) (1000|[1-9][0-9]{0,2}))>)*$/,
    },
    i3: {
      type: 'string',
      maxLength: 4096,
      pattern: /^(<(b 0x([0-9a-fA-F]{2})+|t|(r|rc|rd) (1000|[1-9][0-9]{0,2}))>)*$/,
    },
    i4: {
      type: 'string',
      maxLength: 4096,
      pattern: /^(<(b 0x([0-9a-fA-F]{2})+|t|(r|rc|rd) (1000|[1-9][0-9]{0,2}))>)*$/,
    },
    i5: {
      type: 'string',
      maxLength: 4096,
      pattern: /^(<(b 0x([0-9a-fA-F]{2})+|t|(r|rc|rd) (1000|[1-9][0-9]{0,2}))>)*$/,
    },
  },
};

/** The rules for `AmneziaWGExtensions` on the wire. */
export const amneziaWGExtensionsSchema: Schema<AmneziaWGExtensions> = {
  type: 'object',
  required: ['obfuscation'],
  properties: { obfuscation: amneziaWGObfuscationSchema },
};

/** The rules for `AmneziaWGPeerRequest` on the wire. */
export const amneziaWGPeerRequestSchema: Schema<AmneziaWGPeerRequest> = {
  type: 'object',
  required: ['public_key'],
  properties: { public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ } },
};

/** The rules for `AmneziaWGPeerResponse` on the wire. */
export const amneziaWGPeerResponseSchema: Schema<AmneziaWGPeerResponse> = {
  type: 'object',
  required: ['addresses', 'extensions', 'mtu', 'port', 'public_key'],
  properties: {
    addresses: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
    extensions: amneziaWGExtensionsSchema,
    mtu: { type: 'integer', as: 'number', minimum: 1280n, maximum: 65535n },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ },
  },
};

/** The rules for `AmneziaWGMetadata` on the wire. */
export const amneziaWGMetadataSchema: Schema<AmneziaWGMetadata> = {
  type: 'object',
  required: ['extensions', 'port', 'public_key'],
  properties: {
    extensions: amneziaWGExtensionsSchema,
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    public_key: { type: 'string', pattern: /^[A-Za-z0-9+/]{43}=$/ },
  },
};

/** The rules for `XrayPeerRequest` on the wire. */
export const xrayPeerRequestSchema: Schema<XrayPeerRequest> = {
  type: 'object',
  required: ['uuid'],
  properties: { uuid: { type: 'string', minLength: 32, maxLength: 45 } },
};

/** The rules for `XrayPeerResponse` on the wire. */
export const xrayPeerResponseSchema: Schema<XrayPeerResponse> = {
  type: 'object',
  required: ['inbounds', 'uuid'],
  properties: {
    inbounds: { type: 'array', items: inboundInfoSchema, minItems: 1, maxItems: 16 },
    uuid: { type: 'string', minLength: 32, maxLength: 45 },
  },
};

/** The rules for `XrayMetadata` on the wire. */
export const xrayMetadataSchema: Schema<XrayMetadata> = {
  type: 'object',
  required: ['inbounds'],
  properties: { inbounds: { type: 'array', items: inboundInfoSchema, minItems: 1, maxItems: 16 } },
};

/** The rules for `Hysteria2PeerRequest` on the wire. */
export const hysteria2PeerRequestSchema: Schema<Hysteria2PeerRequest> = {
  type: 'object',
  required: ['uuid'],
  properties: { uuid: { type: 'string', minLength: 32, maxLength: 45 } },
};

/** The rules for `Hysteria2PeerResponse` on the wire. */
export const hysteria2PeerResponseSchema: Schema<Hysteria2PeerResponse> = {
  type: 'object',
  required: ['auth', 'obfs_password', 'port', 'tls_pin'],
  properties: {
    auth: { type: 'string', minLength: 32, maxLength: 45 },
    obfs_password: { type: 'string', maxLength: 64, pattern: /^[\x21-\x7e]{0,64}$/ },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    tls_pin: { type: 'string', pattern: /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/ },
  },
};

/** The rules for `Hysteria2Metadata` on the wire. */
export const hysteria2MetadataSchema: Schema<Hysteria2Metadata> = {
  type: 'object',
  required: ['obfs_password', 'port', 'tls_pin'],
  properties: {
    obfs_password: { type: 'string', maxLength: 64, pattern: /^[\x21-\x7e]{0,64}$/ },
    port: { type: 'integer', as: 'number', minimum: 1n, maximum: 65535n },
    tls_pin: { type: 'string', pattern: /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/ },
  },
};

/** The rules for `PeerRequest` on the wire. */
export const peerRequestSchema: Schema<PeerRequest> = {
  type: 'object',
  isClosed: true,
  required: ['type', 'payload'],
  properties: { type: serviceTypeSchema, payload: { type: 'json', maxProperties: 32 } },
};

/** The rules for `PeerResponse` on the wire. */
export const peerResponseSchema: Schema<PeerResponse> = {
  type: 'object',
  isClosed: true,
  required: ['id', 'type', 'payload'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 64, pattern: /^[A-Za-z0-9+/=-]+$/ },
    type: serviceTypeSchema,
    payload: { type: 'json', maxProperties: 32 },
  },
};

/** The rules for `ServiceMetadata` on the wire. */
export const serviceMetadataSchema: Schema<ServiceMetadata> = {
  type: 'object',
  isClosed: true,
  required: ['type', 'payload'],
  properties: { type: serviceTypeSchema, payload: { type: 'json', maxProperties: 32 } },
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

/** The rules for `Bandwidth` on the wire. */
export const bandwidthSchema: Schema<Bandwidth> = {
  type: 'object',
  isClosed: true,
  required: ['download_bytes_per_second', 'upload_bytes_per_second'],
  properties: {
    download_bytes_per_second: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    upload_bytes_per_second: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
  },
};

/** The rules for `Location` on the wire. */
export const locationSchema: Schema<Location> = {
  type: 'object',
  isClosed: true,
  required: ['country'],
  properties: {
    city: { type: 'string', maxLength: 64, pattern: /^[\x20-\x7e]*$/ },
    country: { type: 'string', pattern: /^[A-Z]{2}$/ },
    latitude: { type: 'number', minimum: -90, maximum: 90 },
    longitude: { type: 'number', minimum: -180, maximum: 180 },
  },
};

/** The rules for `Peers` on the wire. */
export const peersSchema: Schema<Peers> = {
  type: 'object',
  isClosed: true,
  required: ['current', 'max'],
  properties: {
    current: { type: 'integer', as: 'number', minimum: 0n, maximum: 4294967295n },
    max: { type: 'integer', as: 'number', minimum: 0n, maximum: 4294967295n },
  },
};

/** The rules for `Prices` on the wire. */
export const pricesSchema: Schema<Prices> = {
  type: 'object',
  isClosed: true,
  required: ['channel_price_per_gb', 'channel_price_per_hour', 'lease_price_per_hour'],
  properties: {
    channel_price_per_gb: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    channel_price_per_hour: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    lease_price_per_hour: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
  },
};

/** The rules for `Settlement` on the wire. */
export const settlementSchema: Schema<Settlement> = {
  type: 'object',
  isClosed: true,
  required: [
    'heartbeat_seconds',
    'min_channel_prepay_bytes',
    'min_channel_prepay_seconds',
    'min_lease_prepay_seconds',
    'prices',
  ],
  properties: {
    heartbeat_seconds: { type: 'integer', as: 'bigint', minimum: 1n, maximum: 60n },
    min_channel_prepay_bytes: { type: 'integer', as: 'bigint', minimum: 1n, maximum: 18446744073709551615n },
    min_channel_prepay_seconds: { type: 'integer', as: 'bigint', minimum: 1n, maximum: 18446744073709551615n },
    min_lease_prepay_seconds: { type: 'integer', as: 'bigint', minimum: 1n, maximum: 18446744073709551615n },
    prices: pricesSchema,
    voucher_rate_per_second: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
  },
};

/** The rules for `Metadata` on the wire. */
export const metadataSchema: Schema<Metadata> = {
  type: 'object',
  isClosed: true,
  required: [
    'version',
    'program_id',
    'node',
    'owner',
    'operator',
    'issued_at',
    'expires_at',
    'api',
    'service',
    'location',
    'bandwidth',
    'peers',
    'handshake_dns',
    'settlement',
    'sdk_version',
  ],
  properties: {
    version: { type: 'integer', as: 'number', minimum: 1n, maximum: 1n },
    program_id: publicKeySchema,
    node: publicKeySchema,
    owner: publicKeySchema,
    operator: publicKeySchema,
    issued_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    expires_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    api: apiInfoSchema,
    service: serviceMetadataSchema,
    location: locationSchema,
    bandwidth: bandwidthSchema,
    peers: peersSchema,
    handshake_dns: { type: 'boolean' },
    settlement: settlementSchema,
    sdk_version: { type: 'string', maxLength: 64, pattern: /^[\x20-\x7e]*$/ },
  },
};

/** The rules for `Credential` on the wire. */
export const credentialSchema: Schema<Credential> = {
  type: 'object',
  isClosed: true,
  required: ['type'],
  properties: {
    type: { type: 'string', enum: ['channel', 'ticket', 'ticket_request'] },
    channel: publicKeySchema,
    ticket: { type: 'string', maxLength: 512, pattern: /^[A-Za-z0-9+/]+={0,2}$/ },
    ticket_request: { type: 'string', maxLength: 512, pattern: /^[A-Za-z0-9+/]+={0,2}$/ },
  },
};

/** The rules for `Voucher` on the wire. */
export const voucherSchema: Schema<Voucher> = {
  type: 'object',
  isClosed: true,
  required: ['cumulative', 'signature'],
  properties: {
    cumulative: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 18446744073709551615n },
    signature: { type: 'string', as: 'bytes', minLength: 88, maxLength: 88 },
  },
};

/** The rules for `OpenSessionRequest` on the wire. */
export const openSessionRequestSchema: Schema<OpenSessionRequest> = {
  type: 'object',
  isClosed: true,
  required: ['credential', 'peer'],
  properties: { credential: credentialSchema, terms: termsSchema, voucher: voucherSchema, peer: peerRequestSchema },
};

/** The rules for `OpenSessionResponse` on the wire. */
export const openSessionResponseSchema: Schema<OpenSessionResponse> = {
  type: 'object',
  isClosed: true,
  required: ['consumption', 'peer', 'session_id'],
  properties: {
    session_id: {
      type: 'string',
      maxLength: 36,
      pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    },
    peer: peerResponseSchema,
    consumption: consumptionSchema,
    ledger: ledgerSchema,
    expires_at: { type: 'integer', as: 'bigint', minimum: 0n, maximum: 9223372036854775807n },
    ticket: { type: 'string', maxLength: 512, pattern: /^[A-Za-z0-9+/]+={0,2}$/ },
  },
};

/** The rules for `Session` on the wire. */
export const sessionSchema: Schema<Session> = {
  type: 'object',
  isClosed: true,
  required: ['consumption', 'status'],
  properties: {
    close_reason: closedReasonSchema,
    consumption: consumptionSchema,
    ledger: ledgerSchema,
    status: { type: 'string', enum: ['active', 'closing', 'closed'] },
  },
};

/** The rules for `ReleaseTicketsRequest` on the wire. */
export const releaseTicketsRequestSchema: Schema<ReleaseTicketsRequest> = {
  type: 'object',
  isClosed: true,
  required: ['tickets'],
  properties: {
    tickets: { type: 'array', items: { type: 'string', pattern: /^[0-9a-f]{64}$/ }, minItems: 1, maxItems: 20 },
  },
};

/** The rules for `ReleasedTickets` on the wire. */
export const releasedTicketsSchema: Schema<ReleasedTickets> = {
  type: 'object',
  isClosed: true,
  required: ['tickets'],
  properties: { tickets: { type: 'array', items: ticketUseSchema, maxItems: 20 } },
};

/** The rules for `SendVoucherRequest` on the wire. */
export const sendVoucherRequestSchema: Schema<SendVoucherRequest> = {
  type: 'object',
  isClosed: true,
  required: ['voucher'],
  properties: { voucher: voucherSchema },
};

/** The rules for `SendVoucherResponse` on the wire. */
export const sendVoucherResponseSchema: Schema<SendVoucherResponse> = positionSchema;

/** `AmneziaWGExtensions` of the node API. What is taken for one is in `amneziaWGExtensionsSchema`. */
export interface AmneziaWGExtensions {
  readonly obfuscation: AmneziaWGObfuscation;
}

/** `AmneziaWGMetadata` of the node API. What is taken for one is in `amneziaWGMetadataSchema`. */
export interface AmneziaWGMetadata {
  readonly extensions: AmneziaWGExtensions;
  readonly port: number;
  readonly publicKey: string;
}

/** `AmneziaWGObfuscation` of the node API. What is taken for one is in `amneziaWGObfuscationSchema`. */
export interface AmneziaWGObfuscation {
  readonly jc: bigint;
  readonly jmin: bigint;
  readonly jmax: bigint;
  readonly s1: bigint;
  readonly s2: bigint;
  readonly s3: bigint;
  readonly s4: bigint;
  readonly h1: bigint;
  readonly h2: bigint;
  readonly h3: bigint;
  readonly h4: bigint;
  readonly i1?: string;
  readonly i2?: string;
  readonly i3?: string;
  readonly i4?: string;
  readonly i5?: string;
}

/** `AmneziaWGPeerRequest` of the node API. What is taken for one is in `amneziaWGPeerRequestSchema`. */
export interface AmneziaWGPeerRequest {
  readonly publicKey: string;
}

/** `AmneziaWGPeerResponse` of the node API. What is taken for one is in `amneziaWGPeerResponseSchema`. */
export interface AmneziaWGPeerResponse {
  readonly addresses: readonly string[];
  readonly extensions: AmneziaWGExtensions;
  readonly mtu: number;
  readonly port: number;
  readonly publicKey: string;
}

/** `APIInfo` of the node API. What is taken for one is in `apiInfoSchema`. */
export interface APIInfo {
  readonly urls: readonly string[];
  readonly tlsSha256: string;
}

/** `Bandwidth` of the node API. What is taken for one is in `bandwidthSchema`. */
export interface Bandwidth {
  readonly downloadBytesPerSecond: bigint;
  readonly uploadBytesPerSecond: bigint;
}

/** `ClosedEvent` of the node API. What is taken for one is in `closedEventSchema`. */
export interface ClosedEvent {
  readonly reason: ClosedReason;
}

/** `ClosedReason` of the node API. What is taken for one is in `closedReasonSchema`. */
export type ClosedReason =
  | 'closed by client'
  | 'close grace elapsed'
  | 'credit exhausted'
  | 'data cap reached'
  | 'idle'
  | 'lease not funded'
  | 'no enforcer'
  | 'closed by operator'
  | 'position closed on chain'
  | 'position closing'
  | 'replaced'
  | 'retrying close'
  | 'ticket expired';

/** `Consumption` of the node API. What is taken for one is in `consumptionSchema`. */
export interface Consumption {
  readonly owedBaseUnits: bigint;
  readonly settledBaseUnits: bigint;
  readonly usage: Usage;
}

/** `Credential` of the node API. What is taken for one is in `credentialSchema`. */
export interface Credential {
  readonly type: 'channel' | 'ticket' | 'ticket_request';
  readonly channel?: Address;
  readonly ticket?: string;
  readonly ticketRequest?: string;
}

/** What `getLease` can be asked for. */
export interface GetLeaseParams {
  /** In the form ^[0-9a-f]{64}(,[0-9a-f]{64})*$. */
  readonly tickets?: string | undefined;
}

/** `Health` of the node API. What is taken for one is in `healthSchema`. */
export interface Health {
  readonly status: 'ok';
  readonly version: string;
}

/** `Hysteria2Metadata` of the node API. What is taken for one is in `hysteria2MetadataSchema`. */
export interface Hysteria2Metadata {
  readonly obfsPassword: string;
  readonly port: number;
  readonly tlsPin: string;
}

/** `Hysteria2PeerRequest` of the node API. What is taken for one is in `hysteria2PeerRequestSchema`. */
export interface Hysteria2PeerRequest {
  readonly uuid: string;
}

/** `Hysteria2PeerResponse` of the node API. What is taken for one is in `hysteria2PeerResponseSchema`. */
export interface Hysteria2PeerResponse {
  readonly auth: string;
  readonly obfsPassword: string;
  readonly port: number;
  readonly tlsPin: string;
}

/** `InboundExtensions` of the node API. What is taken for one is in `inboundExtensionsSchema`. */
export interface InboundExtensions {
  readonly reality?: RealityInfo;
}

/** `InboundInfo` of the node API. What is taken for one is in `inboundInfoSchema`. */
export interface InboundInfo {
  readonly extensions?: InboundExtensions;
  readonly flow?: '' | 'xtls-rprx-vision';
  readonly port: number;
  readonly protocol: 'trojan' | 'vless' | 'vmess';
  readonly security: 'none' | 'reality' | 'tls';
  readonly tlsPin?: string;
  readonly transport: 'grpc' | 'tcp' | 'ws';
}

/** `LeaseState` of the node API. What is taken for one is in `leaseStateSchema`. */
export interface LeaseState {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
  readonly tickets?: readonly TicketUse[];
}

/** `Ledger` of the node API. What is taken for one is in `ledgerSchema`. */
export interface Ledger {
  readonly basis: 'per_gb' | 'per_hour';
  readonly cumulativeBaseUnits: bigint;
  readonly escrowBaseUnits: bigint;
  readonly openedAt: bigint;
  readonly price: bigint;
  readonly redeemedBaseUnits: bigint;
  readonly signature?: ReadonlyUint8Array;
  readonly status: 'open' | 'closing' | 'closed';
}

/** `Location` of the node API. What is taken for one is in `locationSchema`. */
export interface Location {
  readonly city?: string;
  readonly country: string;
  readonly latitude?: number;
  readonly longitude?: number;
}

/** `Metadata` of the node API. What is taken for one is in `metadataSchema`. */
export interface Metadata {
  readonly version: number;
  readonly programId: Address;
  readonly node: Address;
  readonly owner: Address;
  readonly operator: Address;
  readonly issuedAt: bigint;
  readonly expiresAt: bigint;
  readonly api: APIInfo;
  readonly service: ServiceMetadata;
  readonly location: Location;
  readonly bandwidth: Bandwidth;
  readonly peers: Peers;
  readonly handshakeDns: boolean;
  readonly settlement: Settlement;
  readonly sdkVersion: string;
}

/** `OpenSessionRequest` of the node API. What is taken for one is in `openSessionRequestSchema`. */
export interface OpenSessionRequest {
  readonly credential: Credential;
  readonly terms?: Terms;
  readonly voucher?: Voucher;
  readonly peer: PeerRequest;
}

/** `OpenSessionResponse` of the node API. What is taken for one is in `openSessionResponseSchema`. */
export interface OpenSessionResponse {
  readonly sessionId: string;
  readonly peer: PeerResponse;
  readonly consumption: Consumption;
  readonly ledger?: Ledger;
  readonly expiresAt?: bigint;
  readonly ticket?: string;
}

/** `OpenVPNMetadata` of the node API. What is taken for one is in `openVPNMetadataSchema`. */
export interface OpenVPNMetadata {
  readonly ca: string;
  readonly port: number;
  readonly protocol: 'udp' | 'tcp';
  readonly tlsCrypt: string;
}

/** `OpenVPNPeerRequest` of the node API. What is taken for one is in `openVPNPeerRequestSchema`. */
export interface OpenVPNPeerRequest {
  readonly uuid: string;
}

/** `OpenVPNPeerResponse` of the node API. What is taken for one is in `openVPNPeerResponseSchema`. */
export interface OpenVPNPeerResponse {
  readonly ca: string;
  readonly password: string;
  readonly port: number;
  readonly protocol: 'udp' | 'tcp';
  readonly tlsCrypt: string;
  readonly username: string;
}

/** `PeerRequest` of the node API. What is taken for one is in `peerRequestSchema`. */
export interface PeerRequest {
  readonly type: ServiceType;
  readonly payload: JsonObject;
}

/** `PeerResponse` of the node API. What is taken for one is in `peerResponseSchema`. */
export interface PeerResponse {
  readonly id: string;
  readonly type: ServiceType;
  readonly payload: JsonObject;
}

/** `Peers` of the node API. What is taken for one is in `peersSchema`. */
export interface Peers {
  readonly current: number;
  readonly max: number;
}

/** `Position` of the node API. What is taken for one is in `positionSchema`. */
export interface Position {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
}

/** `Prices` of the node API. What is taken for one is in `pricesSchema`. */
export interface Prices {
  readonly channelPricePerGb: bigint;
  readonly channelPricePerHour: bigint;
  readonly leasePricePerHour: bigint;
}

/** `RealityInfo` of the node API. What is taken for one is in `realityInfoSchema`. */
export interface RealityInfo {
  readonly fingerprint:
    'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'edge' | '360' | 'qq' | 'random' | 'randomized';
  readonly publicKey: string;
  readonly serverName: string;
  readonly shortId: string;
}

/** `ReleasedTickets` of the node API. What is taken for one is in `releasedTicketsSchema`. */
export interface ReleasedTickets {
  readonly tickets: readonly TicketUse[];
}

/** `ReleaseTicketsRequest` of the node API. What is taken for one is in `releaseTicketsRequestSchema`. */
export interface ReleaseTicketsRequest {
  readonly tickets: readonly string[];
}

/** `SendVoucherRequest` of the node API. What is taken for one is in `sendVoucherRequestSchema`. */
export interface SendVoucherRequest {
  readonly voucher: Voucher;
}

/** `SendVoucherResponse` of the node API. What is taken for one is in `sendVoucherResponseSchema`. */
export type SendVoucherResponse = Position;

/** `ServiceMetadata` of the node API. What is taken for one is in `serviceMetadataSchema`. */
export interface ServiceMetadata {
  readonly type: ServiceType;
  readonly payload: JsonObject;
}

/** `ServiceType` of the node API. What is taken for one is in `serviceTypeSchema`. */
export type ServiceType = string;

/** `Session` of the node API. What is taken for one is in `sessionSchema`. */
export interface Session {
  readonly closeReason?: ClosedReason;
  readonly consumption: Consumption;
  readonly ledger?: Ledger;
  readonly status: 'active' | 'closing' | 'closed';
}

/** `Settlement` of the node API. What is taken for one is in `settlementSchema`. */
export interface Settlement {
  readonly heartbeatSeconds: bigint;
  readonly minChannelPrepayBytes: bigint;
  readonly minChannelPrepaySeconds: bigint;
  readonly minLeasePrepaySeconds: bigint;
  readonly prices: Prices;
  readonly voucherRatePerSecond?: bigint;
}

/** `TicketUse` of the node API. What is taken for one is in `ticketUseSchema`. */
export interface TicketUse {
  readonly consumedBytes: bigint;
  readonly ticket: string;
}

/** `V2RayMetadata` of the node API. What is taken for one is in `v2RayMetadataSchema`. */
export interface V2RayMetadata {
  readonly inbounds: readonly InboundInfo[];
}

/** `V2RayPeerRequest` of the node API. What is taken for one is in `v2RayPeerRequestSchema`. */
export interface V2RayPeerRequest {
  readonly uuid: string;
}

/** `V2RayPeerResponse` of the node API. What is taken for one is in `v2RayPeerResponseSchema`. */
export interface V2RayPeerResponse {
  readonly inbounds: readonly InboundInfo[];
  readonly uuid: string;
}

/** `Voucher` of the node API. What is taken for one is in `voucherSchema`. */
export interface Voucher {
  readonly cumulative: bigint;
  readonly signature: ReadonlyUint8Array;
}

/** `VoucherRequestEvent` of the node API. What is taken for one is in `voucherRequestEventSchema`. */
export interface VoucherRequestEvent {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
}

/** `WireGuardMetadata` of the node API. What is taken for one is in `wireGuardMetadataSchema`. */
export interface WireGuardMetadata {
  readonly port: number;
  readonly publicKey: string;
}

/** `WireGuardPeerRequest` of the node API. What is taken for one is in `wireGuardPeerRequestSchema`. */
export interface WireGuardPeerRequest {
  readonly publicKey: string;
}

/** `WireGuardPeerResponse` of the node API. What is taken for one is in `wireGuardPeerResponseSchema`. */
export interface WireGuardPeerResponse {
  readonly addresses: readonly string[];
  readonly mtu: number;
  readonly port: number;
  readonly publicKey: string;
}

/** `XrayMetadata` of the node API. What is taken for one is in `xrayMetadataSchema`. */
export interface XrayMetadata {
  readonly inbounds: readonly InboundInfo[];
}

/** `XrayPeerRequest` of the node API. What is taken for one is in `xrayPeerRequestSchema`. */
export interface XrayPeerRequest {
  readonly uuid: string;
}

/** `XrayPeerResponse` of the node API. What is taken for one is in `xrayPeerResponseSchema`. */
export interface XrayPeerResponse {
  readonly inbounds: readonly InboundInfo[];
  readonly uuid: string;
}

/** The calls of the node API. Each one gives the answer, or throws an `ApiError` with what the server said. */
export class NodeApi {
  readonly #caller: ApiCaller;

  constructor(caller: ApiCaller) {
    this.#caller = caller;
  }

  /** DELETE /v1/sessions/{id} */
  closeSession(id: string, options?: CallOptions): Promise<void> {
    return this.#caller.callEmpty(
      { name: 'closeSession', method: 'DELETE', path: `/v1/sessions/${encodeURIComponent(id)}` },
      options,
    );
  }

  /** GET /v1/channels/{channel} */
  getChannel(channel: Address, options?: CallOptions): Promise<Position> {
    return this.#caller.call(
      {
        name: 'getChannel',
        method: 'GET',
        path: `/v1/channels/${encodeURIComponent(channel)}`,
        response: positionSchema,
      },
      options,
    );
  }

  /** GET /v1/health */
  getHealth(options?: CallOptions): Promise<Health> {
    return this.#caller.call({ name: 'getHealth', method: 'GET', path: '/v1/health', response: healthSchema }, options);
  }

  /** GET /v1/leases/{lease} */
  getLease(lease: Address, options?: CallOptions & GetLeaseParams): Promise<LeaseState> {
    return this.#caller.call(
      {
        name: 'getLease',
        method: 'GET',
        path: `/v1/leases/${encodeURIComponent(lease)}`,
        query: { tickets: options?.tickets },
        response: leaseStateSchema,
      },
      options,
    );
  }

  /** GET /v1/leases/{lease}/events */
  getLeaseEvents(lease: Address, options?: CallOptions): Promise<ReadableStream<Uint8Array>> {
    return this.#caller.stream(
      { name: 'getLeaseEvents', method: 'GET', path: `/v1/leases/${encodeURIComponent(lease)}/events` },
      options,
    );
  }

  /** GET /v1/metadata */
  getMetadata(options?: CallOptions): Promise<SignedMessage> {
    return this.#caller.call(
      { name: 'getMetadata', method: 'GET', path: '/v1/metadata', response: signedMessageSchema },
      options,
    );
  }

  /** GET /v1/sessions/{id} */
  getSession(id: string, options?: CallOptions): Promise<Session> {
    return this.#caller.call(
      { name: 'getSession', method: 'GET', path: `/v1/sessions/${encodeURIComponent(id)}`, response: sessionSchema },
      options,
    );
  }

  /** GET /v1/sessions/{id}/events */
  getSessionEvents(id: string, options?: CallOptions): Promise<ReadableStream<Uint8Array>> {
    return this.#caller.stream(
      { name: 'getSessionEvents', method: 'GET', path: `/v1/sessions/${encodeURIComponent(id)}/events` },
      options,
    );
  }

  /** POST /v1/sessions */
  openSession(body: OpenSessionRequest, options?: CallOptions): Promise<OpenSessionResponse> {
    return this.#caller.call(
      {
        name: 'openSession',
        method: 'POST',
        path: '/v1/sessions',
        body: encodeJson(openSessionRequestSchema, body),
        response: openSessionResponseSchema,
      },
      options,
    );
  }

  /** POST /v1/leases/{lease}/tickets/release */
  releaseTickets(lease: Address, body: ReleaseTicketsRequest, options?: CallOptions): Promise<ReleasedTickets> {
    return this.#caller.call(
      {
        name: 'releaseTickets',
        method: 'POST',
        path: `/v1/leases/${encodeURIComponent(lease)}/tickets/release`,
        body: encodeJson(releaseTicketsRequestSchema, body),
        response: releasedTicketsSchema,
      },
      options,
    );
  }

  /** POST /v1/channels/{channel}/vouchers */
  sendChannelVoucher(channel: Address, body: SendVoucherRequest, options?: CallOptions): Promise<SendVoucherResponse> {
    return this.#caller.call(
      {
        name: 'sendChannelVoucher',
        method: 'POST',
        path: `/v1/channels/${encodeURIComponent(channel)}/vouchers`,
        body: encodeJson(sendVoucherRequestSchema, body),
        response: sendVoucherResponseSchema,
      },
      options,
    );
  }

  /** POST /v1/leases/{lease}/vouchers */
  sendLeaseVoucher(lease: Address, body: SendVoucherRequest, options?: CallOptions): Promise<SendVoucherResponse> {
    return this.#caller.call(
      {
        name: 'sendLeaseVoucher',
        method: 'POST',
        path: `/v1/leases/${encodeURIComponent(lease)}/vouchers`,
        body: encodeJson(sendVoucherRequestSchema, body),
        response: sendVoucherResponseSchema,
      },
      options,
    );
  }
}
