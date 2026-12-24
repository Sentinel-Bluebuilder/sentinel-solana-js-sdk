import { AccountRole, getBase64Decoder, getUtf8Decoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { withProgramId } from '../../src/core/instruction.js';
import { parseEvents, streamEvents } from '../../src/core/logs.js';
import type { Event } from '../../src/core/logs.js';
import { SubscriptionEndedError, watch } from '../../src/core/watch.js';
import { findCause } from '../../src/core/wrap-error.js';
import {
  DVPN_PROGRAM_ADDRESS,
  getUserCreatedEventEncoder,
  parseDvpnEvent,
  USER_CREATED_EVENT_DISCRIMINATOR,
} from '../../src/generated/dvpn/index.js';
import { FakeWs } from '../support/fake-ws.js';
import { failure, SYSTEM } from '../support/sender.js';

const PROGRAM = DVPN_PROGRAM_ADDRESS;
const SIGNATURE = '1'.repeat(64);

const servers: FakeWs[] = [];
afterAll(() => {
  for (const server of servers) server.close();
});

function serve(...notices: object[]): FakeWs {
  const server = new FakeWs(notices);
  servers.push(server);
  return server;
}

const parse = (data: ReadonlyUint8Array): string | undefined => {
  const text = getUtf8Decoder().decode(data);
  return text === 'bad' ? undefined : text;
};
const TARGET = { parse, programId: PROGRAM };
const base64 = (text: string): string => Buffer.from(text).toString('base64');
const written = (...texts: string[]): string[] => texts.map((text) => `Program data: ${base64(text)}`);
const run = (program: string, lines: readonly string[], depth = 1, end = 'success'): string[] => [
  `Program ${program} invoke [${depth.toString()}]`,
  ...lines,
  `Program ${program} ${end}`,
];

describe('T1/go/core/logs/TestParseEvents', () => {
  it('takes what the parser knows', () => {
    const lines = ['Program log: hello', ...written('ok'), 'Program data: !!!', ...written('bad', 'two')];
    expect(parseEvents(run(PROGRAM, lines), PROGRAM, parse)).toEqual(['ok', 'two']);
    expect(parseEvents(['Program log: none'], PROGRAM, parse)).toEqual([]);
  });

  it('gives the parser good Base64 only', () => {
    const seen: string[] = [];
    const note = (data: ReadonlyUint8Array): string => {
      seen.push(Buffer.from(data).toString('hex'));
      return 'ok';
    };
    const bad = ['!!!', 'AAA', 'AAAAA', 'A===', 'AA=', 'AA==AAAA', ' AAAA', 'AAAA ', '!!==', 'AAAA!!=='];
    const lines = [...bad, 'AQ==', 'AQI=', 'AQID'].map((text) => `Program data: ${text}`);
    expect(parseEvents(run(PROGRAM, lines), PROGRAM, note)).toEqual(['ok', 'ok', 'ok']);
    expect(seen).toEqual(['01', '0102', '010203']);
  });

  it('leaves out one that the parser cannot read, and gives the others', () => {
    const strict = (data: ReadonlyUint8Array): string => {
      const text = getUtf8Decoder().decode(data);
      if (text === 'cut') throw new Error('too short');
      return text;
    };
    expect(parseEvents(run(PROGRAM, written('one', 'cut', 'two')), PROGRAM, strict)).toEqual(['one', 'two']);
  });
});

describe('T1/events-of-another-program', () => {
  it('are not taken', () => {
    const other = SYSTEM;
    const logs = [
      ...run(other, written('forged before')),
      ...run(PROGRAM, [
        ...written('one'),
        ...run(other, written('forged inside'), 2),
        ...written('two'),
        ...run(other, written('forged in a failed call'), 2, 'failed: custom program error: 0x1'),
        ...written('three'),
      ]),
      ...run(other, [...run(PROGRAM, written('called by another'), 2), ...written('forged after')]),
    ];
    expect(parseEvents(logs, PROGRAM, parse)).toEqual(['one', 'two', 'three', 'called by another']);
    expect(parseEvents(written('nobody runs'), PROGRAM, parse)).toEqual([]);
  });

  it('are not taken after a call whose end is missing in the logs', () => {
    const logs = [`Program ${PROGRAM} invoke [1]`, ...run(SYSTEM, []), ...written('forged')];
    expect(parseEvents(logs, PROGRAM, parse)).toEqual([]);
  });

  it('are told from ours at a depth of two digits', () => {
    const logs = [...run(SYSTEM, run(PROGRAM, written('deep'), 10), 9), ...written('forged')];
    expect(parseEvents(logs, PROGRAM, parse)).toEqual(['deep']);
  });

  it.each([
    `Program log: Program ${PROGRAM} success`,
    `Program log: Program ${PROGRAM} failed: x`,
    `Program ${PROGRAM} successes`,
    `Program ${SYSTEM} invoke [2] x`,
  ])('do not hide ours with the text %s', (text) => {
    expect(parseEvents(run(PROGRAM, [text, ...written('ours')]), PROGRAM, parse)).toEqual(['ours']);
  });

  it('cannot be forged with a text that looks like a call', () => {
    const logs = run(SYSTEM, [`Program log: Program ${PROGRAM} invoke [2]`, ...written('forged')]);
    expect(parseEvents(logs, PROGRAM, parse)).toEqual([]);
  });
});

describe('T1/generated-event-parser', () => {
  const event = { owner: SYSTEM, user: PROGRAM };

  it('names and decodes an event of the program', () => {
    const data = getBase64Decoder().decode(getUserCreatedEventEncoder().encode(event));
    const logs = run(PROGRAM, [`Program data: ${data}`, ...written('something new')]);
    expect(parseEvents(logs, PROGRAM, parseDvpnEvent)).toEqual([{ data: event, name: 'UserCreated' }]);
  });

  it('does not hide an event that it knows but cannot read', () => {
    expect(() => parseDvpnEvent(USER_CREATED_EVENT_DISCRIMINATOR)).toThrow();
  });
});

const notice = (slot: number, logs: readonly string[], err: object | null = null): object => ({
  context: { slot },
  value: { err, logs, signature: SIGNATURE },
});

describe('T1/go/core/logs/TestStreamEvents', () => {
  it('gives the events of successful transactions, and stops with the signal', async () => {
    const server = serve(
      notice(10, run(PROGRAM, written('two')), { InstructionError: [0, { Custom: 6000 }] }),
      notice(9, run(PROGRAM, written('ok'))),
    );
    const stop = new AbortController();
    const got: Event<string>[] = [];
    for await (const event of streamEvents(await server.connect(), TARGET, { signal: stop.signal })) {
      got.push(event);
      stop.abort();
    }
    expect(got).toEqual([{ signature: SIGNATURE, slot: 9n, value: 'ok' }]);
    expect(server.requests[0]).toMatchObject({
      method: 'logsSubscribe',
      params: [{ mentions: [PROGRAM] }, { commitment: 'confirmed' }],
    });
  });

  it('T4/event-stream-lost: a lost connection is an error', async () => {
    const server = serve(notice(9, run(PROGRAM, written('ok'))));
    server.hangUp = true;
    const events = streamEvents(await server.connect(), TARGET);
    expect((await events.next()).value).toMatchObject({ value: 'ok' });
    const error = await failure(events.next());
    expect(error.message).toContain(`watching the events of ${PROGRAM}`);
  });

  it('an end without a reason is an error too', async () => {
    const nothing = async function* (): AsyncGenerator {
      yield* await Promise.resolve([]);
    };
    const pending = { subscribe: () => Promise.resolve(nothing()) };
    const subscriptions = { logsNotifications: () => pending } as never;
    const error = await failure(streamEvents(subscriptions, TARGET).next());
    expect(findCause(error, SubscriptionEndedError)).toBeDefined();
  });

  it('ends the subscription when the caller leaves the loop', async () => {
    const server = serve(notice(9, run(PROGRAM, written('ok'))));
    for await (const { value } of streamEvents(await server.connect(), TARGET, { commitment: 'finalized' })) {
      expect(value).toBe('ok');
      expect(server.open).toBe(1);
      break;
    }
    await vi.waitFor(() => {
      expect(server.open).toBe(0);
    });
    // Kit leaves out what is the server's own default.
    expect(server.requests[0]?.params).toEqual([{ mentions: [PROGRAM] }]);
  });

  it('does not connect when the signal has fired', async () => {
    const server = serve();
    const signal = AbortSignal.abort();
    const next = await streamEvents(await server.connect(), TARGET, { signal }).next();
    expect(next.done).toBe(true);
    expect(server.requests).toHaveLength(0);
  });
});

describe('T1/go/core/watch/TestWatch', () => {
  // eslint-disable-next-line sentinel/no-address -- any address
  const ADDRESS = 'SysvarC1ock11111111111111111111111111111111' as Address;
  const account = (slot: number, bytes: readonly number[], owner: Address = PROGRAM): object => {
    const data = [Buffer.from(bytes).toString('base64'), 'base64'];
    return { context: { slot }, value: { data, executable: false, lamports: 1, owner, rentEpoch: 0, space: 2 } };
  };
  const decoder = { decode: (data: ReadonlyUint8Array) => data[1] } as never;
  const type = { decoder, discriminator: Uint8Array.of(7), name: 'test', size: 2 };
  const target = { address: ADDRESS, programId: PROGRAM, type };

  it('gives the account each time it changes, and nothing for one that is no longer ours', async () => {
    const server = serve(
      account(3, [7, 8], SYSTEM),
      account(4, []),
      account(4, [6, 8]),
      account(5, [7, 9]),
      account(6, [7, 10]),
    );
    const stop = new AbortController();
    const got: unknown[] = [];
    for await (const change of watch(await server.connect(), target, { signal: stop.signal })) {
      got.push(change);
      if (got.length === 2) stop.abort();
    }
    expect(got).toEqual([
      { address: ADDRESS, slot: 5n, value: 9 },
      { address: ADDRESS, slot: 6n, value: 10 },
    ]);
    expect(server.requests[0]).toMatchObject({
      method: 'accountSubscribe',
      params: [ADDRESS, { commitment: 'confirmed', encoding: 'base64' }],
    });
  });

  /** Subscriptions whose notices the test gives by hand. */
  const giving = (notices: () => AsyncGenerator): never =>
    ({ accountNotifications: () => ({ subscribe: () => Promise.resolve(notices()) }) }) as never;

  it('says which account is no longer watched when the server ends it', async () => {
    const none = async function* (): AsyncGenerator {
      yield* await Promise.resolve([]);
    };
    const error = await failure(watch(giving(none), target).next());
    expect(error.message).toBe(`watching test account ${ADDRESS}: the subscription ended`);
    expect(findCause(error, SubscriptionEndedError)?.name).toBe('SubscriptionEndedError');
  });

  it('a connection that breaks after the stop is no error', async () => {
    const stop = new AbortController();
    const breaks = async function* (): AsyncGenerator {
      yield await Promise.resolve(account(5, [7, 9]));
      throw new Error('cut');
    };
    const changes = watch(giving(breaks), target, { signal: stop.signal });
    expect((await changes.next()).value).toMatchObject({ value: 9 });
    stop.abort();
    expect(await changes.next()).toEqual({ done: true, value: undefined });
  });

  it('does not hide an account that is ours but cannot be read', async () => {
    const server = serve(account(5, [7, 9]));
    const unreadable = {
      decode: () => {
        throw new Error('unreadable');
      },
    } as never;
    const changes = watch(await server.connect(), { ...target, type: { ...type, decoder: unreadable } });
    expect((await failure(changes.next())).message).toBe('unreadable');
  });
});

describe('T1/go/core/instruction/TestWithProgramID', () => {
  it('changes a copy', () => {
    const own = { address: SYSTEM, role: AccountRole.WRITABLE_SIGNER };
    const more = { address: PROGRAM, role: AccountRole.WRITABLE };
    const instruction = { accounts: [own], data: Uint8Array.of(1), programAddress: PROGRAM };
    expect(withProgramId(instruction, SYSTEM, [more])).toEqual({
      accounts: [own, more],
      data: Uint8Array.of(1),
      programAddress: SYSTEM,
    });
    expect(instruction).toEqual({ accounts: [own], data: Uint8Array.of(1), programAddress: PROGRAM });
    expect(withProgramId({ programAddress: PROGRAM }, SYSTEM)).toEqual({ accounts: [], programAddress: SYSTEM });
  });
});

describe('the options of watch and streamEvents', () => {
  it('a name that is not known is refused, or a misspelled signal would never end it', async () => {
    const options = { signl: AbortSignal.timeout(1) } as object;
    const rpcSubscriptions = {} as Parameters<typeof watch>[0] & Parameters<typeof streamEvents>[0];
    await expect(watch(rpcSubscriptions, {} as Parameters<typeof watch>[1], options).next()).rejects.toThrow(
      'signl is not known',
    );
    await expect(
      streamEvents(rpcSubscriptions, {} as Parameters<typeof streamEvents>[1], options).next(),
    ).rejects.toThrow('signl is not known');
  });

  it.each([undefined, '', 'no address'])(
    'a program with the address %o is refused, or nothing would come',
    async (id) => {
      const server = serve();
      const programId = id as Address;
      const refused = 'programId is not an address';
      const type = {} as Parameters<typeof watch>[1]['type'];
      await expect(watch(await server.connect(), { address: SYSTEM, programId, type }).next()).rejects.toThrow(refused);
      await expect(streamEvents(await server.connect(), { parse, programId }).next()).rejects.toThrow(refused);
      expect(server.requests).toHaveLength(0);
    },
  );
});
