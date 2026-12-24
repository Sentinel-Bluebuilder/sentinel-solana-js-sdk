import type { NetworkName } from '../version/version.js';

/** The blocks between a new blockhash and the last block that takes it. */
const VALID_BLOCKS = 150n;

// One memory for the process is the point: two senders with equal bytes would make one payment, and both would say that
// theirs has landed.
const used: Readonly<Record<NetworkName, Map<string, Owner>>> = {
  devnet: new Map(),
  localnet: new Map(),
  mainnet: new Map(),
};
/** A message, and the send that wants to use it. */
export interface UsedMessage {
  /** Names the send. Its tries may use one message again. */
  readonly id: symbol;
  readonly lastValidBlockHeight: bigint;
  readonly message: string;
  readonly network: NetworkName;
}

type Owner = Pick<UsedMessage, 'id' | 'lastValidBlockHeight'>;

/** Remembers which send uses a message. False when it is another one: equal bytes have one signature and pay once. */
export function claimMessage({ id, lastValidBlockHeight, message, network }: UsedMessage): boolean {
  const owner = used[network].get(message);
  if (owner !== undefined) return owner.id === id;
  used[network].set(message, { id, lastValidBlockHeight });
  return true;
}

/**
 * Forgets the messages that can never land any more. `newest` is the last valid height of a blockhash that the server
 * has just given, so the chain has reached the height 150 blocks before it.
 */
export function forgetExpired(network: NetworkName, newest: bigint): void {
  // A local chain can begin again at 0, so its heights prove nothing.
  if (network === 'localnet') return;
  for (const [message, { lastValidBlockHeight }] of used[network]) {
    if (lastValidBlockHeight < newest - VALID_BLOCKS) used[network].delete(message);
  }
}
