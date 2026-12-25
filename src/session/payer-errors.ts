/** The deposit does not reach for what the node wants ahead. */
export class EscrowExhaustedError extends Error {
  override readonly name = 'EscrowExhaustedError';
  /** The most that can still be signed. */
  readonly cumulative: bigint | undefined;

  constructor(cumulative?: bigint, options?: ErrorOptions) {
    super('escrow exhausted', options);
    this.cumulative = cumulative;
  }
}

/** The record of a node is not signed by the key of this channel. */
export class InvalidLedgerError extends Error {
  override readonly name = 'InvalidLedgerError';

  constructor(options?: ErrorOptions) {
    super('node ledger is not signed by this operator key', options);
  }
}

/** The record of a node does not fit what the chain says. */
export class LedgerMismatchError extends Error {
  override readonly name = 'LedgerMismatchError';

  constructor(options?: ErrorOptions) {
    super('node ledger disagrees with the chain', options);
  }
}

/** The node asks for another price than it has on the chain. */
export class NodePriceChangedError extends Error {
  override readonly name = 'NodePriceChangedError';

  constructor(options?: ErrorOptions) {
    super('node price differs from the listing', options);
  }
}

/** The node says that more was used than was paid. */
export class OwedExceedsPaidError extends Error {
  override readonly name = 'OwedExceedsPaidError';

  constructor(options?: ErrorOptions) {
    super('node claims unpaid usage', options);
  }
}

/** What the node wants does not follow from the usage that it names. */
export class OwedMismatchError extends Error {
  override readonly name = 'OwedMismatchError';

  constructor(found: bigint, expected: bigint) {
    super(`node owed does not match its usage (node owed ${found.toString()}, expected ${expected.toString()})`);
  }
}

/** The part of the channel that was settled before this session has changed. */
export class SettledChangedError extends Error {
  override readonly name = 'SettledChangedError';

  constructor(found: bigint, recorded: bigint) {
    super(
      `node settled changed during the session (node settled ${found.toString()}, recorded ${recorded.toString()})`,
    );
  }
}

/** The node wants more for earlier sessions than their records allow. */
export class SettledExceedsBoundError extends Error {
  override readonly name = 'SettledExceedsBoundError';

  constructor(options?: ErrorOptions) {
    super('node settled exceeds the recorded sessions', options);
  }
}

/** The node counts more usage than the client, by more than two honest counts can differ. */
export class UsageMismatchError extends Error {
  override readonly name = 'UsageMismatchError';

  constructor(node: bigint, local: bigint, allowed: bigint) {
    super(
      `node usage exceeds local usage beyond tolerance (node ${node.toString()}, local ${local.toString()}, ` +
        `tolerance ${allowed.toString()})`,
    );
  }
}
