// The sender on a real RPC server: a new local chain, where all money is play money.
import { generateKeyPairSigner } from '@solana/kit';
import { beforeAll, describe, expect, it } from 'vitest';

import type { DoorTransport } from '../../src/door/door.js';
import { Sender } from '../../src/index.js';
import { HAS_CHAIN, openLocalChain, type LocalChain } from '../support/local-lab.js';
import { sendSol } from '../support/token.js';

/** Enough for an account without data to stay. */
const AMOUNT = 1_000_000n;
const LAMPORTS_PER_SIGNATURE = 5_000n;
const PRIORITY_FEE = 1_000n;

let chain: LocalChain;

describe.skipIf(!HAS_CHAIN)('T5/local-send', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    chain = await openLocalChain();
  }, 120_000);

  it('T1/go/tx/integration/TestSend_ConfirmsOverWebsocket: learns over the websocket alone that a payment has landed', async () => {
    const { client, network, owner } = chain;
    const asked: string[] = [];
    // The server never tells the status, so only the subscription can end the wait.
    const transport: DoorTransport = (request) => {
      const { method } = request.payload as { readonly method: string };
      asked.push(method);
      if (method === 'getSignatureStatuses') return Promise.reject(new Error('no status here'));
      return client.transport(request);
    };
    const { rpcSubscriptions } = client;
    const sender = new Sender({ client: { transport }, network, rpcSubscriptions });
    const { address } = await generateKeyPairSigner();
    const { signature, slot } = await sender.send(owner, [sendSol(owner, address, AMOUNT)]);

    expect(slot).toBeGreaterThan(0n);
    expect(asked).toContain('getSignatureStatuses');
    const { value } = await client.rpc.getSignatureStatuses([signature]).send();
    expect(value[0]).toMatchObject({ err: null, slot });
    expect((await client.rpc.getBalance(address).send()).value).toBe(AMOUNT);
  });

  it.each([1, 0] as const)(
    'T1/go/tx/integration/TestSend_WithFixedPriorityFee: offers exactly the fixed priority fee, in version %i',
    async (version) => {
      const { client, network, owner } = chain;
      const config = { priorityFeeLamports: PRIORITY_FEE, priorityFeeMode: 'fixed' } as const;
      const sender = new Sender({ client, config, network });
      const { address } = await generateKeyPairSigner();
      const { signature } = await sender.send(owner, [sendSol(owner, address, AMOUNT)], { version });

      const how = { commitment: 'confirmed', encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
      const landed = await client.rpc.getTransaction(signature, how as never).send();
      const { fee } = (landed as { readonly meta: { readonly fee: bigint } }).meta;
      expect(fee).toBe(LAMPORTS_PER_SIGNATURE + PRIORITY_FEE);
    },
  );
});
