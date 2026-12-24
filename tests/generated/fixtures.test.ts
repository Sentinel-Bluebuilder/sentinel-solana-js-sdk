import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const FOLDER = 'tests/fixtures/';

describe('T3/fixture-programs', () => {
  const programs = readdirSync(FOLDER).filter((name) => name.endsWith('.so'));
  const [, ...chapters] = readFileSync(`${FOLDER}SOURCE.md`, 'utf8').split(/^## /m);

  it('has a chapter in SOURCE.md for each program, and no other', () => {
    expect(chapters.map((chapter) => chapter.split('\n')[0])).toEqual(expect.arrayContaining(programs));
    expect(chapters).toHaveLength(programs.length);
  });

  it.each(programs)('%s is the file that SOURCE.md names', (name) => {
    // The width of the columns may change.
    const chapter = chapters.find((text) => text.startsWith(`${name}\n`))?.replace(/ +/g, ' ');
    const bytes = readFileSync(FOLDER + name);
    expect(chapter).toContain(`| Size | ${String(bytes.length)} bytes |`);
    expect(chapter).toContain(`| SHA-256 | \`${createHash('sha256').update(bytes).digest('hex')}\` |`);
  });
});
