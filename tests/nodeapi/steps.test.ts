// A client connects in steps, and the error says at which one it stopped: nothing is paid before the last.
import { generateKeyPairSigner, getBase64Decoder, type Address } from '@solana/kit';
import { expect, it, onTestFinished } from 'vitest';

import { newNodeTransport } from '../../src/api/node-transport.js';
import type { PeerDialerOptions } from '../../src/api/peer-dialer.js';
import * as auth from '../../src/auth/auth.js';
import { encodeValue } from '../../src/nodeapi/index.js';
import { metadataSchema } from '../../src/nodeapi/api.js';
import { discover } from '../../src/nodeapi/nodeapi.js';
import { signMessage } from '../../src/testing/auth.js';
import { ApiServer, jsonReply } from '../api/server.js';
import { newCertificate } from '../support/certificate.js';
import { failure, setUp, transfer } from '../support/sender.js';
import { metadataOf, NODE, OWNER, PROGRAM, uriField } from './fixtures.js';

const messageOf = (error: unknown): string => (error as Error).message;

function find(uri: string, options: PeerDialerOptions, owner: Address = OWNER): Promise<string> {
  const node = { owner, ...uriField(uri) };
  const transport = newNodeTransport(options);
  const { allowPrivateAddress } = options;
  return discover({ allowPrivateAddress, node, nodeAddress: NODE, programId: PROGRAM, transport }).then(
    () => 'no error',
    messageOf,
  );
}

it('T6/nodeapi/failing-step-named', { timeout: 30_000 }, async () => {
  const lookup = (): Promise<never> => Promise.reject(new Error('no such host'));
  const dial = (): Promise<never> => Promise.reject(new Error('connect ECONNREFUSED 192.0.2.1:443'));
  const operator = await generateKeyPairSigner();
  const wire = encodeValue(metadataSchema, metadataOf(operator.address, new Date())) as object;
  const { payload, signer } = await signMessage(operator, auth.DOMAIN_NODE_METADATA, wire);
  const signature = getBase64Decoder().decode(new Uint8Array(64));
  const text = new TextDecoder().decode(new Uint8Array(payload));
  const reply = jsonReply(`{"payload":${text},"signature":"${signature}","signer":"${signer}"}`);
  const server = await new ApiServer(reply).listen(newCertificate());
  onTestFinished(() => server.close());

  const { fake, newSender, signer: payer } = await setUp();
  fake.simulate = () => ({ err: { InstructionError: [0, { Custom: 1 }] } });

  const payment = [transfer(payer.address, payer.address)];
  const errors = {
    resolve: await find('https://node.example', { lookup }),
    reach: await find('https://192.0.2.1', { allowPrivateAddress: true, dial }),
    check: await find(server.url, { allowPrivateAddress: true }),
    pay: (await failure(newSender().send(payer, payment, { label: 'open_channel' }))).message,
  };
  expect(errors).toEqual({
    resolve: 'fetching node metadata from https://node.example:443: resolving "node.example": no such host',
    reach: 'fetching node metadata from https://192.0.2.1:443: connect ECONNREFUSED 192.0.2.1:443',
    check: 'verifying node metadata: verifying metadata signature: invalid signature',
    pay: expect.stringMatching(/^open_channel: simulation failed: /) as string,
  });
  expect(fake.sent).toEqual([]);
});
