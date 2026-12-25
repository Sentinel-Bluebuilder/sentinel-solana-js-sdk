// H1: the page on which a person tries the SDK with a real wallet on devnet. Start it with `node tests/live/wallet/start.mjs`.
// It opens a grant, which costs only SOL that comes back when it is closed, so the wallet needs no tokens.
import { address } from '@solana/kit';
import type { Address, Instruction } from '@solana/kit';
import { defaultRpcConfig, newClient, newSentinel, voucher } from 'sentinel-solana-js-sdk';
import { findGrantPda, PERM_OPEN_CHANNEL } from 'sentinel-solana-js-sdk/dvpn';

import { BrowserJournal } from '../../../examples/browser-journal.js';
import { connect, findWallets } from '../../../examples/browser-wallet.js';
import type { BrowserWallet, ConnectedWallet } from '../../../examples/browser-wallet.js';

/* eslint-disable sentinel/no-address -- names the program of devnet and its token; the page has no other network */
const network = {
  mint: address('Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa'),
  name: 'devnet',
  programId: address('J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs'),
} as const;
const NOTHING = address('11111111111111111111111111111111');
/* eslint-enable sentinel/no-address */
/** Somebody who gets a permission that is worth nothing: nobody has a key for the address of a program. */
const GRANTEE = network.programId;

const client = newClient(defaultRpcConfig('devnet'));
const { read, user: calls } = newSentinel({ network, rpc: client.rpc });
const journal = new BrowserJournal({ client, network });

const list = part('wallets');
const steps = part('steps');
const log = part('log');

function show(text: string): void {
  const line = document.createElement('li');
  line.textContent = text;
  log.append(line);
}

function part(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the page has no ${id}`);
  return found;
}

/** Writes a line on the page and into the result file of start.mjs. */
function say(step: string, text: string): void {
  show(`${step}: ${text}`);
  const body = JSON.stringify({ step, text, time: new Date().toISOString() });
  fetch('/result', { body, method: 'POST' }).catch((error: unknown) => {
    show(`the result was not written: ${String(error)}`);
  });
}

function button(place: HTMLElement, text: string, act: () => Promise<string>): void {
  const made = document.createElement('button');
  made.textContent = text;
  made.onclick = () => {
    made.disabled = true;
    const done = (said: string): void => {
      say(text, said);
      made.disabled = false;
    };
    act().then(done, (error: unknown) => {
      done(`ERROR ${String(error)}`);
    });
  };
  place.append(made);
}

async function grantOf(granter: Address): Promise<Address> {
  const [grant] = await findGrantPda(
    { grantee: GRANTEE, granter, target: NOTHING },
    { programAddress: network.programId },
  );
  return grant;
}

async function isThere(account: Address, minContextSlot: bigint): Promise<boolean> {
  const { value } = await client.rpc
    .getAccountInfo(account, { commitment: 'confirmed', encoding: 'base64', minContextSlot })
    .send();
  return value !== null;
}

/** The number of the round is in the address of the page, so that a reload goes on with the same bills. */
function round(): number {
  return Number(location.hash.slice(1) || '1');
}

function showSteps(name: string, { signer, version }: ConnectedWallet): void {
  const pay = async (kind: string, instruction: Promise<Instruction>, wanted: boolean): Promise<string> => {
    const grant = await grantOf(signer.address);
    const paid = await journal.pay({
      bill: `${signer.address} ${kind} ${round().toString()}`,
      instructions: [await instruction],
      isPaid: async (slot) => (await isThere(grant, slot)) === wanted,
      signer,
      version,
    });
    return `${paid}, version ${version.toString()}, grant ${grant}`;
  };

  steps.replaceChildren();
  button(steps, '1. Open a grant', () => {
    const permissions = PERM_OPEN_CHANNEL;
    const input = { allowance: 1n, expiresAt: 0n, grantee: GRANTEE, permissions, target: NOTHING };
    return pay('open', calls.openGrant({ ...input, granter: signer }), true);
  });
  button(steps, '2. Sign a voucher', async () => {
    const message = voucher.channelMessage(NOTHING, 1n, 1n);
    const { signature } = await voucher.sign(signer, message);
    await voucher.verify(signer.address, message, signature);
    return 'good';
  });
  button(steps, '3. Close the grant', async () => {
    const grant = await grantOf(signer.address);
    const said = await pay('close', calls.closeGrant({ grant, rentRecipient: signer.address, signer }), false);
    // The next round has bills of its own.
    location.hash = (round() + 1).toString();
    return said;
  });
  say('connected', `${name}, ${signer.address}, version ${version.toString()}, round ${round().toString()}`);
}

function showWallet(wallet: BrowserWallet): void {
  button(list, `Use ${wallet.name}`, async () => {
    const connected = await connect(wallet, 'devnet');
    showSteps(wallet.name, connected);
    const [account] = await read.accountInfos([connected.signer.address]);
    return account?.data === undefined ? 'this account has no SOL on devnet' : 'the account has SOL';
  });
}

findWallets(showWallet, new AbortController().signal);
