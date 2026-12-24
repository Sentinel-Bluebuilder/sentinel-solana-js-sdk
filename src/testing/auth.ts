import { getUtf8Encoder, type MessagePartialSigner } from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

import { encodeValue } from '../api/schema.js';
import {
  DOMAIN_NODE_METADATA,
  DOMAIN_PROVIDER_METADATA,
  DOMAIN_TICKET,
  sha256,
  sign,
  type Domain,
  type SignedMessage,
} from '../auth/auth.js';
import { encodeTicket, type SignedTicket, type Ticket } from '../auth/ticket.js';
import * as nodeapi from '../nodeapi/api.js';
import * as providerapi from '../providerapi/api.js';

/** Signs a value as a node or provider does, for tests of code that reads it. */
export async function signMessage(
  signer: MessagePartialSigner,
  domain: Domain,
  value: unknown,
): Promise<SignedMessage> {
  const payload = getUtf8Encoder().encode(stringifyJsonWithBigInts(value));
  return { payload, signature: await sign(signer, domain, await sha256(payload)), signer: signer.address };
}

/** Signs metadata as a node does, for tests of code that reads it. */
export async function signNodeMetadata(
  signer: MessagePartialSigner,
  metadata: nodeapi.Metadata,
): Promise<SignedMessage> {
  return signMessage(signer, DOMAIN_NODE_METADATA, encodeValue(nodeapi.metadataSchema, metadata));
}

/** Signs metadata as a provider does, for tests of code that reads it. */
export async function signProviderMetadata(
  signer: MessagePartialSigner,
  metadata: providerapi.Metadata,
): Promise<SignedMessage> {
  return signMessage(signer, DOMAIN_PROVIDER_METADATA, encodeValue(providerapi.metadataSchema, metadata));
}

/** Signs a ticket as a provider does, for tests of code that reads it. */
export async function signTicket(signer: MessagePartialSigner, ticket: Ticket): Promise<SignedTicket> {
  return { signature: await sign(signer, DOMAIN_TICKET, encodeTicket(ticket)), signer: signer.address, ticket };
}
