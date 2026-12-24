// The real program in LiteSVM: the bytes that run on devnet, on a chain of its own for each test.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createSolanaRpcFromTransport,
  createTransactionMessage,
  createKeyPairSignerFromPrivateKeyBytes,
  getAddressEncoder,
  getBase58Encoder,
  getBase64Decoder,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  lamports,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLoadedAccountsDataSizeLimit,
  signTransaction,
  type Address,
  type EncodedAccount,
  type Instruction,
  type KeyPairSigner,
  type RpcTransport,
  type Transaction,
  type TransactionMessageBytes,
} from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';
import type { FailedTransactionMetadata, LiteSVM, TransactionMetadata } from 'litesvm';
import { describe } from 'vitest';

import { parseEvents } from '../../src/core/logs.js';
import { findAssociatedTokenAddress, findProgramDataAddress } from '../../src/core/pda.js';
import { decodeTxError } from '../../src/core/tx-error.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import type { Client } from '../../src/program/client.js';
import { newSentinel, type Sentinel } from '../../src/sdk/sdk.js';
import { programError } from '../../src/tx/program-error.js';
import {
  createMint,
  createTokenAccount,
  mintTo,
  sealMint,
  TOKEN_2022,
  transferTokens,
  type MintKind,
} from './token.js';

const COMPUTE_UNITS = 1_400_000;
const LAMPORTS = lamports(100_000_000_000n);
const LOADED_BYTES = 8_388_608;
// Not 0, so that a time which was never written cannot pass for the time of the chain.
const START = 1_800_000_000n;
const SUPPLY = 1_000_000_000_000_000n;
// eslint-disable-next-line sentinel/no-address -- the same on every network
const LOADER = 'BPFLoaderUpgradeab1e11111111111111111111111' as Address;
// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
export const PROGRAM_ID = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;

/** The settings that every test chain starts with. */
export const SETTINGS = {
  channelCloseGraceSeconds: 600,
  feeBps: 500,
  leaseCloseGraceSeconds: 900,
  minNodeBond: 1_000n,
  minProviderBond: 2_000n,
  nodeListingTtlSeconds: 86_400,
  pausedMask: 0,
  unbondingSeconds: 7_200,
};

/** A transaction that landed. */
export interface Landed {
  readonly events: readonly dvpn.ParsedDvpnEvent[];
  readonly logs: readonly string[];
  readonly units: bigint;
}

export interface SendOptions {
  /** Pays the fee and signs first. */
  readonly payer: KeyPairSigner;
  /** Sign too. */
  readonly signers?: readonly KeyPairSigner[];
}

/** How a chain gets its transactions. */
export interface Way {
  readonly version: 0 | 1;
  /** Asks to write to the program, which stands for an account that is left out. Go does so; Kit refuses to. */
  readonly writableProgram: boolean;
}

type InitialSettings = Parameters<Sentinel['admin']['initializeConfig']>[0];

interface ChainParts {
  readonly authority: Wallet;
  readonly mint: Address;
  readonly programData: Address;
  readonly vault: Address;
  readonly way: Way;
}

const DEFAULT_WAY: Way = { version: 1, writableProgram: false };

/** A user of the chain: SOL, and a token account with some tokens. */
export interface Wallet {
  readonly address: Address;
  readonly signer: KeyPairSigner;
  readonly token: Address;
}

export class Chain {
  /** Set up the program and has the tokens that nobody else has. */
  readonly authority: Wallet;
  readonly mint: Address;
  readonly programData: Address;
  readonly sdk: Sentinel;
  readonly vault: Address;
  #keys = 0;
  readonly #svm: LiteSVM;
  readonly #way: Way;

  private constructor(svm: LiteSVM, parts: ChainParts) {
    this.#svm = svm;
    this.#way = parts.way;
    this.authority = parts.authority;
    this.mint = parts.mint;
    this.programData = parts.programData;
    this.vault = parts.vault;
    const network = { mint: parts.mint, name: 'localnet', programId: PROGRAM_ID } as const;
    this.sdk = newSentinel({ network, rpc: createSolanaRpcFromTransport(transportOf(svm)) });
  }

  /** Starts a chain where the program has no settings yet: with a mint, the token accounts, and all the tokens. */
  static async prepare(kind: MintKind & { readonly isSealed?: boolean } = {}, way: Way = DEFAULT_WAY): Promise<Chain> {
    // LiteSVM loads its Linux or macOS library here, so a missing one fails the test and is no reason to skip it.
    const { LiteSVM: Vm } = await import('litesvm');
    const svm = new Vm();
    const clock = svm.getClock();
    clock.unixTimestamp = START;
    svm.setClock(clock);
    const signer = await keyOf(254);
    const mint = await keyOf(255);
    const programData = await deploy(svm, signer.address);
    svm.airdrop(signer.address, LAMPORTS);

    const [config] = await dvpn.findConfigPda({ programAddress: PROGRAM_ID });
    const tokenOf = async (owner: Address): Promise<Address> =>
      (await findAssociatedTokenAddress({ mint: mint.address, owner, tokenProgram: TOKEN_2022 }))[0];
    const authority = { address: signer.address, signer, token: await tokenOf(signer.address) };
    const vault = await tokenOf(config);
    const chain = new Chain(svm, { authority, mint: mint.address, programData, vault, way });

    await chain.send(
      [
        ...createMint(mint, signer, (space) => svm.minimumBalanceForRentExemption(space), kind),
        await createTokenAccount(signer, signer.address, mint.address),
        await createTokenAccount(signer, config, mint.address),
        mintTo(mint.address, authority.token, { amount: SUPPLY, authority: signer }),
        ...(kind.isSealed === false ? [] : [sealMint(mint.address, signer)]),
      ],
      { payer: signer, signers: [mint] },
    );
    return chain;
  }

  /**
   * Starts a chain with the token and the settings of the program, all made by instructions. Every chain has the same
   * keys and the same time, so two of them can be compared byte for byte.
   */
  static async start(way?: Way): Promise<Chain> {
    const chain = await Chain.prepare({}, way);
    const { signer } = chain.authority;
    await chain.send([await chain.sdk.admin.initializeConfig(chain.settings())], { payer: signer });
    return chain;
  }

  get client(): Client {
    return this.sdk.read;
  }

  /** The time of the chain, in Unix seconds. */
  get now(): bigint {
    return this.#svm.getClock().unixTimestamp;
  }

  /** The tokens in a token account. */
  balanceOf(token: Address): bigint {
    const { data } = this.#existing(token);
    return new DataView(data.buffer, data.byteOffset).getBigUint64(64, true);
  }

  /** Everything about some accounts, to compare two chains or two moments. `null` for an account that is gone. */
  capture(addresses: readonly Address[]): readonly unknown[] {
    return addresses.map((address) => {
      const account = this.#svm.getAccount(address);
      return account.exists
        ? { address, data: [...account.data], lamports: account.lamports, owner: account.programAddress }
        : null;
    });
  }

  /** The error of a transaction that must not land. */
  async fail(instructions: readonly Instruction[], options: SendOptions): Promise<Error> {
    const result = await this.#run(instructions, options);
    if (!(result instanceof Error)) throw new Error(`the transaction landed:\n${result.logs.join('\n')}`);
    return result;
  }

  /** The SOL of an account, in lamports. */
  lamportsOf(address: Address): bigint {
    return this.#existing(address).lamports;
  }

  /** A new key without SOL. */
  newKey(): Promise<KeyPairSigner> {
    this.#keys += 1;
    return keyOf(this.#keys);
  }

  /** A new wallet. */
  async newWallet(tokens = 1_000_000_000n): Promise<Wallet> {
    const signer = await this.newKey();
    this.#svm.airdrop(signer.address, LAMPORTS);
    const { authority, mint } = this;
    const [token] = await findAssociatedTokenAddress({ mint, owner: signer.address, tokenProgram: TOKEN_2022 });
    const move = { amount: tokens, from: authority.token, owner: authority.signer, to: token };
    await this.send([await createTokenAccount(authority.signer, signer.address, mint), transferTokens(mint, move)], {
      payer: authority.signer,
    });
    return { address: signer.address, signer, token };
  }

  /** What an account of this size has to hold. */
  rentOf(space: bigint): bigint {
    return this.#svm.minimumBalanceForRentExemption(space);
  }

  /** Sends a transaction that must land. */
  async send(instructions: readonly Instruction[], options: SendOptions): Promise<Landed> {
    const result = await this.#run(instructions, options);
    if (result instanceof Error) throw result;
    return result;
  }

  /** What the program is set up with. */
  settings(): InitialSettings {
    const { authority, programData } = this;
    return { ...SETTINGS, authority: authority.signer, program: PROGRAM_ID, programData, treasury: authority.token };
  }

  /** Lets time pass on the chain. */
  wait(seconds: number): void {
    const clock = this.#svm.getClock();
    clock.unixTimestamp += BigInt(seconds);
    clock.slot += BigInt(seconds);
    this.#svm.setClock(clock);
  }

  #existing(address: Address): EncodedAccount {
    const account = this.#svm.getAccount(address);
    if (!account.exists) throw new Error(`there is no account ${address}`);
    return account;
  }

  async #run(instructions: readonly Instruction[], options: SendOptions): Promise<Error | Landed> {
    const { payer, signers = [] } = options;
    const { version, writableProgram } = this.#way;
    // A second transaction with the same content would be the same transaction.
    this.#svm.expireBlockhash();
    const compiled = compile(instructions, { blockhash: this.#svm.latestBlockhash(), payer: payer.address, version });
    const leavesOut = instructions.some(({ accounts = [] }) => accounts.some(({ address }) => address === PROGRAM_ID));
    const transaction = writableProgram && leavesOut ? withWritableProgram(compiled) : compiled;
    const keys = [payer, ...signers].map(({ keyPair }) => keyPair);
    const result = this.#svm.sendTransaction(await signTransaction(keys, transaction));
    if (!isFailed(result)) return landed(result);

    const decoded = decodeTxError(errorOf(result), result.meta().logs(), programsOf(transaction));
    // There is no distributor on this chain; the loader stands for it and never fails with one of its codes.
    return programError(decoded, { distributor: LOADER, dvpn: PROGRAM_ID });
  }
}

/** Tests on the real program. There is no LiteSVM for Windows, and the name of the skipped tests says so. */
export function describeChain(name: string, tests: () => void): void {
  const isWindows = process.platform === 'win32';
  describe.skipIf(isWindows)(isWindows ? `${name} (skipped: LiteSVM has no build for Windows)` : name, tests);
}

/** The program, checked against the hash in SOURCE.md. */
export function readProgram(): Uint8Array {
  const bytes = readFileSync('tests/fixtures/dvpn-devnet.so');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (!readFileSync('tests/fixtures/SOURCE.md', 'utf8').includes(`\`${hash}\``)) {
    throw new Error(`tests/fixtures/dvpn-devnet.so is not the program that SOURCE.md names: ${hash}`);
  }
  return new Uint8Array(bytes);
}

function compile(
  instructions: readonly Instruction[],
  { blockhash, payer, version }: { blockhash: ReturnType<LiteSVM['latestBlockhash']>; payer: Address; version: 0 | 1 },
): Transaction {
  const lifetime = { blockhash, lastValidBlockHeight: 1_000n };
  if (version === 0) {
    return pipe(
      createTransactionMessage({ version: 0 }),
      (message) => setTransactionMessageFeePayer(payer, message),
      (message) => setTransactionMessageLifetimeUsingBlockhash(lifetime, message),
      (message) => setTransactionMessageComputeUnitLimit(COMPUTE_UNITS, message),
      (message) => appendTransactionMessageInstructions(instructions, message),
      compileTransaction,
    );
  }
  return pipe(
    createTransactionMessage({ version: 1 }),
    (message) => setTransactionMessageFeePayer(payer, message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(lifetime, message),
    (message) => setTransactionMessageComputeUnitLimit(COMPUTE_UNITS, message),
    (message) => setTransactionMessageLoadedAccountsDataSizeLimit(LOADED_BYTES, message),
    (message) => appendTransactionMessageInstructions(instructions, message),
    compileTransaction,
  );
}

/** The program of each instruction as it was sent: version 0 has one more, for the compute units. */
function programsOf({ messageBytes }: Transaction): readonly Address[] {
  const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  const indices =
    message.version === 1
      ? message.instructionHeaders.map(({ programAccountIndex }) => programAccountIndex)
      : message.instructions.map(({ programAddressIndex }) => programAddressIndex);
  return indices.flatMap((index) => message.staticAccounts[index] ?? []);
}

/**
 * Puts the program on the chain. This is the only state that no instruction makes: the program takes its settings only
 * from the one who may upgrade it, and LiteSVM loads a program without anybody who may.
 */
async function deploy(svm: LiteSVM, upgradeAuthority: Address): Promise<Address> {
  const program = readProgram();
  const programData = await findProgramDataAddress(PROGRAM_ID);
  const { encode } = getAddressEncoder();
  // The layout of the loader: kind, slot, "has an authority", authority, then the code.
  const data = Uint8Array.of(3, 0, 0, 0, ...new Uint8Array(8), 1, ...encode(upgradeAuthority));
  const all = new Uint8Array(data.length + program.length);
  all.set(data);
  all.set(program, data.length);
  write(svm, programData, all, false);
  write(svm, PROGRAM_ID, Uint8Array.of(2, 0, 0, 0, ...encode(programData)), true);
  return programData;
}

/** The error in the form that a server gives. */
function errorOf(result: FailedTransactionMetadata): object {
  const error = result.err();
  if (typeof error === 'object' && 'index' in error && 'err' in error) {
    const inner = error.err();
    if (typeof inner === 'object' && 'code' in inner)
      return { InstructionError: [error.index, { Custom: inner.code }] };
  }
  throw new Error(`not refused by a program: ${result.toString()}\n${result.meta().logs().join('\n')}`);
}

function isFailed(result: FailedTransactionMetadata | TransactionMetadata): result is FailedTransactionMetadata {
  return 'err' in result;
}

function landed(result: TransactionMetadata): Landed {
  const logs = result.logs();
  return { events: parseEvents(logs, PROGRAM_ID, dvpn.parseDvpnEvent), logs, units: result.computeUnitsConsumed() };
}

/** Lets Kit's client, and so the SDK, read this chain as it reads a server. */
function transportOf(svm: LiteSVM): RpcTransport {
  const wire = (address: Address): object | null => {
    const account = svm.getAccount(address);
    if (!account.exists) return null;
    const { data, executable, programAddress: owner } = account;
    const text = getBase64Decoder().decode(data);
    return { data: [text, 'base64'], executable, lamports: Number(account.lamports), owner, space: data.length };
  };
  const answer = (method: string, [target, config]: readonly [unknown, unknown]): unknown => {
    switch (method) {
      case 'getAccountInfo':
        return wire(target as Address);
      case 'getMultipleAccounts':
        return (target as readonly Address[]).map(wire);
      case 'getProgramAccounts': {
        const { filters } = config as { filters: readonly Filter[] };
        return svm
          .getProgramAccounts(target as Address)
          .filter(({ data }) => filters.every((filter) => isMatch(new Uint8Array(data), filter)))
          .map(({ address }) => ({ account: wire(address), pubkey: address }));
      }
      default:
        throw new Error(`the test chain has no ${method}`);
    }
  };
  return (({ payload }) => {
    const { id, method, params } = JSON.parse(stringifyJsonWithBigInts(payload)) as {
      id: unknown;
      method: string;
      params: [unknown, unknown];
    };
    const context = { slot: Number(svm.getClock().slot) };
    return Promise.resolve({ id, jsonrpc: '2.0', result: { context, value: answer(method, params) } });
  }) as RpcTransport;
}

interface Filter {
  readonly dataSize?: number;
  readonly memcmp?: { readonly bytes: string; readonly offset: number };
}

function isMatch(data: Uint8Array, { dataSize, memcmp }: Filter): boolean {
  if (dataSize !== undefined && data.length !== dataSize) return false;
  return (
    !memcmp ||
    getBase58Encoder()
      .encode(memcmp.bytes)
      .every((byte, i) => data[memcmp.offset + i] === byte)
  );
}

/** The same number gives the same key. */
function keyOf(number: number): Promise<KeyPairSigner> {
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(number));
}

/** Moves the program from the accounts that are read to those that are written, as Go asks for it. */
function withWritableProgram(transaction: Transaction): Transaction {
  const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  const accounts = [...message.staticAccounts];
  const from = accounts.indexOf(PROGRAM_ID);
  const { numReadonlyNonSignerAccounts } = message.header;
  const to = accounts.length - numReadonlyNonSignerAccounts;
  accounts[from] = accounts[to] ?? PROGRAM_ID;
  accounts[to] = PROGRAM_ID;
  const moved = (index: number): number => (index === from ? to : index === to ? from : index);
  const shared = {
    header: { ...message.header, numReadonlyNonSignerAccounts: numReadonlyNonSignerAccounts - 1 },
    staticAccounts: accounts,
  };
  const changed =
    message.version === 1
      ? {
          ...message,
          ...shared,
          instructionHeaders: message.instructionHeaders.map((header) => ({
            ...header,
            programAccountIndex: moved(header.programAccountIndex),
          })),
          instructionPayloads: message.instructionPayloads.map((payload) => ({
            ...payload,
            instructionAccountIndices: payload.instructionAccountIndices.map(moved),
          })),
        }
      : {
          ...message,
          ...shared,
          instructions: message.instructions.map((instruction) => ({
            ...instruction,
            accountIndices: (instruction.accountIndices ?? []).map(moved),
            programAddressIndex: moved(instruction.programAddressIndex),
          })),
        };
  const bytes = getCompiledTransactionMessageEncoder().encode(changed);
  return { ...transaction, messageBytes: bytes as unknown as TransactionMessageBytes };
}

function write(svm: LiteSVM, address: Address, data: Uint8Array, executable: boolean): void {
  const rent = lamports(svm.minimumBalanceForRentExemption(BigInt(data.length)));
  svm.setAccount({ address, data, executable, lamports: rent, programAddress: LOADER, space: BigInt(data.length) });
}
