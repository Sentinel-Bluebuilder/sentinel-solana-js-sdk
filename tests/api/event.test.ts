import { describe, expect, it } from 'vitest';

import { type ApiEvent, decodeEvents, UnexpectedEndError } from '../../src/api/event.js';
import { ResponseTooLargeError } from '../../src/api/validated-transport.js';
import { encodeEvent, eventComment } from '../../src/testing/event.js';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (data: Uint8Array): string => new TextDecoder().decode(data);

/** A stream that counts what was read and says whether it was closed early. */
class Source {
  readonly stream: ReadableStream<Uint8Array>;
  bytesRead = 0;
  isCancelled = false;

  constructor(input: Uint8Array, chunkSize: number) {
    this.stream = new ReadableStream<Uint8Array>({
      cancel: () => {
        this.isCancelled = true;
      },
      pull: (controller) => {
        const chunk = input.subarray(this.bytesRead, this.bytesRead + chunkSize);
        this.bytesRead += chunk.length;
        if (chunk.length > 0) controller.enqueue(chunk);
        else controller.close();
      },
    });
  }
}

async function readAll(input: string, chunkSize = 4096): Promise<{ data: string; isComment: boolean; name: string }[]> {
  const events: ApiEvent[] = [];
  for await (const event of decodeEvents(new Source(bytes(input), chunkSize).stream)) events.push(event);
  return events.map(({ data, isComment, name }) => ({ data: text(data), isComment, name }));
}

const event = (data: string, name = ''): object => ({ data, isComment: false, name });
const comment = { data: '', isComment: true, name: '' };

describe('T1/go/api/event/TestEncodeEvent', () => {
  it.each([
    ['compact json', '{"a":1}', 'event: voucher_request\ndata: {"a":1}\n\n'],
    ['multiline', 'a\nb\n', 'event: voucher_request\ndata: a\ndata: b\ndata: \n\n'],
    ['empty', '', 'event: voucher_request\ndata: \n\n'],
  ])('%s', (_, data, want) => {
    expect(text(encodeEvent({ data: bytes(data), name: 'voucher_request' }))).toBe(want);
  });
});

describe('T1/go/api/event/TestEventComment', () => {
  it('writes a comment', () => {
    expect(text(eventComment('ping'))).toBe(': ping\n\n');
  });
});

describe('T1/go/api/event/TestEventDecoder_Next', () => {
  // A chunk may end anywhere, also in the middle of a line end.
  it.each([1, 2, 7, 4096])('gives the events in order, %i bytes at a time', async (chunkSize) => {
    const input = ': ping\n\nevent: voucher_request\r\ndata: {"a":1}\r\n\r\nevent: closed\ndata: {"reason":"idle"}\n\n';
    await expect(readAll(input, chunkSize)).resolves.toEqual([
      comment,
      event('{"a":1}', 'voucher_request'),
      event('{"reason":"idle"}', 'closed'),
    ]);
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_Fields', () => {
  it.each([
    ['multiline', 'data: a\ndata: b\n\n', event('a\nb')],
    ['crlf', 'data: a\r\ndata: b\r\n\r\n', event('a\nb')],
    ['empty data', ': ping\ndata:\n\n', event('')],
    ['named comment', ': ping\nevent: named\n\n', comment],
    ['leading space', 'data:  value\n\n', event(' value')],
    ['ignored frames', '\nretry: 5\n\ndata:value\n\n', event('value')],
    ['last name', 'event: old\nevent: new\ndata: value\n\n', event('value', 'new')],
    ['name without data', 'event: closed\n\ndata: next\n\n', event('next')],
    ['bare data', 'data\ndata: b\n\n', event('\nb')],
  ])('%s', async (_, input, want) => {
    await expect(readAll(input)).resolves.toEqual([want]);
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_LongData', () => {
  it('takes a line of 8 KiB', async () => {
    const data = 'a'.repeat(8192);
    await expect(readAll(`data: ${data}\n\n`)).resolves.toEqual([event(data)]);
  });

  it('takes a line of exactly 16 KiB with its end, and none that is longer', async () => {
    const data = 'a'.repeat(16_384 - 'data: \n'.length);
    await expect(readAll(`data: ${data}\n\n`)).resolves.toEqual([event(data)]);
    await expect(readAll(`data: ${data}a\n\n`)).rejects.toThrow(ResponseTooLargeError);
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_ReadError', () => {
  it('gives the error of the stream', async () => {
    const lost = new Error('connection lost');
    const stream = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        controller.error(lost);
      },
    });
    await expect(decodeEvents(stream).next()).rejects.toMatchObject({
      cause: lost,
      message: 'reading event stream: connection lost',
    });
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_RejectsOversizedBufferedLine', () => {
  it('refuses a line that came whole in one chunk', async () => {
    await expect(readAll(`data: ${'a'.repeat(32_768)}\n\n`, 65_536)).rejects.toThrow(ResponseTooLargeError);
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_RejectsOversizedInput', () => {
  it.each([
    ['line', `data: ${'a'.repeat(1_048_576)}`],
    ['frame', `data: ${'a'.repeat(8192)}\n`.repeat(128)],
  ])('stops reading: %s', async (_, input) => {
    const source = new Source(bytes(input), 4096);
    await expect(decodeEvents(source.stream).next()).rejects.toThrow(ResponseTooLargeError);
    expect(source.bytesRead).toBeLessThan(131_072);
    expect(source.isCancelled).toBe(true);
  });

  it('counts each event on its own', async () => {
    await expect(readAll(`data: ${'a'.repeat(8192)}\n\n`.repeat(20))).resolves.toHaveLength(20);
    await expect(readAll('retry: 5\n\n'.repeat(10_000))).resolves.toEqual([]);
  });
});

describe('T1/go/api/event/TestEventDecoder_Next_Unterminated', () => {
  it.each(['data: incomplete', 'data: incomplete\n', 'event: closed\n', ': ping\n'])('%j', async (input) => {
    await expect(readAll(input)).rejects.toThrow(UnexpectedEndError);
  });
});

describe('T1/go/api/fuzz/FuzzEventDecoder', () => {
  it('reads back what was written, however it is cut', async () => {
    const random = (end: number): number => Math.floor(Math.random() * end);
    const letters = ['a', ':', ' ', '\n', '{', 'ü'];
    for (let round = 0; round < 300; round += 1) {
      const data = Array.from({ length: random(40) }, () => letters[random(letters.length)]).join('');
      const input = text(encodeEvent({ data: bytes(data), name: 'closed' }));
      await expect(readAll(input, 1 + random(9))).resolves.toEqual([event(data, 'closed')]);
    }
  });
});

describe('T1/go/api/fuzz/FuzzEventDecoder: any bytes', () => {
  interface Seed {
    readonly count: number;
    readonly input: Uint8Array;
    readonly kind?: typeof ResponseTooLargeError | typeof UnexpectedEndError;
    readonly name: string;
  }
  const SEEDS: readonly Seed[] = [
    { count: 1, input: bytes('event: closed\ndata: {"reason":"idle"}\n\n'), name: 'an event' },
    {
      count: 2,
      input: bytes(': heartbeat\n\n\n\nevent:a\r\ndata\r\ndata:\r\n\r\n'),
      name: 'a comment and an event',
    },
    { count: 1, input: bytes('data: a\ndata:  b\nid: 1\nretry\n\n'), name: 'other fields' },
    { count: 0, input: bytes('event: a'), kind: UnexpectedEndError, name: 'no end' },
    { count: 0, input: Uint8Array.of(0, 0x0a, 0xff, 0x0a, 0x0a), name: 'bytes that are no text' },
    { count: 0, input: bytes('data: 12345678\n'.repeat(5000)), kind: ResponseTooLargeError, name: 'a long event' },
    { count: 0, input: bytes('x'.repeat(20_000)), kind: ResponseTooLargeError, name: 'a long line' },
  ];

  /** The events up to the end or the first error, which has to be one of ours. */
  async function eventsOf(input: Uint8Array): Promise<{ readonly error?: unknown; readonly events: ApiEvent[] }> {
    const events: ApiEvent[] = [];
    try {
      for await (const one of decodeEvents(new Source(input, 4096).stream)) events.push(one);
      return { events };
    } catch (error) {
      if (error instanceof UnexpectedEndError || error instanceof ResponseTooLargeError) return { error, events };
      throw new Error(`not one of ours, for ${JSON.stringify(text(input))}`, { cause: error });
    }
  }

  /** The number of events that were written again and read back. */
  async function check(input: Uint8Array): Promise<number> {
    const { events } = await eventsOf(input);
    expect(events.length).toBeLessThanOrEqual(input.length / 2);
    let again = 0;
    for (const { data, isComment, name } of events) {
      expect(data.length + name.length).toBeLessThanOrEqual(input.length);
      // The writer of the tests takes text only, and a line end is no part of a line.
      const isText = Buffer.from(bytes(text(data))).equals(data);
      if (isComment || !isText || text(data).includes('\r') || name.includes('\r')) continue;

      const read = await eventsOf(encodeEvent({ data, name }));
      if (read.error instanceof ResponseTooLargeError) continue; // the writer has longer names of fields
      expect(read).toEqual({ events: [{ data, isComment, name }] });
      again += 1;
    }
    return again;
  }

  it.each(SEEDS)('$name', async ({ count, input, kind }) => {
    const { error, events } = await eventsOf(input);
    expect(events).toHaveLength(count);
    if (kind === undefined) expect(error).toBeUndefined();
    else expect(error).toBeInstanceOf(kind);
    await check(input);
  });

  it('ends with events that are read back the same, or with its own error', async () => {
    const random = (end: number): number => Math.floor(Math.random() * end);
    const small = SEEDS.slice(0, 5).map(({ input }) => input);
    let again = 0;
    for (let round = 0; round < 3000; round += 1) {
      const input = Uint8Array.from([...(small[round % small.length] ?? []), ...(small[random(small.length)] ?? [])]);
      for (let change = random(4); change > 0; change -= 1) input[random(input.length)] = random(256);
      again += await check(input);
    }
    expect(again).toBeGreaterThan(500);
  });
});

describe('decodeEvents', () => {
  it('closes the stream when the caller stops', async () => {
    const source = new Source(bytes('data: a\n\n'.repeat(10_000)), 64);
    for await (const { data } of decodeEvents(source.stream)) {
      expect(text(data)).toBe('a');
      break;
    }
    expect(source.isCancelled).toBe(true);
  });
});
