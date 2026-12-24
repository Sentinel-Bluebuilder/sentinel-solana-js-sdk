// What a user would paste into a chat: the error of a failed call, with its stack and causes, and the log of the sender.
// None of it may show a key, or the part of an address that is one.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';

import { generateKeyPairSigner } from '@solana/kit';
import type { KeyPairSigner, Signature } from '@solana/kit';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import {
  DVPN_PROGRAM_ADDRESS,
  getConfigCodec,
  getConfigDiscriminatorBytes,
  getConfigSize,
} from '../../src/generated/dvpn/index.js';
import {
  connect,
  defaultRpcConfig,
  InvalidConfigError,
  newSentinel,
  Sender,
  streamEvents,
  watch,
} from '../../src/index.js';
import type { ConnectedRpcClient } from '../../src/index.js';
import { create, load } from '../../src/key/key.js';
import { Kora } from '../../src/paymaster/kora.js';
import { refusedUrl, reply, rpcServer } from '../door/rpc-server.js';
import { newMessage } from '../support/transaction.js';

const API_KEY = 'SECRETAPIKEY';
const PLACE = '/SECRETPATH/v1?api-key=SECRET';
const SECRET = /SECRET/;
/** The answer of a server that repeats what it was asked. */
const echo = (key: string): string =>
  JSON.stringify({
    error: { code: -32_000, data: { path: PLACE }, message: `no access to ${PLACE} with ${key}` },
    id: '1',
    jsonrpc: '2.0',
  });
const METHODS = ['debug', 'error', 'info', 'log', 'warn'] as const;

const spies = METHODS.map((name) => vi.spyOn(console, name));
const network = { mint: DVPN_PROGRAM_ADDRESS, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } as const;

let signer: KeyPairSigner;

/** Puts a secret in every place of an address that can hold one. */
const decorate = (base: string): string => `${base.replace('://', '://SECRETUSER:SECRETPASS@')}${PLACE}`;

/** Everything that a log could show of what was thrown. */
function allTextOf(error: unknown): string {
  const texts = [String(error), inspect(error, { depth: null, showHidden: true })];
  for (let at = error; at instanceof Error; at = at.cause) texts.push(at.message, at.stack ?? '', JSON.stringify(at));
  return texts.join('\n');
}

/** The error of a call; a call that works would prove nothing. */
async function failure(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    return error;
  }
  return expect.fail('the call should have failed');
}

const first = async (all: AsyncGenerator): Promise<unknown> => all.next();

function clientOf(base: string): ConnectedRpcClient {
  const url = decorate(base);
  return connect({ ...defaultRpcConfig('localnet', { url, wsUrl: url.replace('http', 'ws') }), useDoor: false });
}

/** A server that takes no web socket, and says which one. */
async function refusingUrl(): Promise<string> {
  const server = createServer((request, response) => {
    response.writeHead(403).end(`no access to ${String(request.url)}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

const servers = [
  ['nobody answers', async () => refusedUrl()],
  ['it repeats the request', async (key: string) => (await rpcServer(reply(500, echo(key)))).url],
  ['it answers with a page', async (key: string) => (await rpcServer(reply(403, `<p>${PLACE} ${key}</p>`))).url],
  [
    'it answers with a page and says that all is well',
    async (key: string) => (await rpcServer(reply(200, key === '' ? PLACE : key))).url,
  ],
  ['it answers with half an answer', async (key: string) => (await rpcServer(reply(200, echo(key).slice(0, -9)))).url],
] as const;

beforeAll(async () => {
  signer = await generateKeyPairSigner();
});

afterEach(() => {
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

describe.each(servers)('T13/redaction: the chain server: %s', { timeout: 60_000 }, (_, start) => {
  it('hides its address in reads', async () => {
    const { read, user } = newSentinel({ network, rpc: clientOf(await start('')).rpc });
    const calls = [
      () => read.config(),
      () => read.nodes.find(),
      () => read.channels.fetch(signer.address),
      () => read.channels.fetchBatch([signer.address]),
      () => user.checkSubscription({ maxPrice: 1n, plan: signer.address, signer }),
    ];
    for (const call of calls) expect(allTextOf(await failure(call))).not.toMatch(SECRET);
  });

  it('hides its address when it sends, looks ahead and settles, also in the log', async () => {
    const lines: string[] = [];
    const sender = new Sender({
      client: clientOf(await start('')),
      config: { confirmTimeoutMs: 1_000, retries: 1, retryDelayMs: 0 },
      log: (line) => lines.push(line),
      network,
    });
    const { instructions } = newMessage(signer.address);
    const sent = { lastValidBlockHeight: 1n, signature: '1'.repeat(64) as Signature };
    const calls = [
      () => sender.send(signer, instructions, { label: 'a payment' }),
      () => sender.preview(signer, instructions),
      () => sender.settle(sent),
    ];
    for (const call of calls) expect(allTextOf(await failure(call))).not.toMatch(SECRET);
    expect(lines.join('\n')).not.toMatch(SECRET);
  });

  it('hides the address and the key of a paymaster', async () => {
    const endpoint = decorate(await start(API_KEY));
    const config = { apiKey: API_KEY, endpoint, feeToken: DVPN_PROGRAM_ADDRESS, maxFeeBaseUnits: 1n };
    const kora = new Kora(clientOf(await refusedUrl()).rpc, config);
    for (const call of [() => kora.address(), () => kora.feeTransfer(signer.address)]) {
      expect(allTextOf(await failure(call))).not.toMatch(SECRET);
    }
  });
});

describe('T13/redaction: the server of the subscriptions', () => {
  it.each([
    ['nobody answers', refusedUrl],
    ['it refuses', refusingUrl],
  ] as const)('hides its address when it listens and %s', async (_, start) => {
    const { rpcSubscriptions } = clientOf(await start());
    const type = {
      decoder: getConfigCodec(),
      discriminator: getConfigDiscriminatorBytes(),
      name: 'config',
      size: getConfigSize(),
    };
    const target = { address: signer.address, programId: DVPN_PROGRAM_ADDRESS, type };
    const events = { programId: DVPN_PROGRAM_ADDRESS };
    const calls = [
      () => first(watch(rpcSubscriptions, target)),
      () => first(streamEvents(rpcSubscriptions, { ...events, parse: () => [] })),
    ];
    for (const call of calls) expect(allTextOf(await failure(call))).not.toMatch(SECRET);
  });
});

describe('T13/redaction: what the caller gives', () => {
  it('hides an address that is none', async () => {
    const wrong = `http://[${PLACE}`;
    const urls = { url: wrong, wsUrl: wrong };
    const kora = { apiKey: API_KEY, feeToken: DVPN_PROGRAM_ADDRESS, maxFeeBaseUnits: 1n };
    const { rpc } = connect(defaultRpcConfig('localnet'));
    const calls = [
      () => Promise.resolve(connect(defaultRpcConfig('localnet', urls))),
      () => Promise.resolve(connect(defaultRpcConfig('localnet', { ...urls, url: 'http://127.0.0.1:1' }))),
      () => Promise.resolve(new Kora(rpc, { ...kora, endpoint: wrong })),
    ];
    for (const call of calls) expect(allTextOf(await failure(async () => call()))).not.toMatch(SECRET);
  });

  // A key that was copied with the end of its line.
  it.each(['\n', ' \u2026', '\0'])('hides a key of a paymaster that no header can carry, with %j', async (end) => {
    const { rpc } = connect(defaultRpcConfig('localnet'));
    const make = (): Promise<unknown> =>
      new Kora(rpc, {
        apiKey: `${API_KEY}${end}${API_KEY}`,
        endpoint: 'http://127.0.0.1:1',
        feeToken: DVPN_PROGRAM_ADDRESS,
        maxFeeBaseUnits: 1n,
      }).address();
    const error = await failure(async () => make());
    expect(error).toBeInstanceOf(InvalidConfigError);
    expect(allTextOf(error)).not.toMatch(SECRET);
  });

  it('hides the bytes of a key file that cannot be used', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'redaction-'));
    onTestFinished(() => {
      rmSync(folder, { force: true, recursive: true });
    });
    const path = join(folder, 'id.json');
    const bytes = '211,212,213,214';
    const wrong = [`[${bytes}]`, `[${bytes},`, `{"key":[${bytes}]}`, `[${Array(16).fill(bytes).join(',')}]`];
    for (const text of wrong) {
      writeFileSync(path, text);
      expect(allTextOf(await failure(() => load(path)))).not.toContain('212');
    }
    expect(allTextOf(await failure(() => create(join(folder, 'new.json'), signer)))).not.toMatch(/PrivateKey.*\d{3},/);
  });
});
