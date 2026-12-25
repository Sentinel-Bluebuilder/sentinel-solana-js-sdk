// An app that records its payment before the send is killed at the worst moments, and started again: a real process each
// time, on the fake chain. The bill has to be paid exactly once.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { blockhashOf, FakeRpc } from '../support/fake-rpc.js';
import type { Bill } from './killed-process-app.js';

const KEY_BYTES = 32;
const LAST_VALID = 250;
/** `answered`: the app has the answer, and its record still says that the payment is open. */
type Place = 'answered' | 'recorded' | 'sent';

const programFolder = mkdtempSync(join(tmpdir(), 'killed-process-'));
const program = join(programFolder, 'app.cjs');

/** The slots that the app has asked for when it looked whether the bill is paid. */
let askedAt: unknown[];
let fake: FakeRpc;
let folder: string;
/** Stands before the chain, and can keep the answer to a send for itself. */
let front: Server;
let heldBack: (() => void) | undefined;
let lockPort: number;
/** The payments that have landed, also when the chain has forgotten them. */
let paid: Set<string>;
/** Only what this test has started. */
let running: ChildProcess[];
let url: string;

const bill = (): Bill => JSON.parse(readFileSync(join(folder, 'bill.json'), 'utf8')) as Bill;

/** The signature in the record of the app. */
function recorded(): string {
  const said = bill();
  if (said.state !== 'open') throw new Error('the app has no record');
  return said.signature;
}

function start(stopAt?: Place): ChildProcess {
  const args = [program, folder, url, String(lockPort), stopAt ?? ''];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  running.push(child);
  return child;
}

/** Starts the app, and kills it when it is at this place. */
async function killAt(place: Place): Promise<void> {
  const isHeldBack = new Promise<void>((resolve) => {
    heldBack = place === 'sent' ? resolve : undefined;
  });
  const child = start(place);
  const ended = once(child, 'exit');
  const arrived = place === 'sent' ? isHeldBack : once(child.stdout ?? child, 'data');
  // An app that ends by itself was never at that place.
  const first = await Promise.race([arrived.then(() => 'there'), ended.then(() => 'ended')]);
  expect(first).toBe('there');
  child.kill('SIGKILL');
  expect(await ended).toEqual([null, 'SIGKILL']);
  heldBack = undefined;
}

/** Starts the app, or several at once, and lets them end. */
async function live(processes = 1): Promise<void> {
  const ends = await Promise.all(Array.from({ length: processes }, () => once(start(), 'exit')));
  expect(ends).toEqual(Array.from({ length: processes }, () => [0, null]));
}

/** The recorded payment can never land any more. */
function expire(): void {
  fake.slot = LAST_VALID + 100;
  fake.blockHeight = LAST_VALID + 1;
}

/** Hands a call on to the chain. A payment that lands gives the account of the signer some data. */
async function forward(body: string): Promise<string> {
  const { method, params } = JSON.parse(body) as { readonly method: string; readonly params?: readonly unknown[] };
  if (method === 'getAccountInfo') askedAt.push((params?.[1] as { readonly minContextSlot?: unknown }).minContextSlot);
  const answer = await (await fetch(fake.url, { body, method: 'POST' })).text();
  if (method !== 'sendTransaction' || fake.unconfirmed) return answer;
  for (const { message, signature } of fake.sent.filter((sent) => fake.statuses.has(sent.signature))) {
    paid.add(signature);
    fake.accounts.set(message.staticAccounts[0] ?? '', { data: Uint8Array.of(1), owner: DVPN_PROGRAM_ADDRESS });
  }
  return answer;
}

/** The bill is paid, no payment is open, and one more start pays nothing. */
async function expectPaidOnce(signature: string): Promise<void> {
  expect(bill()).toEqual({ state: 'paid' });
  expect([...paid]).toEqual([signature]);
  const sent = fake.sent.length;
  await live();
  expect(bill()).toEqual({ state: 'paid' });
  expect(fake.sent).toHaveLength(sent);
}

describe('T4/killed-process', { timeout: 30_000 }, () => {
  beforeAll(async () => {
    await build({
      bundle: true,
      entryPoints: ['tests/tx/killed-process-app.ts'],
      format: 'cjs',
      logLevel: 'error',
      outfile: program,
      platform: 'node',
      target: 'node22',
    });
  }, 60_000);

  beforeEach(async () => {
    running = [];
    askedAt = [];
    paid = new Set();
    // Below the ports that systems give away by themselves.
    lockPort = randomInt(20_000, 30_000);
    folder = mkdtempSync(join(tmpdir(), 'killed-process-'));
    writeFileSync(join(folder, 'key'), randomBytes(KEY_BYTES));
    fake = await FakeRpc.start();
    // Two processes that ask at the same time also get two, so that their payments are never the same transaction.
    fake.fault = (method, call) => {
      if (method === 'getLatestBlockhash') fake.blockhash = blockhashOf(call);
      return undefined;
    };
    front = createServer((request, response) => {
      void (async () => {
        const parts: Buffer[] = [];
        for await (const part of request) parts.push(part as Buffer);
        const body = Buffer.concat(parts).toString();
        const answer = await forward(body);
        // The chain has the payment now, and the app will never hear of it.
        if (heldBack !== undefined && body.includes('"sendTransaction"')) heldBack();
        else response.setHeader('content-type', 'application/json').end(answer);
      })();
    });
    await new Promise<void>((resolve) => front.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${String((front.address() as AddressInfo).port)}`;
  });

  afterEach(async () => {
    for (const child of running) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const ended = once(child, 'exit');
      child.kill('SIGKILL');
      await ended;
    }
    heldBack = undefined;
    front.closeAllConnections();
    front.close();
    fake.close();
    rmSync(folder, { force: true, recursive: true });
  });

  afterAll(() => {
    rmSync(programFolder, { force: true, recursive: true });
  });

  it('pays once, and leaves no payment open, when nothing happens', async () => {
    await live();
    expect(fake.signatures).toHaveLength(1);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });

  it('after the record and before the send: the next start sends the same bytes', async () => {
    await killAt('recorded');
    const signature = recorded();
    expect(fake.sent).toEqual([]);

    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  it('after the record, and started again when that payment can never land any more: it pays with a new one', async () => {
    await killAt('recorded');
    const signature = recorded();
    expect(fake.sent).toEqual([]);
    expire();

    await live();
    expect(fake.signatures).toHaveLength(1);
    expect(fake.signatures).not.toContain(signature);
    // It has looked at the account first, as it was after the expiry.
    expect(askedAt).toEqual([fake.slot]);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });

  it('after the send and before the answer: the next start finds it paid, and sends nothing', async () => {
    await killAt('sent');
    const signature = recorded();
    expect(fake.signatures).toEqual([signature]);

    await live();
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('after the send, and the server has forgotten the payment: the account shows that it is paid', async () => {
    await killAt('sent');
    const signature = recorded();
    fake.statuses.clear();
    expire();

    await live();
    expect(askedAt).toEqual([fake.slot]);
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('after the send, and the chain does not show the payment yet: no second payment is signed', async () => {
    fake.unconfirmed = true;
    await killAt('sent');
    const signature = recorded();
    expect(fake.signatures).toEqual([signature]);
    expect(fake.statuses.size).toBe(0);

    fake.unconfirmed = false;
    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  it('after the answer and before the record says so: the next start only writes that it is paid', async () => {
    await killAt('answered');
    const signature = recorded();
    expect(fake.signatures).toEqual([signature]);

    await live();
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('killed again while the next start sends the same bytes: the start after that finds it paid', async () => {
    await killAt('recorded');
    const signature = recorded();
    await killAt('sent');
    expect(recorded()).toBe(signature);

    await live();
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('killed while it writes: half a file beside the record changes nothing', async () => {
    await killAt('recorded');
    const signature = recorded();
    writeFileSync(join(folder, 'bill.json.new'), '{"lastValidBlo');

    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  // The answer comes late, so that without the lock both have looked for a record before one of them writes it.
  it('two that start at once pay once', async () => {
    fake.delays.set('getLatestBlockhash', 1_000);
    await live(2);
    expect(fake.signatures).toHaveLength(1);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });

  it('two that start at once after a kill, when the payment has expired, pay once', async () => {
    await killAt('recorded');
    const signature = recorded();
    expire();
    fake.delays.set('getLatestBlockhash', 1_000);

    await live(2);
    expect(fake.signatures).toHaveLength(1);
    expect(fake.signatures).not.toContain(signature);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });
});
