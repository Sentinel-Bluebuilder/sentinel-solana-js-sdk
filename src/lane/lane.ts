import type { DoorRequest, DoorTransport } from '../door/door.js';
import { ownTransports } from '../door/rpc-attempt.js';

/**
 * How urgent a call to the chain server is. It matters only while calls have to queue.
 * `background` is work on a timer that can wait: syncs, sweeps, probes. `money` is a payment and the wait for its
 * result. `normal` is everything that says nothing else, so a forgotten path is never starved.
 */
export type Lane = 'background' | 'money' | 'normal';

/** The lane of a request. */
export function laneOf(request: DoorRequest): Lane {
  return request.lane ?? 'normal';
}

/** The same transport with every call in the given lane. The outermost lane wins. */
export function withLane(transport: DoorTransport, lane: Lane): DoorTransport {
  // A payment made by a background job is still a payment, so a lane that is already set stays.
  const inLane: DoorTransport = (request) => transport({ lane, ...request });
  if (ownTransports.has(transport)) ownTransports.add(inLane);
  return inLane;
}
