// Each situation of the case files with this SDK: how it ends, and how many different payments left it. The same files
// are played against the Go SDK in go-sending.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';

import { compare, playJs, pool, readCases } from './side.js';
import type { Outcome } from './side.js';

const AT_ONCE = 16;
const CASES = [...readCases('sending'), ...readCases('settling')];

const ends = new Map<string, Promise<Outcome>>();

describe('T4/side-by-side-sending', { timeout: 120_000 }, () => {
  beforeAll(() => {
    const run = pool(AT_ONCE);
    for (const one of CASES) {
      const end = run(() => playJs(one));
      end.catch(() => undefined); // the test of this situation tells it
      ends.set(one.name, end);
    }
  });

  it.each(CASES)('$name', async ({ end, name, sends }) => {
    const outcome = await ends.get(name);
    expect({ end: outcome?.end, sends: outcome?.sends }).toEqual({ end, sends });
    // Only an end that says "I do not know" may leave open whether one landed. Two are never right.
    const isOpen = ['error', 'unclear', 'unknown'].includes(end);
    const allowed = end === 'landed' ? [1] : isOpen ? [0, 1] : [0];
    expect(allowed).toContain(outcome?.paid);
  });
});

describe('T1/side-by-side-comparison', () => {
  const one: Outcome = { calls: { getConfig: 1 }, end: 'landed', paid: 1, payments: 1, sends: [1], signed: 1 };
  const other: Outcome = { ...one, calls: { getConfig: 2 }, end: 'unsent', reason: 'busy' };

  it('says nothing about equal ends', () => {
    expect(compare({}, one, { ...one })).toEqual([]);
  });

  it('names each field that differs without a row', () => {
    expect(compare({ differs: { first: ['end'] } }, one, other)).toEqual([
      'calls.getConfig: JS 1, Go 2',
      'reason: JS nothing, Go "busy"',
    ]);
  });

  it('refuses a row that is no longer needed', () => {
    const differs = { first: ['calls.getConfig', 'end', 'reason'], second: ['paid'] };
    expect(compare({ differs }, one, other)).toEqual(['second is not needed for paid']);
  });
});
