// The payer and the paid seconds next to the Go SDK. SENTINEL_GO_PAYER names a folder with 2,000 random sessions, written
// by vectors/payer/main.go; without it nothing runs here.
import { createReadStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { describe, expect, it } from 'vitest';

import { paidSeconds } from '../../src/session/index.js';
import { firstDifference } from '../support/go-payer.js';
import type { GoSession } from '../support/go-payer.js';

const FOLDER = process.env['SENTINEL_GO_PAYER'];
const SESSIONS = 2_000;

/** Each way that a call can go. A run that misses one of them has not compared it. */
const WAYS = [
  'audit',
  'audit OwedMismatchError',
  'audit SettledChangedError',
  'audit UsageMismatchError',
  'backoff',
  'capLead',
  'closing false',
  'closing true',
  'counted false',
  'counted true',
  'next false',
  'next true',
  'nextAt false',
  'nextAt true',
  'observeVoucherRtt',
  'opening',
  'opening EscrowExhaustedError',
  'opening PrepayTooSmallError',
  'opening PrepayZeroError',
  'raiseEscrow false',
  'raiseEscrow true',
  'recordIssued',
  'resume',
  'setVoucherRate',
  'slowNode false',
  'slowNode true',
  'spentPaid false',
  'spentPaid true',
];

interface SecondsVector {
  readonly elapsed: string;
  readonly node: string;
  readonly result: string;
  readonly wall: string;
}

function read(name: string): readonly unknown[] {
  return (JSON.parse(readFileSync(join(FOLDER ?? '', name), 'utf8')) as { readonly vectors: readonly unknown[] })
    .vectors;
}

function differentSeconds(name: string): { readonly count: number; readonly different: readonly SecondsVector[] } {
  const vectors = read(name) as readonly SecondsVector[];
  const different = vectors.filter(
    ({ elapsed, node, result, wall }) => paidSeconds(BigInt(elapsed), BigInt(wall), BigInt(node)) !== BigInt(result),
  );
  return { count: vectors.length, different };
}

describe.skipIf(FOLDER === undefined)('T5/paid-seconds-with-go', () => {
  it('10,000 random clocks are as in Go', () => {
    expect(differentSeconds('paid-seconds-random.json')).toEqual({ count: 10_000, different: [] });
  });
});

describe.skipIf(FOLDER === undefined)('T5/payer-sessions-with-go', { timeout: 600_000 }, () => {
  it('2,000 random sessions decide as Go does, at each step', async () => {
    const seen = new Set<string>();
    const different: string[] = [];
    let count = 0;
    let fine = 0;
    for await (const line of createInterface({ input: createReadStream(join(FOLDER ?? '', 'payer-random.jsonl')) })) {
      const played = JSON.parse(line) as GoSession;
      count += 1;
      if (played.fine) fine += 1;
      const difference = firstDifference(played, seen);
      if (difference !== undefined) different.push(difference);
    }

    // The first ones and their number; all of them would hide it.
    expect({ count: different.length, first: different.slice(0, 5) }).toEqual({ count: 0, first: [] });
    expect(count).toBe(SESSIONS);
    expect(fine).toBeGreaterThan(SESSIONS / 10);
    expect(WAYS.filter((way) => !seen.has(way))).toEqual([]);
  });
});
