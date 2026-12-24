import { address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { findProgramDataAddress } from '../../src/core/pda.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';

describe('T1/core-program-data-address (T1/go/core/pda/TestFindProgramDataAddress)', () => {
  it('is that of the Go test', async () => {
    // eslint-disable-next-line sentinel/no-address -- the value in the Go test
    const want = address('5GSKPPg13FFSanypyix8HbwRkzbAErWUGKuVnNjTsw1C');
    expect(await findProgramDataAddress(DVPN_PROGRAM_ADDRESS)).toBe(want);
  });
});
