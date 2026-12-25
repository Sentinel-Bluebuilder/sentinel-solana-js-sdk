// How the release is compared with its list of parts. The release itself is made in environments.yml: it needs the net.
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

describe('T13/release-dry-run', () => {
  it('sees a file that is missing, changed or too many', () => {
    const said = spawnSync(process.execPath, ['tools/dry-run.mjs', 'selftest'], { encoding: 'utf8' });
    expect(said.stdout + said.stderr).toMatch(/^selftest: (\d+) of \1\n$/);
    expect(said.status).toBe(0);
  });
});
