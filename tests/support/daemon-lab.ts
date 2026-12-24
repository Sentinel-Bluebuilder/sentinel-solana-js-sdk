// Real Go daemons on this computer. SENTINEL_DVPND names the program, which the workflow build-daemon makes from the
// public source. A node needs Linux, root and WireGuard.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

import type { Address } from '@solana/kit';

import { Code, ConnectError, connectDaemon, type Daemon } from '../../src/daemon/daemon.js';

const OWNER_ONLY = 0o600;
const START_MS = 90_000;
const STOP_MS = 15_000;

export const DAEMON_FILE = process.env['SENTINEL_DVPND'];

interface LabOptions {
  readonly keyFile: string;
  readonly more: readonly string[];
  /** The network namespace that the daemon runs in; without it, the one of the test. */
  readonly namespace?: string | undefined;
  readonly owner: Address;
}

/** A daemon with a state folder of its own. The key file of the test wallet is its operator key. */
export class LabDaemon {
  readonly api: Daemon;
  readonly #folder: string;
  readonly #namespace: string | undefined;
  readonly #tag: string;
  #process: ChildProcess | undefined;

  constructor(tag: string, { keyFile, more, namespace, owner }: LabOptions) {
    this.#namespace = namespace;
    this.#folder = mkdtempSync(join(tmpdir(), 'sentinel-lab-'));
    this.#tag = tag;
    mkdirSync(join(this.#folder, 'keys'), { mode: 0o700 });
    writeFileSync(join(this.#folder, 'keys', 'operator.json'), readFileSync(keyFile), { mode: OWNER_ONLY });
    this.#run('init', '--owner', owner, '--plain-key', ...more);
    const path = join(this.#folder, 'config.toml');
    // The speed test would load the line for minutes. And every amount is worth a redemption here.
    const config = readFileSync(path, 'utf8')
      .replace(/(speedtest\]\s+enabled = )true/, '$1false')
      // A namespace has a network of its own, but the resolver of the system is one for all.
      .replace(/(dns_backend = )['"]\w+['"]/, "$1'none'")
      .replace(/(threshold_base_units = )\d+/, (_, name: string) => `${name}1`);
    if (/dns_backend = (?!'none')/.test(config))
      throw new Error('the daemon would change the resolver of this computer');
    writeFileSync(path, config);
    this.api = connectDaemon(join(this.#folder, 'daemon.sock'), { defaultTimeoutMs: 60_000 });
  }

  /** What the daemon calls itself on the chain. */
  get id(): Uint8Array {
    const found = /^\s*id = ['"]([0-9a-f]{64})['"]/m.exec(readFileSync(join(this.#folder, 'config.toml'), 'utf8'));
    return Uint8Array.from(Buffer.from(found?.[1] ?? '', 'hex'));
  }

  /** The last lines that the daemon wrote. */
  get log(): string {
    return readFileSync(this.#logPath, 'utf8').split('\n').slice(-15).join('\n');
  }

  get #arguments(): string[] {
    return ['--home', this.#folder, '--instance', this.#tag];
  }

  get #logPath(): string {
    return join(this.#folder, 'daemon.log');
  }

  /** Starts the daemon and waits until it answers. */
  async start(...more: string[]): Promise<void> {
    const program = [DAEMON_FILE ?? '', ...this.#arguments, 'run', ...more];
    // `ip` becomes the daemon, so the signals of `stop` reach it.
    const [file = '', ...rest] =
      this.#namespace === undefined ? program : ['ip', 'netns', 'exec', this.#namespace, ...program];
    const child = spawn(file, rest, { stdio: ['ignore', 'pipe', 'pipe'] });
    this.#process = child;
    const log = createWriteStream(this.#logPath);
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    const end = Date.now() + START_MS;
    while (Date.now() < end && child.exitCode === null) {
      try {
        await this.api.daemon.getVersion({});
        return;
      } catch (error) {
        if (ConnectError.from(error).code !== Code.Unavailable) throw error;
      }
      await wait(1_000);
    }
    throw new Error(`the daemon ${this.#tag} does not start:\n${this.log}`);
  }

  async stop(): Promise<void> {
    this.api.close();
    const child = this.#process;
    if (child?.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), wait(STOP_MS)]);
      // Does nothing when it has ended by now.
      child.kill('SIGKILL');
    }
    rmSync(this.#folder, { force: true, recursive: true });
  }

  #run(...command: string[]): void {
    execFileSync(DAEMON_FILE ?? '', [...this.#arguments, ...command], { stdio: ['ignore', 'pipe', 'inherit'] });
  }
}
