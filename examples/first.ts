// Prints the address of every node that is listed on devnet now. It needs no key and pays nothing.
import { address } from '@solana/kit';
import { defaultRpcConfig, live, newClient, newSentinel } from 'sentinel-solana-js-sdk';
import { LISTING_STATUS_LISTED } from 'sentinel-solana-js-sdk/dvpn';

// The network says which program and which token are meant. There is no default.
const devnet = {
  mint: address('Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa'),
  name: 'devnet',
  programId: address('J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs'),
} as const;
const { read } = newSentinel({ network: devnet, rpc: newClient(defaultRpcConfig('devnet')).rpc });

const [config, now, nodes] = await Promise.all([read.config(), read.chainTime(), read.nodes.find()]);
for (const { address, value } of nodes) {
  if (value.status === LISTING_STATUS_LISTED && live(value, config, now)) console.log(address);
}
