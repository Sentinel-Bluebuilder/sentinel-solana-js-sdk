// Public reports of faults in the parts of the package, all made up here: the real ones are asked for once a week.
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

describe('T13/reports', () => {
  it('finds a made-up report on each part, and takes a reason only with its date and for a part that we have', () => {
    const said = spawnSync(process.execPath, ['tools/advisories.mjs', '--selftest'], { encoding: 'utf8' });
    expect(said.stdout + said.stderr).toMatch(/^selftest: (\d+) of \1\n$/);
    expect(said.status).toBe(0);
  });
});
