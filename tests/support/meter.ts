// The meter of a node, after sentinel-go-sdk/session/enforcer.go: only what the tests of the payer need. A client has
// none, so it is no part of the package.
import { session } from '../../src/index.js';
import { CREDIT_GRACE_BYTES } from '../../src/session/index.js';

const MAX_U64 = 2n ** 64n - 1n;

/** Whether the usage has reached what is paid, and whether it is past what the node lets pass on credit. */
export interface Owing {
  readonly owing: boolean;
  readonly pastGrace: boolean;
}

export class Meter {
  /** The deposit of the channel; 0 when it is not known. */
  #escrow = 0n;
  readonly #paid: bigint;
  readonly #settled: bigint;
  readonly #terms: session.Terms;

  constructor(terms: session.Terms, paid: bigint, settled: bigint) {
    this.#paid = paid;
    this.#settled = settled;
    this.#terms = terms;
  }

  exhausted(usage: session.Usage): boolean {
    if (this.#terms.price === 0n) return this.#settled > this.#paid;
    return this.owed(usage) >= this.#paid;
  }

  owed(usage: session.Usage): bigint {
    const { basis, price } = this.#terms;
    const sum = this.#settled + session.owed(basis, price, session.amountOf(usage, basis));
    return sum < MAX_U64 ? sum : MAX_U64;
  }

  owing(usage: session.Usage): Owing {
    const { basis, price } = this.#terms;
    if (price === 0n || basis !== 'per_gb') {
      const isExhausted = this.exhausted(usage);
      return { owing: isExhausted, pastGrace: isExhausted };
    }

    const owed = this.owed(usage);
    if (owed < this.#paid) return { owing: false, pastGrace: false };

    let grace = session.owed(basis, price, CREDIT_GRACE_BYTES);
    if (this.#escrow > 0n) {
      const unsigned = session.headroom(this.#escrow, this.#paid);
      if (unsigned < grace) grace = unsigned;
    }
    return { owing: true, pastGrace: owed - this.#paid > grace };
  }

  setEscrow(escrow: bigint): void {
    this.#escrow = escrow;
  }
}
