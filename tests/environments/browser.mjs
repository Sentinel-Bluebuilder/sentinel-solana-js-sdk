// T8/chromium, T8/firefox, T8/webkit: opens each built page in a real browser and reads what its check found.
// node tests/environments/browser.mjs <edge|chromium|firefox|webkit> [folder of a built page]...
// Without a folder it bundles the page itself with esbuild, from the root of the repository after `npm run build`.
/* global console, process, setTimeout */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { openBrowser } from './open-browser.mjs';
import { serve } from './server.mjs';

const MAX_COMPLAINT = 600;
const WAIT_MS = 60_000;
/** The page sets the result when its code is loaded; a page that cannot load its code never does. */
const RESULT = `new Promise((resolve) => {
  const until = Date.now() + ${String(WAIT_MS)};
  const look = () => {
    if ('environmentResult' in globalThis) resolve(globalThis.environmentResult);
    else if (Date.now() > until) resolve({ error: 'the page did not load its code' });
    else setTimeout(look, 50);
  };
  look();
})`;

const [name, ...given] = process.argv.slice(2);
const made = given.length === 0 ? await bundle() : undefined;
const browser = await openBrowser(name);
console.log(browser.version);
let failed = 0;
try {
  for (const folder of made === undefined ? given : [made]) {
    const problem = await problemOf(folder);
    console.log(
      `${problem === undefined ? 'ok    ' : 'FAILED'} ${folder}${problem === undefined ? '' : `: ${problem}`}`,
    );
    if (problem !== undefined) failed += 1;
  }
} finally {
  await browser.close();
  if (made !== undefined) await rm(made, { force: true, recursive: true });
}
if (failed > 0) process.exitCode = 1;

/** The built package, not its source: the paths of tsconfig.json would lead to the source. */
async function bundle() {
  const { build } = await import('esbuild');
  await mkdir('.work', { recursive: true });
  const folder = await mkdtemp(join('.work', 'page-'));
  await build({
    bundle: true,
    entryPoints: ['tests/environments/page.mjs'],
    format: 'esm',
    logLevel: 'error',
    outfile: join(folder, 'main.js'),
    platform: 'browser',
    target: 'es2022',
    tsconfigRaw: {},
  });
  await writeFile(join(folder, 'index.html'), '<!doctype html><body><script type="module" src="main.js"></script>');
  return folder;
}

async function problemOf(folder) {
  const server = await serve(folder);
  try {
    const tab = await browser.open(server.origin);
    // A new tab may still show the empty page for a moment.
    while ((await tab.evaluate('location.origin')) !== server.origin) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const { error, steps = [] } = await tab.evaluate(RESULT);
    for (const step of steps) console.log(`ok     ${step}`);
    await tab.close();
    if (error === undefined) return undefined;
    return [error, ...tab.complaints.map((text) => text.slice(0, MAX_COMPLAINT))].join('\n         ');
  } catch (error) {
    return String(error);
  } finally {
    server.close();
  }
}
