import type { Address } from '@solana/kit';

import type { TxError } from '../core/tx-error.js';
import { getDistributorErrorMessage } from '../generated/distributor/index.js';
import { getDvpnErrorMessage } from '../generated/dvpn/index.js';

// The generated functions take only the codes that they know, and give undefined for any other number all the same.
const distributorMessage = getDistributorErrorMessage as Lookup;
const dvpnMessage = getDvpnErrorMessage as Lookup;

/**
 * One of the Sentinel programs refused. Compare `code` with the constants `DVPN_ERROR__…` or `DISTRIBUTOR_ERROR__…`.
 * As in Go, an error that the logs of the distributor name is a `TxError` instead, with the same `code`.
 */
export class ProgramError extends Error {
  override readonly name = 'ProgramError';
  readonly code: number;
  readonly program: 'distributor' | 'dvpn';

  constructor(program: 'distributor' | 'dvpn', message: string, cause: TxError) {
    super(`program error: ${message}`, { cause });
    this.code = cause.code ?? 0;
    this.program = program;
  }
}

/** The addresses of the two Sentinel programs. */
export interface ProgramIds {
  readonly distributor: Address;
  readonly dvpn: Address;
}

type Lookup = (code: number) => string | undefined;

/** Names an error of a Sentinel program; every other error stays as it is. */
export function programError(decoded: TxError, ids: ProgramIds): Error {
  if (decoded.code === undefined) return decoded;
  if (decoded.program === ids.dvpn) {
    const message = dvpnMessage(decoded.code);
    if (message !== undefined) return new ProgramError('dvpn', message, decoded);
  } else if (decoded.program === ids.distributor && decoded.errorName === undefined) {
    const message = distributorMessage(decoded.code);
    if (message !== undefined) return new ProgramError('distributor', message, decoded);
  }
  return decoded;
}
