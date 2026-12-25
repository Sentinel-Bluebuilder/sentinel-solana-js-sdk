// The app of killed-process.test.ts, which runs it as a process of its own: it pays one bill, once. Its record is a file.
// At the start it first settles a payment that an earlier process has left open. One process at a time does all this.
//
//   node killed-process-app.cjs <folder> <address of the chain> <port of the lock> <where to stop>
import { once } from 'node:events';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as wait } from 'node:timers/promises';
import { inspect } from 'node:util';

import { address, createKeyPairSignerFromPrivateKeyBytes } from '@solana/kit';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { defaultRpcConfig, newClient, Sender } from '../../src/index.js';
import type { InFlight } from '../../src/index.js';

// Not from the helpers of the tests: they need the test runner, and this is a process without one.
const SYSTEM = address('11111111111111111111111111111111');

/** What the file says: the record of an open payment, or that the bill is paid. No file: nothing was done yet. */
export type Bill =
  | { readonly lastValidBlockHeight: string; readonly raw?: string; readonly signature: string; readonly state: 'open' }
  | { readonly state: 'paid' }
  | { readonly state: 'unpaid' };

const ASK_AGAIN_MS = 20;
const MOST_QUESTIONS = 100;
const MOST_WAITS = 1_000;

const [folder = '', url = '', lockPort = '', stopAt = ''] = process.argv.slice(2);
const file = join(folder, 'bill.json');

function read(): Bill {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Bill;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'unpaid' };
    throw error;
  }
}

/** In one step, so that a killed process leaves the old file or the new one. After a power cut that is not certain. */
function write(bill: Bill): void {
  writeFileSync(`${file}.new`, JSON.stringify(bill));
  renameSync(`${file}.new`, file);
}

/** Says that this place is reached. Where the process has to die, it goes no further. */
async function reach(place: string): Promise<void> {
  if (place !== stopAt) return;
  process.stdout.write(`${place}\n`);
  await wait(2 ** 30);
}

/**
 * Waits until no other process has the lock. It is a port of this computer, so the system frees it when the process that
 * has it dies, however that happens.
 */
async function lock(): Promise<Server> {
  for (let waits = 0; waits < MOST_WAITS; waits += 1) {
    const server = createServer();
    try {
      server.listen({ exclusive: true, host: '127.0.0.1', port: Number(lockPort) });
      await once(server, 'listening');
      return server;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
      await wait(ASK_AGAIN_MS);
    }
  }
  throw new Error('another process has the lock');
}

/** Finds out what became of the payment before. `isPaid` looks at the account that the payment changes. */
async function settleOpen(sender: Sender, sent: InFlight, isPaid: (slot: bigint) => Promise<boolean>): Promise<void> {
  for (let questions = 0; questions < MOST_QUESTIONS; questions += 1) {
    const outcome = await sender.settle(sent);
    if (outcome.state !== 'unknown') {
      // A server with a short history also calls a payment expired that landed long ago.
      const paid = outcome.state === 'landed' || (outcome.state === 'expired' && (await isPaid(outcome.slot)));
      write({ state: paid ? 'paid' : 'unpaid' });
      return;
    }
    await wait(ASK_AGAIN_MS);
  }
  throw new Error('the payment before stays unclear');
}

async function pay(): Promise<void> {
  const signer = await createKeyPairSignerFromPrivateKeyBytes(readFileSync(join(folder, 'key')));
  const client = newClient(defaultRpcConfig('localnet', { url, wsUrl: url.replace('http', 'ws') }));
  const sender = new Sender({
    client,
    network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS },
  });

  const before = read();
  if (before.state === 'open') {
    const { state: _, ...sent } = before;
    const record = { ...sent, lastValidBlockHeight: BigInt(sent.lastValidBlockHeight) } as InFlight;
    // On the chain of the test a payment gives the account of the signer some data.
    await settleOpen(sender, record, async (slot) => {
      const options = { commitment: 'confirmed', encoding: 'base64', minContextSlot: slot } as const;
      return (await client.rpc.getAccountInfo(signer.address, options).send()).value !== null;
    });
  }
  if (read().state === 'paid') return;

  await sender.send(signer, [{ accounts: [], data: Uint8Array.of(1), programAddress: SYSTEM }], {
    beforeSend: async (sent) => {
      write({ ...sent, lastValidBlockHeight: sent.lastValidBlockHeight.toString(), state: 'open' });
      await reach('recorded');
    },
  });
  await reach('answered');
  write({ state: 'paid' });
}

async function main(): Promise<void> {
  // Around the reading of the record, the settling and the send: another process may do none of them meanwhile.
  const held = await lock();
  try {
    await pay();
  } finally {
    held.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${inspect(error)}\n`);
  process.exitCode = 1;
});
