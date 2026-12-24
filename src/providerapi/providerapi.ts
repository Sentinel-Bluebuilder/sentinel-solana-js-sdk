import type { Address } from '@solana/kit';

import { parsePeerUrl, peerUrlText, type PeerUrl } from '../api/peer-url.js';
import { decodeJson } from '../api/schema.js';
import { ApiCaller, type ClientOptions, type HttpTransport } from '../api/validated-transport.js';
import {
  DOMAIN_PROVIDER_METADATA,
  METADATA_TTL_SECONDS,
  METADATA_VERSION,
  verifyMetadata as verify,
} from '../auth/auth.js';
import type { GrantSource, MetadataClaims, SignedMessage } from '../auth/auth.js';
import { inStep } from '../core/wrap-error.js';
import type { Provider } from '../generated/dvpn/accounts/provider.js';
import { PERM_SIGN_PROVIDER_METADATA, providerUri } from '../program/program.js';
import { checkFingerprint, checkNames } from '../validate/validate.js';
import { metadataSchema, ProviderApi, type Metadata } from './api.js';

const CLIENT_NAMES: Readonly<Record<keyof ClientOptions, true>> = {
  allowPrivateAddress: true,
  timeoutMs: true,
  transport: true,
};

const DISCOVER_NAMES: Readonly<Record<keyof DiscoverOptions, true>> = {
  ...CLIENT_NAMES,
  grants: true,
  now: true,
  programId: true,
  provider: true,
  providerAddress: true,
  signal: true,
};

const PINNED_NAMES: Readonly<Record<keyof PinnedClientOptions, true>> = { ...CLIENT_NAMES, fingerprint: true };

const VERIFY_NAMES: Readonly<Record<keyof VerifyMetadataOptions, true>> = {
  grants: true,
  now: true,
  owner: true,
  programId: true,
  providerAddress: true,
  signal: true,
};

/** The provider to ask, and what its answer is checked against. */
export interface DiscoverOptions extends ClientOptions {
  /** Says whether the operator may sign for the owner, normally the program client. */
  readonly grants?: GrantSource | undefined;
  /** The local clock when it is not given. */
  readonly now?: Date | undefined;
  readonly programId: Address;
  /** The provider as it is on the chain. */
  readonly provider: Pick<Provider, 'owner' | 'uri' | 'uriLen'>;
  readonly providerAddress: Address;
  readonly signal?: AbortSignal | undefined;
}

/** Metadata that is proved, and where it came from. */
export interface Discovered {
  readonly metadata: Metadata;
  readonly url: PeerUrl;
}

/** How to reach a provider whose certificate is known. */
export interface PinnedClientOptions extends Omit<ClientOptions, 'transport'> {
  /** The SHA-256 of the certificate, from the metadata of the provider. */
  readonly fingerprint: string;
  /** It must check the certificate. `fetch` cannot. */
  readonly transport: HttpTransport;
}

/** What the metadata of a provider is checked against. */
export interface VerifyMetadataOptions {
  readonly grants?: GrantSource | undefined;
  readonly now: Date;
  readonly owner: Address;
  readonly programId: Address;
  readonly providerAddress: Address;
  readonly signal?: AbortSignal | undefined;
}

/** Asks a provider for its metadata, at the address that it has on the chain, and proves who wrote it. */
export async function discover(options: DiscoverOptions): Promise<Discovered> {
  checkNames(options, DISCOVER_NAMES);
  const { allowPrivateAddress, grants, now, programId, provider, providerAddress, signal, timeoutMs, transport } =
    options;
  const url = await inStep('parsing provider uri', () => parsePeerUrl(providerUri(provider)));
  const uri = peerUrlText(url);
  const signed = await inStep(`fetching provider metadata from ${uri}`, () =>
    newInsecureClient(uri, { allowPrivateAddress, timeoutMs, transport }).getMetadata({ signal }),
  );
  const expected = {
    grants,
    now: now ?? new Date(),
    owner: provider.owner,
    programId,
    providerAddress,
    signal,
  };
  const metadata = await inStep('verifying provider metadata', () => verifyMetadata(signed, expected));

  for (const [i, text] of metadata.api.urls.entries()) {
    await inStep(`parsing api url ${i.toString()}`, () => parsePeerUrl(text));
  }
  return { metadata, url };
}

/** A client that does not check who the server is. It is only for answers that are signed themselves. */
export function newInsecureClient(baseUrl: string, options: ClientOptions = {}): ProviderApi {
  checkNames(options, CLIENT_NAMES);
  const { allowPrivateAddress, timeoutMs, transport } = options;
  return new ProviderApi(new ApiCaller({ allowPrivateAddress, baseUrl, timeoutMs, transport }));
}

/** A client that checks the certificate of the provider. */
export function newPinnedClient(baseUrl: string, options: PinnedClientOptions): ProviderApi {
  checkNames(options, PINNED_NAMES);
  const { allowPrivateAddress, fingerprint, timeoutMs, transport } = options;
  checkFingerprint(fingerprint);
  return new ProviderApi(new ApiCaller({ allowPrivateAddress, baseUrl, fingerprint, timeoutMs, transport }));
}

/** Checks the signature, the content and the age of the metadata of a provider, and gives the metadata. */
export async function verifyMetadata(signed: SignedMessage, options: VerifyMetadataOptions): Promise<Metadata> {
  checkNames(options, VERIFY_NAMES);
  const { grants, now, owner, programId, providerAddress, signal } = options;
  return verify(signed, {
    check: {
      domain: DOMAIN_PROVIDER_METADATA,
      expected: { operator: signed.signer, owner, programId, subject: providerAddress, version: METADATA_VERSION },
      now,
      permission: PERM_SIGN_PROVIDER_METADATA,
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
  const { expiresAt, issuedAt, operator, owner, programId, provider, version } = metadata;
  return { expiresUnix: expiresAt, issuedUnix: issuedAt, operator, owner, programId, subject: provider, version };
}
