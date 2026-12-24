// A real client daemon finds the key that the SDK wrote, and the SDK finds the daemon: by its folder and its socket.
// No wallet, and no payment. The daemon sees folders of its own in place of /var/lib, /run and /etc/group, so nothing
// of this computer is changed. It needs root, and runs in the network namespace of tools/test-daemon.sh.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import { generateKeyPairSigner } from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Code, ConnectError, connectDaemon, type Daemon } from '../../src/daemon/daemon.js';
import {
  endpointOf,
  findEndpoint,
  InstanceNotFoundError,
  listInstances,
  parseTag,
  roleOf,
  stateRoot,
} from '../../src/daemon/instance.js';
import { create, save } from '../../src/key/key.js';
import { DAEMON_FILE } from '../support/daemon-lab.js';
import { PROGRAM } from '../support/live.js';

const START_TRIES = 90;
const TAG = parseTag('c7');
/** $1: the folders of the daemons; $2: where they belong; $3: the groups; then the program and its arguments. */
const IN_ITS_OWN_FOLDERS = `set -e
mount --make-rprivate /
mount -t tmpfs none /var/lib
mount -t tmpfs none /run
mkdir -p "$2"
mount --bind "$1" "$2"
mount --bind "$3" /etc/group
shift 3
exec "$@"`;

let child: ChildProcess | undefined;
let root: string;

const run = (...command: string[]): string =>
  execFileSync(DAEMON_FILE ?? '', ['--home', join(root, TAG), '--instance', TAG, ...command], { encoding: 'utf8' });

/** Looks for the daemon whose folders are under `seen`, again and again while it starts, until it answers. */
async function found(daemon: ChildProcess, seen: string): Promise<{ readonly api: Daemon; readonly endpoint: string }> {
  for (let tries = 0; ; tries += 1) {
    let api: Daemon | undefined;
    try {
      const endpoint = await findEndpoint(TAG, { root: seen });
      api = connectDaemon(endpoint, { defaultTimeoutMs: 5_000 });
      await api.daemon.getVersion({});
      return { api, endpoint: endpoint.slice(seen.length) };
    } catch (error) {
      api?.close();
      const isMissing = error instanceof InstanceNotFoundError || ConnectError.from(error).code === Code.Unavailable;
      if (!isMissing || daemon.exitCode !== null || tries === START_TRIES) throw error;
    }
    await wait(1_000);
  }
}

describe.skipIf(DAEMON_FILE === undefined)('T7/daemon-folders', { timeout: 120_000 }, () => {
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'sentinel-folders-'));
  });

  afterAll(async () => {
    if (child?.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), wait(15_000)]);
      child.kill('SIGKILL');
    }
    rmSync(root, { force: true, recursive: true });
  });

  it('the daemon takes the key files that create and save wrote', async () => {
    const [first, second] = [await generateKeyPairSigner(true), await generateKeyPairSigner(true)];
    const file = join(root, TAG, 'keys', 'operator.json');
    await create(file, first);
    const made = JSON.parse(run('init', '--owner', first.address, '--plain-key')) as Record<string, unknown>;
    expect(made).toMatchObject({ public_key: first.address, role: roleOf(TAG), tag: TAG });

    await save(file, second);
    const shown = run('key', 'show', 'operator');
    expect(shown).toContain(second.address);
    expect(shown).not.toContain(first.address);
    expect(await listInstances(root)).toEqual([TAG]);
  });

  it('is found by its tag, and answers there, whichever version it is', async () => {
    const config = join(root, TAG, 'config.toml');
    // The resolver of the system is one for all namespaces.
    writeFileSync(config, readFileSync(config, 'utf8').replace(/(dns_backend = )['"]\w+['"]/, "$1'none'"));
    const groups = join(root, 'groups');
    writeFileSync(groups, `${readFileSync('/etc/group', 'utf8').trimEnd()}\nsentinel-dvpn:x:61234:\n`);

    const daemon = [DAEMON_FILE ?? '', '--instance', TAG, 'run'];
    const inside = ['-c', IN_ITS_OWN_FOLDERS, 'sh', root, stateRoot(), groups, ...daemon];
    child = spawn('unshare', ['--mount', 'sh', ...inside], { stdio: ['ignore', 'inherit', 'inherit'] });
    // `unshare`, the shell and the daemon are one process after another, so its folders are seen from here.
    const seen = `/proc/${String(child.pid)}/root`;
    const { api, endpoint } = await found(child, seen);
    try {
      const isOlder = endpoint === endpointOf(TAG);
      process.stdout.write(`the socket is in ${isOlder ? 'the state folder, as endpointOf says' : '/run'}\n`);
      if (!isOlder) expect(endpoint).toBe(`/run/sentinel-dvpn/${TAG}/daemon.sock`);
      const { version } = await api.daemon.getVersion({});
      expect(version).toMatchObject({ network: 'devnet', programId: PROGRAM });
      expect(await listInstances(seen + stateRoot())).toEqual([TAG]);
      expect((await api.client.listSessions({})).sessions).toEqual([]);
    } finally {
      api.close();
    }
  });
});
