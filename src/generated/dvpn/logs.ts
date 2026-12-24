// Written by tools/generate.mjs. Do not edit.
import { containsBytes, type ReadonlyUint8Array } from '@solana/kit';

import {
  AUTHORITY_ACCEPTED_EVENT_DISCRIMINATOR,
  getAuthorityAcceptedEventDecoder,
  type AuthorityAcceptedEvent,
  AUTHORITY_PROPOSED_EVENT_DISCRIMINATOR,
  getAuthorityProposedEventDecoder,
  type AuthorityProposedEvent,
  CHANNEL_CLOSE_STARTED_EVENT_DISCRIMINATOR,
  getChannelCloseStartedEventDecoder,
  type ChannelCloseStartedEvent,
  CHANNEL_CLOSED_EVENT_DISCRIMINATOR,
  getChannelClosedEventDecoder,
  type ChannelClosedEvent,
  CHANNEL_FUNDED_EVENT_DISCRIMINATOR,
  getChannelFundedEventDecoder,
  type ChannelFundedEvent,
  CHANNEL_OPENED_EVENT_DISCRIMINATOR,
  getChannelOpenedEventDecoder,
  type ChannelOpenedEvent,
  CHANNEL_STREAM_REDEEMED_EVENT_DISCRIMINATOR,
  getChannelStreamRedeemedEventDecoder,
  type ChannelStreamRedeemedEvent,
  CHANNEL_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR,
  getChannelVoucherRedeemedEventDecoder,
  type ChannelVoucherRedeemedEvent,
  CONFIG_FEES_SWEPT_EVENT_DISCRIMINATOR,
  getConfigFeesSweptEventDecoder,
  type ConfigFeesSweptEvent,
  CONFIG_INITIALIZED_EVENT_DISCRIMINATOR,
  getConfigInitializedEventDecoder,
  type ConfigInitializedEvent,
  GRANT_CLOSED_EVENT_DISCRIMINATOR,
  getGrantClosedEventDecoder,
  type GrantClosedEvent,
  GRANT_OPENED_EVENT_DISCRIMINATOR,
  getGrantOpenedEventDecoder,
  type GrantOpenedEvent,
  GRANT_UPDATED_EVENT_DISCRIMINATOR,
  getGrantUpdatedEventDecoder,
  type GrantUpdatedEvent,
  GRANT_USED_EVENT_DISCRIMINATOR,
  getGrantUsedEventDecoder,
  type GrantUsedEvent,
  LEASE_CLOSE_STARTED_EVENT_DISCRIMINATOR,
  getLeaseCloseStartedEventDecoder,
  type LeaseCloseStartedEvent,
  LEASE_CLOSED_EVENT_DISCRIMINATOR,
  getLeaseClosedEventDecoder,
  type LeaseClosedEvent,
  LEASE_FUNDED_EVENT_DISCRIMINATOR,
  getLeaseFundedEventDecoder,
  type LeaseFundedEvent,
  LEASE_OPENED_EVENT_DISCRIMINATOR,
  getLeaseOpenedEventDecoder,
  type LeaseOpenedEvent,
  LEASE_STREAM_REDEEMED_EVENT_DISCRIMINATOR,
  getLeaseStreamRedeemedEventDecoder,
  type LeaseStreamRedeemedEvent,
  LEASE_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR,
  getLeaseVoucherRedeemedEventDecoder,
  type LeaseVoucherRedeemedEvent,
  NODE_BOND_WITHDRAWN_EVENT_DISCRIMINATOR,
  getNodeBondWithdrawnEventDecoder,
  type NodeBondWithdrawnEvent,
  NODE_CLOSED_EVENT_DISCRIMINATOR,
  getNodeClosedEventDecoder,
  type NodeClosedEvent,
  NODE_DELISTED_EVENT_DISCRIMINATOR,
  getNodeDelistedEventDecoder,
  type NodeDelistedEvent,
  NODE_FEES_SWEPT_EVENT_DISCRIMINATOR,
  getNodeFeesSweptEventDecoder,
  type NodeFeesSweptEvent,
  NODE_LISTED_EVENT_DISCRIMINATOR,
  getNodeListedEventDecoder,
  type NodeListedEvent,
  NODE_OPENED_EVENT_DISCRIMINATOR,
  getNodeOpenedEventDecoder,
  type NodeOpenedEvent,
  NODE_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR,
  getNodeRevenueWithdrawnEventDecoder,
  type NodeRevenueWithdrawnEvent,
  NODE_UPDATED_EVENT_DISCRIMINATOR,
  getNodeUpdatedEventDecoder,
  type NodeUpdatedEvent,
  PARAMS_SET_EVENT_DISCRIMINATOR,
  getParamsSetEventDecoder,
  type ParamsSetEvent,
  PAUSED_MASK_SET_EVENT_DISCRIMINATOR,
  getPausedMaskSetEventDecoder,
  type PausedMaskSetEvent,
  PLAN_CLOSED_EVENT_DISCRIMINATOR,
  getPlanClosedEventDecoder,
  type PlanClosedEvent,
  PLAN_DELISTED_EVENT_DISCRIMINATOR,
  getPlanDelistedEventDecoder,
  type PlanDelistedEvent,
  PLAN_LISTED_EVENT_DISCRIMINATOR,
  getPlanListedEventDecoder,
  type PlanListedEvent,
  PLAN_OPENED_EVENT_DISCRIMINATOR,
  getPlanOpenedEventDecoder,
  type PlanOpenedEvent,
  PLAN_UPDATED_EVENT_DISCRIMINATOR,
  getPlanUpdatedEventDecoder,
  type PlanUpdatedEvent,
  PROVIDER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR,
  getProviderBalanceWithdrawnEventDecoder,
  type ProviderBalanceWithdrawnEvent,
  PROVIDER_BOND_WITHDRAWN_EVENT_DISCRIMINATOR,
  getProviderBondWithdrawnEventDecoder,
  type ProviderBondWithdrawnEvent,
  PROVIDER_CLOSED_EVENT_DISCRIMINATOR,
  getProviderClosedEventDecoder,
  type ProviderClosedEvent,
  PROVIDER_DELISTED_EVENT_DISCRIMINATOR,
  getProviderDelistedEventDecoder,
  type ProviderDelistedEvent,
  PROVIDER_FEES_SWEPT_EVENT_DISCRIMINATOR,
  getProviderFeesSweptEventDecoder,
  type ProviderFeesSweptEvent,
  PROVIDER_LISTED_EVENT_DISCRIMINATOR,
  getProviderListedEventDecoder,
  type ProviderListedEvent,
  PROVIDER_OPENED_EVENT_DISCRIMINATOR,
  getProviderOpenedEventDecoder,
  type ProviderOpenedEvent,
  PROVIDER_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR,
  getProviderRevenueWithdrawnEventDecoder,
  type ProviderRevenueWithdrawnEvent,
  PROVIDER_UPDATED_EVENT_DISCRIMINATOR,
  getProviderUpdatedEventDecoder,
  type ProviderUpdatedEvent,
  SUBSCRIPTION_CLOSED_EVENT_DISCRIMINATOR,
  getSubscriptionClosedEventDecoder,
  type SubscriptionClosedEvent,
  SUBSCRIPTION_OPENED_EVENT_DISCRIMINATOR,
  getSubscriptionOpenedEventDecoder,
  type SubscriptionOpenedEvent,
  TREASURY_SET_EVENT_DISCRIMINATOR,
  getTreasurySetEventDecoder,
  type TreasurySetEvent,
  USER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR,
  getUserBalanceWithdrawnEventDecoder,
  type UserBalanceWithdrawnEvent,
  USER_CREATED_EVENT_DISCRIMINATOR,
  getUserCreatedEventDecoder,
  type UserCreatedEvent,
} from './events/index.js';

/** An event of the program, with its name. */
export type ParsedDvpnEvent =
  | { readonly data: AuthorityAcceptedEvent; readonly name: 'AuthorityAccepted' }
  | { readonly data: AuthorityProposedEvent; readonly name: 'AuthorityProposed' }
  | { readonly data: ChannelCloseStartedEvent; readonly name: 'ChannelCloseStarted' }
  | { readonly data: ChannelClosedEvent; readonly name: 'ChannelClosed' }
  | { readonly data: ChannelFundedEvent; readonly name: 'ChannelFunded' }
  | { readonly data: ChannelOpenedEvent; readonly name: 'ChannelOpened' }
  | { readonly data: ChannelStreamRedeemedEvent; readonly name: 'ChannelStreamRedeemed' }
  | { readonly data: ChannelVoucherRedeemedEvent; readonly name: 'ChannelVoucherRedeemed' }
  | { readonly data: ConfigFeesSweptEvent; readonly name: 'ConfigFeesSwept' }
  | { readonly data: ConfigInitializedEvent; readonly name: 'ConfigInitialized' }
  | { readonly data: GrantClosedEvent; readonly name: 'GrantClosed' }
  | { readonly data: GrantOpenedEvent; readonly name: 'GrantOpened' }
  | { readonly data: GrantUpdatedEvent; readonly name: 'GrantUpdated' }
  | { readonly data: GrantUsedEvent; readonly name: 'GrantUsed' }
  | { readonly data: LeaseCloseStartedEvent; readonly name: 'LeaseCloseStarted' }
  | { readonly data: LeaseClosedEvent; readonly name: 'LeaseClosed' }
  | { readonly data: LeaseFundedEvent; readonly name: 'LeaseFunded' }
  | { readonly data: LeaseOpenedEvent; readonly name: 'LeaseOpened' }
  | { readonly data: LeaseStreamRedeemedEvent; readonly name: 'LeaseStreamRedeemed' }
  | { readonly data: LeaseVoucherRedeemedEvent; readonly name: 'LeaseVoucherRedeemed' }
  | { readonly data: NodeBondWithdrawnEvent; readonly name: 'NodeBondWithdrawn' }
  | { readonly data: NodeClosedEvent; readonly name: 'NodeClosed' }
  | { readonly data: NodeDelistedEvent; readonly name: 'NodeDelisted' }
  | { readonly data: NodeFeesSweptEvent; readonly name: 'NodeFeesSwept' }
  | { readonly data: NodeListedEvent; readonly name: 'NodeListed' }
  | { readonly data: NodeOpenedEvent; readonly name: 'NodeOpened' }
  | { readonly data: NodeRevenueWithdrawnEvent; readonly name: 'NodeRevenueWithdrawn' }
  | { readonly data: NodeUpdatedEvent; readonly name: 'NodeUpdated' }
  | { readonly data: ParamsSetEvent; readonly name: 'ParamsSet' }
  | { readonly data: PausedMaskSetEvent; readonly name: 'PausedMaskSet' }
  | { readonly data: PlanClosedEvent; readonly name: 'PlanClosed' }
  | { readonly data: PlanDelistedEvent; readonly name: 'PlanDelisted' }
  | { readonly data: PlanListedEvent; readonly name: 'PlanListed' }
  | { readonly data: PlanOpenedEvent; readonly name: 'PlanOpened' }
  | { readonly data: PlanUpdatedEvent; readonly name: 'PlanUpdated' }
  | { readonly data: ProviderBalanceWithdrawnEvent; readonly name: 'ProviderBalanceWithdrawn' }
  | { readonly data: ProviderBondWithdrawnEvent; readonly name: 'ProviderBondWithdrawn' }
  | { readonly data: ProviderClosedEvent; readonly name: 'ProviderClosed' }
  | { readonly data: ProviderDelistedEvent; readonly name: 'ProviderDelisted' }
  | { readonly data: ProviderFeesSweptEvent; readonly name: 'ProviderFeesSwept' }
  | { readonly data: ProviderListedEvent; readonly name: 'ProviderListed' }
  | { readonly data: ProviderOpenedEvent; readonly name: 'ProviderOpened' }
  | { readonly data: ProviderRevenueWithdrawnEvent; readonly name: 'ProviderRevenueWithdrawn' }
  | { readonly data: ProviderUpdatedEvent; readonly name: 'ProviderUpdated' }
  | { readonly data: SubscriptionClosedEvent; readonly name: 'SubscriptionClosed' }
  | { readonly data: SubscriptionOpenedEvent; readonly name: 'SubscriptionOpened' }
  | { readonly data: TreasurySetEvent; readonly name: 'TreasurySet' }
  | { readonly data: UserBalanceWithdrawnEvent; readonly name: 'UserBalanceWithdrawn' }
  | { readonly data: UserCreatedEvent; readonly name: 'UserCreated' };

/** Decodes the bytes of any event; undefined for one that this version does not know. */
export function parseDvpnEvent(data: ReadonlyUint8Array): ParsedDvpnEvent | undefined {
  if (containsBytes(data, AUTHORITY_ACCEPTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getAuthorityAcceptedEventDecoder().decode(data), name: 'AuthorityAccepted' };
  }
  if (containsBytes(data, AUTHORITY_PROPOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getAuthorityProposedEventDecoder().decode(data), name: 'AuthorityProposed' };
  }
  if (containsBytes(data, CHANNEL_CLOSE_STARTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelCloseStartedEventDecoder().decode(data), name: 'ChannelCloseStarted' };
  }
  if (containsBytes(data, CHANNEL_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelClosedEventDecoder().decode(data), name: 'ChannelClosed' };
  }
  if (containsBytes(data, CHANNEL_FUNDED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelFundedEventDecoder().decode(data), name: 'ChannelFunded' };
  }
  if (containsBytes(data, CHANNEL_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelOpenedEventDecoder().decode(data), name: 'ChannelOpened' };
  }
  if (containsBytes(data, CHANNEL_STREAM_REDEEMED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelStreamRedeemedEventDecoder().decode(data), name: 'ChannelStreamRedeemed' };
  }
  if (containsBytes(data, CHANNEL_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getChannelVoucherRedeemedEventDecoder().decode(data), name: 'ChannelVoucherRedeemed' };
  }
  if (containsBytes(data, CONFIG_FEES_SWEPT_EVENT_DISCRIMINATOR, 0)) {
    return { data: getConfigFeesSweptEventDecoder().decode(data), name: 'ConfigFeesSwept' };
  }
  if (containsBytes(data, CONFIG_INITIALIZED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getConfigInitializedEventDecoder().decode(data), name: 'ConfigInitialized' };
  }
  if (containsBytes(data, GRANT_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getGrantClosedEventDecoder().decode(data), name: 'GrantClosed' };
  }
  if (containsBytes(data, GRANT_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getGrantOpenedEventDecoder().decode(data), name: 'GrantOpened' };
  }
  if (containsBytes(data, GRANT_UPDATED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getGrantUpdatedEventDecoder().decode(data), name: 'GrantUpdated' };
  }
  if (containsBytes(data, GRANT_USED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getGrantUsedEventDecoder().decode(data), name: 'GrantUsed' };
  }
  if (containsBytes(data, LEASE_CLOSE_STARTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseCloseStartedEventDecoder().decode(data), name: 'LeaseCloseStarted' };
  }
  if (containsBytes(data, LEASE_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseClosedEventDecoder().decode(data), name: 'LeaseClosed' };
  }
  if (containsBytes(data, LEASE_FUNDED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseFundedEventDecoder().decode(data), name: 'LeaseFunded' };
  }
  if (containsBytes(data, LEASE_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseOpenedEventDecoder().decode(data), name: 'LeaseOpened' };
  }
  if (containsBytes(data, LEASE_STREAM_REDEEMED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseStreamRedeemedEventDecoder().decode(data), name: 'LeaseStreamRedeemed' };
  }
  if (containsBytes(data, LEASE_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getLeaseVoucherRedeemedEventDecoder().decode(data), name: 'LeaseVoucherRedeemed' };
  }
  if (containsBytes(data, NODE_BOND_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeBondWithdrawnEventDecoder().decode(data), name: 'NodeBondWithdrawn' };
  }
  if (containsBytes(data, NODE_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeClosedEventDecoder().decode(data), name: 'NodeClosed' };
  }
  if (containsBytes(data, NODE_DELISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeDelistedEventDecoder().decode(data), name: 'NodeDelisted' };
  }
  if (containsBytes(data, NODE_FEES_SWEPT_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeFeesSweptEventDecoder().decode(data), name: 'NodeFeesSwept' };
  }
  if (containsBytes(data, NODE_LISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeListedEventDecoder().decode(data), name: 'NodeListed' };
  }
  if (containsBytes(data, NODE_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeOpenedEventDecoder().decode(data), name: 'NodeOpened' };
  }
  if (containsBytes(data, NODE_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeRevenueWithdrawnEventDecoder().decode(data), name: 'NodeRevenueWithdrawn' };
  }
  if (containsBytes(data, NODE_UPDATED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getNodeUpdatedEventDecoder().decode(data), name: 'NodeUpdated' };
  }
  if (containsBytes(data, PARAMS_SET_EVENT_DISCRIMINATOR, 0)) {
    return { data: getParamsSetEventDecoder().decode(data), name: 'ParamsSet' };
  }
  if (containsBytes(data, PAUSED_MASK_SET_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPausedMaskSetEventDecoder().decode(data), name: 'PausedMaskSet' };
  }
  if (containsBytes(data, PLAN_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPlanClosedEventDecoder().decode(data), name: 'PlanClosed' };
  }
  if (containsBytes(data, PLAN_DELISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPlanDelistedEventDecoder().decode(data), name: 'PlanDelisted' };
  }
  if (containsBytes(data, PLAN_LISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPlanListedEventDecoder().decode(data), name: 'PlanListed' };
  }
  if (containsBytes(data, PLAN_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPlanOpenedEventDecoder().decode(data), name: 'PlanOpened' };
  }
  if (containsBytes(data, PLAN_UPDATED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getPlanUpdatedEventDecoder().decode(data), name: 'PlanUpdated' };
  }
  if (containsBytes(data, PROVIDER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderBalanceWithdrawnEventDecoder().decode(data), name: 'ProviderBalanceWithdrawn' };
  }
  if (containsBytes(data, PROVIDER_BOND_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderBondWithdrawnEventDecoder().decode(data), name: 'ProviderBondWithdrawn' };
  }
  if (containsBytes(data, PROVIDER_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderClosedEventDecoder().decode(data), name: 'ProviderClosed' };
  }
  if (containsBytes(data, PROVIDER_DELISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderDelistedEventDecoder().decode(data), name: 'ProviderDelisted' };
  }
  if (containsBytes(data, PROVIDER_FEES_SWEPT_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderFeesSweptEventDecoder().decode(data), name: 'ProviderFeesSwept' };
  }
  if (containsBytes(data, PROVIDER_LISTED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderListedEventDecoder().decode(data), name: 'ProviderListed' };
  }
  if (containsBytes(data, PROVIDER_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderOpenedEventDecoder().decode(data), name: 'ProviderOpened' };
  }
  if (containsBytes(data, PROVIDER_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderRevenueWithdrawnEventDecoder().decode(data), name: 'ProviderRevenueWithdrawn' };
  }
  if (containsBytes(data, PROVIDER_UPDATED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getProviderUpdatedEventDecoder().decode(data), name: 'ProviderUpdated' };
  }
  if (containsBytes(data, SUBSCRIPTION_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getSubscriptionClosedEventDecoder().decode(data), name: 'SubscriptionClosed' };
  }
  if (containsBytes(data, SUBSCRIPTION_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getSubscriptionOpenedEventDecoder().decode(data), name: 'SubscriptionOpened' };
  }
  if (containsBytes(data, TREASURY_SET_EVENT_DISCRIMINATOR, 0)) {
    return { data: getTreasurySetEventDecoder().decode(data), name: 'TreasurySet' };
  }
  if (containsBytes(data, USER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return { data: getUserBalanceWithdrawnEventDecoder().decode(data), name: 'UserBalanceWithdrawn' };
  }
  if (containsBytes(data, USER_CREATED_EVENT_DISCRIMINATOR, 0)) {
    return { data: getUserCreatedEventDecoder().decode(data), name: 'UserCreated' };
  }
  return undefined;
}
