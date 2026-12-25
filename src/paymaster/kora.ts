import {
  AccountRole,
  address,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getU64Encoder,
} from '@solana/kit';
import type { Address, GetAccountInfoApi, Instruction, ReadonlyUint8Array, Rpc, Transaction } from '@solana/kit';

import { UnexpectedStatusError } from '../api/transport.js';
import { findAssociatedTokenAddress } from '../core/pda.js';
import { TOKEN_2022_PROGRAM } from '../core/programs.js';
import { abortable } from '../core/wait.js';
import { findCause, inStep, wrapError } from '../core/wrap-error.js';
import { neverConnected } from '../door/rpc-attempt.js';
import { NotHandedOverError } from '../tx/paymaster.js';
import type { FeeTransfer, Paymaster } from '../tx/paymaster.js';
import { isAmount } from '../session/amounts.js';
import { checkNames, InvalidConfigError } from '../validate/validate.js';
import { Client, isFree } from './client.js';
import type { PayerSigner } from './client.js';

export { NotHandedOverError, type FeeQuote, type FeeTransfer, type Paymaster, type TokenFee } from '../tx/paymaster.js';

// eslint-disable-next-line sentinel/no-address -- the same on every network
const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');

const ACCOUNT_TYPE_MINT = 1;
const DECIMALS_OFFSET = 44;
/** The error of `fetch` for any other text shows the whole value. */
const HEADER_VALUE = /^[\t\u0020-\u007e\u0080-\u00ff]*$/;
const HTTP_METHOD_NOT_ALLOWED = 405;
const INITIALIZED_OFFSET = 45;
const MINT_BYTES = 82;
const PAYER_SIGNER_TTL_MS = 30_000;
/** Where a Token-2022 account with extensions says what it is: after the size of a token account. */
const TYPE_OFFSET = 165;

const TRANSFER_CHECKED = 12;
const TRANSFER_CHECKED_AMOUNT_OFFSET = 1;
const TRANSFER_CHECKED_BYTES = 10;
const TRANSFER_CHECKED_DECIMALS_OFFSET = 9;

/** What the transfer to the paymaster adds to a transaction at most. */
export const FEE_TRANSFER_COMPUTE_UNITS = 10_000;
/** How much longer that transfer makes a transaction at most. */
export const FEE_TRANSFER_OVERHEAD_BYTES = 256;

const NAMES: Readonly<Record<keyof KoraConfig, true>> = {
  apiKey: true,
  endpoint: true,
  fallback: true,
  feeToken: true,
  maxFeeBaseUnits: true,
};

/** The quote names another signer or another payment address than the server gave before. */
export class EstimateMismatchError extends Error {
  override readonly name = 'EstimateMismatchError';

  constructor({ paymentAddress, signer }: PayerSigner) {
    super(`estimate mismatch: signer ${signer}, payment address ${paymentAddress}`);
  }
}

/** The paymaster asks for more than the user allows. */
export class FeeExceedsMaxError extends Error {
  override readonly name = 'FeeExceedsMaxError';

  constructor(baseUnits: bigint, max: bigint) {
    super(`fee exceeds max: ${baseUnits.toString()} > ${max.toString()} base units`);
  }
}

/** Where the Kora server is, and the most that its fee may be. */
export interface KoraConfig {
  readonly apiKey?: string | undefined;
  readonly endpoint: string;
  /** The user pays when the paymaster fails. */
  readonly fallback?: boolean | undefined;
  /** The mint of the token that pays the paymaster. */
  readonly feeToken: string;
  /** The most that one transaction may cost, in base units of the fee token. 0 is no limit. */
  readonly maxFeeBaseUnits: bigint;
}

interface Mint {
  readonly decimals: number;
  readonly tokenProgram: Address;
}

interface Transfer extends Mint {
  readonly destination: Address;
  readonly mint: Address;
  readonly owner: Address;
  readonly source: Address;
}

/**
 * A Kora server that pays the network fees and is paid back in tokens. It counts on a `fetch` that does not try again by
 * itself: otherwise a connection that failed does not prove that the server has nothing, and two payments are possible.
 */
export class Kora implements Paymaster {
  readonly fallsBack: boolean;
  readonly #client: Client;
  readonly #feeToken: Address;
  readonly #maxFeeBaseUnits: bigint;
  #payerSigner: (PayerSigner & { readonly expiresAt: number }) | undefined;
  readonly #rpc: Rpc<GetAccountInfoApi>;

  constructor(rpc: Rpc<GetAccountInfoApi>, config: KoraConfig) {
    checkNames(config, NAMES);
    // Also when it is missing or null: without a number there would be no limit.
    if (!isAmount(config.maxFeeBaseUnits)) throw new InvalidConfigError('maxFeeBaseUnits gte=0');
    if (!URL.canParse(config.endpoint)) throw new InvalidConfigError('endpoint must be a URL');
    if (!HEADER_VALUE.test(config.apiKey?.trim() ?? '')) {
      throw new InvalidConfigError('apiKey has a character that no header can carry');
    }
    try {
      this.#feeToken = address(config.feeToken);
    } catch (error) {
      throw new InvalidConfigError('feeToken must be an address', { cause: error });
    }
    this.fallsBack = config.fallback ?? false;
    this.#client = new Client(config.endpoint, { apiKey: config.apiKey });
    this.#maxFeeBaseUnits = config.maxFeeBaseUnits;
    this.#rpc = rpc;
  }

  async address(signal?: AbortSignal): Promise<Address> {
    const { signer } = await this.#loadPayerSigner(signal);
    return signer;
  }

  async feeTransfer(signer: Address, signal?: AbortSignal): Promise<FeeTransfer | undefined> {
    if (isFree(await this.#client.price(signal))) return undefined;

    const { paymentAddress } = await this.#loadPayerSigner(signal);
    const mint = this.#feeToken;
    const { decimals, tokenProgram } = await fetchMint(this.#rpc, mint, signal);
    const [[source], [destination]] = await Promise.all([
      inStep('deriving fee token account', () => findAssociatedTokenAddress({ mint, owner: signer, tokenProgram })),
      inStep('deriving payment token account', () =>
        findAssociatedTokenAddress({ mint, owner: paymentAddress, tokenProgram }),
      ),
    ]);
    const transfer = { decimals, destination, mint, owner: signer, source, tokenProgram };

    return {
      instructions: [transferChecked(transfer, 0n)],
      quote: async (transaction, quoteSignal) => {
        const baseUnits = await this.#quote(transaction, paymentAddress, quoteSignal);
        return { fee: { baseUnits, feeToken: mint }, instructions: [transferChecked(transfer, baseUnits)] };
      },
    };
  }

  async sign(transaction: Transaction, signal?: AbortSignal): Promise<Transaction> {
    try {
      return await this.#client.signTransaction(transaction, feePayerOf(transaction), signal);
    } catch (error) {
      // There was one request, and it never left. After a stop the error can be that of the app.
      if (signal?.aborted !== true && neverConnected(error)) throw new NotHandedOverError(error);
      if (findCause(error, UnexpectedStatusError)?.status !== HTTP_METHOD_NOT_ALLOWED) throw error;
      const message = error instanceof Error ? error.message : '';
      throw new Error(`${message}: enable sign_transaction in kora's enabled_methods`, { cause: error });
    }
  }

  async #loadPayerSigner(signal: AbortSignal | undefined): Promise<PayerSigner> {
    const now = performance.now();
    if (this.#payerSigner !== undefined && now < this.#payerSigner.expiresAt) return this.#payerSigner;

    const payerSigner = await this.#client.payerSigner(signal);
    this.#payerSigner = { ...payerSigner, expiresAt: now + PAYER_SIGNER_TTL_MS };
    return payerSigner;
  }

  /** What the transaction costs, once it is certain who asks for how much. */
  async #quote(transaction: Transaction, paymentAddress: Address, signal: AbortSignal | undefined): Promise<bigint> {
    const feePayer = feePayerOf(transaction);
    const terms = { feePayer, feeToken: this.#feeToken };
    const estimate = await this.#client.estimateTransactionFee(transaction, terms, signal);
    if (estimate.signer !== feePayer || estimate.paymentAddress !== paymentAddress) {
      throw new EstimateMismatchError(estimate);
    }

    const { feeBaseUnits } = estimate;
    if (feeBaseUnits === undefined) throw new Error('paymaster estimateTransactionFee: missing fee_in_token');
    if (this.#maxFeeBaseUnits > 0n && feeBaseUnits > this.#maxFeeBaseUnits) {
      throw new FeeExceedsMaxError(feeBaseUnits, this.#maxFeeBaseUnits);
    }
    return feeBaseUnits;
  }
}

function feePayerOf({ messageBytes }: Transaction): Address {
  const [feePayer] = getCompiledTransactionMessageDecoder().decode(messageBytes).staticAccounts;
  if (feePayer === undefined) throw new Error('the transaction has no fee payer');
  return feePayer;
}

async function fetchMint(rpc: Rpc<GetAccountInfoApi>, mint: Address, signal?: AbortSignal): Promise<Mint> {
  let account;
  try {
    const config = { commitment: 'confirmed', encoding: 'base64' } as const;
    account = (await rpc.getAccountInfo(mint, config).send(abortable(signal))).value;
  } catch (error) {
    throw wrapError(`fetching fee token mint ${mint}`, error);
  }
  if (account === null) throw new InvalidConfigError(`feeToken ${mint} not found`);

  const data = getBase64Encoder().encode(account.data[0]);
  const decimals = parseMintDecimals(account.owner, data);
  if (decimals === undefined) throw new InvalidConfigError(`feeToken ${mint} is not a mint`);
  return { decimals, tokenProgram: account.owner };
}

function parseMintDecimals(owner: Address, data: ReadonlyUint8Array): number | undefined {
  const isExtended = owner === TOKEN_2022_PROGRAM && data[TYPE_OFFSET] === ACCOUNT_TYPE_MINT;
  const isOwned = owner === TOKEN_PROGRAM || owner === TOKEN_2022_PROGRAM;
  if (!isOwned || (data.length !== MINT_BYTES && !isExtended)) return undefined;
  return data[INITIALIZED_OFFSET] === 1 ? data[DECIMALS_OFFSET] : undefined;
}

function transferChecked(transfer: Transfer, baseUnits: bigint): Instruction {
  const data = new Uint8Array(TRANSFER_CHECKED_BYTES);
  data[0] = TRANSFER_CHECKED;
  getU64Encoder().write(baseUnits, data, TRANSFER_CHECKED_AMOUNT_OFFSET);
  data[TRANSFER_CHECKED_DECIMALS_OFFSET] = transfer.decimals;
  const accounts = [
    { address: transfer.source, role: AccountRole.WRITABLE },
    { address: transfer.mint, role: AccountRole.READONLY },
    { address: transfer.destination, role: AccountRole.WRITABLE },
    { address: transfer.owner, role: AccountRole.READONLY_SIGNER },
  ];
  return { accounts, data, programAddress: transfer.tokenProgram };
}
