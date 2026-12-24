import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  generateKeyPairSigner,
  type KeyPairSigner,
} from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import * as key from '../../src/key/key.js';
import { fromHex, signerOf, toHex } from '../vectors.js';

const PERMISSION_BITS = 0o777;
const SEED = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';

let directory: string;
let path: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'key-'));
  path = join(directory, 'key.json');
});

afterEach(async () => {
  await rm(directory, { force: true, recursive: true });
});

const newSigner = (): Promise<KeyPairSigner> => generateKeyPairSigner(true);

/** The text of a key file, made without the code under test. */
async function keygenText(): Promise<string> {
  const publicHalf = new Uint8Array(await crypto.subtle.exportKey('raw', (await signerOf(SEED)).keyPair.publicKey));
  return JSON.stringify([...fromHex(SEED), ...publicHalf]);
}

describe('T1/go/key/key/TestCreate_RefusesExisting', () => {
  it('writes a new file and never touches one that exists', async () => {
    const signer = await newSigner();
    await key.create(path, signer);
    expect((await key.load(path)).address).toBe(signer.address);

    const before = await readFile(path, 'utf8');
    const refusal: unknown = await key.create(path, await newSigner()).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(key.KeyExistsError);
    expect(refusal).toMatchObject({ message: `key file already exists: ${path}`, name: 'KeyExistsError' });
    expect(await readFile(path, 'utf8')).toBe(before);
  });

  it('names what failed when the file cannot be made', async () => {
    await writeFile(path, '');
    await expect(key.create(join(path, 'below.json'), await newSigner())).rejects.toThrow(/^creating key directory: /);
    await expect(key.create(`${directory}/x\0`, await newSigner())).rejects.toThrow(/^creating key file: /);
    await expect(key.save(`${directory}/x\0`, await newSigner())).rejects.toThrow(/^creating temporary key file: /);
    expect(await readdir(directory)).toEqual(['key.json']);
  });
});

// Windows has no such bits, and Node says 0o666 there for every file.
const modeWanted = (mode: number): number | undefined => (process.platform === 'win32' ? undefined : mode);
const modeOf = async (file: string): Promise<number | undefined> =>
  modeWanted((await stat(file)).mode & PERMISSION_BITS);

describe('T1/go/key/key/TestSave', () => {
  it('writes what solana-keygen reads, for the owner only', async () => {
    const signer = await newSigner();
    const nested = join(directory, 'a', 'b', 'key.json');
    await key.save(nested, signer);

    expect((await key.load(nested)).address).toBe(signer.address);
    expect(await modeOf(nested)).toBe(modeWanted(0o600));
    expect(await modeOf(join(directory, 'a'))).toBe(modeWanted(0o700));
    const bytes = JSON.parse(await readFile(nested, 'utf8')) as number[];
    expect(bytes).toHaveLength(64);
    expect((await createKeyPairSignerFromBytes(Uint8Array.from(bytes))).address).toBe(signer.address);
  });

  it('replaces the file that is there and leaves nothing beside it', async () => {
    const signer = await newSigner();
    await key.save(path, await newSigner());
    await chmod(path, 0o644);
    await key.save(path, signer);
    expect((await key.load(path)).address).toBe(signer.address);
    expect(await modeOf(path)).toBe(modeWanted(0o600));
    expect(await readdir(directory)).toEqual(['key.json']);
  });

  it('leaves no copy of the key when the file cannot be replaced', async () => {
    await mkdir(join(path, 'full'), { recursive: true });
    await expect(key.save(path, await newSigner())).rejects.toThrow(/^renaming key file: /);
    expect(await readdir(directory)).toEqual(['key.json']);
  });

  it('refuses a sealed file with a named error', async () => {
    await writeFile(path, 'sealed bytes');
    await expect(key.load(path)).rejects.toMatchObject({
      message: expect.stringContaining('this SDK cannot open a sealed one') as string,
      name: 'KeyLockedError',
    });
  });
});

describe('T1/key-file-keygen-form', () => {
  it('reads and writes the same bytes, and reads a file with spaces between them', async () => {
    const text = await keygenText();
    await writeFile(path, `\n${text.replaceAll(',', ' , ')}\n`);
    const signer = await key.load(path);
    expect(signer.address).toBe((await signerOf(SEED)).address);
    expect(signer.keyPair.privateKey.extractable).toBe(false);

    const extractable = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(text) as number[]), true);
    await key.save(path, extractable);
    expect(await readFile(path, 'utf8')).toBe(text);
  });

  it('takes every value of a byte, also 255', async () => {
    const signer = await createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(255), true);
    await key.create(path, signer);
    expect(await readFile(path, 'utf8')).toMatch(/^\[255,/);
    expect((await key.load(path)).address).toBe(signer.address);
  });

  it('refuses a signer whose key cannot be read out, before any file is made', async () => {
    const signer = await generateKeyPairSigner();
    await expect(key.create(path, signer)).rejects.toMatchObject({
      message: 'invalid key: it cannot be read out; make it with generateKeyPairSigner(true)',
      name: 'KeyInvalidError',
    });
    await expect(key.save(path, signer)).rejects.toThrow(key.KeyInvalidError);
    expect(await readdir(directory)).toEqual([]);
  });

  it('names an empty and a missing file', async () => {
    await writeFile(path, ' \n');
    await expect(key.load(path)).rejects.toMatchObject({
      message: 'key file holds no key',
      name: 'KeyFileEmptyError',
    });
    await expect(key.load(join(directory, 'none'))).rejects.toThrow(/^reading key file: /);
  });
});

describe('T1/key-file-never-shown', () => {
  it('a good key on a runtime that cannot use it is not called a bad one', async () => {
    const text = await keygenText();
    await writeFile(path, text);
    const refusal = new DOMException(`no Ed25519 for ${text}`, 'NotSupportedError');
    const importKey = vi.spyOn(crypto.subtle, 'importKey').mockRejectedValue(refusal);
    onTestFinished(() => {
      importKey.mockRestore();
    });
    const error: unknown = await key.load(path).catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(key.KeyInvalidError);
    const { cause, message } = error as Error;
    expect(message === 'the key cannot be used here: NotSupportedError').toBe(true);
    expect(cause === undefined).toBe(true);
  });

  const secret = '217,218,219';
  const cases: readonly (readonly [string, (text: string) => string])[] = [
    ['one byte short', (text) => text.replace(/,\d+\]$/, ']')],
    ['a value above 255 that would be right when cut to a byte', (text) => text.replace(/^\[157/, '[413')],
    ['a negative value', (text) => text.replace(/^\[\d+/, '[-1')],
    ['a space inside a value', (text) => text.replace(/^\[157/, '[1 57')],
    ['something before the list', (text) => `[${text}`],
    ['something after the list', (text) => `${text}1`],
    ['a missing value', (text) => text.replace(/^\[\d+/, '[')],
    ['no end', (text) => text.slice(0, -1)],
    ['a wrong public half', (text) => text.replace(/\d+\]$/, (last) => (last === '1]' ? '2]' : '1]'))],
    ['words inside', () => `[${secret},"x"]`],
  ];

  it.each(cases)('%s', async (name, change) => {
    const text = change(await keygenText());
    await writeFile(path, text);
    const error: unknown = await key.load(path).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(key.KeyInvalidError);
    const { cause, message } = error as Error;
    expect(cause).toBeUndefined();
    expect(message).toContain(name === 'a wrong public half' ? 'public half' : 'not a list of 64 bytes');
    expect(message).not.toMatch(/\d{1,3},/);
    expect(message).not.toContain(toHex(fromHex(SEED)).slice(0, 8));
  });
});
