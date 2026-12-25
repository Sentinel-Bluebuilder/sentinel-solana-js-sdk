import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import { IndeterminateError, UnsentError } from '../../src/tx/errors.js';
import type { InFlight, OutcomeState } from '../../src/tx/inflight.js';
import { WrongNetworkError } from '../../src/tx/network.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { blockhashOf } from '../support/fake-rpc.js';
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

describe('T4/two-senders-one-journal', () => {
  it('two senders that begin at the same moment make one payment, when the store refuses the second record', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.fault = (method, call) => {
      if (method === 'getLatestBlockhash') fake.blockhash = blockhashOf(call);
      return undefined;
    };
    const records = new Map<string, InFlight>();
    const beforeSend = async (sent: InFlight): Promise<void> => {
      if (records.has('bill 7')) throw new RangeError('bill 7 is being paid');
      records.set('bill 7', sent);
      await Promise.resolve();
    };
    // Each has a blockhash of its own, and so its own signature: only the store stands between them.
    const pay = (): Promise<unknown> =>
      newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend });
    const ends = await Promise.allSettled([pay(), pay()]);

    const failed = ends.flatMap((end) => (end.status === 'rejected' ? [end.reason as unknown] : []));
    expect(failed).toHaveLength(1);
    expect(failed[0]).toBeInstanceOf(UnsentError);
    expect(findCause(failed[0], RangeError)).toBeDefined();
    expect(fake.calls('simulateTransaction')).toBe(2);
    expect(fake.signatures).toEqual([records.get('bill 7')?.signature]);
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
      'seen, not confirmed yet, and still valid',
      (fake, { signature }) => {
        fake.blockHeight = LAST_VALID;
        fake.statuses.set(signature, 'processed');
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

  it.each([
    ['a height that became null', { lastValidBlockHeight: null }, 'lastValidBlockHeight'],
    ['a height that is empty', { lastValidBlockHeight: '' }, 'lastValidBlockHeight'],
    ['a height as a text', { lastValidBlockHeight: '250' }, 'lastValidBlockHeight'],
    ['a height as a number', { lastValidBlockHeight: 250 }, 'lastValidBlockHeight'],
    ['no height', { lastValidBlockHeight: undefined }, 'lastValidBlockHeight'],
    ['the height 0, which BigInt makes of an empty text', { lastValidBlockHeight: 0n }, 'lastValidBlockHeight'],
    ['no signature', { signature: undefined }, 'signature is not'],
    ['a signature that is cut off', { signature: '1'.repeat(63) }, 'signature is not'],
    ['a signature with a letter that is none', { signature: '0'.repeat(64) }, 'signature is not'],
    ['a signature that begins with a letter that is none', { signature: `0${'1'.repeat(63)}` }, 'signature is not'],
    ['a signature that ends with a letter that is none', { signature: `${'1'.repeat(63)}0` }, 'signature is not'],
    ['bytes that became null', { raw: null }, 'raw'],
    ['no bytes in the text', { raw: '' }, 'raw'],
    ['a text that is no base64', { raw: '%%%' }, 'raw'],
    ['bytes that are no transaction', { raw: 'c2lnbmVk' }, 'raw'],
  ])('%s: the record is refused before anything is asked (T4/record-from-a-store)', async (_, change, field) => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    // Past the height of every record, so what counts as 0 would be expired.
    fake.blockHeight = LAST_VALID + 1;
    const error = await failure(newSender().settle({ ...sent, ...change } as never));
    expect(error).toBeInstanceOf(InvalidConfigError);
    expect(error.message).toContain(field);
    expect(fake.methods).toEqual([]);
  });

  it.each([undefined, null, 'a text'])('refuses %s, which is no record (T4/record-from-a-store)', async (sent) => {
    const { fake, newSender } = await setUp();
    const error = await failure(newSender().settle(sent as never));
    expect(error).toBeInstanceOf(InvalidConfigError);
    expect(error.message).toBe('invalid configuration: no record');
    expect(fake.methods).toEqual([]);
  });

  it('keeps to the record that it was given, when the app changes the object meanwhile (T4/record-changed-meanwhile)', async () => {
    const [first, other] = [await recordOne(), await recordOne()];
    const given = { ...first };
    const { fake, newSender } = await setUp();
    fake.blockHeight = 2;
    fake.fault = (method) => {
      // While the network is looked at. With the height of the changed record it would be expired.
      if (method === 'getGenesisHash') Object.assign(given, other, { lastValidBlockHeight: 1n });
      return undefined;
    };
    const network = { mint: SYSTEM, name: 'devnet', programId: SYSTEM } as const;
    expect(await newSender({}, { network }).settle(given)).toEqual({ state: 'unknown' });
    expect(given.signature).toBe(other.signature);
    expect(fake.signatures).toEqual([first.signature]);
  });

  it('refuses the bytes of another record (T4/record-from-a-store)', async () => {
    const [sent, other] = [await recordOne(), await recordOne()];
    const { fake, newSender } = await setUp();
    const error = await failure(newSender().settle({ ...sent, ...(other.raw && { raw: other.raw }) }));
    expect(error).toMatchObject({ message: 'invalid configuration: raw has another signature' });
    expect(fake.methods).toEqual([]);
  });

  it.each([
    ['no slot', { absoluteSlot: null, blockHeight: LAST_VALID + 1 }],
    ['the slot 0', { absoluteSlot: 0, blockHeight: LAST_VALID + 1 }],
    ['a height as a text', { absoluteSlot: 1, blockHeight: '900' }],
  ])('a server that gives %s proves no expiry (T4/height-half-answered)', async (_, result) => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.fault = (method) => (method === 'getEpochInfo' ? { result } : undefined);
    expect((await failure(newSender().settle(sent))).message).toContain('empty answer');
  });

  it('proves nothing on another network (T1/go/tx/network/TestSettle_AnotherNetworkProvesNothing)', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.blockHeight = LAST_VALID + 1;
    let genesis: string = SYSTEM;
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: genesis } : undefined);
    const network = { mint: SYSTEM, name: 'devnet', programId: SYSTEM } as const;
    await expect(newSender({}, { network }).settle(sent)).rejects.toThrow(WrongNetworkError);
    expect(fake.methods).toEqual(['getGenesisHash']);

    // The same answers from the right network are the proof.
    // eslint-disable-next-line sentinel/no-address -- names the network
    genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
    expect(await newSender({}, { network }).settle(sent)).toMatchObject({ state: 'expired' });
    expect(fake.sent).toHaveLength(0);
  });

  it('asks at the commitment of the sender, and searches the history', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.blockHeight = LAST_VALID + 1;
    const asked: unknown[] = [];
    const transport: DoorTransport = (request) => {
      const { method, params } = request.payload as { method: string; params: unknown };
      asked.push([method, params]);
      return fake.client.transport(request);
    };
    expect(await newSender({ commitment: 'finalized' }, { client: { transport } }).settle(sent)).toMatchObject({
      state: 'expired',
    });
    expect(asked).toEqual([
      // Kit leaves "finalized" out, because it is what a server takes when nothing is named.
      ['getEpochInfo', []],
      ['getSignatureStatuses', [[sent.signature], { searchTransactionHistory: true }]],
    ]);
  });

  it.each(['confirmed', 'finalized'] as const)(
    'at %s, tells of an expiry once it is final, and until then sends the same bytes (T4/expiry-is-final)',
    async (commitment) => {
      const sent = await recordOne();
      const { fake, newSender } = await setUp();
      fake.unconfirmed = true;
      fake.blockHeight = LAST_VALID + 1;
      fake.finalHeight = LAST_VALID;
      const sender = newSender({ commitment });
      expect(await sender.settle(sent)).toEqual({ state: 'unknown' });
      expect(await sender.settle(sent)).toEqual({ state: 'unknown' });
      expect(fake.sent.map(({ raw }) => raw)).toEqual([sent.raw, sent.raw]);

      fake.finalHeight = LAST_VALID + 1;
      expect(await sender.settle(sent)).toEqual({ slot: BigInt(fake.slot), state: 'expired' });
      expect(fake.sent).toHaveLength(2);
    },
  );

  it('does not take "confirmed" for the end when the sender wants "finalized"', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.blockHeight = LAST_VALID + 1;
    fake.statuses.set(sent.signature, 'confirmed');
    expect(await newSender({ commitment: 'finalized' }).settle(sent)).toEqual({ state: 'unknown' });
  });

  it('sends nothing for a record without the signed bytes', async () => {
    const { lastValidBlockHeight, signature } = await recordOne();
    const { fake, newSender } = await setUp();
    expect(await newSender().settle({ lastValidBlockHeight, signature })).toEqual({ state: 'unknown' });
    expect(fake.calls('sendTransaction')).toBe(0);
  });

  it('says when sending the bytes again fails', async () => {
    const sent = await recordOne();
    const { fake, newSender } = await setUp();
    fake.fault = (method) => (method === 'sendTransaction' ? { status: 500 } : undefined);
    expect((await failure(newSender().settle(sent))).message).toContain(`sending ${sent.signature} again: `);
  });

  // The send takes the refusal as proof that its bytes are nowhere, and signs anew. So settle a record only when its
  // send has ended, or its process is gone.
  it('a record is settled only after its send has ended: before that, two payments can land (T4/settle-while-sending)', async () => {
    const { fake, newSender, signer } = await setUp();
    newBlockhashEachTry(fake);
    fake.fault = (method, call) => (method === 'sendTransaction' && call === 2 ? { status: 429 } : undefined);
    const records: InFlight[] = [];
    const beforeSend = async (sent: InFlight): Promise<void> => {
      records.push(sent);
      // The other sender is faster: its copy arrives, and the server refuses the one of the send itself.
      if (records.length === 1) expect(await newSender().settle(sent)).toEqual({ state: 'unknown' });
    };
    const receipt = await newSender().send(signer, [transfer(signer.address, signer.address)], { beforeSend });

    expect(records).toHaveLength(2);
    expect(receipt.signature).toBe(records[1]?.signature);
    expect([...fake.statuses.keys()]).toEqual(records.map(({ signature }) => signature));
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
