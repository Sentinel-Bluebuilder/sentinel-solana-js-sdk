// The situations that are not published, with this SDK and with the public Go SDK. Private, like their case files: only
// tests/side/private-in-wsl.sh plays them. Each difference is told with both values.
import { describe, expect, it } from 'vitest';

import { compare, playGo, playJs, readCases } from './side.js';

const CASES = readCases('', '-private');
const PROGRAM = process.env['SENTINEL_GO_SIDE_PRIVATE'];

describe.skipIf(PROGRAM === undefined)('T5/side-by-side-private', { timeout: 120_000 }, () => {
  it.each(CASES)('$name', async (one) => {
    const [js, go] = await Promise.all([playJs(one), playGo(one, PROGRAM ?? '')]);
    expect(js.end).toBe(one.end);
    expect(compare(one, js, go)).toEqual([]);
  });
});
