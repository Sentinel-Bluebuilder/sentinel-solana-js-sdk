// T8/two-tabs: two real tabs pay the same bill on a fake chain, and one payment arrives.
// node tests/environments/two-tabs.mjs <edge|chromium|firefox|webkit>, from the root of the repository.
/* global console, fetch, process, setTimeout, URL */
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { getAddressDecoder } from '@solana/kit';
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
    same('the second tab then sees them land', await unlocked(() => pay(second)), 'paid before');
    same('sent again', chain.calls('sendTransaction') > 1, true);
    same('payments', chain.signatures.length, 1);
  });

  await scenario('the tab is closed after its payment landed, and the server forgets it', async (all) => {
    const { chain, first, second } = all;
    // It lands, and the tab never hears of it.
    chain.delays.set('getSignatureStatuses', 5_000);
    void pay(first).catch(() => 'closed');
    await until(() => chain.signatures.length === 1);
    await first.close();

    chain.delays.clear();
    chain.accounts.set(accountOf('bill'), { data: new Uint8Array(1), owner: accountOf('\0') });
    chain.statuses.clear();
    expire(chain);
    same('the second tab', await unlocked(() => pay(second)), 'paid before');
    same('payments', chain.signatures.length, 1);
  });

  await scenario('the payment of a closed tab expires, and two tabs pay at once', async (all) => {
    const { chain, first, open, second } = all;
    chain.unconfirmed = true;
    void pay(first).catch(() => 'closed');
    await until(() => chain.signatures.length === 1);
    await first.close();

    chain.unconfirmed = false;
    expire(chain);
    const third = await open();
    let paying = 0;
    // One tab after the other is ready: ask both until both have seen the bill paid.
    for (let said = []; !said.every((one) => one === 'paid before') || said.length === 0;) {
      said = await Promise.all([pay(second), pay(third)]);
      paying += said.filter((one) => one === 'paid now').length;
      const wrong = said.find((one) => !['PaymentPendingError', 'paid before', 'paid now'].includes(one));
      if (wrong !== undefined) throw new Error(wrong);
      await sleep();
    }
    same('paying tabs', paying, 1);
    same('landed', chain.statuses.size, 1);
    same('payments, with the expired one', chain.signatures.length, 2);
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

  // T8/browser-wallet: an extension brings its wallet into the page by the Wallet Standard.
  await scenario('a wallet of the browser', async ({ chain, first, second }) => {
    const byWallet = (tab, bill, habits) => tab.evaluate(`payByWallet('${bill}', ${JSON.stringify(habits)})`);
    same('knows version 1', await byWallet(first, 'a', {}), 'paid now, version 1, by the wallet');
    same('another tab', await byWallet(second, 'a', {}), 'paid before, version , by the wallet');
    const old = { versions: ['legacy', 0] };
    same('knows version 0 only', await byWallet(first, 'b', old), 'paid now, version 0, by the wallet');
    const other = { blockhash: blockhashOf(99) };
    same('takes another blockhash', await byWallet(first, 'c', other), 'paid now, version 1, by the wallet');
    same('payments', chain.signatures.length, 3);
    const no = await byWallet(first, 'd', { refuses: true });
    same('the user says no', no.includes('User rejected the request.'), true);
    same('and then yes', await byWallet(first, 'e', {}), 'paid now, version 1, by the wallet');
    same('payments in the end', chain.signatures.length, 4);
  });
} finally {
  await browser.close();
  await rm(folder, { force: true, recursive: true });
}
if (failed > 0) process.exitCode = 1;

function pay(tab, bill = 'bill') {
  return tab.evaluate(`pay('${bill}')`);
}

/** Asks again while another tab has the lock, or the payment before is not settled. */
async function unlocked(ask) {
  let said = 'PaymentPendingError';
  for (let tries = 0; said === 'PaymentPendingError' && tries < 100; tries += 1) {
    said = await ask();
    await sleep();
  }
  return said;
}

/** Where the page looks whether this bill is paid. */
function accountOf(bill) {
  return getAddressDecoder().decode(new Uint8Array(32).fill(bill.charCodeAt(0)));
}

/** After this no payment from before can land any more. */
function expire(chain) {
  chain.slot = 350;
  chain.blockHeight = 251;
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
    const open = async () => {
      const tab = await browser.open(pages.origin);
      while (!(await tab.evaluate("'pay' in globalThis"))) await sleep();
      return tab;
    };
    const [first, second] = [await open(), await open()];
    await run({ chain, first, open, second });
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
