// What this SDK was made from, against the public originals of today. The weekly run asks GitHub and devnet, with
// SENTINEL_DRIFT set; every run checks the comparison itself. After a change: look at it, bring the code here up to date,
// and write the new hash and commit into originals.json.
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { findProgramDataAddress } from '../../src/core/pda.js';
import { PROGRAM_ID, readProgram } from '../support/chain.js';
import { tell, type Look } from '../support/drift.js';
import {
  compareFiles,
  compareGo,
  compareProgram,
  gitHash,
  readAccount,
  readTree,
  type GoFiles,
  type Tree,
} from '../support/originals.js';

interface Originals extends GoFiles {
  readonly interfaces: Readonly<Record<string, string>>;
  readonly repository: string;
}

const DEVNET = 'https://api.devnet.solana.com';
const HEADER = new Uint8Array(45).fill(3);

const originals = JSON.parse(readFileSync('tests/drift/originals.json', 'utf8')) as Originals;
const interfacesIn = (part: string): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(originals.interfaces).filter(([path]) => path.includes(part)));
const changed = (looks: readonly Look[]): readonly Look[] => looks.filter(({ state }) => state === 'changed');

describe.skipIf(process.env['SENTINEL_DRIFT'] === undefined)('the originals of today', { timeout: 180_000 }, () => {
  let tree: Tree | undefined;

  beforeAll(async () => {
    const url = `https://api.github.com/repos/${originals.repository}/git/trees/HEAD?recursive=1`;
    tree = await readTree(url, process.env['GITHUB_TOKEN']);
  }, 90_000);

  // Payments depend on these, so a change fails the run.
  it('T15/idl-drift: the program on devnet and the two files that describe the programs', async () => {
    const account = await readAccount(DEVNET, await findProgramDataAddress(PROGRAM_ID));
    const program = compareProgram(readProgram(), account);
    const files = compareFiles(interfacesIn('/idl/'), tree);
    tell('T15/idl-drift, program', [program]);
    tell('T15/idl-drift, files', files);
    expect(changed([program, ...files])).toEqual([]);
  });

  // The others only warn.
  it.each<[string, () => readonly Look[]]>([
    ['T15/openapi-drift', () => compareFiles(interfacesIn('openapi'), tree)],
    ['T15/proto-drift', () => compareFiles(interfacesIn('.proto'), tree)],
    ['T15/go-drift', () => compareGo(originals, tree)],
  ])('%s', (id, compare) => {
    tell(id, compare());
  });
});

describe('T15/original-comparison', () => {
  const go: GoFiles = { go: { 'sentinel-go-sdk/tx/tx.go': 'a' }, notFollowed: [], packages: ['sentinel-go-sdk/tx'] };
  const treeOf = (files: Readonly<Record<string, string>>): Tree => new Map(Object.entries(files));
  const whatOf = (looks: readonly Look[]): readonly string[] => changed(looks).map(({ what }) => what);

  it('our copies are the originals that the list names', () => {
    const { interfaces } = originals;
    const hashOf = (path: string): string => gitHash(Buffer.from(readFileSync(path, 'utf8').replaceAll('\r\n', '\n')));
    expect(hashOf('idl/dvpn.json')).toBe(interfaces['sentinel-programs/idl/dvpn.json']);
    expect(hashOf('idl/distributor.json')).toBe(interfaces['sentinel-programs/idl/distributor.json']);
    expect(hashOf('proto/daemon.proto')).toBe(interfaces['sentinel-go-sdk/daemon/v1/daemon.proto']);
  });

  it('every kind has files to look at', () => {
    expect(Object.keys(interfacesIn('/idl/'))).toHaveLength(2);
    expect(Object.keys(interfacesIn('openapi'))).toHaveLength(2);
    expect(Object.keys(interfacesIn('.proto'))).toHaveLength(1);
    expect(Object.keys(originals.go).length).toBeGreaterThan(80);
  });

  it('names a file that changed or is gone, and nothing without an answer', () => {
    const files = { a: '1', b: '2', c: '3' };
    const looks = compareFiles(files, treeOf({ a: '1', b: '9' }));
    expect(looks.map(({ state }) => state)).toEqual(['same', 'changed', 'changed']);
    expect(whatOf(looks)).toEqual(['b is now 9', 'c is gone']);
    expect(compareFiles(files, undefined).map(({ state }) => state)).toEqual(['not known', 'not known', 'not known']);
  });

  it('finds new Go files in the folders that we follow and in new folders', () => {
    const others = { notFollowed: ['sentinel-go-sdk/tx/old.go'], packages: [...go.packages, 'sentinel-go-sdk/other'] };
    const now = treeOf({
      'sentinel-dvpnd/main.go': 'x',
      'sentinel-go-sdk/fresh/fresh.go': 'x',
      'sentinel-go-sdk/other/more.go': 'x',
      'sentinel-go-sdk/tx/new.go': 'x',
      'sentinel-go-sdk/tx/new_test.go': 'x',
      'sentinel-go-sdk/tx/old.go': 'x',
      'sentinel-go-sdk/tx/tx.go': 'a',
      'sentinel-go-sdk/tx/tx.md': 'x',
    });
    const found = whatOf(compareGo({ ...go, ...others }, now));
    expect(found).toEqual(['sentinel-go-sdk/fresh/fresh.go is new', 'sentinel-go-sdk/tx/new.go is new']);
    expect(compareGo(go, undefined)).toEqual([{ state: 'not known', what: 'sentinel-go-sdk/tx/tx.go' }]);
  });

  it('knows the program with more room behind it from another one', () => {
    const code = Uint8Array.of(1, 2, 3);
    const stateOf = (...bytes: readonly number[]): string =>
      compareProgram(code, Uint8Array.of(...HEADER, ...bytes)).state;
    expect(stateOf(1, 2, 3)).toBe('same');
    expect(stateOf(1, 2, 3, 0, 0)).toBe('same');
    expect(stateOf(1, 2, 4)).toBe('changed');
    expect(stateOf(1, 2)).toBe('changed');
    expect(stateOf(1, 2, 3, 0, 5)).toBe('changed');
    expect(compareProgram(code, null).state).toBe('changed');
    expect(compareProgram(code, undefined).state).toBe('not known');
  });
});

describe('T15/original-answers', () => {
  let answer: { readonly body: string; readonly status?: number };
  let authorization: string | undefined;
  let server: Server;
  let url: string;

  beforeEach(async () => {
    server = createServer((request, response) => {
      ({ authorization } = request.headers);
      response.writeHead(answer.status ?? 200).end(answer.body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it('reads the files of a repository, and logs in only with a token', async () => {
    answer = { body: '{"tree":[{"path":"a","sha":"1"}],"truncated":false}' };
    expect(await readTree(url, 'secret')).toEqual(new Map([['a', '1']]));
    expect(authorization).toBe('Bearer secret');
    await readTree(url, '');
    expect(authorization).toBeUndefined();
  });

  it.each([
    ['is cut off', { body: '{"tree":[{"path":"a","sha":"1"}],"truncated":true}' }],
    ['is refused', { body: '{"tree":[],"truncated":false}', status: 403 }],
    ['is no JSON', { body: '<html>' }],
  ])('knows no file when the answer %s', async (_, given) => {
    answer = given;
    expect(await readTree(url, undefined)).toBeUndefined();
  });

  it('knows an account, one that is not there, and an answer that says nothing', async () => {
    answer = { body: '{"result":{"value":{"data":["AQI=","base64"]}}}' };
    expect(await readAccount(url, 'a')).toEqual(Uint8Array.of(1, 2));
    answer = { body: '{"result":{"value":null}}' };
    expect(await readAccount(url, 'a')).toBeNull();
    answer = { body: '{"error":{"code":-32005}}' };
    expect(await readAccount(url, 'a')).toBeUndefined();
    answer = { body: '{"result":{"value":null}}', status: 429 };
    expect(await readAccount(url, 'a')).toBeUndefined();
  });
});
