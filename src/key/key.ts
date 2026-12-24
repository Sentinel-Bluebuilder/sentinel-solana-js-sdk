import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import {
  createKeyPairSignerFromBytes,
  isSolanaError,
  SOLANA_ERROR__KEYS__PUBLIC_KEY_MUST_MATCH_PRIVATE_KEY,
  type KeyPairSigner,
} from '@solana/kit';

import { wrapError } from '../core/wrap-error.js';

const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;
const KEY_BYTES = 64;
const MAX_BYTE = 255;
const SEED_BYTES = 32;
const TEMPORARY_NAME_BYTES = 8;

/** There is a file at this path already. A key is never overwritten by `create`. */
export class KeyExistsError extends Error {
  override readonly name = 'KeyExistsError';

  constructor(path: string, options?: ErrorOptions) {
    super(`key file already exists: ${path}`, options);
  }
}

/** The key file is empty. */
export class KeyFileEmptyError extends Error {
  override readonly name = 'KeyFileEmptyError';

  constructor(options?: ErrorOptions) {
    super('key file holds no key', options);
  }
}

/** The key file is sealed with a passphrase. This SDK reads only the open form of `solana-keygen`. */
export class KeyLockedError extends Error {
  override readonly name = 'KeyLockedError';

  constructor(options?: ErrorOptions) {
    super('key file is sealed, or is not a solana-keygen file; this SDK cannot open a sealed one', options);
  }
}

/** The text or the key cannot be used. The message never shows any part of the key. */
export class KeyInvalidError extends Error {
  override readonly name = 'KeyInvalidError';

  constructor(detail: string, options?: ErrorOptions) {
    super(`invalid key: ${detail}`, options);
  }
}

/** Writes a key to a new file in the form of `solana-keygen`. The key must have been made extractable. */
export async function create(path: string, signer: KeyPairSigner): Promise<void> {
  const content = await encode(signer);
  await makeDirectory(path);

  let file: FileHandle;
  try {
    file = await open(path, 'wx', FILE_MODE);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') throw new KeyExistsError(path);
    throw wrapError('creating key file', error);
  }
  await writeAndClose({ content, file, path });
  try {
    await syncDirectory(path);
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
}

/** Reads a key file of `solana-keygen`. The key cannot be read out of the signer again. */
export async function load(path: string): Promise<KeyPairSigner> {
  let text: string;
  try {
    text = (await readFile(path, 'utf8')).trim();
  } catch (error) {
    throw wrapError('reading key file', error);
  }
  if (text === '') throw new KeyFileEmptyError();
  if (!text.startsWith('[')) throw new KeyLockedError();

  const bytes = parseBytes(text);
  try {
    return await createKeyPairSignerFromBytes(bytes);
  } catch (error) {
    if (isSolanaError(error, SOLANA_ERROR__KEYS__PUBLIC_KEY_MUST_MATCH_PRIVATE_KEY)) {
      throw new KeyInvalidError('the public half does not belong to the secret half');
    }
    // eslint-disable-next-line preserve-caught-error -- its text comes from the runtime, which was given the key
    throw new Error(`the key cannot be used here: ${(error as Error).name}`);
  } finally {
    bytes.fill(0);
  }
}

/** Writes a key to a file in the form of `solana-keygen`, in place of one that is there, in one step. */
export async function save(path: string, signer: KeyPairSigner): Promise<void> {
  const content = await encode(signer);
  await makeDirectory(path);

  const suffix = randomBytes(TEMPORARY_NAME_BYTES).toString('hex');
  const temporary = join(dirname(path), `.${basename(path)}.${suffix}`);
  let file: FileHandle;
  try {
    file = await open(temporary, 'wx', FILE_MODE);
  } catch (error) {
    throw wrapError('creating temporary key file', error);
  }
  await writeAndClose({ content, file, path: temporary });
  try {
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw wrapError('renaming key file', error);
  }
  await syncDirectory(path);
}

async function encode({ keyPair }: KeyPairSigner): Promise<string> {
  if (!keyPair.privateKey.extractable) {
    throw new KeyInvalidError('it cannot be read out; make it with generateKeyPairSigner(true)');
  }
  // The secret half is the end of the PKCS #8 form.
  const secret = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)).slice(-SEED_BYTES);
  const publicHalf = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  return JSON.stringify([...secret, ...publicHalf]);
}

async function makeDirectory(path: string): Promise<void> {
  try {
    await mkdir(dirname(path), { mode: DIRECTORY_MODE, recursive: true });
  } catch (error) {
    throw wrapError('creating key directory', error);
  }
}

function parseBytes(text: string): Uint8Array {
  // Not JSON.parse: its error quotes the text, and here the text is the key.
  const items = /^\[([\d\s,]*)\]$/.exec(text)?.[1]?.split(',') ?? [];
  const numbers = items.map((item) => (/^\s*\d{1,3}\s*$/.test(item) ? Number(item) : Infinity));
  if (numbers.length !== KEY_BYTES || numbers.some((number) => number > MAX_BYTE)) {
    throw new KeyInvalidError(`the file is not a list of ${String(KEY_BYTES)} bytes`);
  }
  return Uint8Array.from(numbers);
}

/** Puts the name of the file on the disk. Without it a power cut can take a file away that was written in full. */
async function syncDirectory(path: string): Promise<void> {
  if (process.platform === 'win32') return; // it cannot sync a folder

  try {
    const directory = await open(dirname(path), 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } catch (error) {
    // Some file systems cannot do it either.
    if (error instanceof Error && 'code' in error && (error.code === 'EINVAL' || error.code === 'ENOTSUP')) return;
    throw wrapError('syncing key directory', error);
  }
}

/** Leaves either the whole file or none. */
async function writeAndClose({
  content,
  file,
  path,
}: {
  readonly content: string;
  readonly file: FileHandle;
  readonly path: string;
}): Promise<void> {
  try {
    try {
      await file.writeFile(content);
      await file.sync();
    } finally {
      await file.close();
    }
  } catch (error) {
    await rm(path, { force: true });
    throw wrapError('writing key file', error);
  }
}
