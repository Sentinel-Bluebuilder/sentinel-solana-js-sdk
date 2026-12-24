// A test wallet on devnet. SENTINEL_LIVE_KEY names its key file; without it the live tests do not run.
// They share one wallet, so they run one after the other: vitest run tests/live --no-file-parallelism
import { setTimeout as wait } from 'node:timers/promises';

import type { Address, Instruction, KeyPairSigner } from '@solana/kit';

import * as filters from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, newSentinel, Sender } from '../../src/index.js';
import type { ConnectedRpcClient, Receipt, Sentinel, SendOptions } from '../../src/index.js';
import { load } from '../../src/key/key.js';

const PAUSE_MS = 7_000;
// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
export const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;
export const AT = { programAddress: PROGRAM };
export const KEY_FILE = process.env['SENTINEL_LIVE_KEY'];

export const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

export class Live {
  readonly client: ConnectedRpcClient;
  readonly owner: Address;
  readonly sdk: Sentinel;
  readonly sender: Sender;
  readonly signer: KeyPairSigner;

  private constructor(signer: KeyPairSigner, { client, sdk, sender }: Pick<Live, 'client' | 'sdk' | 'sender'>) {
    this.client = client;
    this.owner = signer.address;
    this.sdk = sdk;
    this.sender = sender;
    this.signer = signer;
  }

  static async start(): Promise<Live> {
    const signer = await load(KEY_FILE ?? '');
    const client = connect(defaultRpcConfig('devnet'));
    const unknownMint = { mint: PROGRAM, name: 'devnet', programId: PROGRAM } as const;
    const { mint } = await newSentinel({ network: unknownMint, rpc: client.rpc }).read.config();
    const network = { ...unknownMint, mint };
    const sdk = newSentinel({ network, rpc: client.rpc });
    return new Live(signer, { client, sdk, sender: new Sender({ client, network }) });
  }

  /** Sends, says what landed, and leaves the network some time before the next one. */
  send(label: string, ...instructions: Promise<Instruction>[]): Promise<Receipt> {
    return this.sendWith({ label }, ...instructions);
  }

  /** The same with more options. */
  async sendWith(
    options: SendOptions & { readonly label: string },
    ...instructions: Promise<Instruction>[]
  ): Promise<Receipt> {
    const { label } = options;
    const receipt = await this.sender.send(this.signer, await Promise.all(instructions), options);
    process.stdout.write(`${label}: ${receipt.signature}\n`);
    await wait(PAUSE_MS);
    return receipt;
  }

  /** Ends all that this wallet has and takes back what it can. What has to wait is left for the next run. */
  async sweep(): Promise<void> {
    const config = await this.sdk.read.config();
    await this.#closeSubscriptions();
    const isUsed = [await this.#closeChannels(config), await this.#closeLeases(config)].includes(true);
    await this.#closeProviders();
    if (!isUsed) await this.#closeNodes();
    await this.#withdrawBonds(config);
  }

  /** True while a channel of this wallet is there. */
  async #closeChannels({ channelCloseGraceSeconds }: dvpn.Config): Promise<boolean> {
    const { owner, sdk, signer } = this;
    const [user] = await dvpn.findUserPda({ owner }, AT);
    let left = 0;
    for (const { address: channel, value } of await sdk.read.channels.find([filters.channelOwnerFilter(owner)])) {
      if (isOver(value, channelCloseGraceSeconds)) {
        const { node, rentRecipient } = value;
        await this.send('close_channel', sdk.user.closeChannel({ channel, node, rentRecipient, signer, user }));
        continue;
      }
      left += 1;
      if (value.status !== dvpn.POSITION_STATUS_OPEN) continue;
      await this.send('start_close_channel', sdk.user.startCloseChannel({ channel, signer }));
    }

    const [account] = await sdk.read.users.fetchMaybeBatch([user]);
    if (account && account.value.balance > 0n) {
      const { rentRecipient } = account.value;
      await this.send('withdraw_user_balance', sdk.user.withdrawBalance({ owner, rentRecipient, signer }));
    }
    return left > 0;
  }

  /** True while a lease of this wallet is there. */
  async #closeLeases({ leaseCloseGraceSeconds }: dvpn.Config): Promise<boolean> {
    const { owner, sdk, signer } = this;
    let left = 0;
    for (const { address: lease, value } of await sdk.read.leases.find([filters.leaseOwnerFilter(owner)])) {
      const { node, provider, rentRecipient } = value;
      if (isOver(value, leaseCloseGraceSeconds)) {
        await this.send('close_lease', sdk.operator.closeLease({ lease, node, provider, rentRecipient, signer }));
        continue;
      }
      left += 1;
      if (value.status !== dvpn.POSITION_STATUS_OPEN) continue;
      await this.send('start_close_lease', sdk.operator.startCloseLease({ lease, provider, signer }));
    }
    return left > 0;
  }

  async #closeNodes(): Promise<void> {
    const { owner, sdk, signer } = this;
    for (const { address: node, value } of await sdk.read.nodes.find([filters.nodeOwnerFilter(owner)])) {
      const { nodeId, rentRecipient, status } = value;
      if (status === dvpn.LISTING_STATUS_LISTED)
        await this.send('delist_node', sdk.operator.delistNode({ node, signer }));
      const [nodeUnbonding] = await dvpn.findNodeUnbondingPda({ nodeId, owner }, AT);
      await this.send('close_node', sdk.operator.closeNode({ node, nodeUnbonding, owner, rentRecipient, signer }));
    }
  }

  async #closeProviders(): Promise<void> {
    const { owner, sdk, signer } = this;
    for (const { address: provider, value } of await sdk.read.providers.find([filters.providerOwnerFilter(owner)])) {
      for (const { address: plan, value: terms } of await sdk.read.plans.find([filters.planProviderFilter(provider)])) {
        if (terms.status === dvpn.LISTING_STATUS_LISTED) {
          await this.send('delist_plan', sdk.operator.delistPlan({ plan, provider, signer }));
        }
        const { rentRecipient } = terms;
        await this.send('close_plan', sdk.operator.closePlan({ plan, provider, rentRecipient, signer }));
      }
      if (value.status === dvpn.LISTING_STATUS_LISTED) {
        await this.send('delist_provider', sdk.operator.delistProvider({ provider, signer }));
      }
      if (value.openLeases > 0) continue;
      const { providerId, rentRecipient } = value;
      const [providerUnbonding] = await dvpn.findProviderUnbondingPda({ owner, providerId }, AT);
      const closing = { owner, provider, providerUnbonding, rentRecipient, signer };
      await this.send('close_provider', sdk.operator.closeProvider(closing));
    }
  }

  /** A free one stays: a provider gave it to this wallet, and it cannot get another by itself. */
  async #closeSubscriptions(): Promise<void> {
    const { owner, sdk, signer } = this;
    const found = await sdk.read.subscriptions.find([filters.subscriptionOwnerFilter(owner)]);
    for (const { address: subscription, value } of found.filter(({ value }) => value.price > 0n)) {
      const { rentRecipient } = value;
      await this.send(
        'close_subscription',
        sdk.user.closeSubscription({ evenIfRunning: true, rentRecipient, signer, subscription }),
      );
    }
  }

  async #withdrawBonds({ unbondingSeconds }: dvpn.Config): Promise<void> {
    const { owner, sdk, signer } = this;
    const isFree = ({ closedAt }: { readonly closedAt: bigint }): boolean =>
      nowSeconds() > closedAt + BigInt(unbondingSeconds);
    const ofNodes = await sdk.read.nodeUnbondings.find([filters.nodeUnbondingOwnerFilter(owner)]);
    for (const { address: nodeUnbonding, value } of ofNodes.filter(({ value }) => isFree(value))) {
      const { rentRecipient } = value;
      const withdraw = sdk.operator.withdrawNodeBond({ nodeUnbonding, owner, rentRecipient, signer });
      await this.send('withdraw_node_bond', withdraw);
    }
    const ofProviders = await sdk.read.providerUnbondings.find([filters.providerUnbondingOwnerFilter(owner)]);
    for (const { address: providerUnbonding, value } of ofProviders.filter(({ value }) => isFree(value))) {
      const { rentRecipient } = value;
      const withdraw = sdk.operator.withdrawProviderBond({ owner, providerUnbonding, rentRecipient, signer });
      await this.send('withdraw_provider_bond', withdraw);
    }
  }
}

/** A stream can be closed at once, a position with vouchers only after the wait. */
function isOver(
  { closeStartedAt, mode, status }: Pick<dvpn.Channel, 'closeStartedAt' | 'mode' | 'status'>,
  graceSeconds: number,
): boolean {
  if (mode === STREAM) return true;
  return status === dvpn.POSITION_STATUS_CLOSING && nowSeconds() > closeStartedAt + BigInt(graceSeconds);
}

/** The mode of a position that is paid by time. */
const STREAM = 1;
