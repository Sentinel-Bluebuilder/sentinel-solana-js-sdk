import { generateKeyPairSigner, getBase64Decoder } from '@solana/kit';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { DOMAIN_NODE_METADATA, METADATA_TTL_SECONDS, METADATA_VERSION, verifyMetadata } from '../../src/auth/auth.js';
import { MAX_REQUEST_SKEW_SECONDS } from '../../src/auth/request.js';
import * as tickets from '../../src/auth/ticket.js';
import { PERM_SIGN_NODE_METADATA } from '../../src/program/program.js';
import { signMessage } from '../../src/testing/auth.js';
import { at, claimsOf, decodeFixture } from './helpers.js';

const MAX_I64 = 2n ** 63n - 1n;
const MIN_I64 = -(2n ** 63n);
const NOW = 1_700_000_000n;
const TICKET_BYTES = 266;

describe('T1/go/auth/fuzz/FuzzDecodeTicket', () => {
  it('reads any 266 bytes with version 1, and writes the same text again', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: TICKET_BYTES, minLength: TICKET_BYTES }), (raw) => {
        raw[0] = tickets.TICKET_VERSION;
        const encoded = getBase64Decoder().decode(raw);
        expect(tickets.encodeSignedTicket(tickets.decodeTicket(encoded))).toBe(encoded);
      }),
    );
  });

  it.each([
    ['a small one', 1n, 2n],
    ['the lowest end', MIN_I64, 0n],
  ])('reads %s back, with the same hash', async (_, expiresUnix, dataCapBytes) => {
    const zero = tickets.decodeTicket(getBase64Decoder().decode(Uint8Array.of(1, ...new Uint8Array(TICKET_BYTES - 1))));
    const signed = { ...zero, ticket: { ...zero.ticket, dataCapBytes, expiresUnix } };
    const again = tickets.decodeTicket(tickets.encodeSignedTicket(signed));
    expect(again).toEqual(signed);
    expect(await tickets.hashTicket(again.ticket)).toEqual(await tickets.hashTicket(signed.ticket));
  });

  it.each([
    ['the next version', Uint8Array.of(tickets.TICKET_VERSION + 1, ...new Uint8Array(TICKET_BYTES - 1))],
    ['4096 bytes', new Uint8Array(4096)],
  ])('refuses %s', (_, raw) => {
    expect(() => tickets.decodeTicket(getBase64Decoder().decode(raw))).toThrow();
  });

  it('answers any other text with its own errors', async () => {
    const texts = fc.oneof(fc.string(), fc.base64String(), fc.constantFrom('', 'AQ==', 'not base64'));
    await fc.assert(
      fc.property(texts, (text) => {
        expect(() => tickets.decodeTicket(text)).toThrow(tickets.InvalidEncodingError);
      }),
    );
  });
});

describe('T1/go/auth/fuzz/FuzzVerifyMetadata_Window', () => {
  it('never accepts metadata for longer than the ttl, whatever times are in it', async () => {
    const signer = await generateKeyPairSigner();
    const owner = signer.address;
    const common = { operator: owner, owner, subject: owner, version: METADATA_VERSION };
    const time = fc.oneof(
      fc.bigInt({ max: NOW + 7300n, min: NOW - 3700n }),
      fc.bigInt({ max: MAX_I64, min: MIN_I64 }),
      fc.constantFrom(
        NOW,
        NOW + 1n,
        NOW + METADATA_TTL_SECONDS,
        NOW + METADATA_TTL_SECONDS + 1n,
        MIN_I64,
        MAX_I64,
        -2n,
      ),
    );
    let accepted = 0;
    await fc.assert(
      fc.property(time, time, async (issued, expires) => {
        const value = { ...common, expires_at: expires, issued_at: issued, program_id: owner };
        const signed = await signMessage(signer, DOMAIN_NODE_METADATA, value);
        const good =
          expires > NOW && issued <= NOW + MAX_REQUEST_SKEW_SECONDS && expires - issued <= METADATA_TTL_SECONDS;
        const passed = await verifyMetadata(signed, {
          check: {
            domain: DOMAIN_NODE_METADATA,
            expected: { ...common, programId: owner },
            now: at(NOW),
            permission: PERM_SIGN_NODE_METADATA,
            ttlSeconds: METADATA_TTL_SECONDS,
          },
          claims: claimsOf,
          decode: decodeFixture,
        }).then(
          () => true,
          () => false,
        );
        if (passed) accepted += 1;
        expect(passed).toBe(good);
      }),
      { numRuns: 500 },
    );
    expect(accepted).toBeGreaterThan(0);
  });
});
