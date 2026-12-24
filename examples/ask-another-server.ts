// A payment is unclear, because the server that got it does not answer or has not seen it. Another server may know more.
import type { InFlight, Sender } from 'sentinel-solana-js-sdk';

/**
 * Tells whether one of the servers saw the payment land. Give what `beforeSend` recorded, and a `Sender` for each server.
 *
 * Only `landed` counts. `false` says nothing: a server can be behind, or keep a short history and call a payment expired
 * that landed long ago. So never pay again because of it; `sender.settle` and the account that the payment changes
 * decide about that.
 */
export async function landedElsewhere(sent: InFlight, servers: readonly Sender[]): Promise<boolean> {
  // Without the signed bytes `settle` only asks. With them it would also send the payment again.
  const { lastValidBlockHeight, signature } = sent;
  for (const server of servers) {
    try {
      const { state } = await server.settle({ lastValidBlockHeight, signature });
      if (state === 'landed') return true;
    } catch (error) {
      console.warn('a server gave no answer; the next one is asked', error);
    }
  }
  return false;
}
