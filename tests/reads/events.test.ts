// Devnet, reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_READS is set.
//
// Transactions of the program that landed, and every event in them read twice: by the parser for any event, and by its
// own. One call in 3 seconds. It names the events that it did not meet; that is no proof that there never was one. What
// is printed are counts and names of events, and no address, also when the test fails.
import type { Address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { defaultRpcConfig, newClient } from '../../src/index.js';
import { DVPN_PARSERS, readTwice } from '../support/events.js';

// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
const MOST_READ = 40;
const PAGE = 1_000;
const PAUSE_MS = 3_000;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

/** The names of the events in the logs. */
function namesIn(logs: readonly string[]): readonly string[] {
  try {
    const about = { own: DVPN_PARSERS, parse: dvpn.parseDvpnEvent, programId: PROGRAM };
    return readTwice(logs, about).map(({ name }) => name);
  } catch (error) {
    // The rest of the text holds what stands in the event.
    const [what = ''] = (error as Error).message.split(':');
    // eslint-disable-next-line preserve-caught-error -- the cause would be printed too
    throw new Error(`an event of devnet is not read alike: ${what}`);
  }
}

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T5/live-events', { timeout: 300_000 }, () => {
  it('every event of the program on devnet is read by its own parser too', async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    const all = await rpc.getSignaturesForAddress(PROGRAM, { limit: PAGE }).send();
    const landed = all.filter(({ err }) => err === null);
    // Spread over the whole page: what stands side by side is often the same.
    const step = Math.max(1, Math.floor(landed.length / MOST_READ));
    const chosen = landed.filter((_, i) => i % step === 0).slice(0, MOST_READ);
    expect(chosen.length).toBeGreaterThan(0);

    const counts = new Map<string, number>();
    for (const { signature } of chosen) {
      await pause();
      const config = { encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
      const found: unknown = await rpc.getTransaction(signature, config as never).send();
      const logs = (found as { meta: { logMessages: readonly string[] | null } | null } | null)?.meta?.logMessages;
      for (const name of namesIn(logs ?? [])) counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    const missing = Object.keys(DVPN_PARSERS).filter((name) => !counts.has(name));
    const text = [...counts].map(([name, count]) => `${name} ${String(count)}`).join(', ');
    process.stdout.write(`\nread ${String(chosen.length)} of ${String(all.length)} transactions: ${text}\n`);
    process.stdout.write(`not met: ${missing.join(', ')}\n`);
    expect(counts.size).toBeGreaterThan(0);
  });
});
