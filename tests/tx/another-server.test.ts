// The example that asks a second server about an unclear payment.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { landedElsewhere } from '../../examples/ask-another-server.js';
import type { InFlight } from '../../src/tx/inflight.js';
import type { Sender } from '../../src/tx/tx.js';
import type { FakeRpc } from '../support/fake-rpc.js';
import { setUp, transfer } from '../support/sender.js';

let other: FakeRpc;
let sent: InFlight;
let server: Sender;

beforeEach(async () => {
  const first = await setUp();
  const beforeSend = (record: InFlight): void => {
    sent = record;
  };
  await first.newSender().send(first.signer, [transfer(first.signer.address, first.signer.address)], { beforeSend });
  const second = await setUp();
  other = second.fake;
  server = second.newSender();
});

describe('T12/ask-another-server', () => {
  it.each<[string, boolean, () => void]>([
    ['landed', true, () => other.statuses.set(sent.signature, 'confirmed')],
    ['not seen', false, () => undefined],
    [
      'called expired by a server that never saw it',
      false,
      () => {
        other.blockHeight = Number(sent.lastValidBlockHeight) + 1;
      },
    ],
    [
      'failed on chain',
      false,
      () => {
        other.landedErr = { InstructionError: [0, 'InvalidArgument'] };
        other.statuses.set(sent.signature, 'confirmed');
      },
    ],
  ])('%s: %s, and nothing is sent', async (_, landed, change) => {
    change();
    expect(await landedElsewhere(sent, [server])).toBe(landed);
    expect(other.calls('getSignatureStatuses')).toBe(1);
    expect(other.calls('sendTransaction')).toBe(0);
  });

  it('asks the next server when one gives no answer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken = await setUp();
    broken.fake.fault = () => ({ status: 500 });
    other.statuses.set(sent.signature, 'confirmed');
    expect(await landedElsewhere(sent, [broken.newSender()])).toBe(false);
    expect(await landedElsewhere(sent, [broken.newSender(), server])).toBe(true);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
