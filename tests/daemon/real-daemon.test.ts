// A real client daemon is found by its tag and answers there. Every key is made here and holds nothing, and nothing is
// paid. It writes to the folders of the system and needs root, so it is for a computer that is thrown away afterwards: it
// runs only where SENTINEL_LIVE_DAEMON names the program, and not where a daemon is set up already.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { generateKeyPairSigner } from '@solana/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { Code, ConnectError, connectDaemon, type Daemon } from '../../src/daemon/daemon.js';
import {
  endpointOf,
  findEndpoint,
  InstanceNotFoundError,
  listInstances,
  parseTag,
  roleOf,
  stateRoot,
  type FindOptions,
  type Tag,
} from '../../src/daemon/instance.js';
import { create } from '../../src/key/key.js';
import { PROGRAM_ID } from '../support/chain.js';

const DAEMON = process.env['SENTINEL_LIVE_DAEMON'];
const START_TRIES = 45;
const STOP_MS = 15_000;
// Written out: what the SDK says about the folders is compared with them, and they are deleted.
const RUN_FOLDER = '/run/sentinel-dvpn';
const STATE_FOLDER = '/var/lib/sentinel-dvpn';
/** The name servers of the computer stay as they are. */
const ENVIRONMENT = { ...process.env, SENTINEL_DVPND_NETWORK_DNS_BACKEND: 'none' };

let child: ChildProcess | undefined;
let isOurs = false;
let root: string;

const hasEnded = ({ exitCode, signalCode }: ChildProcess): boolean => exitCode !== null || signalCode !== null;

/** Makes a key, and sets a client daemon up that belongs to it. */
async function setUp(tag: Tag, folder: string, ...home: string[]): Promise<Record<string, unknown>> {
  const key = await generateKeyPairSigner(true);
  await create(join(folder, 'keys', 'operator.json'), key);
  const command = [...home, '--instance', tag, 'init', '--owner', key.address, '--plain-key'];
  const made = JSON.parse(execFileSync(DAEMON ?? '', command, { encoding: 'utf8', env: ENVIRONMENT })) as Record<
    string,
    unknown
  >;
  expect(made).toMatchObject({ dir: folder, public_key: key.address });
  return made;
}

/** Starts the daemon, and looks for it until it answers. */
async function start(
  tag: Tag,
  options: FindOptions,
  ...home: string[]
): Promise<{ readonly api: Daemon; readonly endpoint: string }> {
  const daemon = spawn(DAEMON ?? '', [...home, '--instance', tag, 'run'], {
    env: ENVIRONMENT,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  child = daemon;
  for (let tries = 1; ; tries += 1) {
    const endpoint = await findEndpoint(tag, options);
    const api = connectDaemon(endpoint, { defaultTimeoutMs: 5_000 });
    try {
      await api.daemon.getVersion({});
      return { api, endpoint };
    } catch (error) {
      api.close();
      const isStarting = ConnectError.from(error).code === Code.Unavailable && !hasEnded(daemon);
      if (!isStarting || tries === START_TRIES) throw error;
    }
    await wait(1_000);
  }
}

async function stop(): Promise<void> {
  const daemon = child;
  child = undefined;
  if (daemon === undefined || hasEnded(daemon)) return;
  const ended = once(daemon, 'exit');
  daemon.kill('SIGTERM');
  await Promise.race([ended, wait(STOP_MS)]);
  // Does nothing when it has ended by now.
  daemon.kill('SIGKILL');
  await ended;
}

describe.skipIf(DAEMON === undefined)('T7/daemon-found', { timeout: 120_000 }, () => {
  beforeAll(() => {
    // Somebody's daemon would lose its key at the end.
    if (existsSync(STATE_FOLDER)) throw new Error(`${STATE_FOLDER} is there already: this test would delete it`);
    isOurs = true;
    root = mkdtempSync(join(tmpdir(), 'daemon-'));
  });

  afterEach(stop);

  afterAll(() => {
    if (!isOurs) return;
    for (const folder of [root, RUN_FOLDER, STATE_FOLDER]) rmSync(folder, { force: true, recursive: true });
  });

  it('with a home of its own, its socket is where endpointOf says', async () => {
    const tag = parseTag('c8');
    const home = join(root, STATE_FOLDER, tag);
    await setUp(tag, home, '--home', home);
    expect(await listInstances(join(root, STATE_FOLDER))).toEqual([tag]);

    const { api, endpoint } = await start(tag, { root }, '--home', home);
    try {
      expect(endpoint).toBe(join(home, 'daemon.sock'));
      expect(endpoint).toBe(root + endpointOf(tag));
      expect((await api.daemon.getVersion({})).version).toMatchObject({ network: 'devnet', programId: PROGRAM_ID });
    } finally {
      api.close();
    }
  });

  it('in the folders of the system it is found by its tag alone', async () => {
    const made = await setUp('c7', join(STATE_FOLDER, 'c7'));
    const tag = parseTag(String(made['tag']));
    expect(tag).toBe('c7');
    expect(made).toMatchObject({ dir: `${stateRoot()}/${tag}`, role: roleOf(tag) });
    expect(await listInstances()).toEqual([tag]);

    const { api, endpoint } = await start(tag, {});
    try {
      process.stdout.write(`the socket is in ${endpoint.startsWith(RUN_FOLDER) ? '/run' : 'the state folder'}\n`);
      expect((await api.client.listSessions({})).sessions).toEqual([]);
    } finally {
      api.close();
    }

    await stop();
    // Set up is not missing, also when nobody answers.
    const silent = connectDaemon(await findEndpoint(tag), { defaultTimeoutMs: 5_000 });
    const error = await silent.daemon.getVersion({}).catch((reason: unknown) => reason);
    silent.close();
    expect(error).toBeInstanceOf(ConnectError);
    expect((error as ConnectError).code).toBe(Code.Unavailable);
  });

  it('another one is missing, and the error names the one that is there', async () => {
    const error = await findEndpoint('c9').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(InstanceNotFoundError);
    expect((error as Error).message).toBe('instance c9 not found; available: c7');
  });
});
