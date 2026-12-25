import type { GetGenesisHashApi, Rpc } from '@solana/kit';

import { abortable } from '../core/wait.js';
import { wrapError } from '../core/wrap-error.js';
import { checkNetworkName, type NetworkName } from '../version/version.js';
import { present } from './confirm.js';
import { isMethodNotFound } from './rpc-failure.js';

// The public networks. A local one has a new hash each time, so it is not checked.
const GENESIS_HASHES: Readonly<Record<NetworkName, string | undefined>> = {
  // eslint-disable-next-line sentinel/no-address -- names the network, not an account
  devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
  localnet: undefined,
  // eslint-disable-next-line sentinel/no-address -- names the network, not an account
  mainnet: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
};

/** The RPC server belongs to another network than the one the caller named. */
export class WrongNetworkError extends Error {
  override readonly name = 'WrongNetworkError';

  constructor(network: NetworkName, genesisHash: string) {
    super(`the rpc server is on another network: expected ${network}, the server has genesis hash ${genesisHash}`);
  }
}

/**
 * Compares the server with the network it should be on. A server that does not offer the question passes: that says
 * nothing about its network. Every other failed read is an error.
 */
export async function checkNetwork(rpc: Rpc<GetGenesisHashApi>, network: string, signal?: AbortSignal): Promise<void> {
  checkNetworkName(network);
  const expected = GENESIS_HASHES[network];
  if (expected === undefined) return;

  let genesisHash: string;
  try {
    genesisHash = present(await rpc.getGenesisHash().send(abortable(signal)));
  } catch (error) {
    if (isMethodNotFound(error)) return;
    throw wrapError('asking the rpc server for its network', error);
  }
  if (genesisHash !== expected) throw new WrongNetworkError(network, genesisHash);
}
