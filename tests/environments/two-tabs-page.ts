// The page of T8/two-tabs. two-tabs.mjs calls `pay` in each tab.
import {
  AccountRole,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpcFromTransport,
  getAddressDecoder,
} from '@solana/kit';
import type { Instruction } from '@solana/kit';
import { defaultRpcConfig, newClient, voucher } from 'sentinel-solana-js-sdk';
import { DVPN_PROGRAM_ADDRESS } from 'sentinel-solana-js-sdk/dvpn';

import { BrowserJournal } from '../../examples/browser-journal.js';
import { connect, findWallets } from '../../examples/browser-wallet.js';
import type { BrowserWallet } from '../../examples/browser-wallet.js';
import { announce, newTestWallet } from '../support/test-wallet.js';
import type { WalletHabits } from '../support/test-wallet.js';

const SEED_BYTES = 32;
const SYSTEM = getAddressDecoder().decode(new Uint8Array(SEED_BYTES));

// The wallet of both tabs is the same one. It is worth nothing: the chain is a fake one.
const signer = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(SEED_BYTES).fill(1));
const client = newClient(defaultRpcConfig('localnet', { url: `${location.origin}/rpc`, wsUrl: 'ws://127.0.0.1:1' }));
const journal = new BrowserJournal({
  client,
  config: { retryDelayMs: 0 },
  network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS },
});

/** A few lamports from the wallet to itself. Another bill is another amount: equal payments would be one transaction. */
const transfer = (bill: string, from = signer.address): Instruction => ({
  accounts: [
    { address: from, role: AccountRole.WRITABLE_SIGNER },
    { address: from, role: AccountRole.WRITABLE },
  ],
  data: new Uint8Array([2, 0, 0, 0, bill.charCodeAt(0), 0, 0, 0, 0, 0, 0, 0]),
  programAddress: SYSTEM,
});

/** The fake chain knows no programs, so the run itself puts an account here when the bill counts as paid. */
async function isPaid(bill: string, minContextSlot: bigint): Promise<boolean> {
  const paid = getAddressDecoder().decode(new Uint8Array(SEED_BYTES).fill(bill.charCodeAt(0)));
  const { value } = await createSolanaRpcFromTransport(client.transport)
    .getAccountInfo(paid, { encoding: 'base64', minContextSlot })
    .send();
  return value !== null;
}

/** Pays the bill and says what came of it, an error by its name. */
async function pay(bill: string): Promise<string> {
  try {
    return await journal.pay({
      bill,
      instructions: [transfer(bill)],
      isPaid: (slot) => isPaid(bill, slot),
      signer,
    });
  } catch (error) {
    return error instanceof Error && error.name === 'PaymentPendingError' ? error.name : String(error);
  }
}

/** The same with a wallet that comes into the page by itself, as an extension does. */
async function payByWallet(bill: string, habits: WalletHabits = {}): Promise<string> {
  const { address, asked, wallet } = await newTestWallet(bill.charCodeAt(0), habits);
  const stop = new AbortController();
  // The wallets of the bills before are still in the page, so choose, as a user does.
  const chosen = new Promise<BrowserWallet>((resolve) => {
    findWallets((found) => {
      if (found === wallet) resolve(found);
    }, stop.signal);
  });
  announce(wallet);
  try {
    const { signer: user, version } = await connect(await chosen, 'devnet');
    const message = voucher.channelMessage(SYSTEM, 5n, 2n ** 63n);
    await voucher.verify(user.address, message, (await voucher.sign(user, message)).signature);
    const said = await journal.pay({
      bill,
      instructions: [transfer(bill, user.address)],
      isPaid: (slot) => isPaid(bill, slot),
      signer: user,
      version,
    });
    const versions = asked.map((one) => one.version).join();
    return `${said}, version ${versions}, by ${user.address === address ? 'the wallet' : 'another key'}`;
  } catch (error) {
    return String(error);
  } finally {
    stop.abort();
  }
}

async function signVoucher(): Promise<string> {
  const { signature } = await voucher.sign(signer, voucher.channelMessage(SYSTEM, 5n, 2n ** 63n));
  await voucher.verify(signer.address, voucher.channelMessage(SYSTEM, 5n, 2n ** 63n), signature);
  return voucher.verify(signer.address, voucher.channelMessage(SYSTEM, 5n, 1n), signature).then(
    () => 'another amount passes',
    () => 'good, and another amount is refused',
  );
}

Object.assign(globalThis, { pay, payByWallet, signVoucher });
