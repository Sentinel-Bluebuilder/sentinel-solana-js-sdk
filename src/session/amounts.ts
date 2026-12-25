export const MAX_U64 = 0xffff_ffff_ffff_ffffn;

/** Refuses what is no amount of the chain: with undefined as the escrow the payer would sign without a limit. */
export function checkAmounts(amounts: Readonly<Record<string, unknown>>): void {
  for (const [name, amount] of Object.entries(amounts)) {
    if (typeof amount === 'bigint' && amount >= 0n && amount <= MAX_U64) continue;
    throw new RangeError(`${name} is not a bigint from 0 to 2^64 - 1`);
  }
}
