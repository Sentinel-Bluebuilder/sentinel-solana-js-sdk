import { getAddressDecoder, type Address } from '@solana/kit';

import type { GrantQuery, GrantSource, MetadataClaims } from '../../src/auth/auth.js';

export interface MetadataFixture {
  readonly expires_at: bigint;
  readonly issued_at: bigint;
  readonly operator: Address;
  readonly owner: Address;
  readonly program_id: Address;
  readonly subject: Address;
  readonly version: number;
}

/** The address whose first byte is this and all others 0, like `solana.PublicKey{first}`. */
export function addressOf(first: number): Address {
  return getAddressDecoder().decode(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? first : 0)));
}

export function at(unix: bigint | number): Date {
  return new Date(Number(unix) * 1000);
}

export function claimsOf(fixture: MetadataFixture): MetadataClaims {
  return {
    expiresUnix: fixture.expires_at,
    issuedUnix: fixture.issued_at,
    operator: fixture.operator,
    owner: fixture.owner,
    programId: fixture.program_id,
    subject: fixture.subject,
    version: fixture.version,
  };
}

export function decodeFixture(value: unknown): MetadataFixture {
  const fixture = value as Omit<MetadataFixture, 'version'> & { readonly version: bigint };
  return { ...fixture, version: Number(fixture.version) };
}

/** Knows one grant, and says yes only to exactly that question. */
export function grantsOf(signer: Address, permission: bigint, subjects: readonly Address[]): GrantSource {
  return {
    hasGrant: (query: GrantQuery) =>
      Promise.resolve(
        query.signer === signer && query.permission === permission && query.subjects.join() === subjects.join(),
      ),
  };
}
