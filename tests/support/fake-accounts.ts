// A fake chain that holds accounts and filters them as a server does, behind Kit's own client.
import {
  createSolanaRpcFromTransport,
  getAddressDecoder,
  getBase58Encoder,
  getBase64Decoder,
  type Address,
  type ReadonlyUint8Array,
  type Rpc,
  type RpcTransport,
  type SolanaRpcApi,
} from '@solana/kit';
import { stringifyJsonWithBigInts } from '@solana/rpc-spec-types';

interface Stored {
  readonly data: ReadonlyUint8Array;
  readonly owner: Address;
}

interface Filter {
  readonly dataSize?: number;
  readonly memcmp?: { readonly bytes: string; readonly encoding: string; readonly offset: number };
}

export interface Config {
  readonly commitment?: string;
  readonly encoding?: string;
  readonly filters?: readonly Filter[];
  readonly minContextSlot?: number;
}

export interface Request {
  readonly config: Config;
  readonly method: string;
  readonly target: string | readonly string[];
}

export class FakeAccounts {
  readonly accounts = new Map<Address, Stored>();
  /** The whole answer of a call in place of an honest one; an error is thrown. */
  fault: (request: Request) => unknown = () => undefined;
  /** A server that answers with every account of the program. */
  ignoresFilters = false;
  readonly requests: Request[] = [];
  readonly rpc: Rpc<SolanaRpcApi>;
  slot = 100;

  constructor() {
    const transport = (({ payload, signal }) => {
      if (signal?.aborted === true) return Promise.reject(signal.reason as Error);
      const { id, method, params } = JSON.parse(stringifyJsonWithBigInts(payload)) as {
        id: unknown;
        method: string;
        params: [Request['target'], Config?];
      };
      const request = { config: params[1] ?? {}, method, target: params[0] };
      this.requests.push(request);
      const wrong = this.fault(request);
      if (wrong instanceof Error) return Promise.reject(wrong);
      return Promise.resolve({ id, jsonrpc: '2.0', ...(wrong ?? { result: this.#result(request) }) });
    }) as RpcTransport;
    this.rpc = createSolanaRpcFromTransport(transport);
  }

  set(address: Address, owner: Address, data: ReadonlyUint8Array): void {
    this.accounts.set(address, { data, owner });
  }

  #result({ config, method, target }: Request): unknown {
    const context = { slot: this.slot };
    switch (method) {
      case 'getAccountInfo':
        return { context, value: this.#wire(target as Address) };
      case 'getMultipleAccounts':
        return { context, value: (target as readonly Address[]).map((address) => this.#wire(address)) };
      case 'getProgramAccounts': {
        const found = [...this.accounts].filter(
          ([, { data, owner }]) =>
            owner === target &&
            (this.ignoresFilters || (config.filters ?? []).every((filter) => isMatch(data, filter))),
        );
        return { context, value: found.map(([pubkey]) => ({ account: this.#wire(pubkey), pubkey })) };
      }
      case 'getMinimumBalanceForRentExemption':
        return 1_234_567;
      default:
        throw new Error(`the fake chain has no ${method}`);
    }
  }

  #wire(address: Address): object | null {
    const account = this.accounts.get(address);
    if (account === undefined) return null;
    const { data, owner } = account;
    const text = getBase64Decoder().decode(data);
    return { data: [text, 'base64'], executable: false, lamports: 1, owner, rentEpoch: 0, space: data.length };
  }
}

/** The address with these first bytes and zeros after them. */
export function addressOf(...bytes: readonly number[]): Address {
  const all = new Uint8Array(32);
  all.set(bytes);
  return getAddressDecoder().decode(all);
}

function isMatch(data: ReadonlyUint8Array, { dataSize, memcmp }: Filter): boolean {
  if (dataSize !== undefined && data.length !== dataSize) return false;
  if (memcmp === undefined) return true;
  const wanted = getBase58Encoder().encode(memcmp.bytes);
  return memcmp.encoding === 'base58' && wanted.every((byte, i) => data[memcmp.offset + i] === byte);
}
