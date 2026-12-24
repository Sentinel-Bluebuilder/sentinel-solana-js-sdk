// The same promises, now through the door that every app uses.
import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import { BlockhashExpiredError, IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { Sender, TxConfig } from '../../src/tx/tx.js';
import type { DoorTransport } from '../../src/door/door.js';
import type { Lane } from '../../src/lane/lane.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, transfer } from '../support/sender.js';

async function setUpDoor(config: Partial<TxConfig> = {}): Promise<{
  readonly fake: FakeRpc;
  readonly pay: () => ReturnType<Sender['send']>;
}> {
  const { fake, newSender, signer } = await setUp();
  newBlockhashEachTry(fake);
  const client = newClient(defaultRpcConfig('localnet', { url: fake.url, wsUrl: fake.url.replace('http', 'ws') }));
  const sender = newSender(config, { client });
  return { fake, pay: () => sender.send(signer, [transfer(signer.address, signer.address)]) };
}

describe.concurrent('a payment through the door', () => {
  it('lands', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor();
    const receipt = await pay();
    check(fake.signatures).toEqual([receipt.signature]);
  });

  it.for([{ arrives: true }, { arrives: true, status: 502 }, { arrives: true, code: -32429 }])(
    'a lost answer %o is followed',
    async (fault, { expect: check }) => {
      const { fake, pay } = await setUpDoor();
      fake.fault = (method) => (method === 'sendTransaction' ? fault : undefined);
      const receipt = await pay();
      check(fake.signatures).toEqual([receipt.signature]);
    },
  );

  it('a 429 on the send repeats the same bytes', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor();
    fake.fault = (method, call) => (method === 'sendTransaction' && call === 1 ? { status: 429 } : undefined);
    await pay();
    check(fake.sent).toHaveLength(1);
    check(fake.calls('simulateTransaction')).toBe(1);
  });

  it('a clear refusal is unsent', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor();
    fake.fault = (method) => (method === 'sendTransaction' ? { code: -32602 } : undefined);
    check(await failure(pay())).toBeInstanceOf(UnsentError);
    check(fake.sent).toHaveLength(0);
  });

  it('a blockhash that the server does not know is read again', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor();
    fake.fault = (method, call) =>
      method === 'simulateTransaction' && call === 1 ? { code: -32002, message: 'Blockhash not found' } : undefined;
    await pay();
    check(fake.signatures).toHaveLength(1);
  });

  it('expired needs proof', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor({ retries: 0 });
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    check(await failure(pay())).toBeInstanceOf(BlockhashExpiredError);
  });

  it('without a status it ends on time and is unclear', async ({ expect: check }) => {
    const { fake, pay } = await setUpDoor({ confirmTimeoutMs: 1_500 });
    fake.blockHeight = 300;
    fake.fault = (method) => (method === 'getSignatureStatuses' ? { status: 500 } : undefined);
    const start = performance.now();
    const error = await failure(pay());
    check(performance.now() - start).toBeLessThan(2_500);
    check(findCause(error, IndeterminateError)?.signature).toBe(fake.signatures[0]);
    check(fake.signatures).toHaveLength(1);
  });
});

it('every call of a payment uses the money lane', async () => {
  const { fake, newSender, signer } = await setUp();
  const lanes = new Set<Lane | undefined>();
  const transport: DoorTransport = (request) => {
    lanes.add(request.lane);
    return fake.client.transport(request);
  };
  await newSender({}, { client: { transport } }).send(signer, [transfer(signer.address, signer.address)]);
  expect(fake.sent).toHaveLength(1);
  expect([...lanes]).toEqual(['money']);
});
