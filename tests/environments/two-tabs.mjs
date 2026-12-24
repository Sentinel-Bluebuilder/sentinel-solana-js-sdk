// T8/two-tabs: two real tabs pay the same bill on a fake chain, and one payment arrives.
// node tests/environments/two-tabs.mjs <edge|chromium|firefox|webkit>, from the root of the repository.
/* global console, fetch, process, setTimeout, URL */
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { build } from 'esbuild';

import { openBrowser } from './open-browser.mjs';

// Inside the root, so that the fake chain finds its packages.
await mkdir('.work', { recursive: true });
const folder = await mkdtemp(join('.work', 'two-tabs-'));
const options = { bundle: true, format: 'esm', logLevel: 'error', outdir: folder, outExtension: { '.js': '.mjs' } };
await build({
  ...options,
  entryPoints: ['tests/environments/two-tabs-page.ts'],
  platform: 'browser',
  target: 'es2022',
});
await build({ ...options, entryPoints: ['tests/support/fake-rpc.ts'], packages: 'external', platform: 'node' });
const { blockhashOf, FakeRpc } = await import(pathToFileURL(join(folder, 'fake-rpc.mjs')).href);
const script = await readFile(join(folder, 'two-tabs-page.mjs'));

const browser = await openBrowser(process.argv[2] ?? 'edge');
console.log(browser.version);
let failed = 0;
try {
  await scenario('both tabs at once', async ({ chain, first, second }) => {
    chain.delays.set('sendTransaction', 300);
    const said = await Promise.all([pay(first), pay(second)]);
    // The other tab finds the payment open, or done when it comes late.
    same('paying tabs', said.filter((one) => one === 'paid now').length, 1);
    same(
      'other answers',
      said.every((one) => ['PaymentPendingError', 'paid before', 'paid now'].includes(one)),
      true,
    );
    same('the second tab later', await pay(second), 'paid before');
    same('payments', chain.signatures.length, 1);
  });

  await scenario('one tab after the other', async ({ chain, first, second }) => {
    same('first', await pay(first), 'paid now');
    same('second', await pay(second), 'paid before');
    same('payments', chain.signatures.length, 1);
  });

  await scenario('the first tab is closed before its payment leaves', async ({ chain, first, second }) => {
    // The payment is in the journal, and the answer to the send never comes.
    chain.delays.set('sendTransaction', 5_000);
    void pay(first).catch(() => 'closed');
    await until(() => chain.calls('sendTransaction') === 1);
    same('while it is open', await pay(second), 'PaymentPendingError');
    await first.close();
    same('arrived before', chain.signatures.length, 0);

    chain.delays.clear();
    // The browser frees the lock of a closed tab a moment later. Then the second tab sends the same bytes again.
    let said = 'PaymentPendingError';
    for (let tries = 0; said === 'PaymentPendingError' && tries < 100; tries += 1) {
      said = await pay(second);
      await sleep();
    }
    same('the second tab then sees them land', said, 'paid before');
    same('sent again', chain.calls('sendTransaction') > 1, true);
    same('payments', chain.signatures.length, 1);
  });

  // What the public check cannot do yet: the rest of the package in a browser.
  await scenario('a voucher, and a payment from an empty wallet', async ({ chain, first }) => {
    same('voucher', await first.evaluate('signVoucher()'), 'good, and another amount is refused');
    chain.simulate = () => ({ err: 'AccountNotFound' });
    same('unsent', (await pay(first)).startsWith('UnsentError'), true);
    same('payments', chain.signatures.length, 0);
    chain.simulate = () => ({ unitsConsumed: 5_000 });
    same('the bill can be paid after that', await pay(first), 'paid now');
  });

  await scenario('the server refuses a payment that is in the journal', async ({ chain, first, second }) => {
    chain.fault = (method) => (method === 'sendTransaction' ? { code: -32_602, message: 'refused' } : undefined);
    same('refused', (await pay(first)).startsWith('UnsentError'), true);
    chain.fault = () => undefined;
    // Nothing is left of it, or it would be sent after all.
    same('the other tab pays', await pay(second), 'paid now');
    same('payments', chain.signatures.length, 1);
  });

  await scenario('two bills are two payments', async ({ chain, first, second }) => {
    same('answers', (await Promise.all([pay(first, 'a'), pay(second, 'b')])).join(), 'paid now,paid now');
    same('payments', chain.signatures.length, 2);
  });
} finally {
  await browser.close();
  await rm(folder, { force: true, recursive: true });
}
if (failed > 0) process.exitCode = 1;

function pay(tab, bill = 'bill') {
  return tab.evaluate(`pay('${bill}')`);
}

function same(what, got, wanted) {
  if (got !== wanted) throw new Error(`${what}: ${String(got)}, not ${String(wanted)}`);
}

/** Runs with a chain of its own and two tabs. The address is new each time, so the journal is empty. */
async function scenario(title, run) {
  const chain = await FakeRpc.start();
  // As on the real chain: a second signature is a second payment.
  let simulations = 0;
  chain.simulate = () => {
    simulations += 1;
    chain.blockhash = blockhashOf(simulations);
    return { unitsConsumed: 5_000 };
  };
  const pages = await servePages(chain);
  try {
    const [first, second] = [await browser.open(pages.origin), await browser.open(pages.origin)];
    for (const tab of [first, second]) {
      while (!(await tab.evaluate("'pay' in globalThis"))) await sleep();
    }
    await run({ chain, first, second });
    console.log(`ok     ${title}`);
  } catch (error) {
    failed += 1;
    console.log(`FAILED ${title}: ${String(error)}`);
  } finally {
    pages.close();
    chain.close();
  }
}

/** The page and the chain have to have one origin. */
async function servePages(chain) {
  const server = createServer((request, response) => {
    answer(request, chain).then(
      ({ body, type }) => {
        response.setHeader('content-type', type);
        response.end(body);
      },
      (error) => {
        response.statusCode = 502;
        response.end(String(error));
      },
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    close: () => {
      server.closeAllConnections();
      server.close();
    },
    origin: `http://127.0.0.1:${String(server.address().port)}`,
  };
}

async function answer(request, chain) {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/page.mjs') return { body: script, type: 'text/javascript' };
  if (pathname !== '/rpc')
    return { body: '<!doctype html><script type="module" src="page.mjs"></script>', type: 'text/html' };

  const parts = [];
  for await (const part of request) parts.push(part);
  const headers = { 'content-type': 'application/json' };
  const said = await fetch(chain.url, { body: parts.join(''), headers, method: 'POST' });
  return { body: await said.text(), type: 'application/json' };
}

async function until(isTrue) {
  while (!isTrue()) await sleep();
}

function sleep() {
  return new Promise((resolve) => setTimeout(resolve, 20));
}
