import type { Address } from '@solana/kit';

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
