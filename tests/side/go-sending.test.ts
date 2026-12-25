// Each situation of the case files with this SDK and with the public Go SDK, side by side: the same end, the same number
// of different payments, or a row of the list of differences. SENTINEL_GO_SIDE names the program of vectors/side; without
// it nothing runs here.
import { beforeAll, describe, expect, it } from 'vitest';

import { compare, playGo, playJs, pool, readCases } from './side.js';
import type { Outcome } from './side.js';

const AT_ONCE = 8;
const CASES = [...readCases('sending'), ...readCases('settling')];
const PROGRAM = process.env['SENTINEL_GO_SIDE'];

const ends = new Map<string, Promise<readonly [Outcome, Outcome]>>();

describe.skipIf(PROGRAM === undefined)('T5/side-by-side-sending', { timeout: 300_000 }, () => {
  beforeAll(() => {
    const run = pool(AT_ONCE);
    for (const one of CASES) {
      const end = run(() => Promise.all([playJs(one), playGo(one, PROGRAM ?? '')]));
      end.catch(() => undefined); // the test of this situation tells it
      ends.set(one.name, end);
    }
  });

  it.each(CASES)('$name', async (one) => {
    const [js, go] = (await ends.get(one.name)) ?? expect.fail('not played');
    expect(js.end).toBe(one.end);
    expect(compare(one, js, go)).toEqual([]);
  });
});
