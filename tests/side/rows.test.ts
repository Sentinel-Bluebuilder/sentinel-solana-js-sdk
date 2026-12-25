// Each name in a case file stands for one row of docs/DEVIATIONS.md. Private, like that list.
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { readApiCases } from './api-side.js';
import rows from './rows.json' with { type: 'json' };
import { ANY_SERVICE, LONG_NUMBER, SPELLING } from './random-side.js';
import { readCases } from './side.js';

it('T1/side-by-side-rows: each named difference has its row, and each row a situation', () => {
  const named = new Set(
    [...readCases('sending'), ...readCases('settling'), ...readApiCases().map(({ answer }) => answer)].flatMap(
      ({ differs = {} }) => Object.keys(differs),
    ),
  );
  for (const name of [ANY_SERVICE, LONG_NUMBER, SPELLING]) named.add(name); // only random answers have them
  expect([...named].sort()).toEqual(Object.keys(rows).sort());

  const list = readFileSync('docs/DEVIATIONS.md', 'utf8');
  for (const id of Object.values(rows)) expect(list).toContain(`| ${id} |`);
});
