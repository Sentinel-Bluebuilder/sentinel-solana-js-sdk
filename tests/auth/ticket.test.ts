import { address, generateKeyPairSigner, getAddressEncoder, getBase64Codec, getUtf8Encoder } from '@solana/kit';
import { describe, expect, it, vi } from 'vitest';

import {
  DOMAIN_TICKET_REQUEST,
  InvalidSignatureError,
  sha256,
  UnauthorizedError,
  verify,
} from '../../src/auth/auth.js';
import * as tickets from '../../src/auth/ticket.js';
import { PERM_ISSUE_TICKETS } from '../../src/program/program.js';
import { signTicket } from '../../src/testing/auth.js';
import { fromHex, readVectors, signerOf, toHex } from '../vectors.js';
import { addressOf, at, grantsOf } from './helpers.js';

const base64 = getBase64Codec();
const nonceOf = (first: number): Uint8Array => Uint8Array.from({ length: 16 }, (_, i) => (i === 0 ? first : 0));
const TICKET: tickets.Ticket = {
  dataCapBytes: 1000n,
  expiresUnix: 1_700_003_600n,
  issuedUnix: 1_700_000_000n,
  maxConnections: 2,
  node: addressOf(2),
  nonce: nonceOf(9),
  provider: addressOf(3),
  subscription: addressOf(4),
  user: addressOf(1),
  version: tickets.TICKET_VERSION,
};

describe('T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes', () => {
  it('refuses one byte too many, one too few, and text that is not Base64', async () => {
    const good = tickets.encodeSignedTicket(await signTicket(await generateKeyPairSigner(), TICKET));
    const raw = base64.encode(good);
    const bad = [
      base64.decode(new Uint8Array([...raw, 0])),
      base64.decode(raw.slice(0, -1)),
      '',
      'not base64',
      good.slice(0, -1),
      `${good}=`,
      `${good.slice(0, 4)} ${good.slice(4)}`,
      good.replaceAll('A', '-'),
    ];
    for (const text of bad) expect(() => tickets.decodeTicket(text), text).toThrow(tickets.InvalidEncodingError);
  });

  it('names the step that failed', async () => {
    const good = tickets.encodeSignedTicket(await signTicket(await generateKeyPairSigner(), TICKET));
    const raw = base64.encode(good);
    const read = (text: string) => () => tickets.decodeTicket(text);
    expect(read('not base64')).toThrow('decoding ticket: decoding base64: ');
    expect(read(base64.decode(raw.slice(0, -1)))).toThrow('decoding ticket: decoding borsh: 265 bytes');
    expect(read(base64.decode(new Uint8Array([...raw, 0, 0])))).toThrow('decoding ticket: 2 trailing bytes');
  });

  it('skips line breaks as Go does', async () => {
    const good = tickets.encodeSignedTicket(await signTicket(await generateKeyPairSigner(), TICKET));
    expect(tickets.decodeTicket(`${good.slice(0, 64)}\r\n${good.slice(64)}\n`)).toEqual(tickets.decodeTicket(good));
  });

  it('refuses another version', async () => {
    const signed = await signTicket(await generateKeyPairSigner(), { ...TICKET, version: 2 });
    expect(() => tickets.decodeTicket(tickets.encodeSignedTicket(signed))).toThrow(
      tickets.UnsupportedTicketVersionError,
    );
  });
});

describe('T1/go/auth/ticket/TestSignedTicket_Encode', () => {
  it('has the layout of Go and reads back the same', async () => {
    const signer = await generateKeyPairSigner();
    const signed = await signTicket(signer, TICKET);
    const raw = base64.encode(tickets.encodeSignedTicket(signed));
    expect(raw).toHaveLength(266);
    expect(raw[0]).toBe(1);
    expect(raw.slice(1, 33)).toEqual(getAddressEncoder().encode(TICKET.provider));
    expect(raw.slice(33, 65)).toEqual(getAddressEncoder().encode(TICKET.node));
    expect([...raw.slice(129, 137)]).toEqual([0x00, 0xf1, 0x53, 0x65, 0, 0, 0, 0]);
    expect(raw.slice(170, 202)).toEqual(getAddressEncoder().encode(signer.address));
    expect(tickets.decodeTicket(tickets.encodeSignedTicket(signed))).toEqual(signed);
  });
});

describe('T1/go/auth/ticket/TestSignedTicket_WireContract', () => {
  it('has the pinned hashes', async () => {
    const signer = await signerOf('00'.repeat(32));
    const common = { node: addressOf(2), provider: addressOf(1), subscription: addressOf(3), version: 1 };
    const ticket = await signTicket(signer, { ...TICKET, ...common, nonce: nonceOf(4), user: signer.address });
    const request = await tickets.signTicketRequest(signer, {
      ...common,
      nonce: nonceOf(5),
      requestedUnix: 1_700_000_000n,
    });
    const hash = async (text: string): Promise<string> => toHex(await sha256(getUtf8Encoder().encode(text)));
    expect(await hash(tickets.encodeSignedTicket(ticket))).toBe(
      '49730e256bcffe4482162bdabba065634bc3956731e6a0a6152209f67ff0ba19',
    );
    expect(await hash(tickets.encodeSignedTicketRequest(request))).toBe(
      '754fc4b1d492e4ae66bd2e23d691dc211702fc4d3b52e8584e49b7bfca939167',
    );
  });
});

describe('T1/go/auth/ticket/TestVerifyTicket', () => {
  const node = addressOf(2);
  const now = at(1_700_000_100);

  it('accepts only the right owner, node, time and signature', async () => {
    const provider = await generateKeyPairSigner();
    const signed = await signTicket(provider, { ...TICKET, provider: provider.address });
    const good = { node, now, providerOwner: provider.address };
    await expect(tickets.verifyTicket(signed, good)).resolves.toBeUndefined();
    await expect(tickets.verifyTicket(signed, { ...good, now: at(1_700_003_599) })).resolves.toBeUndefined();
    await expect(tickets.verifyTicket(signed, { ...good, now: at(1_700_003_600) })).rejects.toThrow(
      tickets.TicketExpiredError,
    );
    await expect(tickets.verifyTicket(signed, { ...good, node: provider.address })).rejects.toThrow(
      tickets.TicketNodeMismatchError,
    );
    await expect(tickets.verifyTicket(signed, { ...good, providerOwner: node })).rejects.toThrow(UnauthorizedError);

    const signature = Uint8Array.from(signed.signature, (byte, i) => (i === 0 ? (byte + 1) % 256 : byte));
    await expect(tickets.verifyTicket({ ...signed, signature }, good)).rejects.toThrow(InvalidSignatureError);
  });

  it('asks for the right grant when another key signed', async () => {
    const delegate = await generateKeyPairSigner();
    const signed = await signTicket(delegate, TICKET);
    const grants = grantsOf(delegate.address, PERM_ISSUE_TICKETS, [TICKET.provider, node]);
    const asked = vi.spyOn(grants, 'hasGrant');
    const { signal } = new AbortController();
    await expect(
      tickets.verifyTicket(signed, { grants, node, now, providerOwner: addressOf(6), signal }),
    ).resolves.toBeUndefined();
    expect(asked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ owner: addressOf(6), signal }));
  });
});

describe('T1/go/auth/ticket/TestVerifyTicketRequest', () => {
  it('signs a request that a provider can check', async () => {
    const signer = await generateKeyPairSigner();
    const request = {
      node: addressOf(2),
      nonce: nonceOf(1),
      provider: addressOf(3),
      requestedUnix: 1_700_000_000n,
      subscription: addressOf(4),
      version: tickets.TICKET_VERSION,
    };
    const signed = await tickets.signTicketRequest(signer, request);
    expect(base64.encode(tickets.encodeSignedTicketRequest(signed))).toHaveLength(217);
    const check = (changed: tickets.TicketRequest): Promise<void> =>
      verify(signed.signer, DOMAIN_TICKET_REQUEST, {
        message: tickets.encodeTicketRequest(changed),
        signature: signed.signature,
      });
    await expect(check(request)).resolves.toBeUndefined();
    await expect(check({ ...request, node: addressOf(5) })).rejects.toThrow(InvalidSignatureError);
  });
});

interface TicketVector {
  readonly encoded: string;
  readonly hash: string;
  readonly message: string;
  readonly seed: string;
  readonly ticket: Readonly<Record<string, string | number>>;
}

interface TicketRequestVector {
  readonly encoded: string;
  readonly message: string;
  readonly request: Readonly<Record<string, string | number>>;
  readonly seed: string;
}

describe('T2/bytes-ticket', () => {
  const vectors = readVectors<TicketVector>('tickets');

  it('has at least 20 vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
  });

  it.each(vectors.map((vector, i) => [i, vector] as const))('vector %i', async (_, vector) => {
    const go = vector.ticket;
    const ticket: tickets.Ticket = {
      dataCapBytes: BigInt(String(go['DataCapBytes'])),
      expiresUnix: BigInt(String(go['ExpiresUnix'])),
      issuedUnix: BigInt(String(go['IssuedUnix'])),
      maxConnections: Number(go['MaxConnections']),
      node: address(String(go['Node'])),
      nonce: fromHex(String(go['Nonce'])),
      provider: address(String(go['Provider'])),
      subscription: address(String(go['Subscription'])),
      user: address(String(go['User'])),
      version: Number(go['Version']),
    };
    expect(toHex(tickets.encodeTicket(ticket))).toBe(vector.message);
    expect(toHex(await tickets.hashTicket(ticket))).toBe(vector.hash);
    const signed = await signTicket(await signerOf(vector.seed), ticket);
    expect(tickets.encodeSignedTicket(signed)).toBe(vector.encoded);
    expect(tickets.decodeTicket(vector.encoded)).toEqual(signed);
  });
});

describe('T2/bytes-ticket-request', () => {
  const vectors = readVectors<TicketRequestVector>('ticket-requests');

  it('has at least 20 vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
  });

  it.each(vectors.map((vector, i) => [i, vector] as const))('vector %i', async (_, vector) => {
    const go = vector.request;
    const request: tickets.TicketRequest = {
      node: address(String(go['Node'])),
      nonce: fromHex(String(go['Nonce'])),
      provider: address(String(go['Provider'])),
      requestedUnix: BigInt(String(go['RequestedUnix'])),
      subscription: address(String(go['Subscription'])),
      version: Number(go['Version']),
    };
    expect(toHex(tickets.encodeTicketRequest(request))).toBe(vector.message);
    const signed = await tickets.signTicketRequest(await signerOf(vector.seed), request);
    expect(tickets.encodeSignedTicketRequest(signed)).toBe(vector.encoded);
  });
});
