import type { AccountMeta, AccountSignerMeta, Address, Instruction } from '@solana/kit';

/** The same instruction for another deployment of the program, with more accounts at its end. */
export function withProgramId(
  instruction: Instruction,
  programId: Address,
  remainingAccounts: readonly (AccountMeta | AccountSignerMeta)[] = [],
): Instruction {
  return {
    ...instruction,
    accounts: [...(instruction.accounts ?? []), ...remainingAccounts],
    programAddress: programId,
  };
}
