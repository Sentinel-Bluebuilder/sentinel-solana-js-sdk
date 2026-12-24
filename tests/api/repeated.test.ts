import { describe, expect, it } from 'vitest';

import { rawMember, repeatedName } from '../../src/api/repeated.js';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('T1/go/api/repeated_internal/TestRepeatedName', () => {
  it.each([
    ['{}', undefined],
    ['[]', undefined],
    ['null', undefined],
    ['"a"', undefined],
    ['{"a":1,"b":2}', undefined],
    ['{"a":{"a":1},"b":{"a":1}}', undefined],
    ['[{"a":1},{"a":1}]', undefined],
    ['{"a":"a","b":["a","a"],"c":"a"}', undefined],
    ['{"a":1,"a":2}', 'a'],
    ['{"a":1,"a":2,"b":1,"b":2}', 'a'],
    ['{"a":{"x":1},"a":{}}', 'a'],
    ['{"b":[{"c":[]},{"d":1,"d":null}]}', 'd'],
    ['{"a":[1,{"b":2}],"c":3,"a":4}', 'a'],
    ['{"a":1,"\\u0061":2}', 'a'],
    ['{"a":1,"A":2}', undefined],
    ['{"a":1,"a"', 'a'],
    ['{"a":1,', undefined],
    ['{ "a" : 1 , "a" : 2 }', 'a'],
    ['{"a\\"b":1,"a\\"b":2}', 'a"b'],
    ['{"a":"\\\\","a":2}', 'a'],
    ['{"a":"x\\",\\"a\\":1","b":2}', undefined],
    ['{"ü":1,"ü":2}', 'ü'],
    ['{"__proto__":1,"__proto__":2}', '__proto__'],
    ['{"":1,"":2}', ''],
  ])('%s', (json, want) => {
    expect(repeatedName(bytes(json))).toBe(want);
  });
});

describe('rawMember', () => {
  const read = (json: string, ...path: string[]): string | undefined => {
    const found = rawMember(bytes(json), path);
    return found && new TextDecoder().decode(found);
  };

  it.each([
    ['as it came', '{"payload":{"b" : 1.0,\n"a":2},"x":3}', '{"b" : 1.0,\n"a":2}'],
    ['without the space around it', '{"payload" : \r\n\t{"a":1} \n, "x":3}', '{"a":1}'],
    ['the last one', '{"x":3,"payload":{"a":1} }', '{"a":1}'],
    ['empty', '{"payload":{}}', '{}'],
    ['with an array', '{"payload":[1,{"a":[]}]}', '[1,{"a":[]}]'],
    ['with signs in a text', '{"payload":{"a":"},\\"{:"}}', '{"a":"},\\"{:"}'],
    ['with other letters', '{"payload":{"ü":"é"}}', '{"ü":"é"}'],
    ['not that of an inner object', '{"x":{"payload":1},"payload":2}', '2'],
    ['by an escaped name', '{"p\\u0061yload":{"a":1}}', '{"a":1}'],
  ])('gives the value %s', (_, json, want) => {
    expect(read(json, 'payload')).toBe(want);
  });

  it('follows a path', () => {
    expect(read('{"a":{"c":1,"b":{"c": 2}},"b":{"c":3}}', 'a', 'b', 'c')).toBe('2');
  });

  it('gives undefined when there is none', () => {
    expect(read('{"a":{"payload":1}}', 'payload')).toBeUndefined();
    expect(read('[{"payload":1}]', 'payload')).toBeUndefined();
  });
});
