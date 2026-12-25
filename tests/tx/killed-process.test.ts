// examples/pay-once.ts is killed around its payment, started again, and started twice at once: a real process each time, on
// the fake chain. The bill has to be paid exactly once.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { getAddressDecoder } from '@solana/kit';
import { build } from 'esbuild';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { blockhashOf, FakeRpc } from '../support/fake-rpc.js';
import { freePort } from '../support/free-port.js';
import { SYSTEM } from '../support/sender.js';

const KEY_BYTES = 32;
const LAST_VALID = 250;
/** How the app ends when it may not pay now. */
const PENDING = 3;

/**
 * Where the app is killed. `recorded`: its payment is on the way and the chain never gets it. `sent`: the chain has it and
 * the app never hears of it. `answered`: the app has the answer and has not written it down.
 */
type Place = 'answered' | 'recorded' | 'sent';

interface BillRecord {
  readonly sent: { readonly lastValidBlockHeight: string; readonly raw: string; readonly signature: string };
  readonly state: string;
}

const programFolder = mkdtempSync(join(tmpdir(), 'killed-process-'));
const program = join(programFolder, 'app.cjs');

let account: string;
/** The slots from which on the app has looked whether the bill is paid. */
let askedFrom: unknown[];
let fake: FakeRpc;
let folder: string;
/** Stands before the chain, and can keep a payment or its answer for itself. */
let front: Server;
let lockPort: number;
/** Called when the app asks for a blockhash, to pay; the answer waits for it. */
let meet: () => Promise<void>;
/** The payments that have landed, also when the chain has forgotten them. */
let paid: Set<string>;
/** Only what this test has started. */
let running: ChildProcess[];
let stop: { readonly arrived: () => void; readonly place: Place } | undefined;
let url: string;

/** The only record there is. */
function record(): BillRecord {
  const names = readdirSync(folder).filter((file) => file.endsWith('.json'));
  expect(names, 'the records').toHaveLength(1);
  const [name = ''] = names;
  return JSON.parse(readFileSync(join(folder, name), 'utf8')) as BillRecord;
}

/** The signature of the payment that the record calls open. */
function openPayment(): string {
  const { sent, state } = record();
  expect(state).toBe('open');
  return sent.signature;
}

function start(place?: Place): ChildProcess {
  const args = [program, folder, url, String(lockPort), account, place ?? ''];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
  running.push(child);
  return child;
}

/** Starts the app, and kills it when it is at this place. */
async function killAt(place: Place): Promise<void> {
  const held = new Promise<void>((resolve) => {
    stop = { arrived: resolve, place };
  });
  const child = start(place);
  const ended = once(child, 'exit');
  const arrived = place === 'answered' ? once(child.stdout ?? child, 'data') : held;
  // An app that ends by itself was never at that place.
  const first = await Promise.race([arrived.then(() => 'there'), ended.then(() => 'ended')]);
  expect(first).toBe('there');
  child.kill('SIGKILL');
  expect(await ended).toEqual([null, 'SIGKILL']);
  stop = undefined;
}

/** Starts the app, and lets it end. */
async function live(): Promise<void> {
  expect(await once(start(), 'exit')).toEqual([0, null]);
}

/**
 * Starts two at once. The one that comes to its payment waits there until the other one is there too, or has ended: so they
 * do meet, on a slow computer too.
 */
async function liveTwice(): Promise<void> {
  let paying = 0;
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  meet = async () => {
    paying += 1;
    if (paying === 2) open();
    await opened;
  };
  const ends = await Promise.all(
    [start(), start()].map(async (child) => {
      const [code] = (await once(child, 'exit')) as [number | null];
      open();
      return code;
    }),
  );
  expect(ends.sort()).toEqual([0, PENDING]);
}

/** The recorded payment can never land any more. */
function expire(): void {
  fake.slot = LAST_VALID + 100;
  fake.blockHeight = LAST_VALID + 1;
}

/** Hands a call on to the chain. Undefined: the app gets no answer. A payment that lands is seen in the account. */
async function forward(body: string): Promise<string | undefined> {
  const { method, params } = JSON.parse(body) as { readonly method: string; readonly params?: readonly unknown[] };
  if (method === 'getAccountInfo')
    askedFrom.push((params?.[1] as { readonly minContextSlot?: unknown }).minContextSlot);
  if (method === 'getLatestBlockhash') await meet();
  const isPayment = method === 'sendTransaction';
  if (isPayment && stop?.place === 'recorded') {
    stop.arrived();
    return undefined;
  }
  const answer = await (await fetch(fake.url, { body, method: 'POST' })).text();
  if (!isPayment) return answer;
  for (const { message, signature } of fake.sent.filter((sent) => fake.statuses.has(sent.signature))) {
    paid.add(signature);
    expect(message.staticAccounts).toContain(account);
    fake.accounts.set(account, { data: new Uint8Array(), owner: SYSTEM });
  }
  if (stop?.place !== 'sent') return answer;
  stop.arrived();
  return undefined;
}

/** The bill is paid by this payment and no other, no payment is open, and one more start pays nothing. */
async function expectPaidOnce(signature: string): Promise<void> {
  expect(record()).toMatchObject({ sent: { signature }, state: 'paid' });
  expect([...paid]).toEqual([signature]);
  const sent = fake.sent.length;
  await live();
  expect(record().state).toBe('paid');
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
    askedFrom = [];
    paid = new Set();
    stop = undefined;
    meet = () => Promise.resolve();
    account = getAddressDecoder().decode(randomBytes(KEY_BYTES));
    lockPort = await freePort();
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
        const answer = await forward(Buffer.concat(parts).toString());
        if (answer !== undefined) response.setHeader('content-type', 'application/json').end(answer);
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
    const signature = openPayment();
    expect(fake.sent).toEqual([]);

    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  it('after the record, and started again when that payment can never land any more: it pays with a new one', async () => {
    await killAt('recorded');
    const signature = openPayment();
    expect(fake.sent).toEqual([]);
    expire();

    await live();
    expect(fake.signatures).toHaveLength(1);
    expect(fake.signatures).not.toContain(signature);
    // The first look is the one without a record; the second one is at the account as it is after the expiry.
    expect(askedFrom).toEqual([0, fake.slot]);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });

  it('after the send and before the answer: the next start finds it paid, and sends nothing', async () => {
    await killAt('sent');
    const signature = openPayment();
    expect(fake.signatures).toEqual([signature]);

    await live();
    // The chain says it by itself: the account is not needed for that.
    expect(askedFrom).toEqual([0]);
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('after the send, and the server has a short history: the account shows that it is paid', async () => {
    await killAt('sent');
    const signature = openPayment();
    fake.statuses.clear();
    expire();

    await live();
    expect(askedFrom).toEqual([0, fake.slot]);
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('after the send, and the chain does not show the payment yet: no second payment is signed', async () => {
    fake.unconfirmed = true;
    await killAt('sent');
    const signature = openPayment();
    expect(fake.signatures).toEqual([signature]);
    expect(fake.statuses.size).toBe(0);

    fake.unconfirmed = false;
    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  it('after the answer and before the record says so: the next start only writes that it is paid', async () => {
    await killAt('answered');
    const signature = openPayment();
    expect(fake.signatures).toEqual([signature]);

    await live();
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('killed again while the next start sends the same bytes: the start after that finds it paid', async () => {
    await killAt('recorded');
    const signature = openPayment();
    await killAt('sent');
    expect(openPayment()).toBe(signature);

    await live();
    expect(fake.sent).toHaveLength(1);
    await expectPaidOnce(signature);
  });

  it('killed while it writes: half a file beside the record changes nothing', async () => {
    await killAt('recorded');
    const signature = openPayment();
    const [name = ''] = readdirSync(folder).filter((file) => file.endsWith('.json'));
    writeFileSync(join(folder, `${name}.new`), '{"bill":"bi');

    await live();
    expect(fake.signatures).toEqual([signature]);
    await expectPaidOnce(signature);
  });

  it('two first starts at once: one pays, and the other one may not', async () => {
    await liveTwice();
    expect(fake.signatures).toHaveLength(1);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });

  it('two starts at once after a kill, when the payment has expired: one pays, and the other one may not', async () => {
    await killAt('recorded');
    const signature = openPayment();
    expire();

    await liveTwice();
    expect(fake.signatures).toHaveLength(1);
    expect(fake.signatures).not.toContain(signature);
    await expectPaidOnce(fake.signatures[0] ?? '');
  });
});
