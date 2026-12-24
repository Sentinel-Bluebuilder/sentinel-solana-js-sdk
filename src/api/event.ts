import { chunksOf, ResponseTooLargeError } from './validated-transport.js';

const CARRIAGE_RETURN = 0x0d;
const COLON = 0x3a;
const LINE_FEED = 0x0a;
const MAX_EVENT_BYTES = 65_536;
const MAX_EVENT_LINE_BYTES = 16_384;
const SPACE = 0x20;

/** The stream ended in the middle of an event. */
export class UnexpectedEndError extends Error {
  override readonly name = 'UnexpectedEndError';

  constructor() {
    super('the event stream ended in the middle of an event');
  }
}

/** One event of a stream as it came. */
export interface ApiEvent {
  readonly data: Uint8Array;
  /** A server sends a comment to show that it is still there. */
  readonly isComment: boolean;
  readonly name: string;
}

/** Collects the lines of one event. */
class Frame {
  #data: Uint8Array[] | undefined;
  #hasComment = false;
  #name = '';
  #size = 0;

  get isEmpty(): boolean {
    return this.#size === 0;
  }

  /** Takes one line with its end. An empty line ends the event and gives it back. */
  add(raw: Uint8Array): ApiEvent | undefined {
    this.#size += raw.length;
    if (this.#size > MAX_EVENT_BYTES) throw new ResponseTooLargeError(`event over ${MAX_EVENT_BYTES.toString()} bytes`);

    const line = withoutEnd(raw);
    if (line.length === 0) return this.#end();
    if (line[0] === COLON) this.#hasComment = true;
    else this.#addField(line);
    return undefined;
  }

  #addField(line: Uint8Array): void {
    const colon = line.indexOf(COLON);
    const field = decodeText(colon < 0 ? line : line.subarray(0, colon));
    const rest = colon < 0 ? new Uint8Array() : line.subarray(colon + 1);
    const value = rest[0] === SPACE ? rest.subarray(1) : rest;

    if (field === 'event') this.#name = decodeText(value);
    if (field === 'data') (this.#data ??= []).push(value);
  }

  #end(): ApiEvent | undefined {
    const [data, hasComment, name] = [this.#data, this.#hasComment, this.#name];
    this.#data = undefined;
    this.#hasComment = false;
    this.#name = '';
    this.#size = 0;

    if (data) return { data: joinLines(data), isComment: false, name };
    return hasComment ? { data: new Uint8Array(), isComment: true, name: '' } : undefined;
  }
}

/** Reads the events of a stream one by one. Leaving the loop closes the stream. */
export async function* decodeEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<ApiEvent, void, undefined> {
  const frame = new Frame();
  let rest = new Uint8Array();

  for await (const chunk of chunksOf(stream, 'reading event stream')) {
    let bytes = append(rest, chunk);
    for (let end = bytes.indexOf(LINE_FEED) + 1; end > 0; end = bytes.indexOf(LINE_FEED) + 1) {
      checkLine(end);
      const event = frame.add(bytes.subarray(0, end));
      if (event) yield event;
      bytes = bytes.subarray(end);
    }
    checkLine(bytes.length + 1);
    rest = bytes;
  }
  if (!frame.isEmpty || rest.length > 0) throw new UnexpectedEndError();
}

function append(first: Uint8Array, second: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(first.length + second.length);
  out.set(first);
  out.set(second, first.length);
  return out;
}

function checkLine(size: number): void {
  if (size > MAX_EVENT_LINE_BYTES) {
    throw new ResponseTooLargeError(`event line over ${MAX_EVENT_LINE_BYTES.toString()} bytes`);
  }
}

/** Keeps a byte order mark, as Go does: a field with one in front is another field. */
function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

function joinLines(lines: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(lines.reduce((size, line) => size + line.length + 1, -1));
  let offset = 0;
  for (const line of lines) {
    if (offset > 0) out[offset - 1] = LINE_FEED;
    out.set(line, offset);
    offset += line.length + 1;
  }
  return out;
}

function withoutEnd(raw: Uint8Array): Uint8Array {
  const line = raw.subarray(0, -1);
  return line.at(-1) === CARRIAGE_RETURN ? line.subarray(0, -1) : line;
}
