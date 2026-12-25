// Random input for the sums, tickets and vouchers, and random answers of the two APIs, with this SDK and with the public
// Go SDK: the same result, or both refuse. The seed is printed; SENTINEL_SIDE_SEED plays one again. SENTINEL_GO_SIDE
// names the program of vectors/side; without it nothing runs here.
import { randomInt } from 'node:crypto';

import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';

import { playAnswers, readJsonCalls } from './api-side.js';
import {
  answersLike,
  AREAS,
  inDigits,
  longAsText,
  playArea,
  REFUSED,
  unequal,
  UNKNOWN_SERVICE,
  withKnownService,
} from './random-side.js';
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
    const explained = go.map((value, i) => {
      // The difference LONG_NUMBER: this SDK has to refuse.
      if (longAsText(answers[i] ?? '') !== answers[i]) return REFUSED;
      return value === REFUSED ? (inBoth[i] ?? value) : value;
    });
    // The difference ANY_SERVICE: the same answer with a known service has to give the rest of what this SDK made of it.
    const known = explained.includes(UNKNOWN_SERVICE)
      ? await playAnswers(
          operation,
          answers.map((answer) => withKnownService(inDigits(answer))),
          PROGRAM,
        )
      : explained;
    const isUnknown = explained.map((value) => value === UNKNOWN_SERVICE);
    const ours = js.map((value, i) => (isUnknown[i] === true ? withKnownService(value) : value));
    const theirs = explained.map((value, i) => {
      if (isUnknown[i] !== true) return value;
      return js[i] === REFUSED ? REFUSED : (known[i] ?? value); // both refuse, or both take the rest
    });
    expect(unequal(answers, ours, theirs)).toEqual([]);
  });

  it('the difference ANY_SERVICE in fixed answers', async () => {
    const { goods, operation } = calls.find((one) => one.operation.call === 'openSession') ?? {};
    if (goods === undefined || operation === undefined) throw new Error('no such call');
    const known = goods.map(withKnownService);
    const answers = known.map((good) => good.replace('"type":"xray"', '"type":"x"'));
    expect(await playAnswers(operation, answers, PROGRAM)).toEqual(answers.map(() => UNKNOWN_SERVICE));
    const js = await playAnswers(operation, answers);
    for (const value of js) expect(value).toContain('"type":"x"');
    expect(js.map(withKnownService)).toEqual(await playAnswers(operation, known, PROGRAM));
  });

  // The difference LONG_NUMBER in fixed answers: Go takes such a number where it does not read the value.
  describe.each([
    ['a number that both can read', '1', false],
    ['a number that is too long', '11E+29007199254740993', true],
  ])('%s', (_, number, isLong) => {
    const check = async (operation: (typeof calls)[number]['operation'], answers: readonly string[]): Promise<void> => {
      const js = await playAnswers(operation, answers);
      const go = await playAnswers(operation, answers, PROGRAM);
      expect(go).not.toContain(REFUSED);
      expect(js).toEqual(isLong ? answers.map(() => REFUSED) : go);
    };

    it.each(calls)('under a name that nobody knows: $operation.api $operation.call', async ({ goods, operation }) => {
      await check(
        operation,
        goods.map((good) => `{"later":${number},${good.slice(1)}`),
      );
    });

    it.each(calls.filter(({ operation }) => operation.call === 'getMetadata'))(
      'in the payload: $operation.api $operation.call',
      async ({ goods, operation }) => {
        const answers = goods.map((good) =>
          good.replace(/"payload":.*,"signature"/, `"payload":{"later":${number}},"signature"`),
        );
        for (const answer of answers) expect(answer).toContain(`{"later":${number}}`);
        await check(operation, answers);
      },
    );
  });
});
