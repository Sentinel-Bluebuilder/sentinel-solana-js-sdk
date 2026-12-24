import type { Address } from '@solana/kit';

import { shouldFallBack, toSelfPaid } from './paymaster.js';
import { estimate, simulate, type Job, type Simulation } from './prepare.js';

/** The server did not say what the transaction costs. The cost is then unknown; it is not zero. */
export class PreviewUnavailableError extends Error {
  override readonly name = 'PreviewUnavailableError';

  constructor(missing: string, options?: ErrorOptions) {
    super(`the rpc server does not tell the cost of the transaction: ${missing}`, options);
  }
}

/** What an account gains, or loses when it is negative. */
export interface BalanceChange {
  readonly address: Address;
  readonly lamports: bigint;
}

/** What a transaction would take. */
export interface CostPreview {
  /**
   * Every account whose SOL changes, the network fee included. A payer of rent loses it, a new account gains it, and an
   * account that is closed gives it back.
   */
  readonly changes: readonly BalanceChange[];
  /** The network fee with the priority fee, in lamports. */
  readonly feeLamports: bigint;
  readonly feePayer: Address;
}

/** Tells what a send of this job would take now. Like a send, it lets the signer pay when the paymaster fails. */
export async function preview(job: Job): Promise<CostPreview> {
  const { context, paymaster } = job;
  try {
    return await previewOnce(job);
  } catch (error) {
    if (!shouldFallBack(paymaster, error, context.signal)) throw error;
    const instructions = toSelfPaid(job.instructions, job.signers, job.rentPayer);
    return previewOnce({ ...job, instructions, paymaster: undefined });
  }
}

function costOf(feePayer: Address, { accounts, fee, postBalances, preBalances }: Simulation): CostPreview {
  if (typeof fee !== 'bigint') throw new PreviewUnavailableError('no fee');
  if (!preBalances || !postBalances) throw new PreviewUnavailableError('no balances');
  if (preBalances.length !== accounts.length || postBalances.length !== accounts.length) {
    throw new PreviewUnavailableError('balances of other accounts');
  }

  const changes = accounts
    .map((address, index) => ({ address, lamports: (postBalances[index] ?? 0n) - (preBalances[index] ?? 0n) }))
    .filter(({ lamports }) => lamports !== 0n);
  return { changes, feeLamports: fee, feePayer };
}

async function previewOnce(job: Job): Promise<CostPreview> {
  const { draft, fee, simulation, units } = await estimate(job);
  // The estimate has run without a priority fee and with all the units, so only then was it the same transaction.
  const isFinal = fee === 0n && job.computeUnitLimit === undefined;
  return costOf(draft.payer, isFinal ? simulation : await simulate(draft, { fee, units }));
}
