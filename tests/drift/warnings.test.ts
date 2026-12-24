import { describe, expect, it } from 'vitest';

import { warningsOf, type Look } from '../support/drift.js';

const look = (what: string, state: Look['state']): Look => ({ state, what });

describe('T15/drift-warnings', () => {
  it('a run that saw nothing says so, and does not look like a good one', () => {
    const nothing = '::warning title=kind SAW NOTHING::none of 2 could be read, so this run says nothing about drift';
    expect(warningsOf('kind', [look('a', 'not known'), look('b', 'not known')])).toEqual([nothing]);
    expect(warningsOf('kind', [])).toEqual([nothing.replace('2', '0')]);
  });

  it('names what changed and what could not be read, each kind in one line', () => {
    const looks = [look('a', 'same'), look('b', 'changed'), look('c', 'changed'), look('100 %', 'not known')];
    expect(warningsOf('kind', looks)).toEqual([
      '::warning title=kind%3A changed::b%0Ac',
      '::warning title=kind%3A not known::100 %25',
    ]);
  });

  it('says nothing when all is the same', () => {
    expect(warningsOf('kind', [look('a', 'same')])).toEqual([]);
  });
});
