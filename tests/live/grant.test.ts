// Devnet, with real transactions. It runs only when SENTINEL_LIVE_KEY names the key file of a test wallet.
import { setTimeout as wait } from 'node:timers/promises';

import { generateKeyPairSigner, type Address, type Instruction, type KeyPairSigner } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { grantGranterFilter } from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import {
  AccountNotFoundError,
  connect,
  defaultRpcConfig,
  newSentinel,
  Sender,
  streamEvents,
  UnsentError,
  type ConnectedRpcClient,
  type InFlight,
  type Receipt,
  type Sentinel,
  type SendOptions,
} from '../../src/index.js';
import { load } from '../../src/key/key.js';

const KEY_FILE = process.env['SENTINEL_LIVE_KEY'];
const PAUSE_MS = 7_000;
// eslint-disable-next-line sentinel/no-address -- the public devnet program that tests/fixtures/SOURCE.md names
const PROGRAM = 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address;

const TERMS = { allowance: 5n, expiresAt: 0n, permissions: dvpn.PERM_FUND_CHANNELS };

let client: ConnectedRpcClient;
let grantee: Address;
let owner: KeyPairSigner;
let sdk: Sentinel;
let sender: Sender;

/** One transaction at a time, with a pause after it. */
async function send(instruction: Instruction, options?: SendOptions): Promise<Receipt> {
  const receipt = await sender.send(owner, [instruction], options);
  process.stdout.write(`${options?.label ?? 'transaction'}: ${receipt.signature}\n`);
  await wait(PAUSE_MS);
  return receipt;
}

async function closeAll(): Promise<void> {
  const left = await sdk.read.grants.find([grantGranterFilter(owner.address)]);
  for (const { address, value } of left) {
    const close = await sdk.user.closeGrant({ grant: address, rentRecipient: value.rentRecipient, signer: owner });
    await send(close, { label: 'clean up' });
  }
}

const grantAddress = async (): Promise<Address> =>
  (await dvpn.findGrantPda({ grantee, granter: owner.address, target: grantee }, { programAddress: PROGRAM }))[0];

describe.skipIf(KEY_FILE === undefined)('T5/grant-life-cycle', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    owner = await load(KEY_FILE ?? '');
    grantee = (await generateKeyPairSigner()).address;
    client = connect(defaultRpcConfig('devnet'));
    const unknownMint = { mint: PROGRAM, name: 'devnet', programId: PROGRAM } as const;
    const { mint } = await newSentinel({ network: unknownMint, rpc: client.rpc }).read.config();
    const network = { ...unknownMint, mint };
    sdk = newSentinel({ network, rpc: client.rpc });
    sender = new Sender({ client, network, rpcSubscriptions: client.rpcSubscriptions });
    await closeAll();
  }, 120_000);

  afterAll(closeAll, 120_000);

  it('T5/dvpn/open_grant, T5/transaction/v1: opens with version 1, and the event comes over the websocket', async () => {
    const stop = new AbortController();
    const target = { parse: dvpn.parseDvpnEvent, programId: PROGRAM };
    const events = streamEvents(client.rpcSubscriptions, target, { signal: stop.signal });
    const heard = (async (): Promise<unknown> => {
      for await (const { signature, value } of events) {
        if (value.name === 'GrantOpened' && value.data.grantee === grantee) return { signature, value };
      }
      return undefined;
    })();
    await wait(2_000);

    const recorded: InFlight[] = [];
    const open = await sdk.user.openGrant({ ...TERMS, grantee, granter: owner, target: grantee });
    const receipt = await send(open, { beforeSend: (sent) => void recorded.push(sent), label: 'open' });
    setTimeout(() => {
      stop.abort();
    }, 10_000);

    expect(await heard).toMatchObject({ signature: receipt.signature });
    expect(recorded).toHaveLength(1);
    const { value } = await sdk.read.grants.fetch(await grantAddress(), { minContextSlot: receipt.slot });
    expect(value).toMatchObject({ ...TERMS, grantee, granter: owner.address, rentRecipient: owner.address });
    const [sent] = recorded;
    expect(sent && (await sender.settle(sent))).toMatchObject({ state: 'landed' });
  });

  it('refuses the second one before it is sent', async () => {
    const open = await sdk.user.openGrant({ ...TERMS, grantee, granter: owner, target: grantee });
    await expect(sender.send(owner, [open])).rejects.toThrow(UnsentError);
  });

  it('T5/dvpn/update_grant, T5/transaction/v0: changes it with version 0', async () => {
    const change = { ...TERMS, allowance: 6n, grant: await grantAddress(), signer: owner };
    const receipt = await send(await sdk.user.updateGrant(change), { label: 'update', version: 0 });
    const grant = await sdk.read.grants.fetch(await grantAddress(), { minContextSlot: receipt.slot });
    expect(grant.value.allowance).toBe(6n);
  });

  it('T5/dvpn/close_grant: closes it and gets the rent back', async () => {
    const close = { grant: await grantAddress(), rentRecipient: owner.address, signer: owner };
    const { slot } = await send(await sdk.user.closeGrant(close), { label: 'close' });
    await expect(sdk.read.grants.fetch(await grantAddress(), { minContextSlot: slot })).rejects.toThrow(
      AccountNotFoundError,
    );
  });
});
