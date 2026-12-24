// Devnet, two reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_READS is set.
import type { Address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import { Client, defaultRpcConfig, newClient } from '../../src/index.js';

// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
/** The other times in the same account are those of an epoch, which lasts for days. */
const MOST_APART_SECONDS = 300;
const PAUSE_MS = 10_000;

describe.skipIf(process.env['SENTINEL_READS'] === undefined)('T5/live-chain-time', { timeout: 60_000 }, () => {
  it('is the time of now, and goes on', async () => {
    const { rpc } = newClient(defaultRpcConfig('devnet'));
    // The token is not looked at here.
    const client = new Client({ network: { mint: PROGRAM, name: 'devnet', programId: PROGRAM }, rpc });
    const first = await client.chainTime();
    const apart = Math.abs(Number(first) - Date.now() / 1_000);
    process.stdout.write(`\nthe chain and this computer are ${apart.toFixed(0)} s apart\n`);
    expect(apart).toBeLessThan(MOST_APART_SECONDS);

    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    expect(await client.chainTime()).toBeGreaterThan(first);
  });
});
