import type { Address, MessagePartialSigner } from '@solana/kit';

import { parsePeerUrl, peerUrlText, type PeerUrl } from '../api/peer-url.js';
import { decodeJson } from '../api/schema.js';
import { ApiCaller, type ClientOptions, type HttpTransport } from '../api/validated-transport.js';
import {
  DOMAIN_NODE_METADATA,
  METADATA_TTL_SECONDS,
  METADATA_VERSION,
  verifyMetadata as verify,
} from '../auth/auth.js';
import type { GrantSource, MetadataClaims, SignedMessage } from '../auth/auth.js';
import { inStep } from '../core/wrap-error.js';
import type { Node } from '../generated/dvpn/accounts/node.js';
import { nodeUri, PERM_SIGN_NODE_METADATA } from '../program/program.js';
import { checkFingerprint, checkNames } from '../validate/validate.js';
import { metadataSchema, NodeApi, type Metadata } from './api.js';

const CLIENT_NAMES: Readonly<Record<keyof ClientOptions, true>> = {
  allowPrivateAddress: true,
  timeoutMs: true,
  transport: true,
};

const DISCOVER_NAMES: Readonly<Record<keyof DiscoverOptions, true>> = {
  ...CLIENT_NAMES,
  grants: true,
  node: true,
  nodeAddress: true,
  now: true,
  programId: true,
  signal: true,
};

/** Many times the largest answer of a node. Anybody can run a node, and reading JSON is slow. */
const MAX_RESPONSE_BYTES = 262_144;

const PINNED_NAMES: Readonly<Record<keyof PinnedClientOptions, true>> = {
  ...CLIENT_NAMES,
  fingerprint: true,
  signer: true,
};

const VERIFY_NAMES: Readonly<Record<keyof VerifyMetadataOptions, true>> = {
  grants: true,
  nodeAddress: true,
  now: true,
  owner: true,
  programId: true,
  signal: true,
};

/** The name of the event that ends a session. */
export const EVENT_CLOSED = 'closed';
/** The name of the event with which a node asks for the next voucher. */
export const EVENT_VOUCHER_REQUEST = 'voucher_request';

/** Why a node closed a session. */
export const REASON_CLIENT = 'closed by client';
/** The API gives only the words, without a description. */
export const REASON_CLOSE_GRACE = 'close grace elapsed';
/** The credit is used up. */
export const REASON_CREDIT_EXHAUSTED = 'credit exhausted';
/** The data cap is reached. */
export const REASON_DATA_CAP_REACHED = 'data cap reached';
/** The API gives only the word, without a description. */
export const REASON_IDLE = 'idle';
/** The lease is not funded for the session. */
export const REASON_LEASE_NOT_FUNDED = 'lease not funded';
/** The API gives only the words, without a description. */
export const REASON_NO_ENFORCER = 'no enforcer';
/** The operator closed it. */
export const REASON_OPERATOR = 'closed by operator';
/** The position is closed on the chain. */
export const REASON_POSITION_CLOSED = 'position closed on chain';
/** The position is closing. */
export const REASON_POSITION_CLOSING = 'position closing';
/** The API gives only the word, without a description. */
export const REASON_REPLACED = 'replaced';
/** The API gives only the words, without a description. */
export const REASON_RETRY = 'retrying close';
/** The ticket has expired. */
export const REASON_TICKET_EXPIRED = 'ticket expired';

/** The node to ask, and what its answer is checked against. */
export interface DiscoverOptions extends ClientOptions {
  /** Says whether the operator may sign for the owner, normally the program client. */
  readonly grants?: GrantSource | undefined;
  /** The node as it is on the chain. */
  readonly node: Pick<Node, 'owner' | 'uri' | 'uriLen'>;
  readonly nodeAddress: Address;
  /** The local clock when it is not given. */
  readonly now?: Date | undefined;
  readonly programId: Address;
  readonly signal?: AbortSignal | undefined;
}

/** Metadata that is proved, and where it came from. */
export interface Discovered {
  readonly metadata: Metadata;
  readonly url: PeerUrl;
}

/** How to reach a node whose certificate is known. */
export interface PinnedClientOptions extends Omit<ClientOptions, 'transport'> {
  /** The SHA-256 of the certificate, from the metadata of the node. */
  readonly fingerprint: string;
  /** The key of the session: it signs every request. */
  readonly signer: MessagePartialSigner;
  /** It must check the certificate. `fetch` cannot. */
  readonly transport: HttpTransport;
}

/** What the metadata of a node is checked against. */
export interface VerifyMetadataOptions {
  readonly grants?: GrantSource | undefined;
  readonly nodeAddress: Address;
  readonly now: Date;
  readonly owner: Address;
  readonly programId: Address;
  readonly signal?: AbortSignal | undefined;
}

/** Asks a node for its metadata, at the address that it has on the chain, and proves who wrote it. */
export async function discover(options: DiscoverOptions): Promise<Discovered> {
  checkNames(options, DISCOVER_NAMES);
  const { allowPrivateAddress, grants, node, nodeAddress, now, programId, signal, timeoutMs, transport } = options;
  const url = await inStep('parsing node uri', () => parsePeerUrl(nodeUri(node)));
  const uri = peerUrlText(url);
  const signed = await inStep(`fetching node metadata from ${uri}`, () =>
    newInsecureClient(uri, { allowPrivateAddress, timeoutMs, transport }).getMetadata({ signal }),
  );
  const expected = {
    grants,
    nodeAddress,
    now: now ?? new Date(),
    owner: node.owner,
    programId,
    signal,
  };
  const metadata = await inStep('verifying node metadata', () => verifyMetadata(signed, expected));

  for (const [i, text] of metadata.api.urls.entries()) {
    await inStep(`parsing api url ${i.toString()}`, () => parsePeerUrl(text));
  }
  return { metadata, url };
}

/** A client that does not check who the server is. It is only for answers that are signed themselves. */
export function newInsecureClient(baseUrl: string, options: ClientOptions = {}): NodeApi {
  checkNames(options, CLIENT_NAMES);
  const { allowPrivateAddress, timeoutMs, transport } = options;
  return new NodeApi(
    new ApiCaller({ allowPrivateAddress, baseUrl, maxResponseBytes: MAX_RESPONSE_BYTES, timeoutMs, transport }),
  );
}

/**
 * A client that checks the certificate of the node and signs every request.
 *
 * Right after a channel was opened, `openSession` may fail with the code `channel_not_open`, because the node has not seen
 * the channel yet. Wait two seconds and ask again with the same channel, a few times. Never open a second one for it.
 */
export function newPinnedClient(baseUrl: string, options: PinnedClientOptions): NodeApi {
  checkNames(options, PINNED_NAMES);
  const { allowPrivateAddress, fingerprint, signer, timeoutMs, transport } = options;
  checkFingerprint(fingerprint);
  return new NodeApi(
    new ApiCaller({
      allowPrivateAddress,
      baseUrl,
      fingerprint,
      maxResponseBytes: MAX_RESPONSE_BYTES,
      signer,
      timeoutMs,
      transport,
    }),
  );
}

/** Checks the signature, the content and the age of the metadata of a node, and gives the metadata. */
export async function verifyMetadata(signed: SignedMessage, options: VerifyMetadataOptions): Promise<Metadata> {
  checkNames(options, VERIFY_NAMES);
  const { grants, nodeAddress, now, owner, programId, signal } = options;
  return verify(signed, {
    check: {
      domain: DOMAIN_NODE_METADATA,
      expected: { operator: signed.signer, owner, programId, subject: nodeAddress, version: METADATA_VERSION },
      now,
      permission: PERM_SIGN_NODE_METADATA,
      ttlSeconds: METADATA_TTL_SECONDS,
    },
    claims,
    // Read from the bytes, because only there a name that is given twice can be seen.
    decode: () => decodeJson(metadataSchema, new Uint8Array(signed.payload)),
    grants,
    signal,
  });
}

function claims(metadata: Metadata): MetadataClaims {
  const { expiresAt, issuedAt, node, operator, owner, programId, version } = metadata;
  return { expiresUnix: expiresAt, issuedUnix: issuedAt, operator, owner, programId, subject: node, version };
}
