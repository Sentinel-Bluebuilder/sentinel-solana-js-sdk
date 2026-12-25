import * as dvpn from '../generated/dvpn/index.js';
import type { Client } from '../program/client.js';
import { builder, changer, type Build, type BuildChange } from './build.js';

/** What the authority of the program does. Every function only makes an instruction; a `Sender` sends it. */
export interface Admin {
  readonly acceptAuthority: Build<typeof dvpn.getAcceptAuthorityInstructionAsync>;
  readonly initializeConfig: Build<typeof dvpn.getInitializeConfigInstructionAsync>;
  readonly proposeAuthority: Build<typeof dvpn.getProposeAuthorityInstructionAsync>;
  readonly setParams: BuildChange<typeof dvpn.getSetParamsInstructionAsync>;
  readonly setPausedMask: Build<typeof dvpn.getSetPausedMaskInstructionAsync>;
  readonly setTreasury: Build<typeof dvpn.getSetTreasuryInstructionAsync>;
  readonly sweepConfigFees: Build<typeof dvpn.getSweepConfigFeesInstructionAsync>;
}

/** Makes the instructions of those who govern the program. */
export function newAdmin(client: Client): Admin {
  return {
    acceptAuthority: builder(client, dvpn.getAcceptAuthorityInstructionAsync),
    initializeConfig: builder(client, dvpn.getInitializeConfigInstructionAsync),
    proposeAuthority: builder(client, dvpn.getProposeAuthorityInstructionAsync),
    setParams: changer(client, dvpn.getSetParamsInstructionAsync, {
      others: { authority: true, config: true },
      unchanged: {
        channelCloseGraceSeconds: null,
        feeBps: null,
        leaseCloseGraceSeconds: null,
        minNodeBond: null,
        minProviderBond: null,
        nodeListingTtlSeconds: null,
        unbondingSeconds: null,
      },
    }),
    setPausedMask: builder(client, dvpn.getSetPausedMaskInstructionAsync),
    setTreasury: builder(client, dvpn.getSetTreasuryInstructionAsync),
    sweepConfigFees: builder(client, dvpn.getSweepConfigFeesInstructionAsync),
  };
}
