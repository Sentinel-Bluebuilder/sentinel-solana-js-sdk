import type { Address } from '@solana/kit';

const ANCHOR_ERROR_LINE =
  /^Program log: AnchorError .*Error Code: ([A-Za-z][A-Za-z0-9]*)\. Error Number: ([0-9]+)\. Error Message: (.*)$/;
const CUSTOM_ERROR_CODE = /custom program error: 0x([0-9a-fA-F]+)/;
const HEXADECIMAL = 16;
const INSTRUCTION_ERROR_PARTS = 2;
const MAX_U32 = 0xffff_ffff;
const OUTPUT_PREFIXES = ['Program log:', 'Program data:', 'Program return:'];

const SYSTEM_PROGRAM = '11111111111111111111111111111111';
// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

// In the order of their codes, from 0.
const SYSTEM_ERRORS: readonly StaticErrorDetail[] = [
  { name: 'AccountAlreadyInUse', message: 'account already in use' },
  { name: 'ResultWithNegativeLamports', message: 'account does not have enough SOL to perform the operation' },
  { name: 'InvalidProgramId', message: 'cannot assign account to this program id' },
  { name: 'InvalidAccountDataLength', message: 'cannot allocate account data of this length' },
  { name: 'MaxSeedLengthExceeded', message: 'length of requested seed is too long' },
  { name: 'AddressWithSeedMismatch', message: 'provided address does not match addressed derived from seed' },
  {
    name: 'NonceNoRecentBlockhashes',
    message: 'advancing stored nonce requires a populated RecentBlockhashes sysvar',
  },
  { name: 'NonceBlockhashNotExpired', message: 'stored nonce is still in recent_blockhashes' },
  { name: 'NonceUnexpectedBlockhashValue', message: 'specified nonce does not match stored nonce' },
];

const TOKEN_ERRORS: readonly StaticErrorDetail[] = [
  { name: 'NotRentExempt', message: 'lamport balance below rent-exempt threshold' },
  { name: 'InsufficientFunds', message: 'insufficient funds' },
  { name: 'InvalidMint', message: 'invalid mint' },
  { name: 'MintMismatch', message: 'account not associated with this mint' },
  { name: 'OwnerMismatch', message: 'owner does not match' },
  { name: 'FixedSupply', message: 'the total supply of this token is fixed' },
  { name: 'AlreadyInUse', message: 'account or token already in use' },
  { name: 'InvalidNumberOfProvidedSigners', message: 'invalid number of provided signers' },
  { name: 'InvalidNumberOfRequiredSigners', message: 'invalid number of required signers' },
  { name: 'UninitializedState', message: 'state is uninitialized' },
  { name: 'NativeNotSupported', message: 'instruction does not support native tokens' },
  { name: 'NonNativeHasBalance', message: 'non-native account can only be closed if its balance is zero' },
  { name: 'InvalidInstruction', message: 'invalid instruction' },
  { name: 'InvalidState', message: 'invalid account state for operation' },
  { name: 'Overflow', message: 'operation overflowed' },
  { name: 'AuthorityTypeNotSupported', message: 'account does not support specified authority type' },
  { name: 'MintCannotFreeze', message: 'this token mint cannot freeze accounts' },
  { name: 'AccountFrozen', message: 'account is frozen' },
  { name: 'MintDecimalsMismatch', message: 'decimals different from the Mint decimals' },
  { name: 'NonNativeNotSupported', message: 'instruction does not support non-native tokens' },
];

/** What a failed transaction says about itself. Fields that the chain did not tell are left out. */
export class TxError extends Error {
  override readonly name = 'TxError';
  readonly code: number | undefined;
  readonly detail: string | undefined;
  readonly errorName: string | undefined;
  readonly program: string | undefined;
  readonly raw: string;

  constructor(raw: string, found: TxErrorFields = {}) {
    super(formatMessage(raw, found));
    this.code = found.code;
    this.detail = found.detail;
    this.errorName = found.errorName;
    this.program = found.program;
    this.raw = raw;
  }
}

interface AnchorDetail {
  readonly code: number;
  readonly message: string;
  readonly name: string;
}

interface FailedInvocation {
  readonly anchor?: AnchorDetail | undefined;
  readonly program?: string;
}

interface Invocation {
  anchor?: AnchorDetail | undefined;
  cause?: Invocation | undefined;
  code?: number | undefined;
  readonly program: string;
}

interface StaticErrorDetail {
  readonly message: string;
  readonly name: string;
}

interface TxErrorFields {
  readonly code?: number;
  readonly detail?: string;
  readonly errorName?: string;
  readonly program?: string;
}

/**
 * Names the program and the error behind a failed transaction.
 * `programs` are the programs of the transaction's own instructions, in order.
 */
export function decodeTxError(txError: unknown, logs: readonly string[], programs: readonly Address[]): TxError {
  const raw = describe(txError);
  const [index, inner] = instructionError(txError);
  const top = index === undefined ? undefined : programs[index];
  if (top === undefined) return new TxError(raw);

  const code = customCode(inner);
  if (code === undefined) {
    if (typeof inner !== 'string' || inner === '') return new TxError(raw);
    return new TxError(raw, { errorName: inner, program: resolveProgramName(top) });
  }

  const { anchor, program = top } = findFailedInvocation(logs, top, code);
  const name = resolveProgramName(program);
  if (anchor?.code === code)
    return new TxError(raw, { code, detail: anchor.message, errorName: anchor.name, program: name });

  const known = lookupStaticError(program, code);
  if (known) return new TxError(raw, { code, detail: known.message, errorName: known.name, program: name });

  return new TxError(raw, { code, program: name });
}

function clearCause(stack: readonly Invocation[]): void {
  const last = stack.at(-1);
  if (last) last.cause = undefined;
}

function customCode(inner: unknown): number | undefined {
  if (typeof inner !== 'object' || inner === null || !('Custom' in inner)) return undefined;
  return toU32(inner.Custom);
}

function describe(txError: unknown): string {
  if (typeof txError === 'string') return txError;
  return JSON.stringify(txError, (_, value: unknown) => (typeof value === 'bigint' ? value.toString() : value));
}

function fail(
  stack: Invocation[],
  {
    line,
    program,
    standalone,
    top,
    txCode,
  }: {
    line: string;
    program: string;
    standalone: AnchorDetail | undefined;
    top: string;
    txCode: number;
  },
): FailedInvocation | undefined {
  const code = parseFailedCode(line);
  const failed = stack.at(-1);

  if (!failed) {
    if (program !== top) return undefined;
    return code !== undefined && code !== txCode ? { program: top } : { anchor: standalone, program };
  }
  if (stack[0]?.program !== top || failed.program !== program) return undefined;

  // The same code one level deeper means that the caller only passed the error on.
  const passedOn = failed.cause !== undefined && code !== undefined && failed.cause.code === code;
  const candidate = passedOn && failed.cause ? failed.cause : { ...failed, cause: undefined, code };

  stack.pop();
  const caller = stack.at(-1);
  if (caller) {
    caller.cause = candidate;
    return undefined;
  }
  return code !== undefined && code !== txCode
    ? { program: top }
    : { anchor: candidate.anchor, program: candidate.program };
}

/** Walks the logs to the invocation that made the transaction fail; a failure that a caller caught does not count. */
function findFailedInvocation(logs: readonly string[], top: string, txCode: number): FailedInvocation {
  let stack: Invocation[] = [];
  let standalone: AnchorDetail | undefined;

  for (const line of logs) {
    const anchor = parseAnchorError(line);
    if (anchor) {
      clearCause(stack);
      const last = stack.at(-1);
      if (last) last.anchor = anchor;
      else standalone = anchor;
      continue;
    }

    if (isOutput(line)) clearCause(stack);

    const [program, action, depth] = parseProgramLine(line);
    if (program === undefined) continue;

    if (action === 'invoke' && depth !== undefined) {
      stack = invoke(stack, { depth, program, top });
    } else if (action === 'success' && stack.at(-1)?.program === program) {
      stack.pop();
    } else if (action === 'failed:') {
      const found = fail(stack, { line, program, standalone, top, txCode });
      if (found) return found;
    }
  }

  return stack.length === 0 ? { anchor: standalone } : {};
}

function formatMessage(raw: string, { code, detail, errorName, program }: TxErrorFields): string {
  if (program === undefined) return raw;
  if (errorName === undefined) return `${program} error: ${raw}`;
  return `${program} error: ${errorName} (${String(code ?? 0)}): ${detail ?? ''}`;
}

function instructionError(txError: unknown): readonly [index?: number | undefined, inner?: unknown] {
  if (typeof txError !== 'object' || txError === null || !('InstructionError' in txError)) return [];
  const pair = txError.InstructionError;
  if (!Array.isArray(pair) || pair.length !== INSTRUCTION_ERROR_PARTS) return [];
  return [toU32(pair[0]), pair[1]];
}

function invoke(
  stack: Invocation[],
  { depth, program, top }: { depth: string; program: string; top: string },
): Invocation[] {
  if (depth === '[1]') return [{ program }];
  if (stack[0]?.program === top) {
    clearCause(stack);
    stack.push({ program });
  }
  return stack;
}

function isOutput(line: string): boolean {
  return OUTPUT_PREFIXES.some((prefix) => line.startsWith(prefix));
}

function lookupStaticError(program: string, code: number): StaticErrorDetail | undefined {
  if (program === SYSTEM_PROGRAM) return SYSTEM_ERRORS[code];
  if (program === TOKEN_2022_PROGRAM) return TOKEN_ERRORS[code];
  return undefined;
}

function parseAnchorError(line: string): AnchorDetail | undefined {
  const [, name, number, message] = ANCHOR_ERROR_LINE.exec(line) ?? [];
  const code = toU32(Number(number));
  if (name === undefined || message === undefined || code === undefined) return undefined;
  return { code, message, name };
}

function parseFailedCode(line: string): number | undefined {
  const digits = CUSTOM_ERROR_CODE.exec(line)?.[1];
  return digits === undefined ? undefined : toU32(Number.parseInt(digits, HEXADECIMAL));
}

/** Returns the program, what it did, and for an invocation its depth. */
function parseProgramLine(line: string): readonly [program?: string, action?: string, depth?: string] {
  const [word, program, action, depth, ...rest] = line.trim().split(/\s+/);
  if (word !== 'Program' || program === undefined || action === undefined) return [];
  return depth === undefined || rest.length > 0 ? [program, action] : [program, action, depth];
}

function resolveProgramName(program: string): string {
  if (program === SYSTEM_PROGRAM) return 'system';
  if (program === TOKEN_2022_PROGRAM) return 'token-2022';
  return program;
}

// Kit hands integers over as bigint, plain JSON as number.
function toU32(value: unknown): number | undefined {
  if (typeof value !== 'bigint' && typeof value !== 'number') return undefined;
  if (typeof value === 'number' && !Number.isInteger(value)) return undefined;
  return value >= 0 && value <= MAX_U32 ? Number(value) : undefined;
}
