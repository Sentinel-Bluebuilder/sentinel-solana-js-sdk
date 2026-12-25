// Each call of the node API and of the provider API with each answer of the case files, with this SDK and with the public
// Go SDK, side by side: the same request, and the same value or refusal. SENTINEL_GO_SIDE names the program of
// vectors/side; without it nothing runs here.
import { beforeAll, describe, expect, it } from 'vitest';

import { playApiWithGo, playApiWithJs, readApiCases } from './api-side.js';
import type { ApiOutcome } from './api-side.js';
import { differences, pool } from './side.js';

const AT_ONCE = 8;
const CASES = readApiCases();
const PROGRAM = process.env['SENTINEL_GO_SIDE'];

const ends = new Map<string, Promise<readonly [ApiOutcome, ApiOutcome]>>();

describe.skipIf(PROGRAM === undefined)('T5/side-by-side-api', { timeout: 600_000 }, () => {
  beforeAll(() => {
    const run = pool(AT_ONCE);
    for (const one of CASES) {
      const end = run(() => Promise.all([playApiWithJs(one), playApiWithGo(one, PROGRAM ?? '')]));
      end.catch(() => undefined); // the test of this situation tells it
      ends.set(one.name, end);
    }
  });

  it.each(CASES)('$name', async ({ answer, name }) => {
    const [js, go] = (await ends.get(name)) ?? expect.fail('not played');
    expect(js.get('end')).toBe(JSON.stringify(answer.end));
    expect(differences(answer.differs ?? {}, js, go)).toEqual([]);
  });
});
