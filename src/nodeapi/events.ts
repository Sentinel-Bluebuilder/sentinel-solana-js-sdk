import type { ApiEvent } from '../api/event.js';
import { atPlace, decodeJson } from '../api/schema.js';
import { closedEventSchema, voucherRequestEventSchema } from './api.js';
import type { ClosedEvent, VoucherRequestEvent } from './api.js';
import { EVENT_CLOSED, EVENT_VOUCHER_REQUEST } from './nodeapi.js';

/** What a node tells about a session or a lease. */
export type NodeEvent =
  | { readonly data: ClosedEvent; readonly name: typeof EVENT_CLOSED }
  | { readonly data: VoucherRequestEvent; readonly name: typeof EVENT_VOUCHER_REQUEST };

/** Reads one event. A comment, and an event that this version does not know, gives undefined. */
export function decodeEvent(event: ApiEvent): NodeEvent | undefined {
  if (event.isComment) return undefined;
  try {
    switch (event.name) {
      case EVENT_CLOSED:
        return { data: decodeJson(closedEventSchema, event.data), name: EVENT_CLOSED };
      case EVENT_VOUCHER_REQUEST:
        return { data: decodeJson(voucherRequestEventSchema, event.data), name: EVENT_VOUCHER_REQUEST };
      default:
        return undefined;
    }
  } catch (error) {
    throw atPlace(`${event.name} event`, error);
  }
}
