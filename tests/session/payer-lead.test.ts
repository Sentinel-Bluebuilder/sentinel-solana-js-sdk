// payer_lead_test.go: how far ahead a payer signs, alone and against a simulated node.
import { describe, expect, it } from 'vitest';

import {
  CREDIT_GRACE_BYTES,
  IN_FLIGHT_FLOOR_BYTES,
  LEAD_CEILING_BYTES,
  LEAD_FLOOR_BYTES,
  LEAD_REACTION_MS,
  Payer,
} from '../../src/session/index.js';
import type { VoucherDecision } from '../../src/session/index.js';
import { Meter } from '../support/meter.js';
import {
  cappedPayer,
  FAST_REACTION_MS,
  idleThen,
  LEAD_BLOCK,
  LEAD_CEILING,
  LEAD_ESCROW,
  leadAt,
  MB,
  phases,
  rampTo,
  received,
  simulate,
  START_MS,
  stepTo,
} from '../support/simulated-session.js';
import type { Rate, SimulationResult } from '../support/simulated-session.js';

const SIMULATED = { timeout: 120_000 };
const FLOOR = LEAD_FLOOR_BYTES;
const NOTHING = received(0n);

const blockFor = (minBlock: bigint): bigint => (minBlock > LEAD_BLOCK ? minBlock : LEAD_BLOCK);

/** A payer that is asked every 200 ms. The node says nothing of its own. */
class Sampled {
  nowMs = START_MS;
  used = 0n;
  readonly #payer: Payer;

  constructor(payer: Payer) {
    this.#payer = payer;
  }

  step(bytes: bigint): VoucherDecision {
    this.nowMs += 200;
    this.used += bytes;
    return this.#payer.nextAt(received(this.used), NOTHING, this.nowMs);
  }

  steps(count: number, bytes: bigint): void {
    for (let index = 0; index < count; index += 1) this.step(bytes);
  }
}

describe('T1/go/session/payer_lead/TestPayer_LeadCap_ColdStepsSurvive', SIMULATED, () => {
  it.each([16n * MB, 100n * MB])('smallest block %d', (minBlock) => {
    for (const rate of [20n * MB, 50n * MB, 80n * MB]) {
      for (const nodePhaseMs of phases(50)) {
        const result = simulate({
          block: blockFor(minBlock),
          lengthMs: 30_000,
          minBlock,
          nodePhaseMs,
          rate: stepTo(rate),
        });
        const at = `${rate.toString()} bytes per second, phase ${String(nodePhaseMs)}`;
        expect(result.exhaustedAtMs, at).toBe(0);
        expect(result.refused, at).toBe(0);
        expect(result.vouchers, at).toBeLessThanOrEqual(20);
        expect(result.steadyLead, at).toBeLessThanOrEqual(leadAt(minBlock, rate) + rate / 5n);
      }
    }
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_AdversarialNode', () => {
  it('a node that asks all the time and counts too much does not raise the lead', () => {
    const rate = 20n * MB;
    const result = simulate({
      block: LEAD_BLOCK,
      inflate: 0.05,
      lengthMs: 30_000,
      minBlock: 16n * MB,
      rate: idleThen(rate, 1_000),
      spam: true,
    });
    expect(result.exhaustedAtMs).toBe(0);
    expect(result.refused).toBe(0);
    const over = BigInt(Math.trunc(Number(result.delivered) * 0.05));
    expect(result.steadyLead).toBeLessThanOrEqual(leadAt(16n * MB, rate) + rate / 5n + over);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_StopNowAtIdle', () => {
  it.each([LEAD_BLOCK, 1_000_000_000n, 268_435_456n])('block %d', (block) => {
    const fiveThenStop: Rate = (atMs) => (atMs < 1_000 ? 5_000_000 : 0);
    const result = simulate({ block, lengthMs: 3_000, minBlock: 16n * MB, rate: fiveThenStop });
    expect(result.exhaustedAtMs).toBe(0);
    expectNear(result.delivered, 5n * MB, 1n);
    expectSignedAhead(result, FLOOR + IN_FLIGHT_FLOOR_BYTES);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_IgnoresALargePrepayBlock', () => {
  it('a large block does not raise the lead', () => {
    const result = simulate({
      block: 1_000_000_000n,
      lengthMs: 10_000,
      minBlock: 100n * MB,
      rate: idleThen(20n * MB, 0),
    });
    expect(result.exhaustedAtMs).toBe(0);
    expectNear(result.delivered, 200n * MB, 1n);
    expect(result.steadyLead).toBeLessThanOrEqual(leadAt(100n * MB, 20n * MB) + 4n * MB);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_OpeningClearsNodeMinimum', () => {
  it('opens with half of the smallest block and the floor of the audit, not with the whole block', () => {
    const opening = cappedPayer(LEAD_BLOCK, 100n * MB).opening(0n, 100n * MB);
    expect(opening).toBe(50n * MB + IN_FLIGHT_FLOOR_BYTES);
  });

  it('opens with the idle lead at a node with a small block', () => {
    expect(cappedPayer(LEAD_BLOCK, 16n * MB).opening(0n, 16n * MB)).toBe(FLOOR);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_DecaysAfterABurst', () => {
  it('is back at the floor after 15 idle seconds', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    const sampled = new Sampled(payer);
    sampled.steps(25, 20n * MB);
    expect(payer.lead).toBeGreaterThan(FLOOR);
    sampled.steps(75, 0n);
    expect(payer.lead).toBe(FLOOR);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_CloseSamplesDoNotInflateTheRate', () => {
  it('two samples 5 ms apart are no speed', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.nextAt(received(MB), NOTHING, START_MS);
    payer.nextAt(received(MB + 900_000n), NOTHING, START_MS + 5);
    expect(payer.lead).toBe(FLOOR);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_NodeUsageDoesNotGrowTheLead', () => {
  it('only the own count does', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    for (let index = 0; index < 10; index += 1) {
      payer.nextAt(NOTHING, received(BigInt(index) * 50n * MB), START_MS + (index + 1) * 200);
    }
    expect(payer.lead).toBe(FLOOR);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_OffKeepsTheBlock', () => {
  it('without the cap the lead is the block', () => {
    const terms = { basis: 'per_gb', price: 1_000_000_000n } as const;
    const payer = new Payer({ block: LEAD_BLOCK, escrow: LEAD_ESCROW, terms, tolerancePercent: 5 });
    expect(payer.opening(0n, 16n * MB)).toBe(LEAD_BLOCK);
  });

  it('a session by the hour keeps its block', () => {
    const terms = { basis: 'per_hour', price: 3_600n } as const;
    const payer = new Payer({ block: 900n, escrow: LEAD_ESCROW, terms, tolerancePercent: 5 });
    payer.capLead(60n, 900n);
    expect(payer.lead).toBe(900n);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_ConcurrentCallers', () => {
  // Go calls from 8 threads at once. JavaScript has one thread and no call can stop in the middle, so what is left of it
  // is the order: 8 callers, each with its own place in the session, take turns in a mixed order.
  it('8 callers in a mixed order sign no more than the ceiling ahead', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.recordIssued(payer.opening(0n, 16n * MB));

    const places = Array.from({ length: 8 }, () => 0);
    let calls = 0;
    // A linear congruential generator: the same order in each run.
    let random = 1;
    while (places.some((place) => place < 200)) {
      random = (random * 48_271) % 2_147_483_647;
      const caller = random % places.length;
      const place = places[caller] ?? 0;
      if (place >= 200) continue;
      places[caller] = place + 1;
      calls += 1;

      const { cumulative, issue } = payer.nextAt(received(BigInt(place) * MB), NOTHING, START_MS + place * 1_000);
      if (issue) payer.recordIssued(cumulative);
    }

    expect(calls).toBe(1_600);
    expect(payer.paid).toBeGreaterThanOrEqual(199n * MB);
    expect(payer.paid - 199n * MB).toBeLessThanOrEqual(LEAD_CEILING);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadPacing_BackoffHoldsAndFolds', () => {
  it('signs nothing until the time of the node, then all in one voucher', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.recordIssued(payer.opening(0n, 16n * MB));
    const sampled = new Sampled(payer);
    for (let index = 0; index < 30; index += 1) {
      const { cumulative, issue } = sampled.step(4n * MB);
      if (issue) payer.recordIssued(cumulative);
    }

    payer.backoff(sampled.nowMs + 3_000);
    const before = payer.paid;
    for (let index = 0; index < 14; index += 1) expect(sampled.step(4n * MB).issue).toBe(false);

    const { cumulative, issue } = sampled.step(4n * MB);
    expect(issue).toBe(true);
    expect(cumulative).toBe(sampled.used + payer.lead);
    expect(cumulative).toBeGreaterThan(before);
  });
});

describe('T1/go/session/payer_lead/TestPayer_FastMode_ColdStepsSurvive', SIMULATED, () => {
  it.each([16n * MB, 100n * MB])('smallest block %d', (minBlock) => {
    for (const rate of [20n * MB, 50n * MB, 100n * MB, 130n * MB]) {
      for (const nodePhaseMs of phases(50)) {
        const result = simulate({
          block: blockFor(minBlock),
          lengthMs: 30_000,
          minBlock,
          nodePhaseMs,
          rate: stepTo(rate),
          voucherRate: 10,
        });
        const at = `${rate.toString()} bytes per second, phase ${String(nodePhaseMs)}`;
        expect(result.exhaustedAtMs, at).toBe(0);
        expect(result.refused, at).toBe(0);
        expect(result.steadyLead, at).toBeLessThanOrEqual(leadAt(minBlock, rate, FAST_REACTION_MS) + rate / 5n);
      }
    }
  });
});

describe('T1/go/session/payer_lead/TestPayer_FastMode_MaxColdStep', SIMULATED, () => {
  it('130 MB per second from idle is survived at each phase of the node', () => {
    expect(maxColdStep(10, stepTo)).toBeGreaterThanOrEqual(130n * MB);
  });
});

describe('T1/go/session/payer_lead/TestPayer_FastMode_BurstThenBlackholeExposure', () => {
  it('one second at 350 MB per second leaves no more than the lead', () => {
    const rate = 350n * MB;
    const burst: Rate = (atMs) => (atMs >= 1_000 && atMs < 2_000 ? Number(rate) : 0);
    const common = { block: LEAD_BLOCK, lengthMs: 2_000, minBlock: 16n * MB, rate: burst };
    const fast = simulate({ ...common, voucherRate: 10 });
    const paced = simulate(common);

    expectSignedAhead(fast, leadAt(16n * MB, rate, FAST_REACTION_MS) + rate / 5n);
    expectSignedAhead(paced, LEAD_CEILING_BYTES + rate / 5n);
    expectSignedAhead(fast, paced.signed - paced.delivered);
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCap_OneBurstDoesNotDoubleTheLead', () => {
  it('one sample of 200 ms counts over a whole second', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.setVoucherRate(10n);
    const sampled = new Sampled(payer);
    sampled.steps(25, 10n * MB);
    const steady = payer.lead;
    sampled.step(70n * MB);
    expect(payer.lead).toBeLessThan(2n * steady);
  });
});

describe('T1/go/session/payer_lead/TestPayer_SetVoucherRate', () => {
  it.each([
    [0n, LEAD_REACTION_MS],
    [1n, LEAD_REACTION_MS],
    [10n, FAST_REACTION_MS],
    [1_000n, FAST_REACTION_MS],
  ])('%d per second', (perSecond, reactionMs) => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.setVoucherRate(perSecond);
    new Sampled(payer).steps(10, 10n * MB);
    const want = leadAt(16n * MB, 50n * MB, reactionMs);
    expectNear(payer.lead, want, want / 20n);
  });
});

describe('T1/go/session/payer_lead/TestPayer_Report_MaxColdSteps', SIMULATED, () => {
  // Go only writes the four numbers to its log. A number that nobody reads finds nothing, so here they are pinned as the
  // least that has to hold: at least the steps that the other tests ask for.
  it('a jump and a second of getting faster, at both kinds of node', () => {
    expect(maxColdStep(0, stepTo)).toBeGreaterThanOrEqual(80n * MB);
    expect(maxColdStep(0, rampTo)).toBeGreaterThanOrEqual(80n * MB);
    expect(maxColdStep(10, stepTo)).toBeGreaterThanOrEqual(130n * MB);
    expect(maxColdStep(10, rampTo)).toBeGreaterThanOrEqual(130n * MB);
  });
});

describe('T1/go/session/payer_lead/TestPayer_Grace_ColdStep350Survives', SIMULATED, () => {
  const survives = (grace: bigint): boolean =>
    [16n * MB, 100n * MB].every((minBlock) =>
      phases(50).every((nodePhaseMs) =>
        [stepTo, rampTo].every((shape) => {
          const { exhaustedAtMs, refused } = simulate({
            block: blockFor(minBlock),
            grace,
            lengthMs: 20_000,
            minBlock,
            nodePhaseMs,
            rate: shape(350n * MB),
            voucherRate: 10,
          });
          return exhaustedAtMs === 0 && refused === 0;
        }),
      ),
    );

  it('the credit of a node is enough for 0 to 350 MB per second', () => {
    let least = 0n;
    for (let grace = 4n * MB; grace <= 256n * MB && least === 0n; grace += 4n * MB) {
      if (survives(grace)) least = grace;
    }
    expect(least).toBeGreaterThan(0n);
    expect(least).toBeLessThanOrEqual(CREDIT_GRACE_BYTES);
    expect(survives(CREDIT_GRACE_BYTES)).toBe(true);
  });
});

describe('T1/go/session/payer_lead/TestPayer_Grace_VanishingClientTakesAtMostTheGrace', () => {
  const vanished = (escrow?: bigint): SimulationResult =>
    simulate({
      block: LEAD_BLOCK,
      ...(escrow === undefined ? {} : { escrow }),
      grace: CREDIT_GRACE_BYTES,
      lengthMs: 10_000,
      minBlock: 16n * MB,
      rate: idleThen(350n * MB, 0),
      vanish: true,
      voucherRate: 10,
    });

  it('takes no more than the credit and one check of the node', () => {
    const { exhaustedAtMs, unpaid } = vanished();
    expect(exhaustedAtMs).toBeGreaterThan(0);
    expect(unpaid).toBeLessThanOrEqual(CREDIT_GRACE_BYTES + 35n * MB);
  });

  it('takes no more than the deposit that is left', () => {
    const { exhaustedAtMs, unpaid } = vanished(56n * MB);
    expect(exhaustedAtMs).toBeGreaterThan(0);
    expect(unpaid).toBeLessThanOrEqual(16n * MB + 35n * MB);
  });
});

describe('T1/go/session/payer_lead/TestMeter_OwingGrace', () => {
  it('lets the credit pass and not one byte more, and never more than the deposit that is left', () => {
    const grace = CREDIT_GRACE_BYTES;
    const meter = new Meter({ basis: 'per_gb', price: 1_000_000_000n }, 40n * MB, 0n);
    expect(meter.owing(received(39n * MB))).toEqual({ owing: false, pastGrace: false });
    expect(meter.owing(received(40n * MB + grace))).toEqual({ owing: true, pastGrace: false });
    expect(meter.owing(received(40n * MB + grace + 1n)).pastGrace).toBe(true);

    meter.setEscrow(56n * MB);
    expect(meter.owing(received(56n * MB)).pastGrace).toBe(false);
    expect(meter.owing(received(56n * MB + 1n)).pastGrace).toBe(true);
  });
});

describe('T1/go/session/payer_lead/TestPayer_SlowAccept_NoClose', SIMULATED, () => {
  it.each([
    [16n * MB, 0],
    [16n * MB, 10],
    [100n * MB, 0],
    [100n * MB, 10],
  ])('smallest block %d, %d vouchers per second', (minBlock, voucherRate) => {
    for (const rate of [10n * MB, 20n * MB]) {
      for (const fromMs of [0, 10_030]) {
        for (const nodePhaseMs of phases(250)) {
          const { steadyLead, unpaid } = simulate({
            acceptMs: 3_000,
            block: blockFor(minBlock),
            grace: CREDIT_GRACE_BYTES,
            lengthMs: 60_000,
            minBlock,
            nodePhaseMs,
            rate: idleThen(rate, fromMs),
            voucherRate,
          });
          const at = `${rate.toString()} bytes per second from ${String(fromMs)}, phase ${String(nodePhaseMs)}`;
          expect(steadyLead, at).toBeLessThanOrEqual(LEAD_CEILING_BYTES + rate / 5n);
          expect(unpaid, at).toBeLessThanOrEqual(CREDIT_GRACE_BYTES);
        }
      }
    }
  });
});

describe('T1/go/session/payer_lead/TestPayer_Report_SlowAcceptMaxRate', SIMULATED, () => {
  // Go only writes the number to its log. Here it is pinned as at least the slowest speed that Go tries.
  it.each([16n * MB, 100n * MB])(
    'smallest block %d: a steady speed goes on when a voucher takes 3 seconds',
    (minBlock) => {
      const survives = (rate: bigint): boolean =>
        phases(250).every((nodePhaseMs) => {
          const { exhaustedAtMs } = simulate({
            acceptMs: 3_000,
            block: blockFor(minBlock),
            grace: CREDIT_GRACE_BYTES,
            lengthMs: 60_000,
            minBlock,
            nodePhaseMs,
            rate: idleThen(rate, 0),
            voucherRate: 10,
          });
          return exhaustedAtMs === 0;
        });
      expect(fastest(400n * MB, survives)).toBeGreaterThanOrEqual(10n * MB);
    },
  );
});

describe('T1/go/session/payer_lead/TestPayer_LeadCeiling_SlowAcceptCannotInflateTheLead', () => {
  const situations = [3_000, 8_000].flatMap((acceptMs) =>
    [0n, 10n].flatMap((perSecond) =>
      [20n * MB, 100n * MB, 350n * MB].map((rate) => [acceptMs, perSecond, rate] as const),
    ),
  );

  it.each(situations)('%d ms, %d vouchers per second, %d bytes per second', (acceptMs, perSecond, rate) => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.setVoucherRate(perSecond);
    let own = 0n;
    for (let index = 0; index < 50; index += 1) {
      own += rate / 5n;
      payer.nextAt(received(own), received(own), START_MS + (index + 1) * 200);
      payer.observeVoucherRtt(acceptMs);
    }

    const ceiling = leadAt(0n, rate, perSecond > 0n ? FAST_REACTION_MS : LEAD_REACTION_MS);
    expect(payer.lead).toBeLessThanOrEqual(ceiling + ceiling / 20n);
    expect(payer.lead).toBeLessThanOrEqual(LEAD_CEILING_BYTES);
    expect(payer.slowNode()).toEqual({ limited: true, p95Ms: acceptMs });
  });
});

describe('T1/go/session/payer_lead/TestPayer_LeadCeiling_FastNodeNotLimited', () => {
  it('a node that answers in 5 ms is not called slow, and the lead stays at the floor', () => {
    const payer = cappedPayer(LEAD_BLOCK, 16n * MB);
    payer.setVoucherRate(10n);
    let own = 0n;
    for (let index = 0; index < 50; index += 1) {
      own += 4n * MB;
      payer.nextAt(received(own), received(own), START_MS + (index + 1) * 200);
      payer.observeVoucherRtt(5);
    }
    expect(payer.slowNode().limited).toBe(false);
    expect(payer.lead).toBe(FLOOR);
  });
});

function expectNear(value: bigint, want: bigint, by: bigint): void {
  expect(value).toBeGreaterThanOrEqual(want - by);
  expect(value).toBeLessThanOrEqual(want + by);
}

/** What the node could still take for nothing. Less signed than delivered is as wrong as too much. */
function expectSignedAhead({ delivered, signed }: SimulationResult, most: bigint): void {
  expect(signed).toBeGreaterThanOrEqual(delivered);
  expect(signed - delivered).toBeLessThanOrEqual(most);
}

/** The fastest of the speeds 10, 20, 30, … MB per second, up to the first one that does not hold. */
function fastest(limit: bigint, holds: (rate: bigint) => boolean): bigint {
  let best = 0n;
  for (let rate = 10n * MB; rate <= limit && holds(rate); rate += 10n * MB) best = rate;
  return best;
}

/** The fastest start from idle that is survived at each phase of a node with a small block. */
function maxColdStep(voucherRate: number, shape: (rate: bigint) => Rate): bigint {
  return fastest(1_000n * MB, (rate) =>
    phases(50).every((nodePhaseMs) => {
      const { exhaustedAtMs } = simulate({
        block: LEAD_BLOCK,
        lengthMs: 20_000,
        minBlock: 16n * MB,
        nodePhaseMs,
        rate: shape(rate),
        voucherRate,
      });
      return exhaustedAtMs === 0;
    }),
  );
}
