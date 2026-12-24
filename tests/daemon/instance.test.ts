import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { connectDaemon } from '../../src/daemon/daemon.js';
import {
  endpointOf,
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

describe('the options of connectDaemon', () => {
  it('a name that is not known is refused, or a misspelled time limit would be none', () => {
    const options = { defaultTimeout: 5 } as object;
    expect(() => connectDaemon('/nowhere', options)).toThrow('invalid configuration: defaultTimeout is not known');
  });
});
