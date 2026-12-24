// The page of T8/two-tabs. two-tabs.mjs calls `pay` in each tab.
import { AccountRole, createKeyPairSignerFromPrivateKeyBytes, getAddressDecoder } from '@solana/kit';
import type { Instruction } from '@solana/kit';
import { defaultRpcConfig, newClient, Sender, voucher } from 'sentinel-solana-js-sdk';
import { DVPN_PROGRAM_ADDRESS } from 'sentinel-solana-js-sdk/dvpn';

import { BrowserJournal } from '../../examples/browser-journal.js';

const SEED_BYTES = 32;
const SYSTEM = getAddressDecoder().decode(new Uint8Array(SEED_BYTES));

const journal = new BrowserJournal();
// The wallet of both tabs is the same one. It is worth nothing: the chain is a fake one.
const signer = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(SEED_BYTES).fill(1));
const sender = new Sender({
  client: newClient(defaultRpcConfig('localnet', { url: `${location.origin}/rpc`, wsUrl: 'ws://127.0.0.1:1' })),
  config: { retryDelayMs: 0 },
  network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS },
});

/** A few lamports from the wallet to itself. Another bill is another amount: equal payments would be one transaction. */
const transfer = (bill: string): Instruction => ({
  accounts: [
    { address: signer.address, role: AccountRole.WRITABLE_SIGNER },
    { address: signer.address, role: AccountRole.WRITABLE },
  ],
  data: new Uint8Array([2, 0, 0, 0, bill.charCodeAt(0), 0, 0, 0, 0, 0, 0, 0]),
  programAddress: SYSTEM,
});

/** Pays the bill and says what came of it, an error by its name. */
async function pay(bill: string): Promise<string> {
  try {
    return await journal.pay({
      bill,
      instructions: [transfer(bill)],
      isPaid: () => Promise.resolve(false),
      sender,
      signer,
    });
  } catch (error) {
    return error instanceof Error && error.name === 'PaymentPendingError' ? error.name : String(error);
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

Object.assign(globalThis, { pay, signVoucher });
