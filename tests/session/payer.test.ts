import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { session } from '../../src/index.js';
import {
  EscrowExhaustedError,
  IN_FLIGHT_FLOOR_BYTES,
  InvalidLedgerError,
  LEAD_FLOOR_BYTES,
  LedgerMismatchError,
  NodePriceChangedError,
  OwedExceedsPaidError,
  OwedMismatchError,
  Payer,
  SettledChangedError,
  SettledExceedsBoundError,
  UsageMismatchError,
} from '../../src/session/index.js';
import type { PayerOptions } from '../../src/session/index.js';

const MAX_U64 = 2n ** 64n - 1n;
const FLOOR = IN_FLIGHT_FLOOR_BYTES;
const PER_GB = { basis: 'per_gb', price: 1_000n } as const;

const received = (rxBytes: bigint): session.Usage => ({ rxBytes, seconds: 0n, txBytes: 0n });
const sent = (txBytes: bigint): session.Usage => ({ rxBytes: 0n, seconds: 0n, txBytes });
const lasted = (seconds: bigint): session.Usage => ({ rxBytes: 0n, seconds, txBytes: 0n });

function payerOf(options: Partial<PayerOptions> = {}): Payer {
  return new Payer({
    block: 100_000_000n,
    escrow: 1_000n,
    terms: PER_GB,
    tolerancePercent: 5,
    ...options,
  });
}

describe('T1/go/session/payer/TestPayer_Audit', () => {
  const owedFor = (bytes: bigint): bigint => session.owed('per_gb', 1_000n, bytes);

  it.each([
    ['four percent drift over ten gigabytes passes', { local: 10_000_000_000n, node: 10_400_000_000n, owed: 10_400n }],
    ['start of session noise passes', { node: 4_000_000n, owed: 4n }],
    ['tolerance boundary passes', { node: 5_000_000n, owed: 5n }],
    ['settled included in owed', { node: 4_000_000n, owed: 204n, recorded: 200n, settled: 200n }],
    ['local ahead passes', { local: 20_000_000n, node: 10_000_000n, owed: 10n }],
    ['in-flight floor passes', { local: 2_000_000n, node: 2_000_000n + FLOOR, owed: owedFor(2_000_000n + FLOOR) }],
  ] as const)('%s', (_, claim) => {
    const { local, node, owed, recorded, settled } = { local: 0n, recorded: 0n, settled: 0n, ...claim };
    const payer = payerOf();
    payer.resume(300n, recorded);
    expect(() => {
      payer.audit(received(local), { owed, settled, usage: sent(node) });
    }).not.toThrow();
  });

  it.each([
    ['six percent drift fails', { local: 10_000_000_000n, node: 10_600_000_000n, owed: 10_600n }, UsageMismatchError],
    ['settled moved', { settled: 1n }, SettledChangedError],
    ['owed inconsistent', { owed: 1n }, OwedMismatchError],
    ['settled omitted from owed', { node: 4_000_000n, owed: 4n, recorded: 200n, settled: 200n }, OwedMismatchError],
    [
      'past the in-flight floor fails',
      { local: 2_000_000n, node: 2_000_001n + FLOOR, owed: owedFor(2_000_001n + FLOOR) },
      UsageMismatchError,
    ],
  ] as const)('%s', (_, claim, error) => {
    const { local, node, owed, recorded, settled } = {
      local: 0n,
      node: 0n,
      owed: 0n,
      recorded: 0n,
      settled: 0n,
      ...claim,
    };
    const payer = payerOf();
    payer.resume(300n, recorded);
    expect(() => {
      payer.audit(received(local), { owed, settled, usage: sent(node) });
    }).toThrow(error);
  });

  it('says which numbers do not fit', () => {
    const payer = payerOf();
    payer.resume(300n, 200n);
    const audit = (node: bigint, settled: bigint, owed: bigint) => (): void => {
      payer.audit(received(0n), { owed, settled, usage: sent(node) });
    };
    expect(audit(9_000_000n, 200n, 209n)).toThrow(
      'node usage exceeds local usage beyond tolerance (node 9000000, local 0, tolerance 8388608)',
    );
    expect(audit(0n, 1n, 200n)).toThrow('node settled changed during the session (node settled 1, recorded 200)');
    expect(audit(1_000_000n, 200n, 1n)).toThrow('node owed does not match its usage (node owed 1, expected 201)');
  });
});

describe('T1/go/session/payer/TestPayer_Audit_Seconds', () => {
  const audit = (seconds: bigint) => (): void => {
    const payer = payerOf({ block: 60n, terms: { basis: 'per_hour', price: 3_600n } });
    payer.audit(lasted(20n), { owed: seconds, settled: 0n, usage: lasted(seconds) });
  };

  it('takes a count within the tolerance and at its end', () => {
    expect(audit(22n)).not.toThrow();
    expect(audit(24n)).not.toThrow();
  });

  it('refuses one second more', () => {
    expect(audit(25n)).toThrow(UsageMismatchError);
  });
});

describe('T1/go/session/payer/TestPayer_Next', () => {
  it.each([
    ['fresh block untouched', { local: 30_000_000n, node: 30_000_000n, paid: 100n }, 100n, false],
    ['half block consumed issues', { local: 50_000_000n, paid: 100n }, 150n, true],
    ['node ahead sizes from node', { local: 50_000_000n, node: 52_000_000n, paid: 100n }, 152n, true],
    ['local ahead sizes from local', { local: 60_000_000n, node: 50_000_000n, paid: 100n }, 160n, true],
    ['capped at escrow', { local: 900_000_000n, paid: 950n }, 1_000n, true],
    ['paid equals escrow never issues', { local: 999_000_000n, paid: 1_000n }, 1_000n, false],
    ['paid above escrow never issues', { local: 999_000_000n, paid: 1_100n }, 1_100n, false],
    ['settled carries over', { local: 60_000_000n, paid: 300n, settled: 200n }, 360n, true],
    ['one unit above threshold holds', { local: 49_000_000n, paid: 100n }, 100n, false],
  ] as const)('%s', (_, situation, cumulative, issue) => {
    const { local, node, paid, settled } = { node: 0n, settled: 0n, ...situation };
    const payer = payerOf();
    payer.resume(paid, settled);
    expect(payer.next(received(local), sent(node))).toEqual({ cumulative, issue });
    expect(payer.paid).toBe(paid);
  });
});

describe('T1/go/session/payer/TestPayer_Next_Saturation', () => {
  it('stops at the largest u64', () => {
    const payer = payerOf({ block: 100n, escrow: MAX_U64, terms: { basis: 'per_hour', price: 3_600n } });
    payer.resume(MAX_U64 - 50n, MAX_U64 - 10n);

    expect(payer.next(lasted(20n), lasted(0n))).toEqual({ cumulative: MAX_U64, issue: true });
    expect(payer.opening(MAX_U64 - 50n, 100n)).toBe(MAX_U64);
    expect(() => {
      payer.audit(lasted(MAX_U64 - 1n), { owed: MAX_U64, settled: MAX_U64 - 10n, usage: lasted(MAX_U64) });
    }).not.toThrow();
  });
});

describe('T1/go/session/payer/TestPayer_Next_SecondsRounding', () => {
  it('rounds the price of the time and of the block up', () => {
    const payer = payerOf({ block: 60n, terms: { basis: 'per_hour', price: 100n } });
    payer.resume(2n, 0n);
    expect(payer.next(lasted(1n), lasted(0n))).toEqual({ cumulative: 3n, issue: true });
    expect(payer.opening(0n, 60n)).toBe(2n);
  });
});

describe('T1/go/session/payer/TestPayer_Opening', () => {
  const opened = (paid: bigint, owed: bigint): { readonly open: () => bigint; readonly payer: Payer } => {
    const payer = payerOf();
    payer.resume(paid, 0n);
    return { open: () => payer.opening(owed, 100_000_000n), payer };
  };

  it.each([
    ['fresh channel', 0n, 0n, 100n],
    ['surplus reused', 300n, 150n, 300n],
    ['surplus below block tops up', 300n, 250n, 350n],
    ['escrow tail accepted at half minimum', 0n, 950n, 1_000n],
    ['existing paid capped at escrow', 1_100n, 0n, 1_000n],
  ])('%s', (_, paid, owed, want) => {
    const { open, payer } = opened(paid, owed);
    expect(open()).toBe(want);
    expect(payer.paid).toBe(paid);
  });

  it.each([
    ['escrow tail rejected', 960n],
    ['owed above escrow', 1_001n],
  ])('%s', (_, owed) => {
    const { open, payer } = opened(0n, owed);
    expect(open).toThrow(EscrowExhaustedError);
    // What Go returns beside the error.
    expect(open).toThrow(expect.objectContaining({ cumulative: 1_000n, message: 'escrow exhausted' }));
    expect(payer.paid).toBe(0n);
  });
});

describe('T1/go/session/payer/TestPayer_Opening_Free', () => {
  it('signs nothing for a free session, whatever is owed', () => {
    const payer = payerOf({ block: 60n, escrow: 0n, terms: { basis: 'per_hour', price: 0n } });
    expect(payer.next(lasted(60n), lasted(0n))).toEqual({ cumulative: 0n, issue: false });
    expect(payer.opening(MAX_U64, 60n)).toBe(0n);
  });
});

describe('T1/go/session/payer/TestPayer_Opening_RejectsInsufficientBlock', () => {
  const open = (block: bigint, price: bigint) => (): bigint =>
    payerOf({ block, terms: { basis: 'per_gb', price } }).opening(0n, 0n);

  it('refuses a block of nothing and one of a single unit', () => {
    expect(open(0n, 1_000n)).toThrow(session.PrepayZeroError);
    expect(open(100_000_000n, 10n)).toThrow(session.PrepayTooSmallError);
  });

  it('takes a block of two units and a free one', () => {
    expect(open(200_000_000n, 10n)).not.toThrow();
    expect(open(100_000_000n, 0n)).not.toThrow();
  });
});

describe('T1/go/session/payer/TestPayer_Resume_MonotonicPaid', () => {
  const nothing = received(0n);

  it('never lowers what is signed, and takes the settled part as it is', () => {
    const payer = payerOf();
    expect(payer.next(nothing, nothing)).toEqual({ cumulative: 100n, issue: true });

    payer.recordIssued(100n);
    payer.recordIssued(50n);
    payer.resume(75n, 200n);

    expect(payer.next(nothing, nothing)).toEqual({ cumulative: 300n, issue: true });
    expect(() => {
      payer.audit(nothing, { owed: 200n, settled: 200n, usage: nothing });
    }).not.toThrow();
    expect(payer.paid).toBe(100n);

    payer.resume(400n, 0n);
    expect(payer.paid).toBe(400n);
    expect(() => {
      payer.audit(nothing, { owed: 0n, settled: 0n, usage: nothing });
    }).not.toThrow();
  });
});

describe('T1/go/session/fuzz/FuzzPayer_NeverSignsMore', () => {
  type Situation = readonly [
    price: bigint,
    escrow: bigint,
    block: bigint,
    percent: number,
    settled: bigint,
    own: bigint,
    reported: bigint,
    rate: bigint,
    isCapped: boolean,
  ];

  const add = (a: bigint, b: bigint): bigint => (a + b < MAX_U64 ? a + b : MAX_U64);
  const larger = (a: bigint, b: bigint): bigint => (a > b ? a : b);

  /** Whether the audit let the session go on. */
  function check([price, escrow, block, percent, settled, own, reported, rate, isCapped]: Situation): boolean {
    const payer = payerOf({ block, escrow, terms: { basis: 'per_gb', price }, tolerancePercent: percent });
    payer.resume(settled, settled);
    if (isCapped) payer.capLead(block, block);
    payer.setVoucherRate(rate);

    const priceOf = (amount: bigint): bigint => session.owed('per_gb', price, amount);
    const local = received(own);
    const node = sent(reported);
    try {
      payer.audit(local, { owed: add(settled, priceOf(reported)), settled, usage: node });
    } catch (error) {
      // The client ends such a session.
      expect(error).toBeInstanceOf(UsageMismatchError);
      return false;
    }

    const used = add(settled, priceOf(add(own, larger(session.tolerance(own, block, percent), FLOOR))));
    for (let second = 0; second < 4; second += 1) {
      const { cumulative, issue } = payer.nextAt(local, node, 1_700_000_000_000 + second * 1_000);
      if (!issue) continue;
      expect(cumulative).toBeLessThanOrEqual(escrow);
      expect(cumulative).toBeLessThanOrEqual(add(used, priceOf(payer.lead)));
      payer.recordIssued(cumulative);
    }

    for (const { cumulative, issue } of [payer.closing(local, node), payer.counted(local)]) {
      if (!issue) continue;
      expect(cumulative).toBeLessThanOrEqual(escrow);
      expect(cumulative).toBeLessThan(payer.paid);
      expect(cumulative).toBeLessThanOrEqual(used);
    }
    return true;
  }

  it.each<[string, Situation, boolean]>([
    ['paced', [1_000n, 1_000_000n, 100_000_000n, 5, 0n, 50_000_000n, 50_000_000n, 10n, false], true],
    ['a node that claims all', [1_000n, 1_000_000n, 100_000_000n, 5, 7n, 0n, MAX_U64, 0n, true], false],
    ['the largest numbers', [MAX_U64, MAX_U64, MAX_U64, 255, MAX_U64, 1n, 1n, MAX_U64, true], true],
    ['the smallest numbers', [1n, 1n, 1n, 0, 0n, 9_000_000n, 17_388_608n, 1n << 63n, true], true],
  ])('%s', (_, situation, goesOn) => {
    expect(check(situation)).toBe(goesOn);
  });

  it('never signs more than the deposit, nor more than the use, the tolerance and the lead', async () => {
    const u64 = fc.oneof(
      fc.bigInt({ max: MAX_U64, min: 0n }),
      fc.bigInt({ max: 1_000n, min: 0n }),
      fc.bigInt({ max: 1_000_000_000_000n, min: 0n }),
    );
    let goneOn = 0;
    await fc.assert(
      fc.property(
        fc.tuple(u64, u64, u64, fc.nat(255), u64, u64, u64, u64, fc.boolean()),
        fc.bigInt({ max: FLOOR, min: 0n }),
        (values, ahead) => {
          if (check(values)) goneOn += 1;
          // Most claims above are refused. This one is close to the own count.
          const [price, escrow, block, percent, settled, own, , rate, isCapped] = values;
          if (check([price, escrow, block, percent, settled, own, add(own, ahead), rate, isCapped])) goneOn += 1;
        },
      ),
    );
    expect(goneOn).toBeGreaterThan(50);
  });
});

describe('T1/payer-time', () => {
  it('refuses a time that is no number, and stays as it was', () => {
    const payer = payerOf();
    payer.capLead(0n, 0n);
    for (const time of [NaN, Infinity, -Infinity]) {
      expect(() => payer.nextAt(received(1n), received(1n), time)).toThrow(RangeError);
      expect(() => payer.nextAt(received(1n), received(1n), time)).toThrow(`no time: ${String(time)}`);
    }
    expect(payer.lead).toBe(LEAD_FLOOR_BYTES);
    expect(payer.nextAt(received(0n), received(0n), 0).issue).toBe(true);
  });
});

describe('T1/payer-error-texts', () => {
  it('has errors that say what they are', () => {
    const errors = [
      new EscrowExhaustedError(),
      new InvalidLedgerError(),
      new LedgerMismatchError(),
      new NodePriceChangedError(),
      new OwedExceedsPaidError(),
      new SettledExceedsBoundError(),
    ];
    expect(errors.map(String)).toEqual([
      'EscrowExhaustedError: escrow exhausted',
      'InvalidLedgerError: node ledger is not signed by this operator key',
      'LedgerMismatchError: node ledger disagrees with the chain',
      'NodePriceChangedError: node price differs from the listing',
      'OwedExceedsPaidError: node claims unpaid usage',
      'SettledExceedsBoundError: node settled exceeds the recorded sessions',
    ]);
  });
});
