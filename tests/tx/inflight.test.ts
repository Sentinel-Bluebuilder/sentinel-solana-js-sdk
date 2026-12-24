import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import { IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight, OutcomeState } from '../../src/tx/inflight.js';
import { WrongNetworkError } from '../../src/tx/network.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, SYSTEM, transfer } from '../support/sender.js';

const LAST_VALID = 250;

/** A signed transaction that the chain of the test has never seen. */
async function recordOne(): Promise<InFlight> {
  const { newSender, signer } = await setUp();
  const recorded: InFlight[] = [];
  const beforeSend = (sent: InFlight): void => {
    recorded.push(sent);
  };
  await newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend });
  const [sent] = recorded;
  if (!sent) throw new Error('nothing was recorded');
  return sent;
}

describe('beforeSend', () => {
  it('records the signed bytes before they leave (T1/go/tx/inflight/TestSend_RecordsBeforeTheSend)', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    const recorded: InFlight[] = [];
    const beforeSend = (sent: InFlight): void => {
      expect(fake.calls('sendTransaction')).toBe(0);
      recorded.push(sent);
    };
    await newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend });
    expect(recorded).toEqual([
      { lastValidBlockHeight: BigInt(LAST_VALID), raw: fake.sent[0]?.raw, signature: fake.signatures[0] },
    ]);
  });

  it('sends nothing when the record fails (T1/go/tx/inflight/TestSend_FailedRecordSendsNothing)', async () => {
    const { fake, newSender, signer } = await setUp();
    const full = new RangeError('disk full');
    const beforeSend = (): Promise<void> => Promise.reject(full);
    const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend }));
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, RangeError)).toBe(full);
    expect(fake.calls('sendTransaction')).toBe(0);
  });
});

describe('Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send)', () => {
  it.each<[string, (fake: FakeRpc, sent: InFlight) => void, OutcomeState, boolean]>([
    [
      'landed',
      (fake, { signature }) => {
        fake.statuses.set(signature, 'confirmed');
      },
      'landed',
      false,
    ],
    [
      'landed, and the height is past its limit',
      (fake, { signature }) => {
        fake.blockHeight = LAST_VALID + 1;
        fake.statuses.set(signature, 'finalized');
      },
      'landed',
      false,
    ],
    [
      'failed on chain',
      (fake, { signature }) => {
        fake.landedErr = { InstructionError: [0, 'InvalidArgument'] };
        fake.statuses.set(signature, 'confirmed');
      },
      'failed',
      false,
    ],
    [
      'expired',
      (fake) => {
        fake.blockHeight = LAST_VALID + 1;
      },
      'expired',
      false,
    ],
    [
      'at its last valid height it may still land',
      (fake) => {
        fake.blockHeight = LAST_VALID;
      },
      'unknown',
      true,
    ],
    [
      'the status comes from a server that has not seen the expiry',
      (fake) => {
        fake.blockHeight = LAST_VALID + 1;
        fake.statusSlot = fake.slot - 1;
      },
      'unknown',
      false,
    ],
    [
      'seen, not confirmed yet',
      (fake, { signature }) => {
        fake.blockHeight = LAST_VALID + 1;
        fake.statuses.set(signature, 'processed');
      },
      'unknown',
      false,
    ],
  ])('%s', async (_, prepare, state, isSentAgain) => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.unconfirmed = true;
    prepare(fake, sent);

    const outcome = await newSender().settle(sent);
    expect(outcome).toEqual(state === 'unknown' ? { state } : { slot: BigInt(fake.slot), state });
    expect(fake.sent.map(({ raw }) => raw)).toEqual(isSentAgain ? [sent.raw] : []);
  });

  it.each([
    ['getSignatureStatuses', { status: 500 }, 'reading the status'],
    ['getEpochInfo', { status: 500 }, 'reading the block height'],
    ['getEpochInfo', { result: null }, 'empty answer'],
    ['getSignatureStatuses', { result: null }, 'empty answer'],
  ])(
    'a failed %s settles nothing (T1/go/tx/tx/TestSettle_EmptyHeightLeavesItUnknown)',
    async (method, fault, message) => {
      const sent = await recordOne();
      const { fake, newSender } = await setUp();
      fake.blockHeight = LAST_VALID + 1;
      fake.fault = (name) => (name === method ? fault : undefined);
      const error = await failure(newSender().settle(sent));
      expect(error.message).toContain(message);
      expect(fake.sent).toHaveLength(0);
    },
  );

  it('proves nothing on another network (T1/go/tx/network/TestSettle_AnotherNetworkProvesNothing)', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.blockHeight = LAST_VALID + 1;
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: SYSTEM } : undefined);
    const network = { mint: SYSTEM, name: 'devnet', programId: SYSTEM } as const;
    await expect(newSender({}, { network }).settle(sent)).rejects.toThrow(WrongNetworkError);
    expect(fake.methods).toEqual(['getGenesisHash']);
  });

  it('finds the end of a send whose outcome was unclear', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedStatus = 'processed';
    let sent: InFlight | undefined;
    const beforeSend = (record: InFlight): void => {
      sent = record;
    };
    const sender = newSender({ confirmTimeoutMs: 300 });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)], { beforeSend }));
    expect(error).toBeInstanceOf(IndeterminateError);
    if (!sent) throw new Error('nothing was recorded');

    fake.statuses.set(sent.signature, 'confirmed');
    expect(await sender.settle(sent)).toEqual({ slot: 100n, state: 'landed' });
  });
});
