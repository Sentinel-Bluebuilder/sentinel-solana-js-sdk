// Devnet, reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_LIVE_READS is set.
//
// Transactions of the program that landed, and every event in them read twice: by the parser for any event, and by its
// own. One call in three seconds. It names the events that it did not meet; that is no proof that there never was one.
import { setTimeout as wait } from 'node:timers/promises';

import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { defaultRpcConfig, newClient } from '../../src/index.js';
import { DVPN_PARSERS, readTwice } from '../support/events.js';
import { PROGRAM } from '../support/live.js';

const MOST_READ = 40;
const PAGE = 1_000;
const REST_MS = 3_000;

describe.skipIf(process.env['SENTINEL_LIVE_READS'] === undefined)('T5/live-events', { timeout: 300_000 }, () => {
  it('every event of the program on devnet is read by its own parser too', async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    const all = await rpc.getSignaturesForAddress(PROGRAM, { limit: PAGE }).send();
    const landed = all.filter(({ err }) => err === null);
    // Spread over the whole page: what stands side by side is often the same.
    const step = Math.max(1, Math.floor(landed.length / MOST_READ));
    const chosen = landed.filter((_, i) => i % step === 0).slice(0, MOST_READ);
    expect(chosen.length).toBeGreaterThan(0);

    const counts = new Map<string, number>();
    const about = { own: DVPN_PARSERS, parse: dvpn.parseDvpnEvent, programId: PROGRAM };
    for (const { signature } of chosen) {
      await wait(REST_MS);
      const config = { encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
      const found: unknown = await rpc.getTransaction(signature, config as never).send();
      const logs = (found as { meta: { logMessages: readonly string[] | null } | null } | null)?.meta?.logMessages;
      for (const { name } of readTwice(logs ?? [], about)) counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    const missing = Object.keys(DVPN_PARSERS).filter((name) => !counts.has(name));
    const text = [...counts].map(([name, count]) => `${name} ${String(count)}`).join(', ');
    process.stdout.write(`read ${String(chosen.length)} of ${String(all.length)}: ${text}\n`);
    process.stdout.write(`not met: ${missing.join(', ')}\n`);
    expect(counts.size).toBeGreaterThan(0);
  });
});
