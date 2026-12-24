import { readdir, stat } from 'node:fs/promises';

import { checkNames } from '../validate/validate.js';

const PRODUCT_NAME = 'sentinel-dvpn';
const SOCKET_FILE_NAME = 'daemon.sock';
const FIND_NAMES: Readonly<Record<keyof FindOptions, true>> = { platform: true, root: true };
const TAG = /^[cnp](?:0|[1-9][0-9]{0,8})$/;

/** There is no such daemon on this computer. */
export class InstanceNotFoundError extends Error {
  override readonly name = 'InstanceNotFoundError';

  constructor(tag: Tag, available: readonly Tag[], options?: ErrorOptions) {
    super(`instance ${tag} not found; available: ${available.join(', ') || 'none'}`, options);
  }
}

/** The text names no daemon. */
export class InvalidTagError extends Error {
  override readonly name = 'InvalidTagError';

  constructor(text: string, options?: ErrorOptions) {
    super(`invalid instance tag: ${JSON.stringify(text)}`, options);
  }
}

/** Where to look for a daemon. */
export interface FindOptions {
  /** This computer, when it is left out. */
  readonly platform?: NodeJS.Platform;
  /** Put before every folder, for a system that is mounted somewhere else. */
  readonly root?: string;
}

/** What a daemon does. */
export type Role = 'client' | 'node' | 'provider';

/** Names a daemon on this computer: the first letter of its role and a number, for example `c0`. */
export type Tag = `${'c' | 'n' | 'p'}${number}`;

/**
 * Where the daemon listens: a socket file, or a named pipe on Windows. Newer versions of the daemon listen elsewhere on
 * Linux: `findEndpoint` finds both.
 */
export function endpointOf(tag: Tag, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return `\\\\.\\pipe\\ProtectedPrefix\\Administrators\\${PRODUCT_NAME}\\${tag}`;
  return `${stateRoot(platform)}/${tag}/${SOCKET_FILE_NAME}`;
}

/**
 * Finds where the daemon listens. On Linux, newer versions of the daemon have their socket in `/run`: that one is taken
 * when it is there. Otherwise it is the place of `endpointOf`, also for a daemon that is set up and does not run. On
 * other systems it is always that place, and nothing is looked for.
 *
 * To be found is not to answer: a daemon that has ended may leave its socket behind. Look again after the daemon was
 * started or updated, because it may listen elsewhere then.
 */
export async function findEndpoint(tag: Tag, options: FindOptions = {}): Promise<string> {
  checkNames(options, FIND_NAMES);
  const { platform = process.platform, root = '' } = options;
  const known = endpointOf(tag, platform);
  if (platform === 'win32') return known;
  if (platform !== 'linux') return root + known;

  const newer = `${root}/run/${PRODUCT_NAME}/${tag}/${SOCKET_FILE_NAME}`;
  if (await mayExist(newer)) return newer;
  const folder = root + stateRoot(platform);
  if (await mayExist(`${folder}/${tag}`)) return root + known;
  throw new InstanceNotFoundError(tag, await listInstances(folder));
}

/** The daemons that are set up on this computer. */
export async function listInstances(root = stateRoot()): Promise<readonly Tag[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map(({ name }) => name)
      .filter(isTag)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new Error(`reading instance root: ${(error as Error).message}`, { cause: error });
  }
}

/** Reads the tag of a daemon on this computer. */
export function parseTag(text: string): Tag {
  if (!isTag(text)) throw new InvalidTagError(text);
  return text;
}

/** Tells what a daemon does from its tag. */
export function roleOf(tag: Tag): Role {
  if (tag.startsWith('c')) return 'client';
  return tag.startsWith('n') ? 'node' : 'provider';
}

/** The folder that holds the folders of all daemons. */
export function stateRoot(platform: NodeJS.Platform = process.platform): string {
  if (platform === 'darwin') return `/Library/Application Support/${PRODUCT_NAME}`;
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty variable counts as none
  if (platform === 'win32') return `${process.env['ProgramData'] || 'C:\\ProgramData'}\\${PRODUCT_NAME}`;
  return `/var/lib/${PRODUCT_NAME}`;
}

function isTag(text: string): text is Tag {
  return TAG.test(text);
}

/** Only what is surely missing counts as missing: without the right to look, the call that follows names the cause. */
async function mayExist(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code !== 'ENOENT' && code !== 'ENOTDIR';
  }
}
