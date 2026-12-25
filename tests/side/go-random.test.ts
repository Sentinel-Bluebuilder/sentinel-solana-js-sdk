// Random input for the sums, tickets and vouchers, and random answers of the two APIs, with this SDK and with the public
// Go SDK: the same result, or both refuse. The seed is printed; SENTINEL_SIDE_SEED plays one again. SENTINEL_GO_SIDE
// names the program of vectors/side; without it nothing runs here.
import { randomInt } from 'node:crypto';

import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';

import { playAnswers, readJsonCalls } from './api-side.js';
import { answersLike, AREAS, inDigits, playArea, REFUSED, unequal } from './random-side.js';
import { askGo } from './side.js';

const COUNT = 10_000;
const LARGEST_SEED = 2 ** 31 - 1;
const PROGRAM = process.env['SENTINEL_GO_SIDE'];

const calls = readJsonCalls();
const seed = Number(process.env['SENTINEL_SIDE_SEED'] ?? randomInt(LARGEST_SEED));

describe.skipIf(PROGRAM === undefined)('T5/side-by-side-random', { timeout: 300_000 }, () => {
  beforeAll(() => {
    process.stdout.write(`side by side with random input: SENTINEL_SIDE_SEED=${String(seed)}\n`);
  });

  it.each(Object.entries(AREAS))('%s', async (name, area) => {
    const inputs = await fc.sample(area.inputs, { numRuns: COUNT, seed });
    const go = (await askGo(PROGRAM ?? '', { area: name, inputs })) as { readonly results: readonly string[] };
    expect(unequal(inputs, await playArea(area, inputs), go.results)).toEqual([]);
  });

  // Ten thousand answers in all, as each of them is a request.
  it.each(calls)('answers to $operation.api $operation.call', async ({ goods, operation }) => {
    const answers = await fc.sample(answersLike(goods), { numRuns: Math.ceil(COUNT / calls.length), seed });
    const js = await playAnswers(operation, answers);
    const go = await playAnswers(operation, answers, PROGRAM);
    // The difference SPELLING: the same numbers in digits have to give what this SDK made of the answer.
    const inBoth = await playAnswers(operation, answers.map(inDigits), PROGRAM);
    const explained = go.map((value, i) => (value === REFUSED ? (inBoth[i] ?? value) : value));
    expect(unequal(answers, js, explained)).toEqual([]);
  });
});
