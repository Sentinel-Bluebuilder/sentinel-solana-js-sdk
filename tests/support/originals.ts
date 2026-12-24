// Compares what this SDK was made from with what the public originals are now.
import { createHash } from 'node:crypto';

import type { Look } from './drift.js';

/** Path → git hash of every file at the head of a repository. */
export type Tree = ReadonlyMap<string, string>;

/** The Go files as they were when they were translated. */
export interface GoFiles {
  /** Path → git hash, for the files that have a counterpart here. */
  readonly go: Readonly<Record<string, string>>;
  /** Others in the same folders, which this SDK does not need. */
  readonly notFollowed: readonly string[];
  /** Every folder with Go code. */
  readonly packages: readonly string[];
}

const CALL_TIMEOUT_MS = 60_000;
/** Kind, slot and authority, before the code of a program. */
const PROGRAM_HEADER_BYTES = 45;
const GO_CODE = /^(?:sentinel-go-sdk|sentinel-programs\/clients\/go)\/.*(?<!_test)\.go$/;

/** The hash that git gives to a file. */
export function gitHash(bytes: Uint8Array): string {
  return createHash('sha1')
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest('hex');
}

/** Looks at files that are followed one by one. Without a tree nothing is known. */
export function compareFiles(expected: Readonly<Record<string, string>>, tree: Tree | undefined): readonly Look[] {
  return Object.entries(expected).map(([path, hash]) => {
    if (tree === undefined) return { state: 'not known', what: path };
    const now = tree.get(path);
    if (now === hash) return { state: 'same', what: path };
    return { state: 'changed', what: now === undefined ? `${path} is gone` : `${path} is now ${now}` };
  });
}

/** Like `compareFiles`, and finds Go files that are new in a folder that we follow, or in a new folder. */
export function compareGo({ go, notFollowed, packages }: GoFiles, tree: Tree | undefined): readonly Look[] {
  const looks = compareFiles(go, tree);
  const followed = new Set(Object.keys(go).map(folderOf));
  const isNew = (path: string): boolean =>
    GO_CODE.test(path) &&
    go[path] === undefined &&
    !notFollowed.includes(path) &&
    (followed.has(folderOf(path)) || !packages.includes(folderOf(path)));
  const added = [...(tree?.keys() ?? [])].filter(isNew);
  return [...looks, ...added.map((path): Look => ({ state: 'changed', what: `${path} is new` }))];
}

/** Compares the account that holds a program with its code. Zeros behind the code are room for a longer one. */
export function compareProgram(code: Uint8Array, account: Uint8Array | null | undefined): Look {
  const what = 'the program on devnet';
  if (account === undefined) return { state: 'not known', what };
  if (account === null) return { state: 'changed', what: `${what} is gone` };
  const now = account.subarray(PROGRAM_HEADER_BYTES);
  const isSame =
    Buffer.from(now.subarray(0, code.length)).equals(code) && now.subarray(code.length).every((byte) => byte === 0);
  if (isSame) return { state: 'same', what };
  return { state: 'changed', what: `${what} is now ${createHash('sha256').update(now).digest('hex')}` };
}

/** The bytes of an account: `null` when the server says that there is none, `undefined` when it does not answer well. */
export async function readAccount(url: string, address: string): Promise<Uint8Array | null | undefined> {
  const params = [address, { commitment: 'finalized', encoding: 'base64' }];
  const answer = (await askJson(url, {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'getAccountInfo', params }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })) as { readonly result?: { readonly value?: { readonly data: readonly [string, string] } | null } } | undefined;
  const value = answer?.result?.value;
  return value ? new Uint8Array(Buffer.from(value.data[0], 'base64')) : value;
}

/** Reads the files at the head of a repository; `undefined` when there is no whole answer. */
export async function readTree(url: string, token: string | undefined): Promise<Tree | undefined> {
  const headers = {
    accept: 'application/vnd.github+json',
    ...(token !== undefined && token !== '' && { authorization: `Bearer ${token}` }),
  };
  const answer = (await askJson(url, { headers })) as
    | { readonly tree?: readonly { readonly path: string; readonly sha: string }[]; readonly truncated?: boolean }
    | undefined;
  // In an answer that was cut off, a file that is still there would look as if it were gone.
  if (answer?.tree === undefined || answer.truncated !== false) return undefined;
  return new Map(answer.tree.map(({ path, sha }) => [path, sha]));
}

async function askJson(url: string, init: RequestInit): Promise<unknown> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined; // no answer says nothing about the original
  }
}

function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}
