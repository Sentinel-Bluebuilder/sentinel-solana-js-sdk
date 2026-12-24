import { expect, it } from 'vitest';

import { concatBytes } from '../../src/core/bytes.js';

it('T1/concat-bytes: gives all parts in one array of its own', () => {
  const first = new Uint8Array([1, 2]);
  const all = concatBytes([first, new Uint8Array(), new Uint8Array([3])]);
  expect([...all]).toEqual([1, 2, 3]);
  expect(concatBytes([])).toHaveLength(0);

  const copy = concatBytes([first]);
  copy[0] = 9;
  expect(first[0]).toBe(1);
});
