// T8/node-22, T8/node-24, T8/node-26, T8/bun: the check in a runtime without a page, and the key file, which only these
// runtimes have. Run it in a folder in which the package is installed: node command-line.mjs, or bun command-line.mjs.
/* global console, process */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { generateKeyPairSigner } from '@solana/kit';
import { create, KeyExistsError, load } from 'sentinel-solana-js-sdk/keys';

import { check } from './check.mjs';
import { serve } from './server.mjs';

const runtime = process.versions.bun === undefined ? `Node ${process.versions.node}` : `Bun ${process.versions.bun}`;
const wanted = process.argv[2];
if (wanted !== undefined && !runtime.startsWith(wanted)) throw new Error(`this is ${runtime}, not ${wanted}`);

const folder = await mkdtemp(join(tmpdir(), 'key-'));
const server = await serve();
try {
  for (const step of await check(server.origin)) console.log(`ok  ${step}`);

  const path = join(folder, 'id.json');
  const signer = await generateKeyPairSigner(true);
  await create(path, signer);
  const { address } = await load(path);
  if (address !== signer.address) throw new Error('the key file gives another key');
  const again = await create(path, signer).catch((error) => error);
  if (!(again instanceof KeyExistsError)) throw new Error(`a key file was written twice: ${String(again)}`);
  console.log('ok  a key file is written once and read');
} finally {
  server.close();
  await rm(folder, { force: true, recursive: true });
}
console.log(runtime);
