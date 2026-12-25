// The random input itself: the same seed gives the same input, and it reaches both a result and a refusal. What the two
// sides make of it is compared in go-random.test.ts.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { playAnswers, readJsonCalls } from './api-side.js';
import {
  answersLike,
  AREAS,
  inDigits,
  longAsText,
  playArea,
  REFUSED,
  unequal,
  withKnownService,
} from './random-side.js';

const COUNT = 300;
const SEED = 1;
/** These can take an input for wrong; a sum cannot. */
const REFUSING = ['signature', 'ticket'];

describe('T1/side-by-side-random-input', () => {
  it.each(Object.entries(AREAS))('%s', async (name, area) => {
    const inputs = await fc.sample(area.inputs, { numRuns: COUNT, seed: SEED });
    expect(await fc.sample(area.inputs, { numRuns: COUNT, seed: SEED })).toEqual(inputs);

    const results = await playArea(area, inputs);
    expect(new Set(results).size).toBeGreaterThan(COUNT / 10);
    expect(results.includes(REFUSED)).toBe(REFUSING.includes(name));
  });

  it.each(readJsonCalls())('$operation.api $operation.call', async ({ goods, operation }) => {
    const answers = await fc.sample(answersLike(goods), { numRuns: COUNT, seed: SEED });
    const values = await playAnswers(operation, answers);
    expect(values.filter((value) => value === REFUSED).length).toBeGreaterThan(COUNT / 10);
    expect(values.filter((value) => value !== REFUSED).length).toBeGreaterThan(COUNT / 10);
  });

  it('writes whole numbers in digits, and nothing else', () => {
    const answer = '{"a":1e2,"b":[-12E+1,0e5,-0e1],"1e2":"\\"1e2","c":[1.5e1,1e-2,1.0,17]}';
    expect(inDigits(answer)).toBe('{"a":100,"b":[-120,0,0],"1e2":"\\"1e2","c":[1.5e1,1e-2,1.0,17]}');
  });

  it('makes a text of a whole number with more than 1000 digits, and of nothing else', () => {
    const answer = `{"a":[1e999,-12E+998,0,1.5e2000,1e-2000],"1e2000":"\\"1e2000","b":${'9'.repeat(1000)}}`;
    expect(longAsText(answer)).toBe(answer);
    expect(longAsText('{"a":[1e1000,-12E+999,11E+29007199254740993]}')).toBe(
      '{"a":["1e1000","-12E+999","11E+29007199254740993"]}',
    );
    const long = '9'.repeat(1001);
    expect(longAsText(`[${long}]`)).toBe(`["${long}"]`);
  });

  it('puts a known service in the place of any other, and changes nothing else', () => {
    expect(withKnownService('{"id":"type","type":"x","payload":{}}')).toBe('{"id":"type","type":"xray","payload":{}}');
    expect(withKnownService(REFUSED)).toBe(REFUSED);
  });

  it('tells which inputs end in two ways', () => {
    expect(unequal(['a', 'b'], ['1', '2'], ['1', '2'])).toEqual([]);
    expect(unequal(['a', 'b'], ['1', '2'], ['1', '3'])).toEqual([{ go: '3', input: 'b', js: '2' }]);
    expect(() => unequal(['a', 'b'], ['1', '2'], ['1'])).toThrow('Go 1 results');
  });
});
