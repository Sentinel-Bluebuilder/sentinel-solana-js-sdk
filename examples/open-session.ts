// Finds a node on devnet, pays into a channel, opens a session, and closes both again. No tunnel is opened.
// Run it with Node 22.12 or later, after `npm run build`:
//   node --experimental-strip-types examples/open-session.ts <key file> <WireGuard public key>
// The key file is one of `solana-keygen`, with SOL and tokens of devnet. `wg genkey | wg pubkey` makes a WireGuard key.
// Make a new WireGuard key for each session: a node refuses one that it still holds for another session, as `conflict`.
import type { Address } from '@solana/kit';
import { connect, defaultRpcConfig, live, newSentinel, Sender, session, voucher } from 'sentinel-solana-js-sdk';
import { findChannelPda, LISTING_STATUS_LISTED } from 'sentinel-solana-js-sdk/dvpn';
import { load } from 'sentinel-solana-js-sdk/keys';
import { newNodeTransport } from 'sentinel-solana-js-sdk/node-transport';
import { discover, newPinnedClient } from 'sentinel-solana-js-sdk/nodeapi';

const [keyFile, wireGuardKey] = process.argv.slice(2);
if (keyFile === undefined || wireGuardKey === undefined) throw new Error('give a key file and a WireGuard public key');

// The network says which program and which token are meant. There is no default.
const network = {
  mint: 'Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa' as Address,
  name: 'devnet',
  programId: 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address,
} as const;
const { programId } = network;

const me = await load(keyFile);
const client = connect(defaultRpcConfig('devnet'));
const { read, user } = newSentinel({ network, rpc: client.rpc });
const sender = new Sender({ client, network, rpcSubscriptions: client.rpcSubscriptions });
const transport = newNodeTransport();

// 1. Find a node that is listed, answers, and speaks WireGuard.
async function findNode() {
  const config = await read.config();
  const now = BigInt(Math.floor(Date.now() / 1000));
  for (const { address, value } of await read.nodes.find()) {
    if (value.status !== LISTING_STATUS_LISTED || !live(value, config, now)) continue;
    try {
      const options = { grants: read, node: value, nodeAddress: address, programId, transport };
      const { metadata } = await discover({ ...options, timeoutMs: 5_000 });
      if (metadata.service.type === 'wireguard') return { address, metadata };
    } catch (error) {
      console.log(`${address}: ${String(error)}`);
    }
  }
  throw new Error('no node answers');
}
const node = await findNode();
const { settlement } = node.metadata;

// 2. The node wants one block of traffic paid ahead. Put two into the channel. `configured` is the block that
// we want ourselves: 0 for none.
const terms = session.termsOf('per_gb', settlement.prices);
const limits = { configured: 0n, maximum: session.BYTES_PER_GB, minimum: settlement.minChannelPrepayBytes };
const block = session.owed(terms.basis, terms.price, session.prepayBlock(terms, limits));
// An app asks its user here. The amounts are in the smallest unit: 1,000,000 are one token.
console.log(`price of 1 GB: ${String(terms.price)}; into the channel: ${String(block * 2n)}`);

// 3. Every free check comes first; only what it gives can be paid.
const checked = await user.checkChannel({
  escrow: block * 2n,
  node: node.address,
  signer: me,
  terms: { kind: 'voucher', voucherSigner: me.address },
});
const paid = await sender.send(me, [await user.openChannel(checked)], {
  // An app writes the whole record to disk, or it cannot settle after a crash: see examples/pay-once.ts.
  beforeSend: ({ signature }) => {
    console.log(`keep this until the outcome is known: ${signature}`);
  },
});
const [address] = await findChannelPda(
  { channelId: checked.plan.channelId, owner: me.address },
  { programAddress: programId },
);
const channel = await read.channels.fetch(address, { minContextSlot: paid.slot });
console.log(`channel ${address}`);

try {
  // 4. Open the session. The certificate of the node is known from its signed metadata.
  const { tlsSha256, urls } = node.metadata.api;
  const [url] = urls;
  if (url === undefined) throw new Error('the node gives no address');
  const api = newPinnedClient(url, { fingerprint: tlsSha256, signer: me, transport });
  const message = voucher.channelMessage(address, channel.value.openedAt, block);
  const { signature } = await voucher.sign(me, message);
  const opened = await api.openSession({
    credential: { channel: address, type: 'channel' },
    peer: { payload: { public_key: wireGuardKey }, type: 'wireguard' },
    terms,
    voucher: { cumulative: block, signature },
  });
  console.log(`session ${opened.sessionId}`, opened.peer.payload);

  // 5. Here an app would set up its tunnel with the answer.
  await api.closeSession(opened.sessionId);
} finally {
  // 6. The rest comes back later: after `channelCloseGraceSeconds` of `read.config()`, `user.closeChannel` puts it into
  // the balance of the owner, and `user.withdrawBalance` into the wallet.
  await sender.send(me, [await user.startCloseChannel({ channel: address, signer: me })]);
  console.log('the channel is closing');
}
