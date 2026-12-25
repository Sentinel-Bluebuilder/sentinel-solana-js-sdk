// A few whole sessions of the payer, and the edges of the paid seconds, as the Go SDK has them.
import { describe, expect, it } from 'vitest';

import { paidSeconds } from '../../src/session/index.js';
import { firstDifference } from '../support/go-payer.js';
import type { GoSession } from '../support/go-payer.js';
import { readVectors } from '../vectors.js';

interface SecondsVector {
  readonly elapsed: string;
  readonly node: string;
  readonly result: string;
  readonly wall: string;
}

describe('T2/paid-seconds-edges', () => {
  it('each edge of the three clocks is as in Go', () => {
    const vectors = readVectors<SecondsVector>('paid-seconds');
    expect(vectors).toHaveLength(343);
    for (const { elapsed, node, result, wall } of vectors) {
      expect(paidSeconds(BigInt(elapsed), BigInt(wall), BigInt(node))).toBe(BigInt(result));
    }
  });
});

describe('T2/payer-sessions', () => {
  const sessions = readVectors<GoSession>('payer-sessions');

  it('there is one with a lead that is paced, one that is fast, one with a block, and one by the hour', () => {
    expect(sessions.length).toBeGreaterThanOrEqual(4);
    expect(new Set(sessions.map(({ basis }) => basis))).toEqual(new Set(['per_gb', 'per_hour']));
  });

  it.each(sessions.map((played) => [played.number, played] as const))('session %d decides as Go does', (_, played) => {
    const seen = new Set<string>();
    expect(firstDifference(played, seen)).toBeUndefined();
    expect(seen).toContain('nextAt true');
  });

  it('one other answer of Go is found', () => {
    const [played] = sessions;
    if (played === undefined) throw new Error('no session');
    const last = played.steps.length - 1;
    const steps = played.steps.map((step, index) =>
      index === last ? { ...step, out: [...step.out.slice(0, -1), 'other'] } : step,
    );
    expect(firstDifference({ ...played, steps }, new Set())).toContain(`step ${String(last)}, `);
  });
});
