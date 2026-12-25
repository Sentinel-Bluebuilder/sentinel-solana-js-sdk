// The example that brings unused deposits back into the wallet.
import type { Address, Instruction } from '@solana/kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getDepositsBack } from '../../examples/get-deposits-back.js';
import type { ChannelTerms } from '../../src/sdk/check.js';
import { describeChain, PROGRAM_ID, SETTINGS } from '../support/chain.js';
import { Market } from '../support/market.js';

vi.mock('sentinel-solana-js-sdk/dvpn', () => import('../../src/generated/dvpn/index.js'));
vi.mock('sentinel-solana-js-sdk/dvpn/filters', () => import('../../src/generated/dvpn/filters/index.js'));

const ESCROW = 10_000n;
const GRACE = SETTINGS.channelCloseGraceSeconds;

let market: Market;
let node: Address;
let sent: number;

beforeEach(async () => {
  market = await Market.start();
  node = await market.openNode();
  sent = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function pay(kind: ChannelTerms['kind']): Promise<void> {
  const { address, signer } = market.user;
  const { read, user } = market.chain.sdk;
  vi.setSystemTime(Number(market.chain.now) * 1000);
  const { value } = await read.nodes.fetch(node);
  const terms: ChannelTerms =
    kind === 'voucher' ? { kind, voucherSigner: address } : { kind, maxRatePerHour: value.channelPricePerHour };
  await market.send(
    await user.openChannel(await user.checkChannel({ escrow: ESCROW, node, signer, terms })),
    market.user,
  );
}

function getBack(send?: (instruction: Instruction) => Promise<{ readonly slot: bigint }>): Promise<bigint | undefined> {
  const { read, user } = market.chain.sdk;
  const once = async (instruction: Instruction): Promise<{ readonly slot: bigint }> => {
    await market.send(instruction, market.user);
    sent += 1;
    return { slot: 0n };
  };
  return getDepositsBack({ programId: PROGRAM_ID, read, send: send ?? once, signer: market.user.signer, user });
}

describeChain('T12/get-deposits-back', () => {
  it('one with vouchers comes back after the wait, to the last unit', async () => {
    const { chain, user } = market;
    const before = chain.balanceOf(user.token);
    await pay('voucher');
    expect(chain.balanceOf(user.token)).toBe(before - ESCROW);

    const end = chain.now + BigInt(GRACE);
    expect(await getBack()).toBe(end);
    expect(sent).toBe(1);
    chain.wait(GRACE - 1);
    expect(await getBack()).toBe(end);
    expect(sent).toBe(1);

    // From the very second that it named.
    chain.wait(1);
    expect(await getBack()).toBeUndefined();
    expect(sent).toBe(3);
    expect(chain.balanceOf(user.token)).toBe(before);
  });

  it('one that is paid by time comes back at once, less what was used', async () => {
    const { chain, user } = market;
    const before = chain.balanceOf(user.token);
    await pay('stream');
    expect(await getBack()).toBeUndefined();
    expect(chain.balanceOf(user.token)).toBe(before);
  });

  it('of two it names the time of the first one', async () => {
    const { chain } = market;
    await pay('voucher');
    const first = await getBack();
    chain.wait(10);
    await pay('voucher');
    expect(await getBack()).toBe(first);
  });

  it('it goes on after an error, and does nothing when nothing is there', async () => {
    const { chain, user } = market;
    expect(await getBack()).toBeUndefined();
    expect(sent).toBe(0);

    const before = chain.balanceOf(user.token);
    await pay('voucher');
    await getBack();
    chain.wait(GRACE);
    // The channel is closed, and the app dies before the tokens are in the wallet.
    let calls = 0;
    const dies = async (instruction: Instruction): Promise<{ readonly slot: bigint }> => {
      calls += 1;
      if (calls === 2) throw new Error('died');
      await market.send(instruction, user);
      return { slot: 0n };
    };
    await expect(getBack(dies)).rejects.toThrow('died');
    expect(chain.balanceOf(user.token)).toBe(before - ESCROW);
    expect(await getBack()).toBeUndefined();
    expect(chain.balanceOf(user.token)).toBe(before);
  });
});
