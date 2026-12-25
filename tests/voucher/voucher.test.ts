import { address, generateKeyPairSigner, getAddressDecoder } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { newDomain } from '../../src/auth/auth.js';
import * as voucher from '../../src/voucher/voucher.js';
import { fromHex, readVectors, signerOf, toHex } from '../vectors.js';

const CHANNEL_DOMAIN = '0a34aa1e233037f6558a364baf39c430236bdfc99943bdeec1bae0ee7222b354';
const LEASE_DOMAIN = '98a66b3e1f237c2e538a89bff2833c604b340b70023ec1403659ae9eb559d1c3';
const SUBJECT = '01'.repeat(32);
const OPENED_AT = 1_700_000_000n;
const CUMULATIVE = 1_000_000n;

const addressOf = (hex: string): ReturnType<typeof address> => getAddressDecoder().decode(fromHex(hex));

describe('T1/go/voucher/voucher/TestDomainChannel_Pinned', () => {
  it('is the hash of its name', async () => {
    expect(toHex(voucher.DOMAIN_CHANNEL)).toBe(CHANNEL_DOMAIN);
    expect(toHex(await newDomain('sentinel-dvpn/channel-voucher/v1'))).toBe(CHANNEL_DOMAIN);
  });
});

describe('T1/go/voucher/voucher/TestDomainLease_Pinned', () => {
  it('is the hash of its name', async () => {
    expect(toHex(voucher.DOMAIN_LEASE)).toBe(LEASE_DOMAIN);
    expect(toHex(await newDomain('sentinel-dvpn/lease-voucher/v1'))).toBe(LEASE_DOMAIN);
  });
});

describe('T1/go/voucher/voucher/TestMessage_Layout', () => {
  it('has the pinned bytes', () => {
    const tail = `${SUBJECT}00f153650000000040420f0000000000`;
    const subject = addressOf(SUBJECT);
    expect(toHex(voucher.channelMessage(subject, OPENED_AT, CUMULATIVE))).toBe(CHANNEL_DOMAIN + tail);
    expect(toHex(voucher.leaseMessage(subject, OPENED_AT, CUMULATIVE))).toBe(LEASE_DOMAIN + tail);
  });

  it.each([-1n, 2n ** 64n])('refuses the amount %s instead of cutting it', (amount) => {
    expect(() => voucher.channelMessage(addressOf(SUBJECT), OPENED_AT, amount)).toThrow();
  });
});

describe('T1/go/voucher/voucher/TestSign_RoundTrip', () => {
  it('carries the amount of the message, and notices a changed one', async () => {
    const signer = await generateKeyPairSigner();
    const message = voucher.channelMessage(addressOf(SUBJECT), OPENED_AT, 42n);
    const signed = await voucher.sign(signer, message);
    expect(signed.cumulativeAmount).toBe(42n);
    await expect(voucher.verify(signer.address, message, signed.signature)).resolves.toBeUndefined();

    const changed = Uint8Array.from(message, (byte, i) => (i === 79 ? byte + 1 : byte));
    await expect(voucher.verify(signer.address, changed, signed.signature)).rejects.toThrow(
      voucher.InvalidVoucherSignatureError,
    );
  });

  it('signs nothing but 80 bytes', async () => {
    const signer = await generateKeyPairSigner();
    const error = new RangeError('signing voucher: message is 81 bytes');
    await expect(voucher.sign(signer, new Uint8Array(81))).rejects.toThrow(error);
  });
});

describe('T1/go/voucher/voucher/TestVerify_SignatureVectors', () => {
  const signer = addressOf('ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c');
  const message = fromHex(`${CHANNEL_DOMAIN}02${'00'.repeat(31)}00f1536500000000f401000000000000`);
  const first = '530eb49aae917f88d3a9a47768a68da505e66d52dbf8c8a6ce3dd03e695dab05';

  it('accepts the signature and refuses its malleated twin', async () => {
    const good = fromHex(`${first}746e3bb82f19d50efda1544f81ec190391164724c399be07385f22446bc36001`);
    const twin = fromHex(`${first}614231154a7ce766d33e4cf25fe6f81791164724c399be07385f22446bc36011`);
    await expect(voucher.verify(signer, message, good)).resolves.toBeUndefined();
    const refusal = new voucher.InvalidVoucherSignatureError();
    expect(refusal.message).toBe('invalid voucher signature');
    await expect(voucher.verify(signer, message, twin)).rejects.toThrow(refusal);
  });

  it('names a wrong length', async () => {
    await expect(voucher.verify(signer, message, new Uint8Array(63))).rejects.toThrow(
      'invalid voucher signature: signature is 63 bytes',
    );
  });
});

interface SignatureCheck {
  readonly message: string;
  readonly name: string;
  readonly signature: string;
  readonly signer: string;
  readonly valid: boolean;
}

describe('T2/voucher-signature-checks', () => {
  it.each(readVectors<SignatureCheck>('signature-checks').map((check) => [check.name, check] as const))(
    'takes and refuses what Go does: %s',
    async (name, { message, signature, signer, valid }) => {
      const verified = await voucher.verify(address(signer), fromHex(message), fromHex(signature)).then(
        () => true,
        (error: unknown) => {
          expect(error).toBeInstanceOf(voucher.InvalidVoucherSignatureError);
          return false;
        },
      );
      // Go takes this signer, for whom everybody can sign.
      expect(verified).toBe(valid && !name.startsWith('signer is the neutral point'));
    },
  );
});

interface VoucherVector {
  readonly cumulative: string;
  readonly kind: 'channel' | 'lease';
  readonly message: string;
  readonly openedAt: string;
  readonly seed: string;
  readonly signature: string;
  readonly signer: string;
  readonly subject: string;
}

describe('T2/bytes-voucher', () => {
  const vectors = readVectors<VoucherVector>('vouchers');

  it('has at least 20 vectors of each kind', () => {
    for (const kind of ['channel', 'lease']) {
      expect(vectors.filter((vector) => vector.kind === kind).length).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(vectors.map((vector, i) => [i, vector] as const))('vector %i', async (_, vector) => {
    const build = vector.kind === 'channel' ? voucher.channelMessage : voucher.leaseMessage;
    const message = build(address(vector.subject), BigInt(vector.openedAt), BigInt(vector.cumulative));
    expect(toHex(message)).toBe(vector.message);
    const signer = await signerOf(vector.seed);
    expect(signer.address).toBe(vector.signer);
    const signed = await voucher.sign(signer, message);
    expect(signed.cumulativeAmount).toBe(BigInt(vector.cumulative));
    expect(toHex(signed.signature)).toBe(vector.signature);
    await expect(voucher.verify(signer.address, message, signed.signature)).resolves.toBeUndefined();
  });
});
