import type { Instruction } from '@solana/kit';
import { getAddressFromResolvedInstructionAccount } from '@solana/program-client-core';

import * as dvpn from '../generated/dvpn/index.js';
import type { Client } from '../program/client.js';
import { batchBuilder, builder, changer, type Build, type BuildBatch, type BuildChange } from './build.js';
import { checkChannel, checkSubscription, checkSubscriptionEnded } from './check.js';
import type {
  ChannelPlan,
  ChannelQuery,
  Checked,
  CloseSubscriptionOptions,
  SubscriptionPlan,
  SubscriptionQuery,
} from './check.js';

/** What somebody who uses the network does. Every function only makes an instruction; a `Sender` sends it. */
export interface User {
  /** Call it first: opening takes only what this gives. It throws a `CheckError` when a payment makes no sense now. */
  readonly checkChannel: (query: ChannelQuery) => Promise<Checked<ChannelPlan>>;
  /** Call it first: opening takes only what this gives. It throws a `CheckError` when a payment makes no sense now. */
  readonly checkSubscription: (query: SubscriptionQuery) => Promise<Checked<SubscriptionPlan>>;
  /**
   * Closes a stream channel at any time; the node gets what is due until then. A voucher channel has to be started with
   * `startCloseChannel` and closes after the waiting time of the program. What is left goes to the balance of the owner.
   */
  readonly closeChannel: Build<typeof dvpn.getCloseChannelInstructionAsync>;
  readonly closeGrant: Build<typeof dvpn.getCloseGrantInstruction>;
  /**
   * It throws a `CheckError` while the subscription is running, because closing gives nothing of the price back:
   * `evenIfRunning` closes it all the same. The time of the chain decides, not the clock of this computer.
   */
  readonly closeSubscription: (
    input: CloseSubscriptionOptions & Parameters<Build<typeof dvpn.getCloseSubscriptionInstruction>>[0],
  ) => Promise<Instruction>;
  readonly fundChannels: BuildBatch<typeof dvpn.getFundChannelsInstructionAsync>;
  readonly openChannel: (checked: Checked<ChannelPlan>) => Promise<Instruction>;
  readonly openGrant: Build<typeof dvpn.getOpenGrantInstructionAsync>;
  readonly openSubscription: (checked: Checked<SubscriptionPlan>) => Promise<Instruction>;
  readonly startCloseChannel: Build<typeof dvpn.getStartCloseChannelInstructionAsync>;
  readonly updateGrant: BuildChange<typeof dvpn.getUpdateGrantInstruction>;
  readonly withdrawBalance: Build<typeof dvpn.getWithdrawUserBalanceInstructionAsync>;
}

/** Makes the instructions and the checks of those who use nodes. */
export function newUser(client: Client): User {
  const openChannel = builder(client, dvpn.getOpenChannelInstructionAsync, 'channelRentRecipient', 'userRentRecipient');
  return {
    checkChannel: (query) => checkChannel(client, query),
    checkSubscription: (query) => checkSubscription(client, query),
    closeChannel: builder(client, dvpn.getCloseChannelInstructionAsync),
    closeGrant: builder(client, dvpn.getCloseGrantInstruction),
    closeSubscription: subscriptionCloser(client, dvpn.getCloseSubscriptionInstruction),
    fundChannels: batchBuilder(client, 'fund', dvpn.getFundChannelsInstructionAsync),
    openChannel: ({ plan: { grant, ...plan } }) => openChannel({ ...plan, ...(grant && { grant }) }),
    openGrant: builder(client, dvpn.getOpenGrantInstructionAsync, 'grantRentRecipient'),
    openSubscription: ({ plan }) => openSubscription(client, plan),
    startCloseChannel: builder(client, dvpn.getStartCloseChannelInstructionAsync),
    updateGrant: changer(client, dvpn.getUpdateGrantInstruction, {
      others: { grant: true, signer: true },
      unchanged: {
        allowance: null,
        expiresAt: null,
        permissions: null,
      },
    }),
    withdrawBalance: builder(client, dvpn.getWithdrawUserBalanceInstructionAsync),
  };
}

async function openSubscription(
  client: Client,
  { grant, owner, plan: { address, value }, rentPayer, signer }: SubscriptionPlan,
): Promise<Instruction> {
  const { dataCapGb, durationSeconds, maxConnections, price, provider } = value;
  const { mint, programId } = client.network;
  // Without a price no token moves. An owner who never had tokens has no account to name, and the program would refuse.
  const payment = price > 0n && {
    mint,
    ownerToken: await client.associatedTokenAddress(owner),
    vault: await client.vaultAddress(),
  };
  return dvpn.getOpenSubscriptionInstructionAsync(
    {
      expectedDataCapGb: dataCapGb,
      expectedDurationSeconds: durationSeconds,
      expectedMaxConnections: maxConnections,
      expectedPrice: price,
      owner,
      plan: address,
      provider,
      rentPayer,
      signer,
      subscriptionRentRecipient: rentPayer.address,
      ...(grant && { grant }),
      ...payment,
    },
    { programAddress: programId },
  );
}

function subscriptionCloser(
  client: Client,
  build: typeof dvpn.getCloseSubscriptionInstruction,
): User['closeSubscription'] {
  const close = builder(client, build);
  return async ({ evenIfRunning, minContextSlot, signal, ...input }) => {
    if (evenIfRunning !== true) {
      const subscription = getAddressFromResolvedInstructionAccount('subscription', input.subscription);
      await checkSubscriptionEnded(client, subscription, { minContextSlot, signal });
    }
    return close(input);
  };
}
