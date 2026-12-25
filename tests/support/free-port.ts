// A port for the tests that need one by its number.
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';

const FIRST = 20_000;
const LAST = 30_000;
const MOST_TRIES = 20;

/** Below the ports that systems give away by themselves, and tried: some are in use, and Windows keeps some for itself. */
export async function freePort(): Promise<number> {
  let last: unknown;
  for (let tries = 0; tries < MOST_TRIES; tries += 1) {
    const port = randomInt(FIRST, LAST);
    const server = createServer();
    try {
      server.listen({ exclusive: true, host: '127.0.0.1', port });
      await once(server, 'listening');
      await new Promise((resolve) => server.close(resolve));
      return port;
    } catch (error) {
      last = error;
    }
  }
  throw new Error('no free port', { cause: last });
}
