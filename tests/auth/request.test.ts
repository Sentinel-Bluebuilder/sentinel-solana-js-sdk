import { generateKeyPairSigner, getI64Encoder, getU16Encoder, getUtf8Encoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { DOMAIN_API_REQUEST, sha256, sign, verify } from '../../src/auth/auth.js';
import {
  applyRequestSignature,
  HEADER_NONCE,
  HEADER_SIGNATURE,
  HEADER_SIGNER,
  HEADER_TIMESTAMP,
  newNonce,
  requestMessage,
  signRequest,
} from '../../src/auth/request.js';
import { fromHex, readVectors, signerOf, toHex } from '../vectors.js';
import { at } from './helpers.js';

const NOW = 1_700_000_000n;
const utf8 = getUtf8Encoder();

describe('T1/go/auth/request/TestRequestMessage', () => {
  it('has the layout of Go', async () => {
    const body = utf8.encode('{"a":1}');
    const nonce = Uint8Array.from({ length: 16 }, (_, i) => (i < 3 ? i + 1 : 0));
    const got = await requestMessage({ body, method: 'POST', path: '/v1/sessions' }, NOW, nonce);
    const want = [
      4,
      ...utf8.encode('POST'),
      ...getU16Encoder().encode(12),
      ...utf8.encode('/v1/sessions'),
      ...getI64Encoder().encode(NOW),
      ...nonce,
      ...(await sha256(body)),
    ];
    expect([...got]).toEqual(want);
  });

  it('treats a missing body as an empty one', async () => {
    const request = { method: 'GET', path: '/' };
    const nonce = newNonce();
    expect(await requestMessage(request, NOW, nonce)).toEqual(
      await requestMessage({ ...request, body: new Uint8Array() }, NOW, nonce),
    );
  });
});

describe('T1/go/auth/request/TestVerifyRequest', () => {
  const request = { body: utf8.encode('{}'), method: 'GET', path: '/v1/sessions/abc' };

  it('signs exactly this request', async () => {
    const signer = await generateKeyPairSigner();
    const signed = await signRequest(signer, request, new Date(1_700_000_000_999));
    expect(signed.signer).toBe(signer.address);
    expect(signed.signedUnix).toBe(NOW);

    const check = async (other: Partial<typeof request>): Promise<void> => {
      const message = await requestMessage({ ...request, ...other }, signed.signedUnix, signed.nonce);
      await verify(signer.address, DOMAIN_API_REQUEST, { message, signature: signed.signature });
    };
    await expect(check({})).resolves.toBeUndefined();
    await expect(check({ method: 'POST' })).rejects.toThrow('invalid signature');
    await expect(check({ path: '/v1/sessions/abd' })).rejects.toThrow('invalid signature');
    await expect(check({ body: utf8.encode('{} ') })).rejects.toThrow('invalid signature');
  });

  it('uses a nonce only once', async () => {
    const signer = await generateKeyPairSigner();
    const signed = await Promise.all(Array.from({ length: 50 }, () => signRequest(signer, request, at(NOW))));
    expect(signed.every(({ nonce }) => nonce.length === 16)).toBe(true);
    expect(new Set(signed.map(({ nonce }) => toHex(nonce))).size).toBe(50);
  });
});

describe('T1/go/auth/request/TestRequestSignatureFromHeaders_OldHeaderName_Rejected', () => {
  it('sends the four headers under their present names', async () => {
    const signer = await generateKeyPairSigner();
    const headers = new Headers();
    applyRequestSignature(await signRequest(signer, { method: 'GET', path: '/' }, at(NOW)), headers);
    expect([...headers.keys()]).toEqual(
      [HEADER_NONCE, HEADER_SIGNATURE, HEADER_SIGNER, HEADER_TIMESTAMP].map((name) => name.toLowerCase()),
    );
    expect(headers.get('X-Sentinel-Signer')).toBe(signer.address);
  });
});

interface RequestVector {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly message: string;
  readonly method: string;
  readonly nonce: string;
  readonly path: string;
  readonly seed: string;
  readonly signature: string;
  readonly signedUnix: string;
}

describe('T2/bytes-api-request', () => {
  const vectors = readVectors<RequestVector>('api-requests');

  it('has at least 20 vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
  });

  it.each(vectors.map((vector, i) => [i, vector] as const))('vector %i', async (_, vector) => {
    const signer = await signerOf(vector.seed);
    const nonce = fromHex(vector.nonce);
    const signedUnix = BigInt(vector.signedUnix);
    const { method, path } = vector;
    const message = await requestMessage({ body: fromHex(vector.body), method, path }, signedUnix, nonce);
    // Compared as one value: a difference in 65,000 characters is no help to a reader.
    expect(toHex(message) === vector.message).toBe(true);

    const signature = await sign(signer, DOMAIN_API_REQUEST, message);
    expect(toHex(signature)).toBe(vector.signature);
    const headers = new Headers();
    applyRequestSignature({ nonce, signature, signedUnix, signer: signer.address }, headers);
    expect(Object.fromEntries(headers)).toEqual(vector.headers);
  });
});
