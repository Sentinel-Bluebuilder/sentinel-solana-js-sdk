// Pays with a wallet of the browser, such as an extension. It finds the wallets by the Wallet Standard, which needs no
// package, and makes a signer of one that `Sender` and the vouchers take.
//
// The wallet only signs. It never sends, although many can: a payment has to be on record before it leaves, and nobody
// can write down a signature that comes back after the send. See browser-journal.ts for the record.
import {
  address,
  assertIsTransactionWithinSizeLimit,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  getTransactionEncoder,
  getTransactionLifetimeConstraintFromCompiledTransactionMessage,
} from '@solana/kit';
import type { MessagePartialSigner, SignatureBytes, TransactionModifyingSigner } from '@solana/kit';

/** An account that the user shows to this page. */
export interface WalletAccount {
  readonly address: string;
  readonly chains: readonly string[];
}

/** The parts of a wallet that are used here. Each feature is there only if the wallet has it. */
export interface BrowserWallet {
  readonly features: {
    readonly 'solana:signMessage'?: {
      signMessage(
        ...inputs: readonly { readonly account: WalletAccount; readonly message: Uint8Array }[]
      ): Promise<readonly { readonly signature: Uint8Array; readonly signedMessage: Uint8Array }[]>;
    };
    readonly 'solana:signTransaction'?: {
      signTransaction(
        ...inputs: readonly {
          readonly account: WalletAccount;
          readonly chain: string;
          readonly transaction: Uint8Array;
        }[]
      ): Promise<readonly { readonly signedTransaction: Uint8Array }[]>;
      readonly supportedTransactionVersions: readonly ('legacy' | number)[];
    };
    readonly 'standard:connect'?: { connect(): Promise<{ readonly accounts: readonly WalletAccount[] }> };
  };
  readonly name: string;
}

/** What `connect` gives. */
export interface ConnectedWallet {
  /** For the payments, and for a voucher when the user is to approve each one. */
  readonly signer: MessagePartialSigner & TransactionModifyingSigner;
  /** Give it to every send: `sender.send(signer, instructions, { version })`. Not every wallet knows version 1 yet. */
  readonly version: 0 | 1;
}

interface Registry {
  register(...wallets: readonly BrowserWallet[]): () => void;
}

/** The wallet cannot do what a payment needs, or it gave back something else than it was asked for. */
export class WalletError extends Error {
  override readonly name = 'WalletError';
}

/** Calls `found` for each wallet, also for one that comes later. Ends when the signal says so. */
export function findWallets(found: (wallet: BrowserWallet) => void, signal: AbortSignal): void {
  const registry: Registry = {
    register: (...wallets) => {
      if (!signal.aborted) wallets.forEach(found);
      return () => undefined;
    },
  };
  // Whoever is there first waits for the other: the page asks, and a wallet that comes later says so itself.
  const answer = (event: Event): void => {
    (event as CustomEvent<(registry: Registry) => void>).detail(registry);
  };
  addEventListener('wallet-standard:register-wallet', answer, { signal });
  dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: registry }));
}

/** Asks the user for an account. Call it from a click, or the browser may hold back the window of the wallet. */
export async function connect(wallet: BrowserWallet, network: 'devnet' | 'mainnet'): Promise<ConnectedWallet> {
  const chain = `solana:${network}`;
  const { 'solana:signTransaction': transactions, 'standard:connect': connecting } = wallet.features;
  const versions = transactions?.supportedTransactionVersions ?? [];
  const version = versions.includes(1) ? 1 : 0;
  if (transactions === undefined || connecting === undefined || !versions.includes(version)) {
    throw new WalletError(`${wallet.name} cannot sign a transaction of version 0 or 1 for a page`);
  }

  const { accounts } = await connecting.connect();
  const account = accounts.find(({ chains }) => chains.includes(chain));
  if (account === undefined) throw new WalletError(`${wallet.name} shows no account on ${chain}`);
  const owner = address(account.address);

  const signer: ConnectedWallet['signer'] = {
    address: owner,

    // A wallet may change the transaction, for example its blockhash or its fee. `Sender` reads the bytes again.
    async modifyAndSignTransactions(given) {
      const inputs = given.map((transaction) => ({
        account,
        chain,
        transaction: new Uint8Array(getTransactionEncoder().encode(transaction)),
      }));
      const outputs = await transactions.signTransaction(...inputs);
      if (outputs.length !== inputs.length) throw new WalletError(`${wallet.name} did not sign every transaction`);
      return Promise.all(
        outputs.map(async ({ signedTransaction }) => {
          const signed = getTransactionDecoder().decode(signedTransaction);
          assertIsTransactionWithinSizeLimit(signed);
          const message = getCompiledTransactionMessageDecoder().decode(signed.messageBytes);
          const lifetimeConstraint = await getTransactionLifetimeConstraintFromCompiledTransactionMessage(message);
          return { ...signed, lifetimeConstraint };
        }),
      );
    },

    async signMessages(messages) {
      const feature = wallet.features['solana:signMessage'];
      if (feature === undefined) throw new WalletError(`${wallet.name} cannot sign a message`);
      const outputs = await feature.signMessage(...messages.map(({ content }) => ({ account, message: content })));
      return messages.map(({ content }, i) => {
        const output = outputs[i];
        // A signature over other bytes would be refused by the node, long after the user has approved it.
        if (output === undefined || !isEqual(output.signedMessage, content)) {
          throw new WalletError(`${wallet.name} signed another message`);
        }
        return { [owner]: output.signature as SignatureBytes };
      });
    },
  };
  return { signer, version };
}

function isEqual(one: Uint8Array, other: Uint8Array): boolean {
  return one.length === other.length && one.every((byte, i) => byte === other[i]);
}
