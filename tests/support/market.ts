// Somebody who sells and somebody who buys, on a test chain. Everything is made with the SDK.
import type { Address, Instruction } from '@solana/kit';
import { expect } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import { Checked, type ChannelPlan } from '../../src/sdk/check.js';
import { ProgramError } from '../../src/tx/program-error.js';
import { Chain, PROGRAM_ID, SETTINGS, type Landed, type Wallet, type Way } from './chain.js';
import { approve, transferTokens } from './token.js';

/** Streams cost one base unit for each second. */
export const RATE_PER_HOUR = 3_600n;
export const AT = { programAddress: PROGRAM_ID };
/** The program that owns a token refused: the account holds too little, or the program may take too little of it. */
export const TOO_FEW_TOKENS = { code: 1, program: 'token-2022' };
/** The program that owns a token refused: the one who takes the tokens has no right to. */
export const NOT_THE_OWNER = { code: 4, program: 'token-2022' };

export interface GrantOptions {
  readonly allowance?: bigint;
  readonly expiresAt?: bigint;
  readonly permissions?: bigint;
  /** Without it the grant is for everything. */
  readonly target?: Address;
}

export class Market {
  readonly chain: Chain;
  readonly operator: Wallet;
  readonly user: Wallet;

  private constructor(chain: Chain, operator: Wallet, user: Wallet) {
    this.chain = chain;
    this.operator = operator;
    this.user = user;
  }

  static async start(way?: Way): Promise<Market> {
    const chain = await Chain.start(way);
    return new Market(chain, await chain.newWallet(), await chain.newWallet());
  }

  /** Lets the program take tokens of a wallet for those who have a grant. */
  async approve({ signer, token }: Wallet, amount: bigint, delegate?: Address): Promise<void> {
    const [config] = await dvpn.findConfigPda(AT);
    const order = { account: token, amount, delegate: delegate ?? config, owner: signer };
    await this.chain.send([approve(this.chain.mint, order)], { payer: signer });
  }

  channelOf(owner: Address, id: number): Promise<Address> {
    return dvpn.findChannelPda({ channelId: idOf(id), owner }, AT).then(([address]) => address);
  }

  /** Closes a node of the operator. */
  async closeNode(node: Address, id = 1): Promise<Landed> {
    const { address: owner, signer } = this.operator;
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(id), owner }, AT);
    const input = { node, nodeUnbonding, owner, rentRecipient: owner, signer };
    return this.send(await this.chain.sdk.operator.closeNode(input), this.operator);
  }

  /** Moves tokens from the wallet into what the program holds for it: a stream that is closed in the same second. */
  async giveCredit(wallet: Wallet, amount: bigint): Promise<void> {
    const { address: owner, signer, token } = wallet;
    const node = await this.openNode(200);
    const { chain } = this;
    const channel = await this.channelOf(owner, 200);
    const open = await dvpn.getOpenChannelInstructionAsync(
      {
        channelId: idOf(200),
        channelRentRecipient: owner,
        escrow: amount,
        mint: chain.mint,
        node,
        owner,
        ownerToken: token,
        rentPayer: signer,
        signer,
        terms: { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR },
        userRentRecipient: owner,
        vault: chain.vault,
      },
      AT,
    );
    const user = await this.userOf(owner);
    const close = await chain.sdk.user.closeChannel({ channel, node, rentRecipient: owner, signer, user });
    await chain.send([open, close], { payer: signer });
  }

  /** Gives another wallet rights over the things of `from`. */
  async grant(from: Wallet, to: Address, options: GrantOptions = {}): Promise<Address> {
    const {
      allowance = dvpn.ALLOWANCE_UNLIMITED,
      expiresAt = 0n,
      permissions = dvpn.PERM_ALL,
      target = NOTHING,
    } = options;
    const input = { allowance, expiresAt, grantee: to, granter: from.signer, permissions, target };
    await this.chain.send([await this.chain.sdk.user.openGrant(input)], { payer: from.signer });
    const [grant] = await dvpn.findGrantPda({ grantee: to, granter: from.address, target }, AT);
    return grant;
  }

  /** Opens a node of the operator and lists it. */
  async openNode(id = 1): Promise<Address> {
    const { address: owner, signer } = this.operator;
    const [node] = await dvpn.findNodePda({ nodeId: idOf(id), owner }, AT);
    const { operator } = this.chain.sdk;
    const open = await operator.openNode({ ...NODE, nodeId: idOf(id), owner, signer });
    await this.chain.send([open, await operator.listNode({ node, signer })], { payer: signer });
    return node;
  }

  /** Opens a plan and lists it. The first one opens the provider too. */
  async openPlan(price: bigint, id = 1, by: Wallet = this.operator): Promise<Address> {
    const { address: owner, signer } = by;
    const { operator } = this.chain.sdk;
    const provider = await this.providerOf(owner);
    const instructions: Instruction[] = [];
    const [info] = await this.chain.client.accountInfos([provider]);
    if (info?.data === undefined) await this.openProvider(by);
    const [plan] = await dvpn.findPlanPda({ planId: idOf(id), provider }, AT);
    const terms = { dataCapGb: 100, durationSeconds: 3_600, maxConnections: 5, planId: idOf(id), price, provider };
    instructions.push(
      await operator.openPlan({ ...terms, signer }),
      await operator.listPlan({ plan, provider, signer }),
    );
    await this.chain.send(instructions, { payer: signer });
    return plan;
  }

  /** Opens a provider and lists it. */
  async openProvider({ address: owner, signer }: Wallet = this.operator): Promise<Address> {
    const { operator } = this.chain.sdk;
    const provider = await this.providerOf(owner);
    const bond = SETTINGS.minProviderBond;
    const input = { bond, owner, providerId: idOf(1), signer, uri: textOf('https://provider.example.invalid') };
    const open = await operator.openProvider(input);
    await this.chain.send([open, await operator.listProvider({ provider, signer })], { payer: signer });
    return provider;
  }

  async leaseOf(provider: Address, id: number): Promise<Address> {
    return (await dvpn.findLeasePda({ leaseId: idOf(id), provider }, AT))[0];
  }

  /** Lets the program refuse an operation, or some of them. */
  async pause(pausedMask: number): Promise<void> {
    const { authority, sdk } = this.chain;
    await this.send(await sdk.admin.setPausedMask({ authority: authority.signer, pausedMask }), authority);
  }

  providerOf(owner: Address): Promise<Address> {
    return dvpn.findProviderPda({ owner, providerId: idOf(1) }, AT).then(([address]) => address);
  }

  /** Sends what must be refused: with a code of the program, or by another program or Anchor. */
  async refused(instructions: Instruction | readonly Instruction[], by: Wallet, why: number | object): Promise<void> {
    const error = await this.chain.fail([instructions].flat(), { payer: by.signer });
    if (typeof why === 'number') {
      expect(error).toBeInstanceOf(ProgramError);
      expect(error).toMatchObject({ code: why, program: 'dvpn' });
    } else {
      expect(error).toMatchObject({ name: 'TxError', ...why });
    }
  }

  send(instructions: Instruction | readonly Instruction[], by: Wallet): Promise<Landed> {
    return this.chain.send([instructions].flat(), { payer: by.signer });
  }

  /** Leaves exactly this much in the wallet. */
  async setTokens(wallet: Wallet, amount: bigint): Promise<void> {
    const { authority, mint } = this.chain;
    const extra = this.chain.balanceOf(wallet.token) - amount;
    const move = { amount: extra, from: wallet.token, owner: wallet.signer, to: authority.token };
    await this.send(transferTokens(mint, move), wallet);
  }

  /** A stream of 1,000 from the user, without the check. */
  stream(node: Address, id: number): Checked<ChannelPlan> {
    const { address: owner, signer } = this.user;
    const terms = { __kind: 'Stream', expectedRatePerHour: RATE_PER_HOUR } as const;
    const parts = { channelId: idOf(id), escrow: 1_000n, grant: undefined, node, owner, terms };
    return new Checked({ ...parts, rentPayer: signer, signer });
  }

  async withdrawNodeBond(id = 1): Promise<Landed> {
    const { address: owner, signer } = this.operator;
    const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId: idOf(id), owner }, AT);
    const input = { nodeUnbonding, owner, rentRecipient: owner, signer };
    return this.send(await this.chain.sdk.operator.withdrawNodeBond(input), this.operator);
  }

  userOf(owner: Address): Promise<Address> {
    return dvpn.findUserPda({ owner }, AT).then(([address]) => address);
  }
}

const NOTHING = '11111111111111111111111111111111' as Address;
export const NODE = {
  bond: SETTINGS.minNodeBond,
  country: textOf('DE'),
  prices: { channelPricePerGb: 1_000n, channelPricePerHour: RATE_PER_HOUR, leasePricePerHour: 2n * RATE_PER_HOUR },
  protocols: 1,
  uri: textOf('https://node.example.invalid'),
};

export function idOf(value: number): Uint8Array {
  return new Uint8Array(32).fill(value);
}

export function textOf(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

/** Both message versions, with and without Go's request to write to an account left out. */
const WAYS = [0, 1].flatMap((version) => [false, true].map((writableProgram) => ({ version, writableProgram }) as Way));

/** Takes the same steps on a new chain in every way; the states that they give must be the same. */
export async function sameInEveryWay(
  steps: (market: Market) => Promise<readonly unknown[]>,
  count: number,
): Promise<void> {
  const states: unknown[] = [];
  for (const way of WAYS) states.push(await steps(await Market.start(way)));
  expect(states[0]).toHaveLength(count);
  for (const state of states.slice(1)) expect(state).toEqual(states[0]);
}
