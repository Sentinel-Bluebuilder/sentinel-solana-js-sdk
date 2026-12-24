import { getAddressEncoder, getProgramDerivedAddress, type Address, type ProgramDerivedAddress } from '@solana/kit';

// eslint-disable-next-line sentinel/no-address -- the same on every network
export const ASSOCIATED_TOKEN_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL' as Address;
// eslint-disable-next-line sentinel/no-address -- the same on every network
const UPGRADEABLE_LOADER_PROGRAM = 'BPFLoaderUpgradeab1e11111111111111111111111' as Address;

/** What the address of an associated token account is made of. */
export interface AssociatedTokenSeeds {
  readonly mint: Address;
  readonly owner: Address;
  readonly tokenProgram: Address;
}

/** The token account that belongs to an owner by convention. The vault and a beneficiary's account are such accounts. */
export function findAssociatedTokenAddress(seeds: AssociatedTokenSeeds): Promise<ProgramDerivedAddress> {
  const { encode } = getAddressEncoder();
  return getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM,
    seeds: [encode(seeds.owner), encode(seeds.tokenProgram), encode(seeds.mint)],
  });
}

/** The account that holds the code of a program and who may change it. */
export async function findProgramDataAddress(programId: Address): Promise<Address> {
  const [address] = await getProgramDerivedAddress({
    programAddress: UPGRADEABLE_LOADER_PROGRAM,
    seeds: [getAddressEncoder().encode(programId)],
  });
  return address;
}
