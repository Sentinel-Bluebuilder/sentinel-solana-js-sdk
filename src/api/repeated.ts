import { parseJsonWithBigInts } from '@solana/rpc-spec-types';

const BACKSLASH = 0x5c;
const CLOSE_ARRAY = 0x5d;
const CLOSE_OBJECT = 0x7d;
const COLON = 0x3a;
const COMMA = 0x2c;
const ESCAPED_LENGTH = 2;
const OPEN_ARRAY = 0x5b;
const OPEN_OBJECT = 0x7b;
const QUOTE = 0x22;
const SPACE = 0x20;

/** One object or array that is open at this point of the text. */
interface Level {
  /** The name whose value is being read; undefined in an array. */
  name: string | undefined;
  /** Undefined in an array. */
  readonly names: Set<string> | undefined;
  /** The next string is a name, not a value. */
  nextName: boolean;
  valueStart: number;
}

interface Visitor {
  readonly name?: (name: string, isRepeated: boolean) => void;
  readonly value?: (levels: readonly Level[], start: number, end: number) => void;
}

/** The bytes of one value exactly as they came, found by the names that lead to it. The text must be valid JSON. */
export function rawMember(json: Uint8Array, path: readonly string[]): Uint8Array | undefined {
  let found: Uint8Array | undefined;
  walk(json, {
    value: (levels, start, end) => {
      if (levels.length === path.length && levels.every(({ name }, depth) => name === path[depth])) {
        found = trim(json.subarray(start, end));
      }
    },
  });
  return found;
}

/**
 * Gives a name that one object of the text has twice. The parser keeps only the last value of such a name, so another
 * reader of the same signed bytes could see something else. The text must be valid JSON.
 */
export function repeatedName(json: Uint8Array): string | undefined {
  let found: string | undefined;
  walk(json, {
    name: (name, isRepeated) => {
      if (isRepeated) found ??= name;
    },
  });
  return found;
}

function closeLevel(levels: Level[], visitor: Visitor, at: number): void {
  endValue(levels, visitor, at);
  levels.pop();
}

function endOfString(json: Uint8Array, start: number): number {
  let at = start + 1;
  while (at < json.length && json[at] !== QUOTE) at += json[at] === BACKSLASH ? ESCAPED_LENGTH : 1;
  return at + 1;
}

function endValue(levels: readonly Level[], visitor: Visitor, at: number): void {
  const level = levels.at(-1);
  if (level?.name === undefined) return;
  visitor.value?.(levels, level.valueStart, at);
  level.name = undefined;
}

function openLevel(isObject: boolean): Level {
  return { name: undefined, names: isObject ? new Set() : undefined, nextName: isObject, valueStart: 0 };
}

function readName(level: Level, literal: Uint8Array, visitor: Visitor): void {
  // Parsed, because "\u0061" and "a" are the same name.
  const name = String(parseJsonWithBigInts(new TextDecoder().decode(literal)));
  visitor.name?.(name, level.names?.has(name) === true);
  level.names?.add(name);
  level.name = name;
  level.nextName = false;
}

function trim(value: Uint8Array): Uint8Array {
  let [start, end] = [0, value.length];
  while (start < end && (value[start] ?? 0) <= SPACE) start += 1;
  while (end > start && (value[end - 1] ?? 0) <= SPACE) end -= 1;
  return value.slice(start, end);
}

function walk(json: Uint8Array, visitor: Visitor): void {
  const levels: Level[] = [];
  let at = 0;
  while (at < json.length) {
    const level = levels.at(-1);
    let next = at + 1;
    switch (json[at]) {
      case QUOTE:
        next = endOfString(json, at);
        if (level?.nextName === true) readName(level, json.subarray(at, next), visitor);
        break;
      case COLON:
        if (level) level.valueStart = next;
        break;
      case COMMA:
        endValue(levels, visitor, at);
        if (level?.names) level.nextName = true;
        break;
      case OPEN_ARRAY:
      case OPEN_OBJECT:
        levels.push(openLevel(json[at] === OPEN_OBJECT));
        break;
      case CLOSE_ARRAY:
      case CLOSE_OBJECT:
        closeLevel(levels, visitor, at);
        break;
      case undefined:
      default:
    }
    at = next;
  }
}
