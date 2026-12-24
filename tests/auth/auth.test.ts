import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  generateKeyPairSigner,
  getAddressDecoder,
  getAddressEncoder,
  getUtf8Encoder,
  type KeyPairSigner,
} from '@solana/kit';
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import * as auth from '../../src/auth/auth.js';
import { signBytes, SignatureMissingError, verifyBytes } from '../../src/auth/ed25519.js';
import { MAX_REQUEST_SKEW_SECONDS } from '../../src/auth/request.js';
import * as program from '../../src/program/program.js';
import { signMessage } from '../../src/testing/auth.js';
import { causedBy } from '../support/cause.js';
import { fromHex, readVectors, signerOf, toHex } from '../vectors.js';
import { addressOf, at, claimsOf, decodeFixture, grantsOf, type MetadataFixture } from './helpers.js';

const NOW = 1_700_000_000n;
const bytes = (text: string): Uint8Array => new Uint8Array(getUtf8Encoder().encode(text));

let operator: KeyPairSigner;

beforeAll(async () => {
  operator = await generateKeyPairSigner();
});

describe('T1/go/auth/auth/TestAuthorize', () => {
  const [owner, stranger, subject] = [addressOf(1), addressOf(2), addressOf(9)];
  const delegate = addressOf(5);
  const grants = grantsOf(delegate, 6n, [subject]);
  const ask = { owner, permission: 6n, subjects: [subject] };

  it('lets the owner and a signer with a grant pass, and nobody else', async () => {
    await expect(auth.authorize(grants, { ...ask, signer: owner, subjects: [] })).resolves.toBeUndefined();
    await expect(auth.authorize(grants, { ...ask, signer: delegate })).resolves.toBeUndefined();
    await expect(auth.authorize(grants, { ...ask, signer: stranger })).rejects.toThrow(auth.UnauthorizedError);
    await expect(auth.authorize(undefined, { ...ask, signer: delegate })).rejects.toThrow(auth.UnauthorizedError);
  });

  it('names signer, owner and permission in the refusal', async () => {
    await expect(auth.authorize(grants, { ...ask, permission: 0x100n, signer: stranger })).rejects.toThrow(
      `signer is not the owner and holds no grant: ${stranger} for ${owner} with permission 0x100`,
    );
  });

  it('does not call a grant that cannot be read a refusal', async () => {
    const cause = new Error('HTTP 429');
    const broken = { hasGrant: () => Promise.reject(cause) };
    const failure = auth.authorize(broken, { ...ask, signer: delegate });
    await expect(failure).rejects.toThrow(auth.GrantUnreadError);
    await expect(failure).rejects.toMatchObject({
      cause,
      message: 'checking grant: grant could not be read: HTTP 429',
    });
  });
});

describe('T1/go/auth/auth/TestNewDomain', () => {
  it.each([
    ['sentinel-dvpn/api-request/v1', auth.DOMAIN_API_REQUEST],
    ['sentinel-dvpn/node-metadata/v1', auth.DOMAIN_NODE_METADATA],
    ['sentinel-dvpn/provider-metadata/v1', auth.DOMAIN_PROVIDER_METADATA],
    ['sentinel-dvpn/ticket/v1', auth.DOMAIN_TICKET],
    ['sentinel-dvpn/ticket-request/v1', auth.DOMAIN_TICKET_REQUEST],
  ])('%s', async (text, domain) => {
    expect(toHex(await auth.newDomain(text))).toBe(toHex(domain));
    const vector = readVectors<{ bytes: string; text: string }>('domains').find((item) => item.text === text);
    expect(toHex(domain)).toBe(vector?.bytes);
  });

  it('differs by text and takes a long one', async () => {
    expect(await auth.newDomain('a')).not.toEqual(await auth.newDomain('b'));
    expect(await auth.newDomain('this string is definitely longer than thirty-two bytes')).toHaveLength(32);
  });
});

describe('T1/go/auth/auth/TestSignMessage', () => {
  const input = { name: 'n', value: 2n ** 64n - 1n };
  const decode = (value: unknown): typeof input => value as typeof input;

  it('gives back what was signed, and notices a changed payload', async () => {
    const signed = await signMessage(operator, auth.DOMAIN_NODE_METADATA, input);
    expect(signed.signer).toBe(operator.address);
    await expect(auth.verifySignedMessage(signed, auth.DOMAIN_NODE_METADATA)).resolves.toBeUndefined();
    expect(auth.decodeSignedMessage(signed, decode)).toEqual(input);

    const changed = { ...signed, payload: bytes('{"name":"n","value":8}') };
    await expect(auth.verifySignedMessage(changed, auth.DOMAIN_NODE_METADATA)).rejects.toThrow(
      auth.InvalidSignatureError,
    );
  });

  it.each([
    ['text that is not JSON', '{"name":'],
    ['a byte order mark', '\uFEFF{}'],
  ])('refuses %s with a typed error', (_, payload) => {
    const signed = { payload: bytes(payload), signature: new Uint8Array(64), signer: addressOf(1) };
    expect(() => auth.decodeSignedMessage(signed, decode)).toThrow(auth.PayloadDecodeError);
  });
});

describe('T1/go/auth/auth/TestVerify', () => {
  it('accepts only the same purpose and message', async () => {
    const message = bytes('hello');
    const signature = await auth.sign(operator, auth.DOMAIN_NODE_METADATA, message);
    const check = (domain: auth.Domain, text: string): Promise<void> =>
      auth.verify(operator.address, domain, { message: bytes(text), signature });
    await expect(check(auth.DOMAIN_NODE_METADATA, 'hello')).resolves.toBeUndefined();
    await expect(check(auth.DOMAIN_PROVIDER_METADATA, 'hello')).rejects.toThrow(auth.InvalidSignatureError);
    await expect(check(auth.DOMAIN_NODE_METADATA, 'hellp')).rejects.toThrow(auth.InvalidSignatureError);
  });

  it('names a signer that gave no signature', async () => {
    const mute = { address: addressOf(1), signMessages: () => Promise.resolve([{}]) };
    await expect(signBytes(mute, bytes('hello'))).rejects.toThrow(SignatureMissingError);
  });
});

describe('T1/go/auth/auth/TestVerifyMetadata', () => {
  const [owner, subject, programId] = [addressOf(1), addressOf(2), addressOf(7)];
  const fixture = (): MetadataFixture => ({
    expires_at: NOW + auth.METADATA_TTL_SECONDS,
    issued_at: NOW,
    operator: operator.address,
    owner,
    program_id: programId,
    subject,
    version: auth.METADATA_VERSION,
  });
  const check = (): auth.MetadataCheck => ({
    domain: auth.DOMAIN_NODE_METADATA,
    expected: { operator: operator.address, owner, programId, subject, version: auth.METADATA_VERSION },
    now: at(NOW + 60n),
    permission: program.PERM_SIGN_NODE_METADATA,
    ttlSeconds: auth.METADATA_TTL_SECONDS,
  });
  const run = async (
    change: Partial<auth.MetadataCheck>,
    grants = grantsOf(operator.address, program.PERM_SIGN_NODE_METADATA, [subject]),
  ): Promise<MetadataFixture> => {
    const signed = await signMessage(operator, auth.DOMAIN_NODE_METADATA, fixture());
    return auth.verifyMetadata(signed, {
      check: { ...check(), ...change },
      claims: claimsOf,
      decode: decodeFixture,
      grants,
    });
  };

  it('gives good metadata back', async () => {
    expect(await run({})).toEqual(fixture());
  });

  it('refuses it from the second it expires', async () => {
    await expect(run({ now: at(NOW + 7200n) })).rejects.toThrow(auth.MetadataExpiredError);
    await expect(run({ now: at(NOW + 3600n) })).rejects.toThrow(auth.MetadataExpiredError);
    await expect(run({ now: at(NOW + 3599n) })).resolves.toBeDefined();
  });

  it.each([
    ['subject', addressOf(1)],
    ['owner', addressOf(3)],
    ['programId', addressOf(3)],
    ['operator', addressOf(3)],
    ['version', 2],
  ])('refuses another %s', async (field, value) => {
    const expected = { ...check().expected, [field]: value };
    await expect(run({ expected })).rejects.toThrow(auth.MetadataMismatchError);
  });

  it('refuses another domain', async () => {
    const error: unknown = await run({ domain: auth.DOMAIN_PROVIDER_METADATA }).catch((reason: unknown) => reason);
    expect(error).toSatisfy(causedBy(auth.InvalidSignatureError));
    expect(String(error)).toContain('verifying metadata signature: invalid signature');
  });

  it('refuses a signer without a grant', async () => {
    const error: unknown = await run({}, grantsOf(addressOf(8), 0n, [])).catch((reason: unknown) => reason);
    expect(error).toSatisfy(causedBy(auth.UnauthorizedError));
    expect(String(error)).toContain('authorizing metadata signer: signer is not the owner');
  });

  it('says that the metadata cannot be read', async () => {
    const payload = bytes('{');
    const signature = await auth.sign(operator, auth.DOMAIN_NODE_METADATA, await auth.sha256(payload));
    const signed = { payload, signature, signer: operator.address };
    const options = { check: check(), claims: claimsOf, decode: decodeFixture };
    const error: unknown = await auth.verifyMetadata(signed, options).catch((reason: unknown) => reason);
    expect(error).toSatisfy(causedBy(auth.PayloadDecodeError));
    expect(String(error)).toContain('decoding metadata: decoding payload: ');
  });
});

describe('T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow', () => {
  const run = async (issued: bigint, expires: bigint): Promise<MetadataFixture> => {
    const owner = operator.address;
    const common = { operator: owner, owner, subject: owner, version: auth.METADATA_VERSION };
    const signed = await signMessage(operator, auth.DOMAIN_PROVIDER_METADATA, {
      ...common,
      expires_at: expires,
      issued_at: issued,
      program_id: owner,
    });
    return auth.verifyMetadata(signed, {
      check: {
        domain: auth.DOMAIN_PROVIDER_METADATA,
        expected: { ...common, programId: owner },
        now: at(NOW),
        permission: program.PERM_SIGN_PROVIDER_METADATA,
        ttlSeconds: auth.METADATA_TTL_SECONDS,
      },
      claims: claimsOf,
      decode: decodeFixture,
    });
  };

  it('refuses metadata from the future, beyond the allowed skew', async () => {
    const end = NOW + auth.METADATA_TTL_SECONDS;
    await expect(run(NOW + 2n * MAX_REQUEST_SKEW_SECONDS, end)).rejects.toThrow(auth.MetadataNotYetValidError);
    await expect(run(NOW + MAX_REQUEST_SKEW_SECONDS + 1n, end)).rejects.toThrow(auth.MetadataNotYetValidError);
    await expect(run(NOW + MAX_REQUEST_SKEW_SECONDS, end)).resolves.toBeDefined();
  });

  it('refuses a window longer than the ttl', async () => {
    const ttl = auth.METADATA_TTL_SECONDS;
    await expect(run(NOW, NOW + 2n * ttl)).rejects.toThrow(auth.MetadataWindowTooLongError);
    await expect(run(NOW, NOW + ttl + 1n)).rejects.toThrow(auth.MetadataWindowTooLongError);
    await expect(run(NOW, NOW + ttl)).resolves.toBeDefined();
  });
});

describe('the permissions', () => {
  it('are those of the program', () => {
    const { constants } = JSON.parse(readFileSync('idl/dvpn.json', 'utf8')) as {
      constants: readonly { name: string; value: string }[];
    };
    const value = (name: string): bigint =>
      BigInt(constants.find((constant) => constant.name === name)?.value.replaceAll('_', '') ?? '-1');
    expect(program.PERM_ISSUE_TICKETS).toBe(value('PERM_OPEN_LEASE'));
    expect(program.PERM_SIGN_NODE_METADATA).toBe(value('PERM_UPDATE_NODE'));
    expect(program.PERM_SIGN_PROVIDER_METADATA).toBe(value('PERM_UPDATE_PROVIDER'));
  });
});

interface MetadataVector {
  readonly payload: string;
  readonly seed: string;
  readonly signature: string;
  readonly signer: string;
}

describe.each([
  ['node', auth.DOMAIN_NODE_METADATA],
  ['provider', auth.DOMAIN_PROVIDER_METADATA],
])('T2/bytes-%s-metadata', (name, domain) => {
  const vectors = readVectors<MetadataVector>(`${name}-metadata`);

  it('has at least 20 vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
  });

  it.each(vectors.map((vector, i) => [i, vector] as const))('vector %i', async (_, vector) => {
    const signer = await signerOf(vector.seed);
    const payload = bytes(vector.payload);
    expect(signer.address).toBe(vector.signer);
    expect(toHex(await auth.sign(signer, domain, await auth.sha256(payload)))).toBe(vector.signature);
    const signed = { payload, signature: fromHex(vector.signature), signer: signer.address };
    await expect(auth.verifySignedMessage(signed, domain)).resolves.toBeUndefined();
  });
});

describe('T2/ed25519-strictness', () => {
  interface Check {
    readonly message: string;
    readonly name: string;
    readonly signature: string;
    readonly signer: string;
    readonly valid: boolean;
  }

  it.each(readVectors<Check>('signature-checks').map((check) => [check.name, check] as const))(
    '%s',
    async (name, { message, signature, signer, valid }) => {
      const found = await verifyBytes(signer as KeyPairSigner['address'], fromHex(message), fromHex(signature));
      // Go takes this signer, for whom everybody can sign.
      expect(found).toBe(valid && !name.startsWith('signer is the neutral point'));
    },
  );

  describe('points of small order, for which the equation of a signature holds', () => {
    const ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
    const NEUTRAL = Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 1 : 0));
    const message = bytes('message');
    const seed = '07'.repeat(32);

    const sha512 = (...parts: Uint8Array[]): Uint8Array =>
      parts.reduce((hash, part) => hash.update(part), createHash('sha512')).digest();
    const numberOf = (little: Uint8Array): bigint => BigInt(`0x${toHex(Uint8Array.from(little).reverse())}`);
    const bytesOf = (value: bigint): Uint8Array => fromHex((value % ORDER).toString(16).padStart(64, '0')).reverse();
    /** The number behind the public key of the seed. */
    const secretOf = (): bigint => {
      const secret = sha512(fromHex(seed)).slice(0, 32);
      secret[0] = (secret[0] ?? 0) & 0xf8;
      secret[31] = ((secret[31] ?? 0) & 0x7f) | 0x40;
      return numberOf(secret);
    };

    it('refuses the signer, although the signature has a usual point', async () => {
      const usual = getAddressEncoder().encode((await signerOf(seed)).address);
      const signature = Uint8Array.from([...usual, ...bytesOf(secretOf())]);
      expect(await verifyBytes(getAddressDecoder().decode(NEUTRAL), message, signature)).toBe(false);
    });

    it('refuses the signature, although the signer is a usual one', async () => {
      const { address } = await signerOf(seed);
      const factor = numberOf(sha512(NEUTRAL, new Uint8Array(getAddressEncoder().encode(address)), message));
      const signature = Uint8Array.from([...NEUTRAL, ...bytesOf(factor * secretOf())]);
      expect(await verifyBytes(address, message, signature)).toBe(false);
    });

    // Some versions of Node refuse these points too, which would hide a check that is gone.
    it('refuses both, whatever the runtime says', async () => {
      const { address } = await signerOf(seed);
      const usual = Uint8Array.from([...getAddressEncoder().encode(address), ...new Uint8Array(32)]);
      const verify = vi.spyOn(crypto.subtle, 'verify').mockResolvedValue(true);
      onTestFinished(() => {
        verify.mockRestore();
      });
      expect(await verifyBytes(address, message, usual)).toBe(true);
      expect(await verifyBytes(getAddressDecoder().decode(NEUTRAL), message, usual)).toBe(false);
      expect(await verifyBytes(address, message, Uint8Array.from([...NEUTRAL, ...new Uint8Array(32)]))).toBe(false);
    });
  });
});
