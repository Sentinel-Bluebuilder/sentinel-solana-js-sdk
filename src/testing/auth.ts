import { getUtf8Encoder, type MessagePartialSigner } from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { DOMAIN_TICKET, sha256, sign, type Domain, type SignedMessage } from '../auth/auth.js';
import { encodeTicket, type SignedTicket, type Ticket } from '../auth/ticket.js';

/** Signs a value as a node or provider does, for tests of code that reads it. */
export async function signMessage(
  signer: MessagePartialSigner,
  domain: Domain,
  value: unknown,
): Promise<SignedMessage> {
  const payload = getUtf8Encoder().encode(stringifyJsonWithBigInts(value));
  return { payload, signature: await sign(signer, domain, await sha256(payload)), signer: signer.address };
}

/** Signs a ticket as a provider does, for tests of code that reads it. */
export async function signTicket(signer: MessagePartialSigner, ticket: Ticket): Promise<SignedTicket> {
  return { signature: await sign(signer, DOMAIN_TICKET, encodeTicket(ticket)), signer: signer.address, ticket };
}
