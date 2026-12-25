// The list of parts of a release. That the one of this package has no problem is in contents.test.ts, which packs it.
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

describe('T13/parts', () => {
  it('sees a part that is missing, without a licence, without a checksum, or that nobody decided about', () => {
    const said = spawnSync(process.execPath, ['tools/parts.mjs', '--selftest'], { encoding: 'utf8' });
    expect(said.stdout + said.stderr).toMatch(/^selftest: (\d+) of \1\n$/);
    expect(said.status).toBe(0);
  });
});
