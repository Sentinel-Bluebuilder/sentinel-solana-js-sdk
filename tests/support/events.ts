// The events that a real program wrote, each read twice: by the parser for any event, and by its own.
import type { Address, ReadonlyUint8Array } from '@solana/kit';
import { expect } from 'vitest';

import { parseEvents, type EventParser } from '../../src/core/logs.js';
import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';

interface Named {
  readonly data: object;
  readonly name: string;
}

/** The parser of each event by its name. The compiler refuses a table that leaves one out. */
type OwnParsers<TEvent extends Named> = {
  readonly [E in TEvent as E['name']]: (data: ReadonlyUint8Array) => E['data'];
};

/** Which program wrote the events, and how they are read. */
interface EventSource<TEvent extends Named> {
  readonly own: OwnParsers<TEvent>;
  readonly parse: EventParser<TEvent>;
  readonly programId: Address;
}

export const DISTRIBUTOR_PARSERS: OwnParsers<distributor.ParsedDistributorEvent> = {
  LeafClaimed: (data) => distributor.parseLeafClaimedEvent(data),
  VestedWithdrawn: (data) => distributor.parseVestedWithdrawnEvent(data),
};

export const DVPN_PARSERS: OwnParsers<dvpn.ParsedDvpnEvent> = {
  AuthorityAccepted: (data) => dvpn.parseAuthorityAcceptedEvent(data),
  AuthorityProposed: (data) => dvpn.parseAuthorityProposedEvent(data),
  ChannelCloseStarted: (data) => dvpn.parseChannelCloseStartedEvent(data),
  ChannelClosed: (data) => dvpn.parseChannelClosedEvent(data),
  ChannelFunded: (data) => dvpn.parseChannelFundedEvent(data),
  ChannelOpened: (data) => dvpn.parseChannelOpenedEvent(data),
  ChannelStreamRedeemed: (data) => dvpn.parseChannelStreamRedeemedEvent(data),
  ChannelVoucherRedeemed: (data) => dvpn.parseChannelVoucherRedeemedEvent(data),
  ConfigFeesSwept: (data) => dvpn.parseConfigFeesSweptEvent(data),
  ConfigInitialized: (data) => dvpn.parseConfigInitializedEvent(data),
  GrantClosed: (data) => dvpn.parseGrantClosedEvent(data),
  GrantOpened: (data) => dvpn.parseGrantOpenedEvent(data),
  GrantUpdated: (data) => dvpn.parseGrantUpdatedEvent(data),
  GrantUsed: (data) => dvpn.parseGrantUsedEvent(data),
  LeaseCloseStarted: (data) => dvpn.parseLeaseCloseStartedEvent(data),
  LeaseClosed: (data) => dvpn.parseLeaseClosedEvent(data),
  LeaseFunded: (data) => dvpn.parseLeaseFundedEvent(data),
  LeaseOpened: (data) => dvpn.parseLeaseOpenedEvent(data),
  LeaseStreamRedeemed: (data) => dvpn.parseLeaseStreamRedeemedEvent(data),
  LeaseVoucherRedeemed: (data) => dvpn.parseLeaseVoucherRedeemedEvent(data),
  NodeBondWithdrawn: (data) => dvpn.parseNodeBondWithdrawnEvent(data),
  NodeClosed: (data) => dvpn.parseNodeClosedEvent(data),
  NodeDelisted: (data) => dvpn.parseNodeDelistedEvent(data),
  NodeFeesSwept: (data) => dvpn.parseNodeFeesSweptEvent(data),
  NodeListed: (data) => dvpn.parseNodeListedEvent(data),
  NodeOpened: (data) => dvpn.parseNodeOpenedEvent(data),
  NodeRevenueWithdrawn: (data) => dvpn.parseNodeRevenueWithdrawnEvent(data),
  NodeUpdated: (data) => dvpn.parseNodeUpdatedEvent(data),
  ParamsSet: (data) => dvpn.parseParamsSetEvent(data),
  PausedMaskSet: (data) => dvpn.parsePausedMaskSetEvent(data),
  PlanClosed: (data) => dvpn.parsePlanClosedEvent(data),
  PlanDelisted: (data) => dvpn.parsePlanDelistedEvent(data),
  PlanListed: (data) => dvpn.parsePlanListedEvent(data),
  PlanOpened: (data) => dvpn.parsePlanOpenedEvent(data),
  PlanUpdated: (data) => dvpn.parsePlanUpdatedEvent(data),
  ProviderBalanceWithdrawn: (data) => dvpn.parseProviderBalanceWithdrawnEvent(data),
  ProviderBondWithdrawn: (data) => dvpn.parseProviderBondWithdrawnEvent(data),
  ProviderClosed: (data) => dvpn.parseProviderClosedEvent(data),
  ProviderDelisted: (data) => dvpn.parseProviderDelistedEvent(data),
  ProviderFeesSwept: (data) => dvpn.parseProviderFeesSweptEvent(data),
  ProviderListed: (data) => dvpn.parseProviderListedEvent(data),
  ProviderOpened: (data) => dvpn.parseProviderOpenedEvent(data),
  ProviderRevenueWithdrawn: (data) => dvpn.parseProviderRevenueWithdrawnEvent(data),
  ProviderUpdated: (data) => dvpn.parseProviderUpdatedEvent(data),
  SubscriptionClosed: (data) => dvpn.parseSubscriptionClosedEvent(data),
  SubscriptionOpened: (data) => dvpn.parseSubscriptionOpenedEvent(data),
  TreasurySet: (data) => dvpn.parseTreasurySetEvent(data),
  UserBalanceWithdrawn: (data) => dvpn.parseUserBalanceWithdrawnEvent(data),
  UserCreated: (data) => dvpn.parseUserCreatedEvent(data),
};

/** The events in the logs. It throws when one is not known, or when its own parser reads something else. */
export function readTwice<TEvent extends Named>(
  logs: readonly string[],
  { own, parse, programId }: EventSource<TEvent>,
): readonly TEvent[] {
  // `parseEvents` leaves out what cannot be read, so nothing is read or compared inside of it.
  return parseEvents(logs, programId, (data) => data).map((data) => {
    const event = parse(data);
    if (event === undefined) throw new Error(`an event that is not known: ${Buffer.from(data).toString('hex')}`);
    const { [event.name]: parseOwn } = own as Readonly<Record<string, (bytes: ReadonlyUint8Array) => unknown>>;
    expect(parseOwn?.(data), event.name).toEqual(event.data);
    return event;
  });
}
