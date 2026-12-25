// Sells a plan on devnet: opens a provider and a plan, changes the price, shows the buyers, and takes the revenue.
// Run it with Node 22.12 or later, after `npm run build`:
//   node --experimental-strip-types examples/sell-a-plan.ts <key file> <https address>
import type { Address, Instruction } from '@solana/kit';
import { connect, defaultRpcConfig, newSentinel, providerUri, Sender } from 'sentinel-solana-js-sdk';
import { findPlanPda, findProviderPda, LISTING_STATUS_LISTED } from 'sentinel-solana-js-sdk/dvpn';
import {
  planProviderFilter,
  providerOwnerFilter,
  subscriptionProviderFilter,
} from 'sentinel-solana-js-sdk/dvpn/filters';
import { load } from 'sentinel-solana-js-sdk/keys';

const [keyFile, uri] = process.argv.slice(2);
if (keyFile === undefined || uri === undefined)
  throw new Error('give a key file and the https address of the provider');

// The network says which program and which token are meant. There is no default.
const network = {
  mint: 'Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa' as Address,
  name: 'devnet',
  programId: 'J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs' as Address,
} as const;
const at = { programAddress: network.programId };
const TOKEN = 1_000_000n;

const me = await load(keyFile);
const client = connect(defaultRpcConfig('devnet'));
const { operator, read } = newSentinel({ network, rpc: client.rpc });
const sender = new Sender({ client, network, rpcSubscriptions: client.rpcSubscriptions });

const newId = (): Uint8Array => crypto.getRandomValues(new Uint8Array(32));

// Everything in one call lands together or not at all.
async function send(label: string, ...instructions: Promise<Instruction>[]): Promise<bigint> {
  const { signature, slot } = await sender.send(me, await Promise.all(instructions), { label });
  console.log(`${label}: ${signature}`);
  return slot;
}

// 1. The provider: the one that this wallet has already, or a new one with a bond.
async function myProvider(): Promise<Address> {
  const [found] = await read.providers.find([providerOwnerFilter(me.address)]);
  if (found) return found.address;

  const providerId = newId();
  const [provider] = await findProviderPda({ owner: me.address, providerId }, at);
  const { minProviderBond: bond } = await read.config();
  console.log(`a new provider locks a bond of ${String(bond)}, in the smallest unit of the token`);
  await send(
    'open provider',
    operator.openProvider({ bond, owner: me.address, providerId, signer: me, uri: new TextEncoder().encode(uri) }),
    operator.listProvider({ provider, signer: me }),
  );
  return provider;
}
const provider = await myProvider();

// 2. A plan: 30 days, 100 GB, two devices at once.
const planId = newId();
const [plan] = await findPlanPda({ planId, provider }, at);
const terms = { dataCapGb: 100, durationSeconds: 30 * 86_400, maxConnections: 2, price: 10n * TOKEN };
await send(
  'open plan',
  operator.openPlan({ ...terms, planId, provider, signer: me }),
  operator.listPlan({ plan, provider, signer: me }),
);

// 3. A new price is for new buyers. What is not named stays as it is.
const slot = await send('new price', operator.updatePlan({ plan, price: 8n * TOKEN, provider, signer: me }));

// 4. What a console shows. The slot makes sure that the answer is not older than the change.
const { value } = await read.providers.fetch(provider, { minContextSlot: slot });
console.log(`provider ${provider} at ${providerUri(value)}, revenue ${String(value.revenue)}`);
for (const { address, value: sold } of await read.plans.find([planProviderFilter(provider)], {
  minContextSlot: slot,
})) {
  console.log(
    `plan ${address}: ${String(sold.price)}, ${sold.status === LISTING_STATUS_LISTED ? 'for sale' : 'not for sale'}`,
  );
}
for (const { value: bought } of await read.subscriptions.find([subscriptionProviderFilter(provider)])) {
  console.log(`${bought.owner} until ${new Date(Number(bought.expiresAt) * 1000).toISOString()}`);
}

// 5. Take what was earned.
if (value.revenue > 0n) {
  const all = { amount: value.revenue, owner: me.address, provider, signer: me };
  await send('take the revenue', operator.withdrawProviderRevenue(all));
}
