// Serves the page of H1 on this computer only, and writes what it says to .work/wallet-result.jsonl.
//   node tests/live/wallet/start.mjs [port]
/* global console, process, URL */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

import { build } from 'esbuild';

const HOME = 'tests/live/wallet';
const RESULT = '.work/wallet-result.jsonl';
const MOST_BYTES = 10_000;
const port = Number(process.argv[2] ?? 3051);

await mkdir('.work', { recursive: true });
const { outputFiles } = await build({
  alias: {
    'sentinel-solana-js-sdk': './src/index.ts',
    'sentinel-solana-js-sdk/dvpn': './src/generated/dvpn/index.ts',
  },
  bundle: true,
  entryPoints: [`${HOME}/page.ts`],
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  write: false,
});
const files = {
  '/': { body: await readFile(`${HOME}/index.html`), type: 'text/html' },
  '/page.mjs': { body: outputFiles[0].contents, type: 'text/javascript' },
};

const server = createServer((request, response) => {
  answer(request).then(
    ({ body, status = 200, type = 'text/plain' }) => {
      response.writeHead(status, { 'content-type': type }).end(body);
    },
    (error) => {
      console.error(error);
      response.writeHead(500).end();
    },
  );
});
server.listen(port, '127.0.0.1', () =>
  console.log(`open http://127.0.0.1:${String(port)} in the browser with the wallet`),
);

async function answer(request) {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (request.method === 'POST' && pathname === '/result') {
    const parts = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > MOST_BYTES) return { body: 'too long', status: 413 };
      parts.push(chunk);
    }
    const line = JSON.stringify(JSON.parse(parts.join('')));
    await appendFile(RESULT, `${line}\n`);
    console.log(line);
    return { body: 'written' };
  }
  return files[pathname] ?? { body: 'no such page', status: 404 };
}
