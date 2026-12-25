// What the server gets wrong after a payment was signed. In every case at most one signature may leave.
import { describe, expect, it } from 'vitest';

import { findCause } from '../../src/core/wrap-error.js';
import type { DoorTransport } from '../../src/door/door.js';
import { ownTransports } from '../../src/door/rpc-attempt.js';
import { defaultRpcConfig, newClient } from '../../src/door/rpc.js';
import {
  BlockhashExpiredError,
  FailedOnChainError,
  IndeterminateError,
  RetryFailedError,
  TransientRpcError,
  UnsentError,
} from '../../src/tx/errors.js';
import { refusedUrl } from '../door/rpc-server.js';
import { blockhashOf } from '../support/fake-rpc.js';
import type { Fault } from '../support/fake-rpc.js';
import { failure, newBlockhashEachTry, setUp, transfer } from '../support/sender.js';
import type { Setup } from '../support/sender.js';

const CUSTOM_6000 = { InstructionError: [0, { Custom: 6000 }] };

async function setUpPayment(): Promise<Setup> {
  const setup = await setUp();
  newBlockhashEachTry(setup.fake);
  return setup;
}

describe.concurrent('after the send', () => {
  const statusFaults: [string, Fault][] = [
    ['a rate limit inside a 200', { code: -32429, message: 'rate limited' }],
    ['an internal error', { code: -32603, message: 'internal error' }],
    ['an error text that names the blockhash', { code: -32000, message: 'Blockhash not found' }],
    ['http 403', { body: '<html>forbidden</html>', status: 403 }],
    ['a web page with status 200', { body: '<html>maintenance</html>', status: 200 }],
    ['a cut connection', {}],
    ['a null answer', { result: null }],
  ];

  it.for(statusFaults)(
    'a failed status read (%s) does not end the wait (T1/go/tx/faults/TestSend_FailedStatusReadNeverEndsTheWait)',
    async ([, fault], { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.fault = (method, call) => (method === 'getSignatureStatuses' && call <= 2 ? fault : undefined);
      const receipt = await newSender({ confirmTimeoutMs: 10_000 }).send(signer, [
        transfer(signer.address, signer.address),
      ]);
      check(fake.signatures).toEqual([receipt.signature]);
    },
  );

  it.for(statusFaults)(
    'without any status (%s) the outcome is unclear (T1/go/tx/confirm_late/TestSend_NoStatusWhenTheTimeIsUpStaysUnclear)',
    async ([, fault], { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.fault = (method) => (method === 'getSignatureStatuses' ? fault : undefined);
      const sender = newSender({ confirmTimeoutMs: 2_000 });
      const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
      check(error).toBeInstanceOf(IndeterminateError);
      check(fake.signatures).toEqual([findCause(error, IndeterminateError)?.signature]);
    },
  );

  it.for<[string, Fault]>([
    ['a cut connection', { arrives: true }],
    ['http 502', { arrives: true, body: 'bad gateway', status: 502 }],
    ['an internal error', { arrives: true, code: -32603, message: 'internal error' }],
    ['a rate limit inside a 200', { arrives: true, code: -32429, message: 'rate limited' }],
    ['already processed', { arrives: true, code: -32002, message: 'This transaction has already been processed' }],
    ['a text that names the blockhash', { arrives: true, code: -32002, message: 'Blockhash not found' }],
  ])(
    'a lost answer (%s) is followed (T1/go/tx/faults/TestSend_LostAnswerIsFollowed, T4/rate-limit-inside-200, T4/reset-on-send)',
    async ([, fault], { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.fault = (method) => (method === 'sendTransaction' ? fault : undefined);
      const receipt = await newSender({ confirmTimeoutMs: 5_000 }).send(signer, [
        transfer(signer.address, signer.address),
      ]);
      check(fake.signatures).toEqual([receipt.signature]);
    },
  );

  it('a send that never arrived goes out again, also while the height cannot be read (T1/go/tx/faults/TestSend_LostSendIsSentAgain)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method, call) =>
      method === 'getEpochInfo' || (method === 'sendTransaction' && call === 1) ? {} : undefined;
    const receipt = await newSender({ confirmTimeoutMs: 15_000 }).send(signer, [
      transfer(signer.address, signer.address),
    ]);
    check(fake.signatures).toEqual([receipt.signature]);
  });

  it('nothing answers after the send: unclear, with the signature (T1/go/tx/faults/TestSend_LostAnswerAndNoStatusIsIndeterminate)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method) => {
      if (method === 'sendTransaction') return { arrives: true };
      return ['getEpochInfo', 'getSignatureStatuses'].includes(method) ? {} : undefined;
    };
    const sender = newSender({ confirmTimeoutMs: 1_000 });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(IndeterminateError);
    check(fake.signatures).toEqual([findCause(error, IndeterminateError)?.signature]);
  });

  it('reads the status about once a second (T1/go/tx/faults/TestSend_ReadsTheStatusOncePerSecond)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.unconfirmed = true;
    const sender = newSender({ confirmTimeoutMs: 2_700 });
    check(await failure(sender.send(signer, [transfer(signer.address, signer.address)]))).toBeInstanceOf(
      IndeterminateError,
    );
    check(fake.calls('getSignatureStatuses')).toBeGreaterThanOrEqual(2);
    check(fake.calls('getSignatureStatuses')).toBeLessThanOrEqual(3);
    check(fake.calls('getEpochInfo')).toBeLessThanOrEqual(2);
  });

  it('sees a payment within about a second (T1/go/tx/faults/TestSend_SeesAPaymentWithinASecond)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    let first = 0;
    fake.fault = (method) => {
      if (method !== 'getSignatureStatuses') return undefined;
      first ||= performance.now();
      return performance.now() - first < 1_200 ? { code: -32603, message: 'not visible yet' } : undefined;
    };
    const start = performance.now();
    await newSender({ confirmTimeoutMs: 10_000 }).send(signer, [transfer(signer.address, signer.address)]);
    check(performance.now() - start).toBeLessThan(3_200);
  });

  it('takes a landed status that comes in during a slow height read (T1/go/tx/confirm_late/TestSend_ALandedStatusSeenDuringASlowHeightReadIsTaken, T4/late-confirm)', async ({
    expect: check,
  }) => {
    // Ten at once: the answers come in another order each time.
    const pay = async (): Promise<void> => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.delays.set('getEpochInfo', 5_000);
      fake.delays.set('getSignatureStatuses', 1_200);
      const receipt = await newSender({ confirmTimeoutMs: 1_600 }).send(signer, [
        transfer(signer.address, signer.address),
      ]);
      check(fake.signatures).toEqual([receipt.signature]);
    };
    await Promise.all(Array.from({ length: 10 }, pay));
  });

  it('a server that never answers says neither "failed" nor "landed" (T1/go/tx/confirm_late/TestSend_NoStatusWhenTheTimeIsUpStaysUnclear)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.delays.set('getEpochInfo', 60_000);
    fake.delays.set('getSignatureStatuses', 60_000);
    const sender = newSender({ confirmTimeoutMs: 1_600 });
    const error = await failure(sender.send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(IndeterminateError);
    check(findCause(error, FailedOnChainError)).toBeUndefined();
    check(fake.signatures).toEqual([findCause(error, IndeterminateError)?.signature]);
  });
});

describe.concurrent('a send that is refused', () => {
  it('without a connection nothing was sent, also after a retry (T1/go/tx/faults/TestSend_NoConnectionIsUnsent)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    const nobody = newClient({ ...defaultRpcConfig('localnet'), url: await refusedUrl(), useDoor: false });
    let dials = 0;
    const transport: DoorTransport = (request) => {
      if ((request.payload as { method: string }).method !== 'sendTransaction') return fake.client.transport(request);
      dials += 1;
      return nobody.transport(request);
    };
    // It asks one server for each call, so its errors are as good as those of the client.
    ownTransports.add(transport);
    const sender = newSender({ retries: 1 }, { client: { transport } });
    check(await failure(sender.send(signer, [transfer(signer.address, signer.address)]))).toBeInstanceOf(UnsentError);
    check(dials).toBe(2);
    check(fake.sent).toEqual([]);
  });

  it.for([-32003, -32600, -32601, -32602])(
    '%i means unsent (T1/go/tx/faults/TestSend_ClearRefusalIsUnsent, T1/go/tx/faults/TestSend_ErrorTextNeverMeansExpired)',
    async (code, { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.fault = (method) => (method === 'sendTransaction' ? { code, message: 'invalid blockhash' } : undefined);
      const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
      check(error).toBeInstanceOf(UnsentError);
      check(findCause(error, BlockhashExpiredError)).toBeUndefined();
      check(findCause(error, IndeterminateError)).toBeUndefined();
      check(fake.calls('sendTransaction')).toBe(1);
      check(fake.sent).toHaveLength(0);
    },
  );

  it('a 429 is tried again (T1/go/tx/tx/TestSend_RateLimitedSendIsRetried)', async ({ expect: check }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method, call) => (method === 'sendTransaction' && call === 1 ? { status: 429 } : undefined);
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    check(fake.sent).toHaveLength(1);
  });

  it('a 429 on every try is unsent (T1/go/tx/tx/TestSend_RateLimitedOnEveryAttemptIsUnsent)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method) => (method === 'sendTransaction' ? { status: 429 } : undefined);
    const error = await failure(newSender({ retries: 2 }).send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(UnsentError);
    check(findCause(error, TransientRpcError)).toBeDefined();
    check(fake.calls('sendTransaction')).toBe(3);
    check(fake.sent).toHaveLength(0);
  });
});

describe.concurrent('before the send', () => {
  it('a rate limit on any read is tried again (T1/go/tx/tx/TestSend_RetriesRateLimitedPreparation)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method, call) =>
      call === 1 && ['getLatestBlockhash', 'getRecentPrioritizationFees', 'simulateTransaction'].includes(method)
        ? { status: 429 }
        : undefined;
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    check(fake.sent).toHaveLength(1);
  });

  it('the text of an error may ask for a new blockhash (T1/go/tx/faults/TestSend_PreparationMayAskForANewBlockhash)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.fault = (method, call) =>
      method === 'simulateTransaction' && call === 1 ? { code: -32002, message: 'Blockhash not found' } : undefined;
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    check(fake.signatures).toHaveLength(1);
  });

  it.for<[string, unknown]>([
    ['getLatestBlockhash', null],
    ['getLatestBlockhash', { context: { slot: 7 }, value: null }],
    ['simulateTransaction', null],
    ['simulateTransaction', { context: { slot: 7 }, value: null }],
  ])(
    'an empty answer to %s is an error (T1/go/tx/tx/TestSend_EmptyAnswerIsAnError)',
    async ([method, result], { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.fault = (name) => (name === method ? { result } : undefined);
      const error = await failure(newSender().send(signer, [transfer(signer.address, signer.address)]));
      check(error).toBeInstanceOf(UnsentError);
      check(error.message).toContain('empty answer');
      check(fake.sent).toHaveLength(0);
    },
  );

  it('a failed read of the fees costs only the priority fee (T4/fee-read-fails)', async ({ expect: check }) => {
    const { fake, logs, newSender, signer } = await setUpPayment();
    fake.fault = (method) => (method === 'getRecentPrioritizationFees' ? { status: 500 } : undefined);
    await newSender().send(signer, [transfer(signer.address, signer.address)]);
    check(fake.sent).toHaveLength(1);
    check(logs.join('\n')).toContain('no priority fee');
  });
});

describe.concurrent('expiry', () => {
  it('signs again only after proof', async ({ expect: check }) => {
    const { fake, newSender, signer } = await setUpPayment();
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    const error = await failure(newSender({ retries: 1 }).send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(BlockhashExpiredError);
    check(fake.signatures).toHaveLength(2);
  });

  it('pays once with the second signature when the first can never land (T4/expired-with-proof)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUp();
    fake.blockHeight = 300;
    let simulations = 0;
    fake.simulate = () => {
      simulations += 1;
      fake.blockhash = blockhashOf(simulations);
      fake.unconfirmed = simulations === 1;
      return { unitsConsumed: 5_000 };
    };
    const receipt = await newSender({ retries: 3 }).send(signer, [transfer(signer.address, signer.address)]);
    check(fake.signatures).toHaveLength(2);
    check([...fake.statuses.keys()]).toEqual([receipt.signature]);
    check(receipt.signature).toBe(fake.signatures[1]);
  });

  it.for([0, 2, 4, 6, Infinity])(
    'past the height, %d failed reads of the status: one payment (T4/status-reads-fail-0-2-4-6-all)',
    async (failing, { expect: check }) => {
      const { fake, newSender, signer } = await setUpPayment();
      fake.blockHeight = 300;
      fake.fault = (method, call) =>
        method === 'getSignatureStatuses' && call <= failing ? { status: 500 } : undefined;
      const sent = newSender({ confirmTimeoutMs: 5_000 }).send(signer, [transfer(signer.address, signer.address)]);
      if (failing === Infinity) check(await failure(sent)).toBeInstanceOf(IndeterminateError);
      else await sent;
      check([...fake.statuses.keys()]).toEqual(fake.signatures);
      check(fake.signatures).toHaveLength(1);
    },
  );

  it.for<[string, (setup: Setup) => void]>([
    [
      'landed but not confirmed yet',
      ({ fake }) => {
        fake.landedStatus = 'processed';
      },
    ],
    [
      'the server of the status is behind the expiry',
      ({ fake }) => {
        fake.statusSlot = 99;
        fake.unconfirmed = true;
      },
    ],
  ])(
    'past the height, %s: one signature (T1/go/tx/tx/TestSend_ExpiryNeedsProof, T4/expired-without-proof)',
    async ([, prepare], { expect: check }) => {
      const setup = await setUpPayment();
      const { fake, newSender, signer } = setup;
      fake.blockHeight = 300;
      prepare(setup);
      const sent = newSender({ confirmTimeoutMs: 5_000 }).send(signer, [transfer(signer.address, signer.address)]);
      check(await failure(sent)).toBeInstanceOf(IndeterminateError);
      check(fake.signatures).toHaveLength(1);
    },
  );

  it('a failure after an expired try says so (T1/go/tx/tx/TestSend_FailedLandingRetainsEarlierIndeterminateAttempt)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUp();
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    let simulations = 0;
    fake.simulate = () => {
      simulations += 1;
      if (simulations === 2) {
        fake.unconfirmed = false;
        fake.landedErr = CUSTOM_6000;
      }
      return { unitsConsumed: 5_000 };
    };
    const error = await failure(newSender({ retries: 1 }).send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(FailedOnChainError);
    check(error).toMatchObject({ priorIndeterminate: true, signature: fake.signatures.at(-1) });
    check(error.message).toMatch(/^landed and failed, its fee was paid; an earlier try had expired: system error/);
  });

  it('a preparation that fails after an expired try is not "unsent" (T1/go/tx/tx/TestSend_RetryPreparationFailureKeepsEarlierSendIndeterminate)', async ({
    expect: check,
  }) => {
    const { fake, newSender, signer } = await setUp();
    fake.blockHeight = 300;
    fake.unconfirmed = true;
    let simulations = 0;
    fake.simulate = () => {
      simulations += 1;
      return simulations === 2 ? { err: 'simulation rejected' } : { unitsConsumed: 5_000 };
    };
    const error = await failure(newSender({ retries: 1 }).send(signer, [transfer(signer.address, signer.address)]));
    check(error).toBeInstanceOf(RetryFailedError);
    check(findCause(error, UnsentError)).toBeUndefined();
    check(fake.sent).toHaveLength(1);
  });
});

describe('the error classes', () => {
  it('carry the label and the signature, and say what was spent (T4/landed-and-failed)', async () => {
    const { fake, newSender, signer } = await setUp();
    fake.landedErr = CUSTOM_6000;
    const instructions = [transfer(signer.address, signer.address)];
    const error = await failure(newSender().send(signer, instructions, { label: 'open channel' }));
    expect(error).toBeInstanceOf(FailedOnChainError);
    expect(error).toMatchObject({ label: 'open channel', priorIndeterminate: false, signature: fake.signatures[0] });
    expect(error.message).toMatch(/^open channel: landed and failed, only its fee was paid: system error/);
  });
});
