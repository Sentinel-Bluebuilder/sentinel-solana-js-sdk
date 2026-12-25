// Key files between this SDK and the Go SDK, both ways. SENTINEL_GO_KEYS names the program of vectors/keys, built with
// the Go SDK; without it nothing runs here.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { generateKeyPairSigner, getPublicKeyFromAddress, signBytes, verifySignature } from '@solana/kit';
import type { Address, KeyPairSigner, SignatureBytes } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { create, load, save } from '../../src/key/key.js';
import { fromHex, toHex } from '../vectors.js';

const MESSAGE = new TextEncoder().encode('signed on both sides');
const PROGRAM = process.env['SENTINEL_GO_KEYS'];

/** What Go says about the key in a file. */
interface Signed {
  readonly address: string;
  readonly signature: string;
}

let folder: string;
let path: string;

function askGo(...args: readonly string[]): unknown {
  return JSON.parse(execFileSync(PROGRAM ?? '', args, { encoding: 'utf8', timeout: 10_000 }));
}

const inGo = (action: 'create' | 'read' | 'save'): Signed => askGo(action, path, toHex(MESSAGE)) as Signed;

/** One key on both sides: the same address, and each side takes the signature of the other. */
async function expectSameKey({ address, keyPair }: KeyPairSigner, go: Signed): Promise<void> {
  expect(go.address).toBe(address);
  const publicKey = await getPublicKeyFromAddress(go.address as Address);
  expect(await verifySignature(publicKey, fromHex(go.signature) as SignatureBytes, MESSAGE)).toBe(true);

  const own = toHex(await signBytes(keyPair.privateKey, MESSAGE));
  expect(askGo('verify', address, toHex(MESSAGE), own)).toEqual({ valid: true });
  // A side that takes everything would prove nothing.
  expect(askGo('verify', address, toHex(MESSAGE.slice(1)), own)).toEqual({ valid: false });
}

describe.skipIf(PROGRAM === undefined)('T5/key-files-with-go', { timeout: 60_000 }, () => {
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'go-keys-'));
    path = join(folder, 'keys', 'wallet.json');
  });

  afterEach(async () => {
    await rm(folder, { force: true, recursive: true });
  });

  it('Go reads the file that create writes', async () => {
    const signer = await generateKeyPairSigner(true);
    await create(path, signer);
    await expectSameKey(signer, inGo('read'));
  });

  it('Go reads the file that save writes in place of one of Go', async () => {
    const before = inGo('create');
    const signer = await generateKeyPairSigner(true);
    await save(path, signer);
    const after = inGo('read');
    expect(after.address).not.toBe(before.address);
    await expectSameKey(signer, after);
  });

  it('load reads the file that Go creates', async () => {
    const written = inGo('create');
    await expectSameKey(await load(path), written);
  });

  it('load reads the file that Go saves in place of one of ours', async () => {
    const before = await generateKeyPairSigner(true);
    await create(path, before);
    const written = inGo('save');
    expect(written.address).not.toBe(before.address);
    await expectSameKey(await load(path), written);
  });
});
