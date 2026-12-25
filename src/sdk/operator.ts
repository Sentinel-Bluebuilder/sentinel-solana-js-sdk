import * as dvpn from '../generated/dvpn/index.js';
import type { Client } from '../program/client.js';
import { batchBuilder, builder, changer, type Build, type BuildBatch, type BuildChange } from './build.js';

/** What somebody who runs nodes or sells plans does. Every function only makes an instruction; a `Sender` sends it. */
export interface Operator {
  readonly closeLease: Build<typeof dvpn.getCloseLeaseInstructionAsync>;
  readonly closeNode: Build<typeof dvpn.getCloseNodeInstructionAsync>;
  readonly closePlan: Build<typeof dvpn.getClosePlanInstruction>;
  readonly closeProvider: Build<typeof dvpn.getCloseProviderInstructionAsync>;
  readonly delistNode: Build<typeof dvpn.getDelistNodeInstruction>;
  readonly delistPlan: Build<typeof dvpn.getDelistPlanInstruction>;
  readonly delistProvider: Build<typeof dvpn.getDelistProviderInstruction>;
  readonly fundLeases: BuildBatch<typeof dvpn.getFundLeasesInstructionAsync>;
  readonly listNode: Build<typeof dvpn.getListNodeInstruction>;
  readonly listPlan: Build<typeof dvpn.getListPlanInstruction>;
  readonly listProvider: Build<typeof dvpn.getListProviderInstruction>;
  readonly openLease: Build<typeof dvpn.getOpenLeaseInstructionAsync>;
  readonly openNode: Build<typeof dvpn.getOpenNodeInstructionAsync>;
  readonly openPlan: Build<typeof dvpn.getOpenPlanInstructionAsync>;
  readonly openProvider: Build<typeof dvpn.getOpenProviderInstructionAsync>;
  readonly redeemChannelStreams: BuildBatch<typeof dvpn.getRedeemChannelStreamsInstructionAsync>;
  readonly redeemChannelVouchers: BuildBatch<typeof dvpn.getRedeemChannelVouchersInstructionAsync>;
  readonly redeemLeaseStreams: BuildBatch<typeof dvpn.getRedeemLeaseStreamsInstructionAsync>;
  readonly redeemLeaseVouchers: BuildBatch<typeof dvpn.getRedeemLeaseVouchersInstructionAsync>;
  readonly startCloseLease: Build<typeof dvpn.getStartCloseLeaseInstructionAsync>;
  readonly sweepNodeFees: BuildBatch<typeof dvpn.getSweepNodeFeesInstructionAsync>;
  readonly sweepProviderFees: BuildBatch<typeof dvpn.getSweepProviderFeesInstructionAsync>;
  readonly updateNode: BuildChange<typeof dvpn.getUpdateNodeInstruction>;
  readonly updatePlan: BuildChange<typeof dvpn.getUpdatePlanInstruction>;
  readonly updateProvider: BuildChange<typeof dvpn.getUpdateProviderInstruction>;
  readonly withdrawNodeBond: Build<typeof dvpn.getWithdrawNodeBondInstructionAsync>;
  readonly withdrawNodeRevenue: Build<typeof dvpn.getWithdrawNodeRevenueInstructionAsync>;
  readonly withdrawProviderBalance: Build<typeof dvpn.getWithdrawProviderBalanceInstructionAsync>;
  readonly withdrawProviderBond: Build<typeof dvpn.getWithdrawProviderBondInstructionAsync>;
  readonly withdrawProviderRevenue: Build<typeof dvpn.getWithdrawProviderRevenueInstructionAsync>;
}

/** Makes the instructions of those who run nodes or sell plans. */
export function newOperator(client: Client): Operator {
  return {
    closeLease: builder(client, dvpn.getCloseLeaseInstructionAsync),
    closeNode: builder(client, dvpn.getCloseNodeInstructionAsync, 'nodeUnbondingRentRecipient'),
    closePlan: builder(client, dvpn.getClosePlanInstruction),
    closeProvider: builder(client, dvpn.getCloseProviderInstructionAsync, 'providerUnbondingRentRecipient'),
    delistNode: builder(client, dvpn.getDelistNodeInstruction),
    delistPlan: builder(client, dvpn.getDelistPlanInstruction),
    delistProvider: builder(client, dvpn.getDelistProviderInstruction),
    fundLeases: batchBuilder(client, 'fund', dvpn.getFundLeasesInstructionAsync),
    listNode: builder(client, dvpn.getListNodeInstruction),
    listPlan: builder(client, dvpn.getListPlanInstruction),
    listProvider: builder(client, dvpn.getListProviderInstruction),
    openLease: builder(client, dvpn.getOpenLeaseInstructionAsync, 'leaseRentRecipient'),
    openNode: builder(client, dvpn.getOpenNodeInstructionAsync, 'nodeRentRecipient'),
    openPlan: builder(client, dvpn.getOpenPlanInstructionAsync, 'planRentRecipient'),
    openProvider: builder(client, dvpn.getOpenProviderInstructionAsync, 'providerRentRecipient'),
    redeemChannelStreams: batchBuilder(client, 'redeemStreams', dvpn.getRedeemChannelStreamsInstructionAsync),
    redeemChannelVouchers: batchBuilder(client, 'redeemVouchers', dvpn.getRedeemChannelVouchersInstructionAsync),
    redeemLeaseStreams: batchBuilder(client, 'redeemStreams', dvpn.getRedeemLeaseStreamsInstructionAsync),
    redeemLeaseVouchers: batchBuilder(client, 'redeemVouchers', dvpn.getRedeemLeaseVouchersInstructionAsync),
    startCloseLease: builder(client, dvpn.getStartCloseLeaseInstructionAsync),
    sweepNodeFees: batchBuilder(client, 'sweep', dvpn.getSweepNodeFeesInstructionAsync),
    sweepProviderFees: batchBuilder(client, 'sweep', dvpn.getSweepProviderFeesInstructionAsync),
    updateNode: changer(client, dvpn.getUpdateNodeInstruction, {
      others: { grant: true, node: true, signer: true },
      unchanged: {
        country: null,
        prices: null,
        protocols: null,
        uri: null,
      },
    }),
    updatePlan: changer(client, dvpn.getUpdatePlanInstruction, {
      others: { grant: true, plan: true, provider: true, signer: true },
      unchanged: {
        dataCapGb: null,
        durationSeconds: null,
        maxConnections: null,
        price: null,
      },
    }),
    updateProvider: changer(client, dvpn.getUpdateProviderInstruction, {
      others: { grant: true, provider: true, signer: true },
      unchanged: { uri: null },
    }),
    withdrawNodeBond: builder(client, dvpn.getWithdrawNodeBondInstructionAsync),
    withdrawNodeRevenue: builder(client, dvpn.getWithdrawNodeRevenueInstructionAsync),
    withdrawProviderBalance: builder(client, dvpn.getWithdrawProviderBalanceInstructionAsync),
    withdrawProviderBond: builder(client, dvpn.getWithdrawProviderBondInstructionAsync),
    withdrawProviderRevenue: builder(client, dvpn.getWithdrawProviderRevenueInstructionAsync),
  };
}
