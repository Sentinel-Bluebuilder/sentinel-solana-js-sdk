// Every call of the daemon arrives under the name that the interface file gives it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Http2Server } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DescService } from '@bufbuild/protobuf';
import type { ConnectRouter, ServiceImpl } from '@connectrpc/connect';
import { connectNodeAdapter } from '@connectrpc/connect-node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ClientService, connectDaemon, DaemonService, NodeService, ProviderService } from '../../src/daemon/daemon.js';
import type { Daemon } from '../../src/daemon/daemon.js';

type Part = 'client' | 'daemon' | 'node' | 'provider';
type Call = (request: object) => AsyncIterable<unknown> | Promise<unknown>;

const PARTS: Readonly<Record<string, Part>> = {
  ClientService: 'client',
  DaemonService: 'daemon',
  NodeService: 'node',
  ProviderService: 'provider',
};

/** Service, call, whether it answers with a stream, and its path: all read from the text of the interface. */
const CALLS = callsOf(readFileSync('proto/daemon.proto', 'utf8'));

let daemon: Daemon;
let folder: string;
let paths: (string | undefined)[];
let server: Http2Server;

function callsOf(text: string): readonly (readonly [Part, string, boolean, string])[] {
  const [, packageName = ''] = /^package (.+);$/m.exec(text) ?? [];
  return [...text.matchAll(/^service (\w+) \{([\s\S]*?)^\}/gm)].flatMap(([, service = '', body = '']) =>
    [...body.matchAll(/^ {2}rpc (\w+)\(\w+\) returns \((stream )?/gm)].map(([, name = '', stream]) => {
      const part = PARTS[service] ?? expect.fail(`a new service: ${service}`);
      const method = name.charAt(0).toLowerCase() + name.slice(1);
      return [part, method, stream !== undefined, `/${packageName}.${service}/${name}`] as const;
    }),
  );
}

/** Gives an empty answer to every call of a service. */
function answerAll(router: ConnectRouter, service: DescService): void {
  const answers = service.methods.map(({ localName, methodKind }) => [
    localName,
    methodKind === 'server_streaming'
      ? async function* (): AsyncGenerator<object> {
          yield await Promise.resolve({});
        }
      : (): object => ({}),
  ]);
  router.service(service, Object.fromEntries(answers) as ServiceImpl<DescService>);
}

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'daemon-calls-'));
  const name = `sentinel-calls-${String(process.pid)}`;
  const endpoint = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(folder, 'daemon.sock');
  const answer = connectNodeAdapter({
    routes: (router) => {
      for (const service of [ClientService, DaemonService, NodeService, ProviderService]) answerAll(router, service);
    },
  });
  paths = [];
  server = createServer((request, response) => {
    paths.push(request.url);
    answer(request, response);
  });
  await new Promise<void>((resolve) => server.listen(endpoint, resolve));
  daemon = connectDaemon(endpoint);
});

afterAll(() => {
  daemon.close();
  server.close();
  rmSync(folder, { force: true, recursive: true });
});

describe('T7/every-call', () => {
  it.each(CALLS)('%s.%s', async (part, method, isStream, path) => {
    const call = new Map<string, Call>(Object.entries(daemon[part])).get(method);
    if (call === undefined) return expect.fail('the client does not have it');
    paths.length = 0;

    const answer = call({});
    const messages: unknown[] = [];
    if (Symbol.asyncIterator in answer) for await (const message of answer) messages.push(message);
    else messages.push(await answer);

    expect(paths).toEqual([path]);
    expect(messages).toHaveLength(1);
    expect(Symbol.asyncIterator in answer).toBe(isStream);
  });

  it('has no call that was left out', () => {
    const own = Object.values(PARTS).flatMap((part) => Object.keys(daemon[part]).map((name) => [part, name]));
    expect(own).toHaveLength(25);
    expect(own.sort()).toEqual(CALLS.map(([part, method]) => [part, method]).sort());
  });
});
