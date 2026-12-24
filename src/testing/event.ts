import type { ApiEvent } from '../api/event.js';

/** Writes an event as a node does, for tests of code that reads it. */
export function encodeEvent({ data, name }: Pick<ApiEvent, 'data' | 'name'>): Uint8Array {
  const lines = new TextDecoder().decode(data).split('\n');
  return new TextEncoder().encode(`event: ${name}\n${lines.map((line) => `data: ${line}\n`).join('')}\n`);
}

/** Writes a comment as a node does to show that it is still there. */
export function eventComment(text: string): Uint8Array {
  return new TextEncoder().encode(`: ${text}\n\n`);
}
