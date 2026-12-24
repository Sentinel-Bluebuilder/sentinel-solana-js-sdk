// Every message of the daemon goes over the wire and comes back as it was, with a value in each field.
import { create, equals, fromBinary, ScalarType, toBinary } from '@bufbuild/protobuf';
import type { DescField, DescMessage, Message } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';

import * as messages from '../../src/generated/daemon/daemon_pb.js';

const MAX_DEPTH = 6;
const { file_daemon: file } = messages;

function scalar(type: ScalarType): unknown {
  // eslint-disable-next-line @typescript-eslint/switch-exhaustiveness-check -- the others are not used, and fail
  switch (type) {
    case ScalarType.BOOL:
      return true;
    case ScalarType.BYTES:
      return new Uint8Array([1, 2]);
    case ScalarType.INT64:
      return -(2n ** 63n);
    case ScalarType.STRING:
      return 'a text';
    case ScalarType.UINT64:
      return 2n ** 64n - 1n;
    case ScalarType.DOUBLE:
    case ScalarType.INT32:
    case ScalarType.UINT32:
      return 7;
    default:
      return expect.fail(`a scalar that is not understood: ${ScalarType[type]}`);
  }
}

function valueOf(field: DescField, depth: number): unknown {
  const one = (kind: string | undefined): unknown => {
    if (kind === 'message' && field.message) return filled(field.message, depth + 1);
    if (kind === 'enum') return field.enum?.values.at(-1)?.number;
    return field.scalar === undefined ? expect.fail(`${field.toString()} is not understood`) : scalar(field.scalar);
  };
  if (field.fieldKind === 'list') return [one(field.listKind), one(field.listKind)];
  if (field.fieldKind === 'map') return { key: one(field.mapKind) };
  return one(field.fieldKind);
}

/** A message with a value in every field; of a choice, the last one. */
function filled(type: DescMessage, depth = 0): Message {
  const values: Record<string, unknown> = {};
  if (depth < MAX_DEPTH) {
    for (const field of type.fields) {
      const value = valueOf(field, depth);
      if (field.oneof) values[field.oneof.localName] = { case: field.localName, value };
      else values[field.localName] = value;
    }
  }
  return create(type, values);
}

describe('T3/daemon/messages', () => {
  it('offers a schema for each message', () => {
    const offered: Readonly<Record<string, unknown>> = messages;
    expect(file.messages.length).toBeGreaterThan(0);
    for (const type of file.messages) expect(offered[`${type.name}Schema`]).toBe(type);
  });

  it.each(file.messages.map((type) => [type.name, type] as const))('%s', (_, type) => {
    const message = filled(type);
    const bytes = toBinary(type, message);
    expect(bytes.length > 0).toBe(type.fields.length > 0);
    expect(equals(type, fromBinary(type, bytes), message)).toBe(true);
  });
});
