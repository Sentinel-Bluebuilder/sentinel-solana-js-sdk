// Each call of the node API and of the provider API with each answer of the case files, with this SDK: how it ends, and
// how often it asks. The same are played against the Go SDK in go-api.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';

import { playApiWithJs, readApiCases } from './api-side.js';
import type { ApiOutcome } from './api-side.js';
import { pool } from './side.js';

const AT_ONCE = 16;
const CASES = readApiCases();

const ends = new Map<string, Promise<ApiOutcome>>();

describe('T4/side-by-side-api', { timeout: 120_000 }, () => {
  beforeAll(() => {
    const run = pool(AT_ONCE);
    for (const one of CASES) {
      const end = run(() => playApiWithJs(one));
      end.catch(() => undefined); // the test of this situation tells it
      ends.set(one.name, end);
    }
  });

  it.each(CASES)('$name', async ({ answer, name }) => {
    const outcome = await ends.get(name);
    const requests = JSON.parse(outcome?.get('requests') ?? '[]') as readonly string[];
    expect({ end: outcome?.get('end'), requests: requests.length }).toEqual({
      end: JSON.stringify(answer.end),
      requests: answer.requests ?? 1,
    });
    // Whoever asks again asks for the same.
    expect(new Set(requests).size).toBe(1);
  });
});
