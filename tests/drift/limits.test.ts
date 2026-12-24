// Our numbers for the public servers are written down by hand, and a server can lower its own at any time. The weekly run
// asks them, with SENTINEL_DRIFT set; every run checks the comparison itself with a server of its own.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hasLimits, LIMIT_BY_METHOD } from '../../src/door/door-limit.js';
import { tell, type Look } from '../support/drift.js';
import { compareLimits, type Compared } from '../support/server-limits.js';

const PAUSE_MS = 1_500;
const SERVERS = ['https://api.devnet.solana.com', 'https://api.mainnet-beta.solana.com'];

describe.skipIf(process.env['SENTINEL_DRIFT'] === undefined)('T15/limit-drift', { timeout: 120_000 }, () => {
  it('both public servers allow at least what we send', async () => {
    const looks: Look[] = [];
    for (const url of SERVERS) {
      expect(hasLimits(url)).toBe(true);
      for (const { method, ours, says, server } of await compareLimits(url, LIMIT_BY_METHOD, PAUSE_MS)) {
        const what = `${new URL(url).hostname} ${method}: server ${String(server)}, ours ${String(ours)}`;
        looks.push({ state: says === 'fits' ? 'same' : says === 'too many' ? 'changed' : 'not known', what });
      }
    }
    process.stdout.write(`\n${looks.map(({ state, what }) => `${what} (${state})`).join('\n')}\n`);
    tell('T15/limit-drift', looks);
    expect(looks.filter(({ state }) => state === 'changed')).toEqual([]);
  });
});
describe('T15/limit-comparison', () => {
  let header: string | undefined;
  let server: Server;
  let status: number;
  let bodies: string[];

  beforeEach(async () => {
    bodies = [];
    status = 200;
    server = createServer((request, response) => {
      request.setEncoding('utf8');
      let body = '';
      request.on('data', (part: string) => {
        body += part;
      });
      request.on('end', () => {
        bodies.push(body);
        response.writeHead(status, header === undefined ? {} : { 'x-ratelimit-method-limit': header }).end('{}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  const ask = (limits: ReadonlyMap<string, number> = new Map([['getThing', 9]])): Promise<readonly Compared[]> =>
    compareLimits(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, limits, 0);

  it.each<[string | undefined, number, Compared['says']]>([
    ['10', 200, 'fits'],
    ['9', 200, 'fits'],
    ['8', 200, 'too many'],
    ['0', 200, 'too many'],
    ['8', 429, 'too many'],
    ['unlimited', 200, 'not known'],
    ['', 403, 'not known'],
    ['-2', 200, 'not known'],
    [undefined, 200, 'not known'],
  ])('a server that says %s with status %i: %s', async (says, code, expected) => {
    header = says;
    status = code;
    expect(await ask()).toMatchObject([{ method: 'getThing', ours: 9, says: expected }]);
  });

  it('asks once for each method, and gives nothing to send', async () => {
    header = '10';
    expect(await ask(LIMIT_BY_METHOD)).toHaveLength(LIMIT_BY_METHOD.size);
    const calls = bodies.map((body) => JSON.parse(body) as { readonly method: string; readonly params: unknown });
    expect(calls.map(({ method }) => method)).toEqual([...LIMIT_BY_METHOD.keys()]);
    expect(calls.map(({ params }) => params)).toEqual(calls.map(() => []));
  });

  it('a server that is not there says nothing', async () => {
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    const compared = await compareLimits(`http://127.0.0.1:${String(port)}`, new Map([['getThing', 9]]), 0);
    expect(compared).toMatchObject([{ says: 'not known' }]);
  });
});
