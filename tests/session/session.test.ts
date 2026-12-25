import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import * as session from '../../src/session/session.js';
import { readVectors } from '../vectors.js';

const MAX_U64 = 2n ** 64n - 1n;

describe('T1/go/session/session/TestBasis_MarshalText', () => {
  it('reads the two names and no other', () => {
    expect(session.parseBasis('per_hour')).toBe('per_hour');
    expect(session.parseBasis('per_gb')).toBe('per_gb');
    for (const text of ['per_day', '', 'unknown', 'PER_GB', 'toString']) {
      expect(() => session.parseBasis(text)).toThrow(session.InvalidBasisError);
    }
  });
});

describe('T1/go/session/session/TestHeadroom', () => {
  it('is never below zero', () => {
    expect(session.headroom(150n, 100n)).toBe(50n);
    expect(session.headroom(100n, 150n)).toBe(0n);
    expect(session.headroom(100n, 100n)).toBe(0n);
    expect(session.headroom(MAX_U64, 0n)).toBe(MAX_U64);
  });
});

describe('T1/go/session/session/TestOwed_Properties', () => {
  const u64 = fc.bigInt({ max: MAX_U64, min: 0n });

  it('grows with the amount, and nothing is owed for a free basis', async () => {
    await fc.assert(
      fc.property(u64, u64, u64, (price, a, b) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        expect(session.owed('per_gb', price, low)).toBeLessThanOrEqual(session.owed('per_gb', price, high));
        expect(session.owed('per_gb', 0n, a)).toBe(0n);
      }),
    );
  });
});

describe('T1/go/session/session/TestOwed_RoundsUp', () => {
  it('rounds up and stops at the largest u64', () => {
    expect(session.owed('per_gb', 100n, 0n)).toBe(0n);
    expect(session.owed('per_gb', 100n, 1n)).toBe(1n);
    expect(session.owed('per_gb', 100n, session.BYTES_PER_GB)).toBe(100n);
    expect(session.owed('per_hour', 100n, 1_800n)).toBe(50n);
    expect(session.owed('per_gb', MAX_U64, MAX_U64)).toBe(MAX_U64);
  });
});

describe('T1/go/session/fuzz/FuzzOwed', () => {
  it('equals the exact price, rounded up', async () => {
    const u64 = fc.bigInt({ max: MAX_U64, min: 0n });
    await fc.assert(
      fc.property(fc.constantFrom(...session.BASES), u64, u64, (basis, price, amount) => {
        const unit = session.unitOf(basis);
        const result = session.owed(basis, price, amount);
        if (result === MAX_U64) expect(price * amount).toBeGreaterThan((MAX_U64 - 1n) * unit);
        else {
          expect(result * unit).toBeGreaterThanOrEqual(price * amount);
          expect((result - 1n) * unit).toBeLessThan(price * amount);
        }
      }),
      {
        examples: [
          ['per_gb', 1_000n, 1_000_000_000n],
          ['per_gb', 0n, MAX_U64],
          ['per_hour', MAX_U64, MAX_U64],
          ['per_hour', 3_600n, MAX_U64],
          ['per_gb', 1n, 1n],
        ],
      },
    );
  });
});

describe('T1/go/session/session/TestTerms_Validate', () => {
  it('takes both bases, also for free', () => {
    for (const terms of [
      { basis: 'per_gb', price: 1n },
      { basis: 'per_hour', price: 1n },
      { basis: 'per_gb', price: 0n },
    ] as const) {
      expect(() => {
        session.validateTerms(terms);
      }).not.toThrow();
    }
  });

  it.each(['', 'per_day'])('refuses the basis "%s"', (basis) => {
    expect(() => {
      session.validateTerms({ basis: basis as session.Basis, price: 1n });
    }).toThrow(session.InvalidBasisError);
  });
});

describe('T1/go/session/session/TestTolerance', () => {
  it.each([
    ['bytes block', 0n, 100_000_000n, 5, 5_000_000n],
    ['seconds block', 0n, 60n, 5, 3n],
    ['local and block', 10_000_000_000n, 100_000_000n, 5, 505_000_000n],
    ['round up', 1n, 0n, 5, 1n],
    ['zero percent', MAX_U64, MAX_U64, 0, 0n],
    ['zero usage', 0n, 0n, 5, 0n],
    ['sum exceeds uint64', MAX_U64, MAX_U64, 5, 1_844_674_407_370_955_162n],
    ['exact maximum', MAX_U64, 0n, 100, MAX_U64],
    ['ceil to maximum', MAX_U64, 186_330_748_219_288_400n, 99, MAX_U64],
    ['ceil overflow saturates', MAX_U64, 186_330_748_219_288_401n, 99, MAX_U64],
    ['saturate', MAX_U64, MAX_U64, 255, MAX_U64],
  ] as const)('%s', (_, local, block, percent, want) => {
    expect(session.tolerance(local, block, percent)).toBe(want);
  });
});

describe('T1/go/session/session/TestUsage_Amount', () => {
  it('is the traffic or the time', () => {
    const usage = { rxBytes: 10n, seconds: 7n, txBytes: 5n };
    expect(session.amountOf(usage, 'per_gb')).toBe(15n);
    expect(session.amountOf(usage, 'per_hour')).toBe(7n);
    expect(session.amountOf({ rxBytes: MAX_U64, seconds: 0n, txBytes: 1n }, 'per_gb')).toBe(MAX_U64);
  });
});

describe('T1/go/session/payer/TestPrepayBlock', () => {
  const block = (basis: session.Basis, price: bigint, limits: Partial<session.PrepayLimits>): bigint =>
    session.prepayBlock({ basis, price }, { configured: 0n, maximum: 0n, minimum: 0n, ...limits });

  it.each([
    ['per gb tiny node minimum', 'per_gb', 5_000n, { maximum: 2_000_000_000n, minimum: 1n }, 200_001n],
    ['per hour tiny node minimum', 'per_hour', 100n, { maximum: 14_400n, minimum: 1n }, 37n],
    [
      'configured above the floor',
      'per_gb',
      5_000n,
      { configured: 100_000_000n, maximum: 2_000_000_000n, minimum: 1n },
      100_000_000n,
    ],
    ['free terms keep the minimum', 'per_gb', 0n, { maximum: 2_000_000_000n, minimum: 1n }, 1n],
    ['price above the unit', 'per_gb', MAX_U64, { maximum: MAX_U64, minimum: 1n }, 1n],
    ['price of one', 'per_gb', 1n, { maximum: MAX_U64 }, 1_000_000_001n],
    ['the same minimum and maximum', 'per_gb', 5_000n, { maximum: 300_000n, minimum: 300_000n }, 300_000n],
    ['maximum amounts', 'per_hour', MAX_U64, { configured: MAX_U64, maximum: MAX_U64 }, MAX_U64],
  ] as const)('%s', (_, basis, price, limits, want) => {
    expect(block(basis, price, limits)).toBe(want);
  });

  it('has errors that say what they are', () => {
    const errors = [
      new session.InvalidBasisError('per_day'),
      new session.PrepayExceedsMaximumError(),
      new session.PrepayTooSmallError(),
      new session.PrepayZeroError(),
    ];
    expect(errors.map(String)).toEqual([
      'InvalidBasisError: invalid basis: "per_day"',
      'PrepayExceedsMaximumError: node minimum prepay exceeds the configured maximum',
      'PrepayTooSmallError: prepay block costs fewer than two base units',
      'PrepayZeroError: prepay block is zero',
    ]);
  });

  it('names why there is no block', () => {
    expect(() => block('per_gb', 0n, { maximum: 2_000_000_000n })).toThrow(session.PrepayZeroError);
    expect(() => block('per_gb', 5_000n, { maximum: 1_000n, minimum: 1n })).toThrow(session.PrepayTooSmallError);
    expect(() => block('per_gb', 5_000n, { maximum: 2_000_000_000n, minimum: 3_000_000_000n })).toThrow(
      session.PrepayExceedsMaximumError,
    );
  });
});

interface MathVector {
  readonly amount: string;
  readonly basis: session.Basis;
  readonly block: string;
  readonly function: 'Headroom' | 'Owed' | 'Tolerance' | 'Usage.Amount';
  readonly local: string;
  readonly owed: string;
  readonly paid: string;
  readonly percent: number;
  readonly price: string;
  readonly result: string;
  readonly usage: { readonly RxBytes: string; readonly Seconds: string; readonly TxBytes: string };
}

/** How Go reads a basis and takes terms. */
interface TermsVector {
  readonly basis: string;
  readonly error: string;
  readonly function: 'Basis.Unit' | 'ParseBasis' | 'Terms.Validate';
  readonly price: string;
  readonly result: string;
  readonly text: string;
  readonly valid: boolean;
}

const vectors = readVectors<MathVector>('session-math');
const vectorsOf = (...names: readonly MathVector['function'][]): readonly MathVector[] =>
  vectors.filter((vector) => names.includes(vector.function));

describe('T2/owed-edges', () => {
  it('equals Go', () => {
    const cases = vectorsOf('Owed');
    expect(cases.length).toBeGreaterThan(100);
    for (const { amount, basis, price, result } of cases) {
      expect(session.owed(basis, BigInt(price), BigInt(amount)), `${basis} ${price} ${amount}`).toBe(BigInt(result));
    }
  });
});

describe('T2/tolerance-headroom-usage-edges', () => {
  it('Tolerance equals Go', () => {
    const cases = vectorsOf('Tolerance');
    expect(cases.length).toBeGreaterThan(20);
    for (const { block, local, percent, result } of cases) {
      const name = `${local} ${block} ${String(percent)}`;
      expect(session.tolerance(BigInt(local), BigInt(block), percent), name).toBe(BigInt(result));
    }
  });

  it('Headroom equals Go', () => {
    const cases = vectorsOf('Headroom');
    expect(cases.length).toBeGreaterThan(20);
    for (const { owed, paid, result } of cases) {
      expect(session.headroom(BigInt(paid), BigInt(owed)), `${paid} ${owed}`).toBe(BigInt(result));
    }
  });

  it('Usage.Amount equals Go', () => {
    const cases = vectorsOf('Usage.Amount');
    expect(cases.length).toBeGreaterThanOrEqual(10);
    for (const { basis, result, usage } of cases) {
      const ours = { rxBytes: BigInt(usage.RxBytes), seconds: BigInt(usage.Seconds), txBytes: BigInt(usage.TxBytes) };
      expect(session.amountOf(ours, basis), `${basis} ${JSON.stringify(usage)}`).toBe(BigInt(result));
    }
  });
});

describe('T2/session-terms', () => {
  const vectors = readVectors<TermsVector>('session-math');
  const vectorsOf = (name: TermsVector['function']): readonly TermsVector[] =>
    vectors.filter((vector) => vector.function === name);

  it('Basis.Unit equals Go', () => {
    const cases = vectorsOf('Basis.Unit');
    expect(cases).toHaveLength(2);
    for (const { basis, result } of cases) expect(session.unitOf(basis as session.Basis), basis).toBe(BigInt(result));
  });

  it('ParseBasis equals Go, also in the text of its error', () => {
    const cases = vectorsOf('ParseBasis');
    expect(cases.length).toBeGreaterThanOrEqual(10);
    for (const { error, result, text } of cases) {
      const ours = { error: '', result: '' };
      try {
        ours.result = session.parseBasis(text);
      } catch (thrown) {
        ours.error = (thrown as Error).message;
      }
      // Go writes a zero byte in another way in its quotes.
      if (text.includes('\0')) expect(ours.error, text).toContain('invalid basis: ');
      else expect(ours, text).toEqual({ error, result });
    }
  });

  it('Terms.Validate equals Go', () => {
    const cases = vectorsOf('Terms.Validate');
    expect(new Set(cases.map(({ valid }) => valid))).toEqual(new Set([true, false]));
    for (const { basis, price, valid } of cases) {
      const check = (): void => {
        session.validateTerms({ basis: basis as session.Basis, price: BigInt(price) });
      };
      if (valid) expect(check, basis).not.toThrow();
      else expect(check, basis).toThrow(session.InvalidBasisError);
    }
  });
});

describe('T1/go/session/termsOf', () => {
  const prices = { channelPricePerGb: 7n, channelPricePerHour: 11n };

  it('gives the price that belongs to the basis', () => {
    expect(session.termsOf('per_gb', prices)).toEqual({ basis: 'per_gb', price: 7n });
    expect(session.termsOf('per_hour', prices)).toEqual({ basis: 'per_hour', price: 11n });
  });

  it('refuses a basis that does not exist, also from plain JavaScript', () => {
    expect(() => session.termsOf('per_day' as never, prices)).toThrow(session.InvalidBasisError);
  });
});
