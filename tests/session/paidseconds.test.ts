import { describe, expect, it } from 'vitest';

import { paidSeconds } from '../../src/session/paidseconds.js';

describe('T1/go/session/paidseconds/TestPaidSeconds', () => {
  it.each([
    ['the clocks agree', 600n, 600n, 599n, 600n],
    ['a clock set forward pays nothing by itself', 600n, 4_200n, 600n, 600n],
    ['a clock set back does not make the node a cheater', 600n, 0n, 600n, 600n],
    ['a sleep is paid', 600n, 2_400n, 2_399n, 2_399n],
    ['a node cannot claim more than the time that passed', 600n, 600n, 4_200n, 600n],
  ])('%s', (_, elapsed, wall, node, want) => {
    expect(paidSeconds(elapsed, wall, node)).toBe(want);
  });
});
