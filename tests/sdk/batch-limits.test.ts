// How many accounts one instruction takes. Above that the chain refuses the whole transaction.
import { address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { BatchTooLargeError, newSentinel, sortedUniqueSubjects } from '../../src/index.js';
import { blockhashOf } from '../support/fake-rpc.js';

const MINT = address(blockhashOf(200));
const network = { mint: MINT, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } as const;
const { operator, user } = newSentinel({ network, rpc: {} as never });

describe('T1/batch-limits', () => {
  it.each([
    ['fundChannels', user.fundChannels, 50],
    ['fundLeases', operator.fundLeases, 50],
    ['redeemChannelStreams', operator.redeemChannelStreams, 29],
    ['redeemChannelVouchers', operator.redeemChannelVouchers, 9],
    ['redeemLeaseStreams', operator.redeemLeaseStreams, 29],
    ['redeemLeaseVouchers', operator.redeemLeaseVouchers, 9],
    ['sweepNodeFees', operator.sweepNodeFees, 55],
    ['sweepProviderFees', operator.sweepProviderFees, 55],
  ] as const)('%s', async (_, build, most) => {
    const subjects = sortedUniqueSubjects(Array.from({ length: most + 1 }, (__, i) => address(blockhashOf(i + 1))));
    const call = (build as (input: object) => Promise<unknown>)({ subjects });
    await expect(call).rejects.toThrow(new BatchTooLargeError(most + 1, most));
  });
});
