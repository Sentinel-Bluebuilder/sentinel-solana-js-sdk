// A signature counts for exactly the bytes, the key and the purpose it was made for.
import { createKeyPairSignerFromPrivateKeyBytes, getAddressDecoder, type KeyPairSigner } from '@solana/kit';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';

import * as auth from '../../src/auth/auth.js';
import * as tickets from '../../src/auth/ticket.js';
import { channelMessage, InvalidVoucherSignatureError, leaseMessage, sign, verify } from '../../src/voucher/voucher.js';
import { enough, tryAll } from './limits.js';

const MAX_U64 = 2n ** 64n - 1n;
const NOW = 1_800_000_000n;
const u64 = fc.bigInt({ max: MAX_U64, min: 0n });
const time = fc.bigInt({ max: 4_000_000_000n, min: 0n });
const address = fc.uint8Array({ maxLength: 32, minLength: 32 }).map((bytes) => getAddressDecoder().decode(bytes));
/** Turns one bit over. */
const flip = (bytes: ArrayLike<number>, at: number): Uint8Array =>
  Uint8Array.from(bytes, (byte, i) => (i === Math.floor(at / 8) % bytes.length ? byte ^ (1 << (at % 8)) : byte));

let other: KeyPairSigner;
let signer: KeyPairSigner;

beforeAll(async () => {
  other = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(2));
  signer = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(1));
});

describe('T9/property-vouchers', () => {
  it('counts only for its key, kind, account, time and amount', async () => {
    await tryAll(
      fc.property(address, time, u64, fc.nat(639), fc.nat(511), async (subject, openedAt, amount, bit, sigBit) => {
        const message = channelMessage(subject, openedAt, amount);
        const { cumulativeAmount, signature } = await sign(signer, message);
        expect(cumulativeAmount).toBe(amount);
        await verify(signer.address, message, signature);

        const refuse = async (...[who, what, by]: Parameters<typeof verify>): Promise<void> => {
          await expect(verify(who, what, by)).rejects.toThrow(InvalidVoucherSignatureError);
        };
        await refuse(other.address, message, signature);
        await refuse(signer.address, leaseMessage(subject, openedAt, amount), signature);
        await refuse(signer.address, flip(message, bit), signature);
        await refuse(signer.address, message, flip(signature, sigBit));
      }),
    );
  });

  it('answers any signature with yes or its own error', async () => {
    const message = channelMessage(signer.address, 0n, 1n);
    await tryAll(
      fc.property(address, fc.uint8Array({ maxLength: 80 }), async (who, signature) => {
        await expect(verify(who, message, signature)).rejects.toThrow(InvalidVoucherSignatureError);
      }),
    );
  });
});

describe('T9/property-tickets', () => {
  const nonce = fc.uint8Array({ maxLength: 16, minLength: 16 });

  it('counts only as it was signed, on its node and before it ends', async () => {
    let accepted = 0;
    const near = fc.bigInt({ max: NOW + 5n, min: NOW - 5n });
    await tryAll(
      fc.property(address, address, near, u64, nonce, fc.nat(2_127), async (node, user, expires, cap, once, bit) => {
        const provider = other.address;
        const value = { expiresUnix: expires, issuedUnix: NOW - 60n, maxConnections: 1, node, nonce: once, provider };
        const ticket = { ...value, dataCapBytes: cap, subscription: user, user, version: tickets.TICKET_VERSION };
        const signature = await auth.sign(signer, auth.DOMAIN_TICKET, tickets.encodeTicket(ticket));
        const text = tickets.encodeSignedTicket({ signature, signer: signer.address, ticket });
        const options = { node, now: new Date(Number(NOW) * 1_000), providerOwner: signer.address };

        const read = tickets.decodeTicket(text);
        if (expires > NOW) {
          await tickets.verifyTicket(read, options);
          accepted += 1;
        } else await expect(tickets.verifyTicket(read, options)).rejects.toThrow(tickets.TicketExpiredError);
        const elsewhere = tickets.verifyTicket(read, { ...options, node: provider });
        await expect(elsewhere).rejects.toThrow(tickets.TicketNodeMismatchError);

        // 266 bytes with one bit turned over.
        const changed = Buffer.from(flip(Buffer.from(text, 'base64'), bit)).toString('base64');
        await expect(
          Promise.resolve().then(() => tickets.verifyTicket(tickets.decodeTicket(changed), options)),
        ).rejects.toSatisfy(
          (error) =>
            error instanceof auth.InvalidSignatureError || error instanceof tickets.UnsupportedTicketVersionError,
        );
      }),
    );
    expect(accepted).toBeGreaterThan(enough(10));
  });

  it('signs a request for a ticket for that purpose only', async () => {
    await tryAll(
      fc.property(address, address, time, nonce, async (node, subscription, requestedUnix, once) => {
        const provider = other.address;
        const request = { node, nonce: once, provider, requestedUnix, subscription, version: tickets.TICKET_VERSION };
        const signed = await tickets.signTicketRequest(signer, request);
        const body = { message: tickets.encodeTicketRequest(request), signature: signed.signature };
        await auth.verify(signer.address, auth.DOMAIN_TICKET_REQUEST, body);
        for (const purpose of [auth.DOMAIN_TICKET, auth.DOMAIN_API_REQUEST, auth.DOMAIN_NODE_METADATA]) {
          await expect(auth.verify(signer.address, purpose, body)).rejects.toThrow(auth.InvalidSignatureError);
        }
      }),
      50,
    );
  });
});
