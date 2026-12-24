// Asks a chain server how many calls of a method it allows, and compares that with our own numbers.

/** The server names no number for a method that it does not limit, and none when it refuses us. */
export type ServerLimit = number | undefined;

export interface Compared {
  readonly method: string;
  readonly ours: number;
  /** `too many`: we would send more than the server allows. */
  readonly says: 'fits' | 'not known' | 'too many';
  readonly server: ServerLimit;
}

const CALL_TIMEOUT_MS = 10_000;

/** One call for each method, one after another. */
export async function compareLimits(
  url: string,
  limits: ReadonlyMap<string, number>,
  pauseMs: number,
): Promise<readonly Compared[]> {
  const compared: Compared[] = [];
  for (const [method, ours] of limits) {
    if (compared.length > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
    const server = await askLimit(url, method);
    const says = server === undefined ? 'not known' : server < ours ? 'too many' : 'fits';
    compared.push({ method, ours, says, server });
  }
  return compared;
}

/** The call has no parameters: the server names the limit all the same, and `sendTransaction` has nothing to send. */
async function askLimit(url: string, method: string): Promise<ServerLimit> {
  let response: Response;
  try {
    response = await fetch(url, {
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params: [] }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    await response.arrayBuffer();
  } catch {
    return undefined; // no answer says nothing about the limit
  }
  const text = response.headers.get('x-ratelimit-method-limit') ?? '';
  return /^\d+$/.test(text) ? Number(text) : undefined;
}
