// Bytes for any values: what is written is read back, and what cannot be read is one of our errors.
import { getAddressDecoder, type Address, type Codec, type ReadonlyUint8Array } from '@solana/kit';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import * as tickets from '../../src/auth/ticket.js';
import { requestMessage } from '../../src/auth/request.js';
import { decodeAccount, InvalidAccountError, type Memcmp } from '../../src/core/fetch.js';
import * as filters from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { DOMAIN_CHANNEL, DOMAIN_LEASE, channelMessage, leaseMessage } from '../../src/voucher/voucher.js';
import { enough, tryAll } from './limits.js';

const MAX_I64 = 2n ** 63n - 1n;
const MAX_U64 = 2n ** 64n - 1n;
const ACCOUNTS = [
  'Channel',
  'Config',
  'Grant',
  'Lease',
  'Node',
  'NodeUnbonding',
  'Plan',
  'Provider',
  'ProviderUnbonding',
  'Subscription',
  'User',
] as const;

type Values = Readonly<Record<string, unknown>>;

const offer = dvpn as unknown as Readonly<Record<string, () => unknown>>;
const codecOf = (name: string): Codec<Values> => offer[`get${name}Codec`]?.() as Codec<Values>;
const sizeOf = (name: string): number => offer[`get${name}Size`]?.() as number;
const discriminatorOf = (name: string): ReadonlyUint8Array => {
  const words = name.replace(/(?<!^)[A-Z]/g, (letter) => `_${letter}`).toUpperCase();
  return dvpn[`${words}_DISCRIMINATOR` as keyof typeof dvpn] as ReadonlyUint8Array;
};

const address = fc
  .uint8Array({ maxLength: 32, minLength: 32 })
  .map((bytes): Address => getAddressDecoder().decode(bytes));
const bytesOf = (length: number): fc.Arbitrary<Uint8Array> => fc.uint8Array({ maxLength: length, minLength: length });
const i64 = fc.bigInt({ max: MAX_I64, min: -MAX_I64 - 1n });
const u64 = fc.bigInt({ max: MAX_U64, min: 0n });
const u8 = fc.integer({ max: 255, min: 0 });
const ticket = fc.record({
  dataCapBytes: u64,
  expiresUnix: i64,
  issuedUnix: i64,
  maxConnections: u8,
  node: address,
  nonce: bytesOf(16),
  provider: address,
  subscription: address,
  user: address,
  version: fc.constant(tickets.TICKET_VERSION),
});

describe('T9/property-codecs', () => {
  it.each(ACCOUNTS)('reads any %s, and writes the same again', async (name) => {
    const codec = codecOf(name);
    await tryAll(
      fc.property(bytesOf(sizeOf(name)), (bytes) => {
        // The first reading makes a yes or no of any byte; from then on nothing may change.
        const value = codec.decode(bytes);
        const written = codec.encode(value);
        expect(written).toHaveLength(sizeOf(name));
        expect(codec.decode(written)).toEqual({ ...value, discriminator: discriminatorOf(name) });
      }),
    );
  });

  it.each(ACCOUNTS)('takes bytes for a %s, or says that they are none', async (name) => {
    const discriminator = discriminatorOf(name);
    const type = { decoder: codecOf(name), discriminator, name, size: sizeOf(name) };
    const at = getAddressDecoder().decode(new Uint8Array(32));
    const marked = fc.uint8Array({ maxLength: 700 }).map((bytes) => {
      bytes.set(discriminator.slice(0, bytes.length));
      return bytes;
    });
    await tryAll(
      fc.property(fc.oneof(marked, fc.uint8Array({ maxLength: 700 })), (bytes) => {
        const isOne = bytes.length >= type.size && discriminator.every((byte, i) => bytes[i] === byte);
        if (isOne) expect(() => decodeAccount(type, at, bytes)).not.toThrow();
        else expect(() => decodeAccount(type, at, bytes)).toThrow(InvalidAccountError);
      }),
    );
  });

  it('finds an account by any of its fields, wherever the field is', async () => {
    const all = Object.entries(filters) as unknown as readonly [string, (value: unknown) => Memcmp][];
    expect(all).toHaveLength(138);
    const byLength = [...ACCOUNTS].sort((a, b) => b.length - a.length);
    const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
    let compared = 0;
    for (const [name, filter] of all) {
      const account = byLength.find((one) => new RegExp(`^${lower(one)}[A-Z]`).test(name));
      if (account === undefined) throw new Error(`whose filter is ${name}?`);
      const whole = name.slice(0, -'Filter'.length);
      const short = lower(whole.slice(account.length));
      const codec = codecOf(account);
      await tryAll(
        fc.property(bytesOf(sizeOf(account)), (random) => {
          const written = codec.encode(codec.decode(random));
          const value = codec.decode(written);
          const { bytes, offset } = filter(whole in value ? value[whole] : value[short]);
          expect(written.slice(offset, offset + bytes.length)).toEqual(bytes);
          compared += bytes.length;
        }),
        10,
      );
    }
    expect(compared).toBeGreaterThan(enough(10_000));
  });

  it('writes a ticket and its signature as text, and reads the same', async () => {
    await tryAll(
      fc.property(ticket, address, bytesOf(64), (value, signer, signature) => {
        const signed = { signature, signer, ticket: value };
        expect(tickets.decodeTicket(tickets.encodeSignedTicket(signed))).toEqual(signed);
      }),
    );
  });

  it('never cuts or fills up the nonce or the signature of a ticket', async () => {
    const wrong = (length: number): fc.Arbitrary<Uint8Array> =>
      fc.uint8Array({ maxLength: 100 }).filter((bytes) => bytes.length !== length);
    await tryAll(
      fc.property(ticket, address, wrong(16), wrong(64), (value, signer, nonce, signature) => {
        const request = { ...value, requestedUnix: 0n };
        expect(() => tickets.encodeTicket({ ...value, nonce })).toThrow(RangeError);
        expect(() => tickets.encodeTicketRequest({ ...request, nonce })).toThrow(RangeError);
        expect(() => tickets.encodeSignedTicket({ signature, signer, ticket: value })).toThrow(RangeError);
        expect(() => tickets.encodeSignedTicketRequest({ request, signature, signer })).toThrow(RangeError);
      }),
    );
  });

  it('puts the parts of a voucher where the program reads them', async () => {
    await tryAll(
      fc.property(address, i64, u64, (subject, openedAt, cumulative) => {
        for (const [build, domain] of [
          [channelMessage, DOMAIN_CHANNEL],
          [leaseMessage, DOMAIN_LEASE],
        ] as const) {
          const message = new Uint8Array(build(subject, openedAt, cumulative));
          const view = new DataView(message.buffer);
          expect(message).toHaveLength(80);
          expect(message.slice(0, 32)).toEqual(new Uint8Array(domain));
          expect(getAddressDecoder().decode(message, 32)).toBe(subject);
          expect([view.getBigInt64(64, true), view.getBigUint64(72, true)]).toEqual([openedAt, cumulative]);
        }
      }),
    );
  });

  it('refuses an amount that a voucher cannot hold', async () => {
    const outside = fc.oneof(fc.bigInt({ max: -1n }), fc.bigInt({ min: MAX_U64 + 1n }));
    await tryAll(
      fc.property(address, outside, (subject, cumulative) => {
        expect(() => channelMessage(subject, 0n, cumulative)).toThrow();
        expect(() => leaseMessage(subject, 0n, cumulative)).toThrow();
      }),
    );
  });

  it('signs different bytes for different requests', async () => {
    // Few letters, so that parts of one text often look like parts of another.
    const text = fc.string({ maxLength: 6, unit: fc.constantFrom('a', '/', '\u0001', '\u0000', 'é') });
    const request = fc.record({ body: fc.uint8Array({ maxLength: 3 }), method: text, path: text });
    const small = fc.bigInt({ max: 2n, min: 0n });
    const nonce = bytesOf(16);
    await tryAll(
      fc.property(request, request, small, small, nonce, async (a, b, at, then, once) => {
        const same =
          JSON.stringify([a.method, a.path, [...a.body]]) === JSON.stringify([b.method, b.path, [...b.body]]);
        const [one, two] = [await requestMessage(a, at, once), await requestMessage(b, then, once)];
        expect(Buffer.compare(one, two) === 0).toBe(same && at === then);
      }),
      1_000,
    );
  });

  it('signs a request only with a nonce of 16 bytes', async () => {
    const wrong = fc.uint8Array({ maxLength: 40 }).filter(({ length }) => length !== 16);
    await tryAll(
      fc.property(wrong, async (nonce) => {
        await expect(requestMessage({ method: 'GET', path: '/' }, 0n, nonce)).rejects.toThrow(RangeError);
      }),
    );
  });
});
