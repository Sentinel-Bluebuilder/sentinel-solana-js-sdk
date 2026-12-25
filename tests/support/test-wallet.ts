// A wallet as a browser extension brings it, by the Wallet Standard. Its key is worth nothing: it follows from a number.
import {
  createKeyPairSignerFromPrivateKeyBytes,
  getCompiledTransactionMessageDecoder,
  getCompiledTransactionMessageEncoder,
  getTransactionDecoder,
  getTransactionEncoder,
  signBytes,
} from '@solana/kit';
import type { Blockhash, Transaction } from '@solana/kit';

import type { BrowserWallet, WalletAccount } from '../../examples/browser-wallet.js';

const SEED_BYTES = 32;

/** What this wallet does in another way than an honest one that knows everything. */
export interface WalletHabits {
  /** Changes the last byte of a message before it signs. */
  readonly alters?: boolean;
  /** Signs with this blockhash in place of the one of the page, as some do after a long wait for the user. */
  readonly blockhash?: Blockhash;
  readonly chains?: readonly string[];
  /** Puts something in front of a message before it signs. */
  readonly prefix?: string;
  /** The user says no to every signature. */
  readonly refuses?: boolean;
  /** Gives back fewer answers than it was asked for. */
  readonly silent?: boolean;
  readonly versions?: readonly ('legacy' | number)[];
}

/** What the wallet was asked to sign: the first byte of each message tells its version. */
export interface TestWallet {
  readonly address: string;
  readonly asked: { readonly chain: string; readonly version: 'legacy' | number }[];
  readonly wallet: BrowserWallet;
}

export async function newTestWallet(seed: number, habits: WalletHabits = {}): Promise<TestWallet> {
  const { address, keyPair } = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(SEED_BYTES).fill(seed));
  const { chains = ['solana:devnet'], prefix = '', versions = ['legacy', 0, 1] } = habits;
  const account: WalletAccount = { address, chains };
  const asked: TestWallet['asked'] = [];
  const approve = (): void => {
    if (habits.refuses === true) throw new Error('User rejected the request.');
  };

  const signOne = async (bytes: Uint8Array, chain: string): Promise<{ signedTransaction: Uint8Array }> => {
    const transaction = getTransactionDecoder().decode(bytes);
    const message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
    asked.push({ chain, version: message.version });
    if (!versions.includes(message.version)) throw new Error(`version ${String(message.version)} is not known`);
    const { blockhash: lifetimeToken = message.lifetimeToken } = habits;
    const messageBytes = getCompiledTransactionMessageEncoder().encode({
      ...message,
      lifetimeToken,
    }) as Transaction['messageBytes'];
    const signatures = { ...transaction.signatures, [address]: await signBytes(keyPair.privateKey, messageBytes) };
    return { signedTransaction: new Uint8Array(getTransactionEncoder().encode({ messageBytes, signatures })) };
  };

  const wallet: BrowserWallet = {
    features: {
      'solana:signMessage': {
        signMessage: async (...inputs) => {
          approve();
          return Promise.all(
            inputs.map(async ({ message }) => {
              const signedMessage = new Uint8Array([...new TextEncoder().encode(prefix), ...message]);
              if (habits.alters === true)
                signedMessage.set([(signedMessage.at(-1) ?? 0) ^ 1], signedMessage.length - 1);
              return { signature: await signBytes(keyPair.privateKey, signedMessage), signedMessage };
            }),
          );
        },
      },
      'solana:signTransaction': {
        signTransaction: async (...inputs) => {
          approve();
          if (habits.silent === true) return [];
          return Promise.all(inputs.map(({ chain, transaction }) => signOne(transaction, chain)));
        },
        supportedTransactionVersions: versions,
      },
      'standard:connect': { connect: () => Promise.resolve({ accounts: [account] }) },
    },
    name: 'Test wallet',
  };
  return { address, asked, wallet };
}

/** Makes the wallet known to pages, whichever of the two comes first. */
export function announce(wallet: BrowserWallet): void {
  interface Registry {
    register(wallet: BrowserWallet): unknown;
  }
  const register = (registry: Registry): void => {
    registry.register(wallet);
  };
  addEventListener('wallet-standard:app-ready', (event) => {
    register((event as CustomEvent<Registry>).detail);
  });
  dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
}
