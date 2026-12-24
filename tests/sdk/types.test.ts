/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment, @typescript-eslint/no-meaningless-void-operator --
   this file holds wrong code on purpose */
// The compiler is the test: `tsc` fails when a line marked with @ts-expect-error compiles.
import { describe, expect, it } from 'vitest';

import type { Address, TransactionSigner } from '@solana/kit';

import type { ChannelPlan, ChannelQuery } from '../../src/sdk/check.js';
import type { Sentinel } from '../../src/sdk/sdk.js';
import { termsOf, type ChannelPrices } from '../../src/session/session.js';

type Never = (
  sdk: Sentinel,
  node: Address,
  signer: TransactionSigner,
  plan: ChannelPlan,
  prices: ChannelPrices,
) => void;

const wrong: Record<string, Never> = {
  'T14/bigint-only': (sdk, node, signer) => {
    const query: Omit<ChannelQuery, 'escrow'> = { node, signer, terms: { kind: 'voucher', voucherSigner: node } };
    // @ts-expect-error -- a number loses digits above 2^53
    void sdk.user.checkChannel({ ...query, escrow: 1000 });
  },
  'T14/unchecked-payment': (sdk, _node, _signer, plan) => {
    // @ts-expect-error -- paying needs what a check gives
    void sdk.user.openChannel(plan);
    // @ts-expect-error -- and only a check makes one
    void sdk.user.openChannel({ plan });
  },
  'T14/wrong-audience': (sdk) => {
    // @ts-expect-error -- a user runs no node
    void sdk.user.openNode;
    // @ts-expect-error -- an operator does not govern
    void sdk.operator.setParams;
  },
  'T14/unknown-change': (sdk, node, signer) => {
    // @ts-expect-error -- a wrong name must not pass as "nothing changes"
    void sdk.operator.updateNode({ node, price: 1n, signer });
    // @ts-expect-error -- and what the instruction needs cannot be left out
    void sdk.operator.updateNode({ signer, uri: null });
  },
  'T14/wrong-unit': (_sdk, _node, _signer, _plan, prices) => {
    // @ts-expect-error -- a price does not say what it is for
    void termsOf(prices.channelPricePerHour, prices);
    // @ts-expect-error -- nothing is sold by the day
    void termsOf('per_day', prices);
    // @ts-expect-error -- the price of a lease is not the price of a channel
    void termsOf('per_hour', { leasePricePerHour: 1n });
  },
};

describe('T14/compiler', () => {
  it('has a case for each rule', () => {
    expect(Object.keys(wrong)).toHaveLength(5);
  });
});
