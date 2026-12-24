import type * as FileSystem from 'node:fs/promises';
import { mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { generateKeyPairSigner } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as key from '../../src/key/key.js';

/** What reached the disk, in order, and the error that the sync of a folder gives. */
const disk = vi.hoisted(() => ({
  fault: undefined as Error | undefined,
  folder: '',
  full: undefined as Error | undefined,
  steps: [] as string[],
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FileSystem>();
  return {
    ...real,
    open: async (path: string, flags: string, mode?: number) => {
      const file = await real.open(path, flags, mode);
      const sync = file.sync.bind(file);
      const { full } = disk;
      if (full) {
        file.writeFile = async () => {
          await file.write('[1,2,');
          throw full;
        };
      }
      file.sync = async () => {
        const isFolder = path === disk.folder;
        disk.steps.push(isFolder ? 'folder' : 'file');
        if (isFolder && disk.fault) throw disk.fault;
        await sync();
      };
      return file;
    },
    rename: async (from: string, to: string) => {
      disk.steps.push('rename');
      await real.rename(from, to);
    },
  };
});

// Windows cannot sync a folder.
const isWindows = process.platform === 'win32';
const folderStep = isWindows ? [] : ['folder'];
const faultOf = (code: string): Error => Object.assign(new Error(`${code}: made up`), { code });
let path: string;

beforeEach(async () => {
  path = join(await mkdtemp(join(tmpdir(), 'key-')), 'key.json');
  Object.assign(disk, { fault: undefined, full: undefined, folder: dirname(path), steps: [] });
});

afterEach(async () => {
  await rm(dirname(path), { force: true, recursive: true });
});

describe('T1/go/diskfile/diskfile/TestWritesNeverEmptyTheOldFile', () => {
  it.skipIf(isWindows)('whoever has the old file open still reads it whole', async () => {
    const [first, second] = [await generateKeyPairSigner(true), await generateKeyPairSigner(true)];
    await key.save(path, first);
    const old = await open(path, 'r');
    try {
      const before = await old.readFile('utf8');
      await key.save(path, second);
      const { buffer } = await old.read(Buffer.alloc(before.length), 0, before.length, 0);
      expect(buffer.toString('utf8') === before).toBe(true);
    } finally {
      await old.close();
    }
    expect((await key.load(path)).address).toBe(second.address);
    expect(await readdir(dirname(path))).toEqual([basename(path)]);
  });
});

describe('a disk that is full', () => {
  it('leaves no part of a new key', async () => {
    disk.full = faultOf('ENOSPC');
    await expect(key.create(path, await generateKeyPairSigner(true))).rejects.toThrow(/^writing key file: ENOSPC/);
    expect(await readdir(dirname(path))).toEqual([]);
  });

  it('leaves the old key as it was, and no part of the new one', async () => {
    const old = await generateKeyPairSigner(true);
    await key.save(path, old);
    disk.full = faultOf('ENOSPC');
    await expect(key.save(path, await generateKeyPairSigner(true))).rejects.toThrow(/^writing key file: ENOSPC/);
    expect((await key.load(path)).address).toBe(old.address);
    expect(await readdir(dirname(path))).toEqual([basename(path)]);
  });
});

describe('T1/go/diskfile/diskfile/TestSyncDir', () => {
  it('a saved key is on the disk before it takes the place of the old one, and its name before the answer', async () => {
    await key.save(path, await generateKeyPairSigner(true));
    expect(disk.steps).toEqual(['file', 'rename', ...folderStep]);
  });

  it('a new key and its name are on the disk before the answer', async () => {
    await key.create(path, await generateKeyPairSigner(true));
    expect(disk.steps).toEqual(['file', ...folderStep]);
  });

  it.each(['EINVAL', 'ENOTSUP'])('a file system that cannot sync a folder is no error: %s', async (code) => {
    disk.fault = faultOf(code);
    const signer = await generateKeyPairSigner(true);
    await key.save(path, signer);
    expect((await key.load(path)).address).toBe(signer.address);
  });

  it.skipIf(isWindows)('says so when the name may not be on the disk', async () => {
    disk.fault = faultOf('EIO');
    const signer = await generateKeyPairSigner(true);
    await expect(key.create(path, signer)).rejects.toThrow(/^syncing key directory: EIO/);
    // Nothing is left, so the caller can try again.
    expect(await readdir(dirname(path))).toEqual([]);

    // The old key is gone by then, so the new one has to stay.
    await expect(key.save(path, signer)).rejects.toThrow(/^syncing key directory: EIO/);
    expect((await key.load(path)).address).toBe(signer.address);
  });
});
