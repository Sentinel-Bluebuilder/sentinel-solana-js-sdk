// What a payer does with input that TypeScript would refuse, and with a clock that is set back.
import { describe, expect, it } from 'vitest';

import { Payer } from '../../src/session/index.js';
import type { Terms, Usage } from '../../src/session/session.js';

const BLOCK = 16_000_000n;
const ESCROW = 1_000n;
const GB = 1_000_000_000n;
const HOUR_MS = 3_600_000;
const MAX_U64 = 2n ** 64n - 1n;
const PRICE = 1_000n;

const NONE: Usage = { rxBytes: 0n, seconds: 0n, txBytes: 0n };
const used = (rxBytes: bigint): Usage => ({ ...NONE, rxBytes });

function newPayer(changes: Partial<ConstructorParameters<typeof Payer>[0]> = {}): Payer {
  const terms: Terms = { basis: 'per_gb', price: PRICE };
  return new Payer({ block: BLOCK, escrow: ESCROW, terms, tolerancePercent: 5, ...changes });
}

describe('T1/payer-refuses-no-amount', () => {
  const wrong: readonly (readonly [string, unknown])[] = [
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['a number', 1_000],
    ['a text', '1000'],
    ['less than nothing', -1n],
    ['more than the chain can hold', MAX_U64 + 1n],
  ];

  it.each(wrong)('%s is no deposit, so nothing is signed without a limit', (_name, value) => {
    expect(() => newPayer({ escrow: value as bigint })).toThrow('escrow is not a bigint');
    const payer = newPayer();
    expect(() => payer.raiseEscrow(value as bigint)).toThrow('escrow is not a bigint');
    expect(payer.escrow).toBe(ESCROW);
    expect(payer.next(used(50n * GB), NONE).cumulative).toBe(ESCROW);
  });

  it.each(wrong)('%s is refused everywhere else, before anything changes', (_name, value) => {
    const amount = value as bigint;
    expect(() => newPayer({ block: amount })).toThrow('block is not');
    expect(() => newPayer({ terms: { basis: 'per_gb', price: amount } })).toThrow('price is not');
    const payer = newPayer();
    expect(() => {
      payer.recordIssued(amount);
    }).toThrow('cumulative is not');
    expect(() => {
      payer.resume(500n, amount);
    }).toThrow('settled is not');
    expect(() => {
      payer.resume(amount, 0n);
    }).toThrow('paid is not');
    expect(() => {
      payer.capLead(amount, 0n);
    }).toThrow('minBlock is not');
    expect(() => {
      payer.capLead(0n, amount);
    }).toThrow('ceiling is not');
    expect(() => payer.opening(amount, BLOCK)).toThrow('owedNow is not');
    expect(() => payer.opening(0n, amount)).toThrow('minBlock is not');
    expect([payer.paid, payer.lead]).toEqual([0n, BLOCK]);
  });

  it('the whole range of the chain is good', () => {
    const payer = newPayer({ escrow: MAX_U64 });
    payer.recordIssued(MAX_U64);
    expect([payer.escrow, payer.paid]).toEqual([MAX_U64, MAX_U64]);
    expect(newPayer({ escrow: 0n }).escrow).toBe(0n);
  });

  it.each<unknown>([Number.NaN, Infinity, undefined, 12.5, -1, -10, 256])('%s is no tolerance', (value) => {
    expect(() => newPayer({ tolerancePercent: value as number })).toThrow('tolerancePercent is not a whole number');
  });

  it.each([0, 255])('%i is a tolerance', (tolerancePercent) => {
    expect(() => {
      newPayer({ tolerancePercent }).audit(NONE, { owed: 0n, settled: 0n, usage: NONE });
    }).not.toThrow();
  });

  it('a node that names no rate for vouchers is one with a rate of 0', () => {
    const [none, zero] = [newPayer(), newPayer()];
    none.setVoucherRate(undefined);
    zero.setVoucherRate(0n);
    for (const payer of [none, zero]) payer.capLead(BLOCK, 0n);
    expect(none.lead).toBe(zero.lead);
    expect(none.nextAt(used(1n), NONE, 1_000)).toEqual(zero.nextAt(used(1n), NONE, 1_000));
    expect(() => {
      none.setVoucherRate(2 as unknown as bigint);
    }).toThrow('perSecond is not');
  });
});

describe('T1/payer-keeps-its-price', () => {
  it('an app that changes its terms does not change those of a running session', () => {
    const terms = { basis: 'per_gb' as const, price: 10n };
    const payer = newPayer({ terms });
    const before = payer.next(used(2n * GB), NONE).cumulative;
    terms.price = 100n;
    expect(payer.next(used(2n * GB), NONE).cumulative).toBe(before);
  });
});

describe('T1/payer-clock-set-back', () => {
  /** Uses 5 MB a second and asks five times a second. Gives the vouchers that were due. */
  function run(payer: Payer, fromMs: number, seconds: number, bytes: bigint): { bytes: bigint; vouchers: number } {
    let vouchers = 0;
    let count = bytes;
    for (let atMs = fromMs; atMs < fromMs + seconds * 1_000; atMs += 200) {
      count += 1_000_000n;
      const { cumulative, issue } = payer.nextAt(used(count), used(count), atMs);
      if (!issue) continue;
      payer.recordIssued(cumulative);
      vouchers += 1;
    }
    return { bytes: count, vouchers };
  }

  it('the vouchers go on, and the node is never owed more than it has', () => {
    const payer = newPayer({ escrow: 100_000_000n, terms: { basis: 'per_gb', price: 1_000_000n } });
    payer.capLead(BLOCK, 0n);
    payer.recordIssued(payer.opening(0n, BLOCK));
    const first = run(payer, 2 * HOUR_MS, 60, 0n);
    expect(first.vouchers).toBeGreaterThan(3);

    payer.backoff(2 * HOUR_MS + 60_000);
    const second = run(payer, HOUR_MS, 60, first.bytes);
    expect(second.vouchers).toBeGreaterThan(3);
    // A byte costs a thousandth of a unit.
    expect(payer.paid).toBeGreaterThanOrEqual(second.bytes / 1_000n);
  });

  it('a call that is a little late does not lose the pace', () => {
    const payer = newPayer({ escrow: 100_000_000n, terms: { basis: 'per_gb', price: 1_000_000n } });
    payer.capLead(BLOCK, 0n);
    payer.recordIssued(payer.opening(0n, BLOCK));
    const { bytes } = run(payer, HOUR_MS, 60, 0n);
    payer.backoff(HOUR_MS + 70_000);
    const more = used(bytes + 40_000_000n);
    expect(payer.nextAt(more, more, HOUR_MS + 59_000).issue).toBe(false);
  });
});
