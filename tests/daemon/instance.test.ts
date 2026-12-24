import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { connectDaemon } from '../../src/daemon/daemon.js';
import {
  endpointOf,
  findEndpoint,
  InstanceNotFoundError,
  InvalidTagError,
  listInstances,
  parseTag,
  roleOf,
  stateRoot,
} from '../../src/daemon/instance.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('T1/go/daemon/instance/instance/TestList', () => {
  it('lists the folders with a valid name', async () => {
    const root = await mkdtemp(join(tmpdir(), 'instances-'));
    try {
      for (const name of ['n1', 'c0', 'x9', 'c01']) await mkdir(join(root, name));
      await writeFile(join(root, 'p0'), '');
      expect(await listInstances(root)).toEqual(['c0', 'n1']);
      expect(await listInstances(join(root, 'missing'))).toEqual([]);
      await expect(listInstances(join(root, 'p0'))).rejects.toThrow('reading instance root');
    } finally {
      await rm(root, { recursive: true });
    }
  });
});

describe('T1/go/daemon/instance/instance/TestNewNotFoundError', () => {
  it('says what there is', () => {
    expect(new InstanceNotFoundError('c0', ['n0', 'n1']).message).toBe('instance c0 not found; available: n0, n1');
    expect(new InstanceNotFoundError('c0', []).message).toBe('instance c0 not found; available: none');
  });
});

describe('T1/go/daemon/instance/instance/TestParse', () => {
  it.each(['c0', 'n12', 'p999999999'])('takes %s', (text) => {
    expect(parseTag(text)).toBe(text);
  });

  it.each(['', 'c', 'c01', 'c1000000000', 'x0', 'C0', ' c0', 'c0\n'])('refuses %j', (text) => {
    expect(() => parseTag(text)).toThrow(InvalidTagError);
  });
});

describe('T1/go/daemon/instance/instance/TestStateRoot', () => {
  it.each([
    ['linux', '', '/var/lib/sentinel-dvpn', '/var/lib/sentinel-dvpn/c0/daemon.sock'],
    [
      'darwin',
      '',
      '/Library/Application Support/sentinel-dvpn',
      '/Library/Application Support/sentinel-dvpn/c0/daemon.sock',
    ],
    ['win32', 'data', 'data\\sentinel-dvpn', '\\\\.\\pipe\\ProtectedPrefix\\Administrators\\sentinel-dvpn\\c0'],
    ['win32', '', 'C:\\ProgramData\\sentinel-dvpn', '\\\\.\\pipe\\ProtectedPrefix\\Administrators\\sentinel-dvpn\\c0'],
  ] as const)('%s with %j', (platform, programData, root, endpoint) => {
    vi.stubEnv('ProgramData', programData);
    expect(stateRoot(platform)).toBe(root);
    expect(endpointOf('c0', platform)).toBe(endpoint);
  });
});

describe('T1/go/daemon/instance/instance/TestTag', () => {
  it('knows the role', () => {
    expect((['c0', 'n0', 'p1'] as const).map(roleOf)).toEqual(['client', 'node', 'provider']);
  });
});

describe('T2/find-endpoint', () => {
  const newer = '/run/sentinel-dvpn/c0/daemon.sock';
  const older = '/var/lib/sentinel-dvpn/c0/daemon.sock';
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'endpoint-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true });
  });

  const put = async (path: string): Promise<void> => {
    await mkdir(dirname(root + path), { recursive: true });
    await writeFile(root + path, '');
  };
  const find = (): Promise<string> => findEndpoint('c0', { platform: 'linux', root });

  it.each([
    ['a newer daemon', [newer], newer],
    ['an older daemon', [older], older],
    ['a newer daemon, and a socket that an older one left', [older, newer], newer],
  ])('finds %s', async (_, sockets, wanted) => {
    for (const socket of sockets) await put(socket);
    expect(await find()).toBe(root + wanted);
  });

  it('a folder in /run without a socket does not hide an older daemon', async () => {
    await mkdir(dirname(root + newer), { recursive: true });
    await put(older);
    expect(await find()).toBe(root + older);
  });

  it('a daemon that is set up and does not run is not missing', async () => {
    await mkdir(dirname(root + older), { recursive: true });
    expect(await find()).toBe(root + older);
  });

  it('a daemon that is not set up is missing, and the error names the others', async () => {
    await expect(find()).rejects.toThrow('instance c0 not found; available: none');
    await mkdir(join(root, 'var/lib/sentinel-dvpn/n1'), { recursive: true });
    const error = await find().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(InstanceNotFoundError);
    expect((error as Error).message).toBe('instance c0 not found; available: n1');
  });

  // A link to itself cannot be looked through, and unlike a folder without rights it also stops an administrator.
  it.skipIf(process.platform === 'win32')('a place that it cannot look into counts as there', async () => {
    await put(older);
    await mkdir(join(root, 'run/sentinel-dvpn'), { recursive: true });
    await symlink('c0', join(root, 'run/sentinel-dvpn/c0'));
    expect(await find()).toBe(root + newer);
  });

  it('elsewhere it is the place of endpointOf, and nothing is looked for', async () => {
    const place = '/Library/Application Support/sentinel-dvpn/c0/daemon.sock';
    expect(await findEndpoint('c0', { platform: 'darwin', root })).toBe(root + place);
    expect(await findEndpoint('c0', { platform: 'win32', root })).toBe(endpointOf('c0', 'win32'));
  });

  it('a name that is not known is refused', async () => {
    await expect(findEndpoint('c0', { folder: root } as object)).rejects.toThrow('folder is not known');
  });
});

describe('the options of connectDaemon', () => {
  it('a name that is not known is refused, or a misspelled time limit would be none', () => {
    const options = { defaultTimeout: 5 } as object;
    expect(() => connectDaemon('/nowhere', options)).toThrow('invalid configuration: defaultTimeout is not known');
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('a time limit of %d is refused', (defaultTimeoutMs) => {
    expect(() => connectDaemon('/nowhere', { defaultTimeoutMs })).toThrow('invalid configuration: defaultTimeoutMs ');
  });
});
