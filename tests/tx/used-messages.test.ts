// Equal bytes have one signature and pay once. Whoever sends in this process, no two payments may share them.
import { generateKeyPairSigner, partiallySignTransaction } from '@solana/kit';
import type { SignatureBytes, TransactionPartialSigner } from '@solana/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { UnsentError } from '../../src/tx/errors.js';
import { claimMessage, forgetExpired } from '../../src/tx/used-messages.js';
import type { UsedMessage } from '../../src/tx/used-messages.js';
import { blockhashOf } from '../support/fake-rpc.js';
import { failure, setUp, SYSTEM, transfer } from '../support/sender.js';

// eslint-disable-next-line sentinel/no-address -- names the network
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const LAST_VALID = 250n;
const LONG_MS = 20 * 60_000;
/** With this height in a new blockhash the chain has reached the last valid height, and is not past it. */
const REACHED = 400n;

function claim(message: string, change: Partial<UsedMessage> = {}): boolean {
  const network = 'devnet';
  return claimMessage({ id: Symbol('send'), lastValidBlockHeight: LAST_VALID, message, network, ...change });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('T4/two-equal-payments-of-two-senders', () => {
  it('get two signatures at the same moment', async () => {
    const { fake, logs, newSender, signer } = await setUp();
    const pay = (): Promise<unknown> => newSender().send(signer, [transfer(signer.address, signer.address)]);
    fake.fault = (method, call) => {
      // The first two looks give the same blockhash, so the later one of them has to look again.
      if (method === 'getLatestBlockhash' && call > 2) fake.blockhash = blockhashOf(5);
      return undefined;
    };
    await Promise.all([pay(), pay()]);
    expect(fake.signatures).toHaveLength(2);
    expect(logs.join('\n')).toContain('an equal transaction was sent');
  });

  it('do not wait when the first can never land any more', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { fake, logs, newSender, signer } = await setUp();
    const network = { mint: SYSTEM, name: 'devnet', programId: DVPN_PROGRAM_ADDRESS } as const;
    const pay = (): Promise<unknown> =>
      newSender({}, { network }).send(signer, [transfer(signer.address, signer.address)]);
    fake.fault = (method) => (method === 'getGenesisHash' ? { result: DEVNET } : undefined);
    await pay();
    fake.slot += 151;
    vi.advanceTimersByTime(LONG_MS);
    await pay();
    expect(fake.calls('getLatestBlockhash')).toBe(2);
    expect(logs.join('\n')).not.toContain('an equal transaction was sent');
  });
});

describe('T4/signature-of-the-payment-before', () => {
  it('a wallet that gives an old signature is refused, and the first payment is not told as the second', async () => {
    const { fake, newSender, signer } = await setUp();
    const key = await generateKeyPairSigner();
    let old: SignatureBytes | undefined;
    const wallet: TransactionPartialSigner = {
      address: key.address,
      signTransactions: async ([transaction]) => {
        if (transaction === undefined) return [];
        old ??= (await partiallySignTransaction([key.keyPair], transaction)).signatures[key.address] ?? undefined;
        return old === undefined ? [] : [{ [key.address]: old }];
      },
    };
    const sender = newSender({ retries: 0 });
    const first = await sender.send(wallet, [transfer(key.address, key.address)]);
    const error = await failure(sender.send(wallet, [transfer(key.address, signer.address)]));
    expect(error).toBeInstanceOf(UnsentError);
    expect(String(error)).toContain('another send has used');
    expect(fake.sent.map(({ signature }) => signature)).toEqual([first.signature]);
  });
});

describe('T1/used-messages', () => {
  it('belong to one send, whose tries may use them again', () => {
    const id = Symbol('send');
    expect(claim('one', { id })).toBe(true);
    expect(claim('one', { id })).toBe(true);
    expect(claim('one')).toBe(false);
  });

  it('are kept however many come after them', () => {
    claim('first');
    for (let i = 0; i < 5_000; i += 1) claim(`later ${i.toString()}`);
    expect(claim('first')).toBe(false);
  });

  it('are kept up to the last height at which they can land', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    claim('valid');
    vi.advanceTimersByTime(LONG_MS);
    forgetExpired('devnet', REACHED);
    expect(claim('valid')).toBe(false);
    forgetExpired('devnet', REACHED + 1n);
    expect(claim('valid')).toBe(true);
  });

  it('are kept for ten minutes, as another server may give the same blockhash again', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    claim('young');
    vi.advanceTimersByTime(600_000);
    forgetExpired('devnet', 10n * REACHED);
    expect(claim('young')).toBe(false);
    vi.advanceTimersByTime(1);
    forgetExpired('devnet', 10n * REACHED);
    expect(claim('young')).toBe(true);
  });

  it('are not forgotten because of the height of another network', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    claim('here');
    vi.advanceTimersByTime(LONG_MS);
    forgetExpired('mainnet', 10n * REACHED);
    expect(claim('here')).toBe(false);
  });

  it('of a local chain go when there are many, the oldest first, and none of the last minutes', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const network = 'localnet';
    claim('old', { network });
    vi.advanceTimersByTime(20 * 60_000);
    forgetExpired(network, REACHED);
    expect(claim('old', { network })).toBe(false);

    for (let i = 0; i < 1_500; i += 1) claim(`many ${i.toString()}`, { network });
    forgetExpired(network, REACHED);
    expect(claim('old', { network })).toBe(true);
    expect(claim('many 0', { network })).toBe(false);
  });

  it('are not forgotten because of a height on a local chain, which can begin again', () => {
    claim('local', { network: 'localnet' });
    forgetExpired('localnet', 10n * REACHED);
    expect(claim('local', { network: 'localnet' })).toBe(false);
  });
});
