// Pays bill after bill into one channel, for bad-network.test.ts, which kills it again and again and starts it anew. What it
// knows from before is only its journal. It ends with 0 when all bills are paid.
//
//   node bad-network-app.cjs <journal> <host of the chain> <key file> <mint> <channel> <number of bills>
import process from 'node:process';
import { inspect } from 'node:util';

import { address } from '@solana/kit';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { connect, defaultRpcConfig, Sender } from '../../src/index.js';
import { load } from '../../src/key/key.js';
import { newSentinel } from '../../src/sdk/sdk.js';
import { amountOf, Soak, SoakJournal } from '../support/soak.js';

const [path = '', host = '', keyFile = '', mint = '', to = '', count = ''] = process.argv.slice(2);
const WAIT_MS = 1_000;

async function main(): Promise<void> {
  const [channel, signer] = [address(to), await load(keyFile)];
  const network = { mint: address(mint), name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } as const;
  const client = connect(defaultRpcConfig('localnet', { url: `http://${host}:8899`, wsUrl: `ws://${host}:8900` }));
  const sdk = newSentinel({ network, rpc: client.rpc });
  const journal = new SoakJournal(path);
  const before = BigInt(journal.start?.escrow ?? 0);
  const soak = new Soak({
    client,
    isPaid: async (bill, minContextSlot) => {
      const { value } = await sdk.read.channels.fetch(channel, { minContextSlot });
      return value.escrow >= before + journal.paid() + amountOf(bill);
    },
    journal,
    log: (message) => process.stdout.write(`${message}\n`),
    newSender: (through) => new Sender({ client: { ...client, ...through }, network }),
    payment: async (amount) => [
      await sdk.user.fundChannels({ amounts: [amount], owner: signer.address, signer, subjects: [channel] }),
    ],
    signer,
    waitMs: WAIT_MS,
  });
  for (let bill = journal.nextBill(); bill <= Number(count); bill = journal.nextBill()) await soak.pay(bill);
}

main().then(
  () => process.exit(0), // the subscription would keep it alive
  (error: unknown) => {
    process.stderr.write(`${inspect(error)}\n`);
    process.exit(1);
  },
);
