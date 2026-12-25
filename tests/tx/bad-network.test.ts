// An app pays a hundred bills over a line that loses every fifth packet each way, is cut again and again, and the app is
// killed at random moments. Then the chain is asked over a good line what was paid. The seed names the moments; it cannot
// make a run the same again, as the network and the chain have a time of their own. Only the workflow bad-network has the
// two network namespaces that this needs. All money is play money.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import type { Address, Signature } from '@solana/kit';
import { build } from 'esbuild';
import { afterAll, describe, expect, it } from 'vitest';

import { Checked } from '../../src/sdk/check.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { openLocalChain, type LocalChain } from '../support/local-lab.js';
import { AT, NODE } from '../support/market.js';
import { amountsIn, audit, SoakJournal, type ChainPayment } from '../support/soak.js';

/** The namespace of the app; the chain is in the one of this test. */
const CLIENT = process.env['SENTINEL_LOCAL_CLIENT'];
const HOST = process.env['SENTINEL_LOCAL_HOST'] ?? '';
const KEY = process.env['SENTINEL_LOCAL_OWNER'] ?? '';
const SEED = process.env['SENTINEL_BAD_SEED'];

const BILLS = 100;
const ESCROW = 1_000n;
const MOST_MS = 50 * 60_000;
const PAGE = 1_000;
/** Without one more paid bill in this time something else is wrong than the line. */
const STUCK_MS = 10 * 60_000;

/** Both ends of the line, as the workflow names them. */
const ENDS = [
  ['-n', CLIENT ?? '', 'qdisc', 'replace', 'dev', 'to-node', 'root', 'netem'],
  ['qdisc', 'replace', 'dev', 'to-client', 'root', 'netem'],
];
const BAD = ['delay', '150ms', '50ms', 'loss', '20%'];
const CUT = ['loss', '100%'];

const folder = mkdtempSync(join(tmpdir(), 'bad-network-'));
const program = join(folder, 'app.cjs');
const setLine = (state: readonly string[]): void => {
  for (const end of ENDS) execFileSync('tc', [...end, ...state]);
};

/** Mulberry32: numbers from 0 to 1 that follow from the seed. */
function numbersOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A channel at a node that is only listed: nobody ever takes money out of it. */
async function openChannel({ owner: signer, sdk, send }: LocalChain): Promise<Address> {
  const { address: owner } = signer;
  const [channelId, nodeId] = [Uint8Array.from(randomBytes(32)), Uint8Array.from(randomBytes(32))];
  const [node] = await dvpn.findNodePda({ nodeId, owner }, AT);
  await send(
    await sdk.operator.openNode({ ...NODE, nodeId, owner, signer }),
    await sdk.operator.listNode({ node, signer }),
  );
  const terms = { __kind: 'Voucher', voucherSigner: owner } as const;
  const deposit = { channelId, escrow: ESCROW, grant: undefined, node, owner, terms };
  await send(await sdk.user.openChannel(new Checked({ ...deposit, rentPayer: signer, signer })));
  const [channel] = await dvpn.findChannelPda({ channelId, owner }, AT);
  return channel;
}

/** All payments into the channel, as the chain has them. */
async function paymentsOf({ client: { rpc } }: LocalChain, channel: Address): Promise<readonly ChainPayment[]> {
  const found: { readonly err: unknown; readonly signature: Signature }[] = [];
  for (;;) {
    const before = found.at(-1)?.signature;
    const page = await rpc.getSignaturesForAddress(channel, { limit: PAGE, ...(before && { before }) }).send();
    found.push(...page);
    if (page.length < PAGE) break;
  }
  const payments: ChainPayment[] = [];
  for (const { err, signature } of found) {
    if (err !== null) continue;
    const options = { encoding: 'base64', maxSupportedTransactionVersion: 1 } as const;
    const answer = await rpc.getTransaction(signature, options).send();
    if (answer === null) throw new Error(`the chain has forgotten ${signature}`);
    for (const amount of amountsIn(answer.transaction[0])) payments.push({ amount, signature });
  }
  return payments;
}

interface Plan {
  readonly cut: { readonly afterMs: number; readonly forMs: number } | undefined;
  /** The app is killed while the line is dead, and starts again on a dead line. */
  readonly staysDead: boolean;
}

/** Lets the app live, for life ms at most. Tells whether the line was cut meanwhile. */
async function isCutWhile(ended: Promise<unknown>, life: number, { cut, staysDead }: Plan): Promise<boolean> {
  const hasEnded = (ms: number): Promise<boolean> =>
    Promise.race([ended.then(() => true), wait(Math.max(0, ms), false)]);
  if (await hasEnded(cut?.afterMs ?? life)) return false;
  if (cut === undefined) return false;
  setLine(CUT);
  if (await hasEnded(cut.forMs)) return true;
  if (staysDead) return true;
  setLine(BAD);
  await hasEnded(life - cut.afterMs - cut.forMs);
  return true;
}

describe.skipIf(CLIENT === undefined || SEED === undefined)('T5/bad-network', () => {
  afterAll(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it('pays every bill once', { timeout: MOST_MS + 300_000 }, async () => {
    const chain = await openLocalChain();
    const channel = await openChannel(chain);
    await build({
      bundle: true,
      entryPoints: ['tests/tx/bad-network-app.ts'],
      format: 'cjs',
      logLevel: 'error',
      outfile: program,
      platform: 'node',
      target: 'node22',
    });
    const path = join(folder, 'journal');
    new SoakJournal(path).add({ channel, escrow: ESCROW.toString(), lamports: '0', type: 'start' });

    const random = numbersOf(Number(SEED));
    const between = (least: number, most: number): number => least + random() * (most - least);
    const end = performance.now() + MOST_MS;
    const { mint, programId } = chain.network;
    const args = [program, path, HOST, KEY, programId, mint, channel, String(BILLS)];
    let paid = { bill: 0, sinceMs: performance.now() };
    let [cuts, kills] = [0, 0];
    let isDone = false;
    setLine(BAD);
    try {
      while (!isDone) {
        const bill = new SoakJournal(path).nextBill();
        if (bill !== paid.bill) paid = { bill, sinceMs: performance.now() };
        const isStuck = performance.now() - paid.sinceMs > STUCK_MS;
        if (isStuck || performance.now() > end) throw new Error(`only at bill ${String(bill)}`);
        // `ip` becomes the app, so the kill reaches it.
        const command = ['netns', 'exec', CLIENT ?? '', process.execPath, ...args];
        const app = spawn('ip', command, { stdio: ['ignore', 'inherit', 'inherit'] });
        const ended = once(app, 'exit');
        // After a dead line it gets some seconds without one.
        const back = setTimeout(setLine, between(0, 5_000), BAD);
        const life = between(2_000, 45_000);
        const cut = random() < 0.4 ? { afterMs: between(0, life), forMs: between(1_000, 20_000) } : undefined;
        if (await isCutWhile(ended, life, { cut, staysDead: random() < 0.3 })) cuts += 1;
        if (app.exitCode === null) {
          app.kill('SIGKILL');
          kills += 1;
        }
        await ended;
        clearTimeout(back);
        // It ends by itself only when all is paid. Anything else would be a fault that its journal does not cover.
        if (app.exitCode !== null) expect(app.exitCode).toBe(0);
        isDone = app.exitCode === 0;
      }
    } finally {
      setLine(['delay', '0ms']);
    }

    const { lines } = new SoakJournal(path);
    const payments = await paymentsOf(chain, channel);
    const found = audit(lines, payments);
    const signed = lines.filter(({ type }) => type === 'sent').length;
    const say = [`seed ${String(SEED)}: ${String(BILLS)} payments, ${String(signed)} signed`];
    say.push(`${String(kills)} kills, ${String(cuts)} cuts`);
    say.push(`${String(found.lost.length)} lost, ${String(found.paidTwice.length)} paid twice`);
    process.stdout.write(`\n${say.join(', ')}\n`);

    expect(found).toEqual({ lost: [], open: [], paidTwice: [], unnoticed: [], unrecorded: [] });
    expect(payments).toHaveLength(BILLS);
    // The money itself, asked in another way than the history.
    const { value } = await chain.sdk.read.channels.fetch(channel);
    expect(value.escrow).toBe(ESCROW + new SoakJournal(path).paid());
    expect(kills).toBeGreaterThan(5);
    expect(cuts).toBeGreaterThan(1);
  });
});
