import type { NetworkName } from '../version/version.js';

/** Far longer than a blockhash lives, also on a slow computer. */
const KEPT_MS = 600_000;
/** Below this number a local chain costs no memory worth a look. */
const LOCAL_KEPT_COUNT = 1_000;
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

type Owner = Pick<UsedMessage, 'id' | 'lastValidBlockHeight'> & {
  /** In the time of `performance.now()`. */
  readonly claimedAt: number;
};

/** Remembers which send uses a message. False when it is another one: equal bytes have one signature and pay once. */
export function claimMessage({ id, lastValidBlockHeight, message, network }: UsedMessage): boolean {
  const owner = used[network].get(message);
  if (owner !== undefined) return owner.id === id;
  used[network].set(message, { claimedAt: performance.now(), id, lastValidBlockHeight });
  return true;
}

/**
 * Forgets the messages that can never land any more. `newest` is the last valid height of a blockhash that the server
 * has just given, so the chain has reached the height 150 blocks before it. None of the last ten minutes goes: of several
 * servers behind one address, one may stand still and give an old blockhash again, and an equal payment would get the
 * signature of the first. A local chain can begin again at 0, so its heights prove nothing: there the oldest messages go
 * when there are many.
 */
export function forgetExpired(network: NetworkName, newest: bigint): void {
  if (network === 'localnet') {
    forgetOldest();
    return;
  }
  const now = performance.now();
  for (const [message, { claimedAt, lastValidBlockHeight }] of used[network]) {
    const isOld = now - claimedAt > KEPT_MS;
    if (isOld && lastValidBlockHeight < newest - VALID_BLOCKS) used[network].delete(message);
  }
}

function forgetOldest(): void {
  const now = performance.now();
  // A map gives its entries in the order in which they came.
  for (const [message, { claimedAt }] of used.localnet) {
    if (used.localnet.size <= LOCAL_KEPT_COUNT || now - claimedAt <= KEPT_MS) return;
    used.localnet.delete(message);
  }
}
