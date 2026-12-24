import { address, type Address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { findAssociatedTokenAddress, findProgramDataAddress } from '../../src/core/pda.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { readVectors } from '../vectors.js';

interface AddressVector {
  readonly address: Address;
  readonly args: readonly [owner: Address, tokenProgram: Address, mint: Address];
  readonly bump: number;
  readonly function: string;
}

describe('T1/core-program-data-address (T1/go/core/pda/TestFindProgramDataAddress)', () => {
  it('is that of the Go test', async () => {
    // eslint-disable-next-line sentinel/no-address -- the value in the Go test
    const want = address('5GSKPPg13FFSanypyix8HbwRkzbAErWUGKuVnNjTsw1C');
    expect(await findProgramDataAddress(DVPN_PROGRAM_ADDRESS)).toBe(want);
  });
});

describe('the address of a token account', () => {
  const vectors = readVectors<AddressVector>('addresses').filter((one) => one.function === 'dvpn.FindVaultAddress');

  it('is the one that Go finds, for each owner, token program and token', async () => {
    expect(vectors.length).toBeGreaterThan(0);
    for (const { address: want, args, bump } of vectors) {
      const [owner, tokenProgram, mint] = args;
      expect(await findAssociatedTokenAddress({ mint, owner, tokenProgram })).toEqual([want, bump]);
    }
  });
});
