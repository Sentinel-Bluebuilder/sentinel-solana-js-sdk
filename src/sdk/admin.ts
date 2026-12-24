import * as dvpn from '../generated/dvpn/index.js';
import type { Client } from '../program/client.js';
import { builder, type Build } from './build.js';

/** What the authority of the program does. Every function only makes an instruction; a `Sender` sends it. */
export interface Admin {
  readonly acceptAuthority: Build<typeof dvpn.getAcceptAuthorityInstructionAsync>;
  readonly initializeConfig: Build<typeof dvpn.getInitializeConfigInstructionAsync>;
  readonly proposeAuthority: Build<typeof dvpn.getProposeAuthorityInstructionAsync>;
  readonly setParams: Build<typeof dvpn.getSetParamsInstructionAsync>;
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
    setParams: builder(client, dvpn.getSetParamsInstructionAsync),
    setPausedMask: builder(client, dvpn.getSetPausedMaskInstructionAsync),
    setTreasury: builder(client, dvpn.getSetTreasuryInstructionAsync),
    sweepConfigFees: builder(client, dvpn.getSweepConfigFeesInstructionAsync),
  };
}
