import { getBase64Encoder } from '@solana/kit';
import type { Address, LogsNotificationsApi, ReadonlyUint8Array, RpcSubscriptions, Signature } from '@solana/kit';

import { checkAddress, checkNames } from '../validate/validate.js';
import { subscribe } from './watch.js';

const NAMES: Readonly<Record<keyof StreamOptions, true>> = { commitment: true, signal: true };

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const DATA_PREFIX = 'Program data: ';
const ENDED = /^Program \w+ (?:success$|failed)/;
const INVOKED = /^Program (\w+) invoke \[([1-9]\d*)\]$/;

/** An event, and the transaction that it comes from. */
export interface Event<TValue> {
  readonly signature: Signature;
  readonly slot: bigint;
  readonly value: TValue;
}

/** Decodes the bytes of one event; undefined for one that is not known. */
export type EventParser<TValue> = (data: ReadonlyUint8Array) => TValue | undefined;

/** How to listen to the events of a program. */
export interface StreamOptions {
  /** Without it `confirmed`. */
  readonly commitment?: 'confirmed' | 'finalized' | undefined;
  readonly signal?: AbortSignal | undefined;
}

/** Whose events to give. */
export interface StreamTarget<TValue> {
  /** For example `parseDvpnEvent`. */
  readonly parse: EventParser<TValue>;
  readonly programId: Address;
}

/**
 * Finds the events of a program in the logs of a transaction.
 *
 * Any program can write the same bytes, so only what was written while this program ran is taken.
 */
export function parseEvents<TValue>(
  logs: readonly string[],
  programId: Address,
  parse: EventParser<TValue>,
): readonly TValue[] {
  const running: string[] = [];
  const events: TValue[] = [];
  for (const line of logs) {
    const [, program, depth] = INVOKED.exec(line) ?? [];
    if (program !== undefined) {
      running.length = Math.min(running.length, Number(depth) - 1);
      running.push(program);
    } else if (ENDED.test(line)) {
      running.pop();
    } else if (line.startsWith(DATA_PREFIX) && running.at(-1) === programId) {
      const event = parseEvent(line.slice(DATA_PREFIX.length), parse);
      if (event !== undefined) events.push(event);
    }
  }
  return events;
}

/**
 * Gives the events of a program as they happen, until the signal fires. A lost connection is an error: what happened
 * until the next call is missed, and has to be read from the chain.
 */
export async function* streamEvents<TValue>(
  rpcSubscriptions: RpcSubscriptions<LogsNotificationsApi>,
  { parse, programId }: StreamTarget<TValue>,
  options: StreamOptions = {},
): AsyncGenerator<Event<TValue>, void> {
  checkNames(options, NAMES);
  checkAddress('programId', programId);
  const { commitment = 'confirmed', signal } = options;
  const pending = rpcSubscriptions.logsNotifications({ mentions: [programId] }, { commitment });
  for await (const { context, value } of subscribe(pending, `watching the events of ${programId}`, signal)) {
    if (value.err !== null) continue;
    for (const event of parseEvents(value.logs, programId, parse)) {
      yield { signature: value.signature, slot: context.slot, value: event };
    }
  }
}

function parseEvent<TValue>(encoded: string, parse: EventParser<TValue>): TValue | undefined {
  if (!BASE64.test(encoded)) return undefined;
  try {
    return parse(getBase64Encoder().encode(encoded));
  } catch {
    // As in Go: one that cannot be read is left out, and the others of the transaction are still given.
    return undefined;
  }
}
