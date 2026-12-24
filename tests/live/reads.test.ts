// Devnet, reads only: it needs no wallet and pays nothing. It runs only when SENTINEL_LIVE_READS is set.
import { generateKeyPairSigner, getBase16Decoder, type TransactionPartialSigner } from '@solana/kit';
import { beforeAll, describe, expect, it } from 'vitest';

import { channelEscrowFilter, channelNodeFilter, channelOwnerFilter } from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import type { CallCount } from '../../src/door/door.js';
import { findCause } from '../../src/core/wrap-error.js';
import { UnsentError } from '../../src/tx/errors.js';
import { WrongNetworkError } from '../../src/tx/network.js';
import {
  Client,
  defaultRpcConfig,
  MintMismatchError,
  newClient,
  nodeUri,
  parseCountry,
  parseId,
  Sender,
  withLane,
  type RpcClient,
} from '../../src/index.js';
import { PROGRAM } from '../support/live.js';
import { transfer } from '../support/sender.js';

const MOST_IN_A_BATCH = 5;
const ACCOUNT_BYTES = 165n;

let client: Client;
let rpcClient: RpcClient;

const countOf = (calls: readonly CallCount[], method: string): number =>
  calls.filter((call) => call.method === method && call.result === 'ok').reduce((sum, { count }) => sum + count, 0);

describe.skipIf(process.env['SENTINEL_LIVE_READS'] === undefined)('T5/live-reads', { timeout: 120_000 }, () => {
  beforeAll(async () => {
    rpcClient = newClient(defaultRpcConfig('devnet'));
    const unknownMint = { mint: PROGRAM, name: 'devnet', programId: PROGRAM } as const;
    const { mint } = await new Client({ network: unknownMint, rpc: rpcClient.rpc }).config();
    client = new Client({ network: { ...unknownMint, mint }, rpc: rpcClient.rpc });
  });

  it('knows the token of the program from another one', async () => {
    await expect(client.checkMint()).resolves.toBeUndefined();
    const other = new Client({ network: { ...client.network, mint: PROGRAM }, rpc: rpcClient.rpc });
    await expect(other.checkMint()).rejects.toBeInstanceOf(MintMismatchError);
  });

  it('names the account that holds the tokens', async () => {
    const [vault] = await client.accountInfos([await client.vaultAddress()]);
    // A token account names its token first, and then its owner.
    const { mint } = await client.config();
    const [config] = await dvpn.findConfigPda({ programAddress: PROGRAM });
    const [ata] = await client.accountInfos([await client.associatedTokenAddress(config)]);
    expect(vault?.data?.length).toBeGreaterThanOrEqual(Number(ACCOUNT_BYTES));
    expect(vault?.address).toBe(ata?.address);
    expect(mint).toBe(client.network.mint);
  });

  it('knows the rent: so much for each byte', async () => {
    const [none, one, account] = [await client.rentOf(0n), await client.rentOf(1n), await client.rentOf(ACCOUNT_BYTES)];
    expect(none).toBeGreaterThan(0n);
    expect(account - none).toBe((one - none) * ACCOUNT_BYTES);
  });

  it('reads many nodes at once, each as the search found it', async () => {
    const found = (await client.nodes.find()).slice(0, MOST_IN_A_BATCH);
    expect(found.length).toBeGreaterThan(0);
    const read = await client.nodes.fetchBatch(found.map(({ address }) => address));
    expect(read.map(({ address }) => address)).toEqual(found.map(({ address }) => address));

    for (const { value } of read) {
      expect(URL.canParse(nodeUri(value))).toBe(true);
      expect(parseId(getBase16Decoder().decode(value.nodeId))).toEqual(Uint8Array.from(value.nodeId));
      expect(parseCountry(new TextDecoder().decode(Uint8Array.from(value.country)))).toEqual(
        Uint8Array.from(value.country),
      );
    }
  });

  it('finds a channel by its owner, its node and exactly its escrow', async ({ skip }) => {
    const all = await client.channels.find();
    const [wanted] = all;
    if (wanted === undefined) return skip('there is no channel on devnet now');
    const { escrow, node, owner } = wanted.value;
    const filters = [channelOwnerFilter(owner), channelNodeFilter(node)];
    const found = await client.channels.find([...filters, channelEscrowFilter(escrow)]);
    expect(found.map(({ address }) => address)).toContain(wanted.address);
    for (const { value } of found) expect(value).toMatchObject({ escrow, node, owner });
    const other = await client.channels.find([...filters, channelEscrowFilter(2n ** 64n - 1n)]);
    expect(other).toEqual([]);
  });
  it('finds no grant for a key that nobody knows', async () => {
    const [owner, signer] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()]);
    const query = { owner: owner.address, permission: dvpn.PERM_FUND_CHANNELS, signer: signer.address };
    expect(await client.findGrant(query)).toBeUndefined();
    expect(await client.hasGrant(query)).toBe(false);
    expect(await client.grantAddress(query)).toBeUndefined();
  });

  it('signs nothing for a server of another network, and findCause says why', async () => {
    const { address } = await generateKeyPairSigner();
    let signatures = 0;
    const signer: TransactionPartialSigner = {
      address,
      signTransactions: () => {
        signatures += 1;
        return Promise.reject(new Error('nothing may be signed here'));
      },
    };
    const sender = new Sender({ client: rpcClient, network: { ...client.network, name: 'mainnet' } });
    const error = await sender.send(signer, [transfer(address, address)]).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(UnsentError);
    expect(findCause(error, WrongNetworkError)?.message).toContain('expected mainnet');
    expect(signatures).toBe(0);
    expect(rpcClient.door.calls().map(({ method }) => method)).not.toContain('sendTransaction');
  });

  it('counts what reached the server, also from another lane', async () => {
    const before = countOf(rpcClient.door.calls(), 'getSlot');
    const request = { payload: { id: 1, jsonrpc: '2.0', method: 'getSlot', params: [] } };
    const answer = await withLane(rpcClient.transport, 'background')(request);
    expect(Number((answer as { result: bigint | number }).result)).toBeGreaterThan(0);
    expect(countOf(rpcClient.door.calls(), 'getSlot')).toBe(before + 1);
  });
});
