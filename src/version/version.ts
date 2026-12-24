import type { Address } from '@solana/kit';

import { checkAddress } from '../validate/validate.js';

const NETWORK_NAMES: readonly string[] = ['devnet', 'localnet', 'mainnet'] satisfies readonly NetworkName[];

/** The name is no network. With "main" for "mainnet" nothing would check which network a payment goes to. */
export class UnknownNetworkError extends Error {
  override readonly name = 'UnknownNetworkError';

  constructor(network: string) {
    super(`unknown network "${network}": use mainnet, devnet or localnet`);
  }
}

/** The networks a program can live on. The local one is new each time, so nobody can check a server against it. */
export type NetworkName = 'devnet' | 'localnet' | 'mainnet';

/** Names the program that every call talks to. There is no default: the caller decides where money goes. */
export interface Network {
  readonly mint: Address;
  readonly name: NetworkName;
  readonly programId: Address;
}

/** Refuses every name but the known ones, also an empty one. */
export function checkNetworkName(name: string): asserts name is NetworkName {
  if (!NETWORK_NAMES.includes(name)) throw new UnknownNetworkError(name);
}

/** Refuses a network without its program or its token: nothing may fall back to the ones that the SDK knows. */
export function validateNetwork({ mint, name, programId }: Network): void {
  checkNetworkName(name);
  checkAddress('programId', programId);
  checkAddress('mint', mint);
}
