// T13/secret-scan: looks for keys, tokens, personal addresses and local paths. It names the place, never the value.
//
//   node tools/secret-scan.mjs source     files that git has or would take
//   node tools/secret-scan.mjs package    what `npm pack` would send, after `npm run build`
//   node tools/secret-scan.mjs history    every line that a commit ever added, and who wrote the commits
//   node tools/secret-scan.mjs            all three
//   node tools/secret-scan.mjs --selftest one bad sample for each pattern, and good ones
//
// A signature is as long as a key. What tells them apart: the second half of a key is the public key of its first half.
// A seed alone, 32 bytes, looks like any address or checksum: this tool cannot see one.
// Exit 1 on any find. A sample that has to stay is allowed by its SHA-256, so the list says nothing by itself.
import { execFileSync, execSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const MAX_BYTES = 512 * 1024 * 1024;

/** SHA-256 of a value that is no secret → why. */
const ALLOWED = new Map([
  ['17b36c61c327b0a1d90dc58a3dacc612ebf456631f33e9c756b4a5257c765972', 'the made-up key of the test of redaction'],
  ['b1cbc5f347543a03701354923cd95344068142e4aa08c74d259fbfe7c62984fc', 'the home folder on GitHub Actions; a public build wrote it into the program'],
]);

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** What stands before the 32 bytes of a seed in the PKCS #8 form. */
const SEED_HEAD = Buffer.from('302e020100300506032b657004220420', 'hex');

const publicHalfOf = (seed) => {
  const key = createPrivateKey({ format: 'der', key: Buffer.concat([SEED_HEAD, seed]), type: 'pkcs8' });
  return createPublicKey(key).export({ format: 'der', type: 'spki' }).subarray(-32);
};
const isKey = (bytes) => bytes.length === 64 && publicHalfOf(bytes.subarray(0, 32)).equals(bytes.subarray(32));
const isMail = (text) => !/@(?:users\.noreply\.github\.com|(?:[\w-]+\.)*example(?:\.(?:com|org|net))?)$/i.test(text);

/** Name → pattern, and what a match has to be on top of it. */
const PATTERNS = {
  'a private key in PEM form': [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  'a token': [
    /\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|npm_\w{30,}|sk-[\w-]{20,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,})/g,
  ],
  'an address with a key in it': [/[?&](?:api[-_]?key|token|access_token)=[\w-]{8,}/gi],
  'an address with a password': [/\bhttps?:\/\/[^\s/:@'"`]+:[^\s/@'"`]+@/g],
  'a key as numbers': [
    /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*,?\s*\]/g,
    (text) => isKey(Buffer.from(text.match(/\d+/g).map(Number))),
  ],
  'a key in hexadecimal': [/(?<![0-9A-Fa-f])[0-9A-Fa-f]{128}(?![0-9A-Fa-f])/g, (text) => isKey(Buffer.from(text, 'hex'))],
  'a key in base58': [/(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{64,88}(?![A-Za-z0-9])/g, (text) => isKey(fromBase58(text))],
  'a mail address': [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g, isMail],
  'a local path': [/\b[A-Z]:[\\/]{1,2}Users[\\/]|(?<![\w.])\/(?:home|Users)\/[\w.-]+|\bAppData\b/g],
};

const hash = (text) => createHash('sha256').update(text).digest('hex');
const git = (...command) => execFileSync('git', command, { encoding: 'utf8', maxBuffer: MAX_BYTES });

function fromBase58(text) {
  let number = 0n;
  for (const letter of text) number = number * 58n + BigInt(ALPHABET.indexOf(letter));
  const digits = number === 0n ? '' : number.toString(16);
  const zeros = Buffer.alloc(/^1*/.exec(text)[0].length);
  return Buffer.concat([zeros, Buffer.from(digits.padStart(digits.length + (digits.length % 2), '0'), 'hex')]);
}

function toBase58(bytes) {
  let text = '';
  for (let number = BigInt(`0x${bytes.toString('hex')}`); number > 0n; number /= 58n) {
    text = ALPHABET[Number(number % 58n)] + text;
  }
  return '1'.repeat(bytes.findIndex((byte) => byte !== 0)) + text;
}

/** What stands in a text: { name, index, sum }. */
function finds(text) {
  const found = [];
  for (const [name, [pattern, isReal = () => true]] of Object.entries(PATTERNS)) {
    for (const { 0: value, index } of text.matchAll(pattern)) {
      const sum = hash(value);
      if (isReal(value) && !ALLOWED.has(sum)) found.push({ index, name, sum });
    }
  }
  return found;
}

/** The checksums of the lock file are base64 and can look like anything. */
function textOf(path) {
  const text = readFileSync(path, 'utf8');
  return path.endsWith('package-lock.json') ? text.replace(/(?<="integrity": ")[^"]*/g, '') : text;
}

function scanFiles(paths) {
  const found = [];
  for (const path of paths) {
    const text = textOf(path);
    for (const { index, name, sum } of finds(text)) {
      found.push(`${path}:${text.slice(0, index).split('\n').length}: ${name} (${sum.slice(0, 12)})`);
    }
  }
  return found;
}

const SCANS = {
  history: () => {
    const found = [];
    for (const mail of new Set(git('log', '--all', '--format=%ae%n%ce').split('\n').filter(Boolean))) {
      if (isMail(mail)) found.push('an author or committer with a mail address of their own');
    }

    let commit = '';
    let path = '';
    let added = [];
    const close = () => {
      if (path !== 'package-lock.json') {
        for (const { name, sum } of finds(added.join('\n'))) found.push(`${commit} ${path}: ${name} (${sum.slice(0, 12)})`);
      }
      added = [];
    };
    // The message of a commit is public too. A separator that no line of a file can have starts each commit.
    for (const line of git('log', '--all', '-p', '-U0', '--no-color', '--no-ext-diff', '--format=%x00%h%n%B').split('\n')) {
      if (line.startsWith('\0')) {
        close();
        commit = line.slice(1);
        path = 'message';
      } else if (line.startsWith('+++ ')) {
        close();
        path = line.slice('+++ b/'.length);
      } else if (path === 'message') added.push(line);
      else if (line.startsWith('+')) added.push(line.slice(1));
    }
    close();
    return [...new Set(found)];
  },
  package: () => {
    if (!existsSync('dist')) throw new Error('there is no dist: run npm run build first');
    // On Windows npm is a script, which only a shell can start.
    const [packed] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { encoding: 'utf8' }));
    return scanFiles(packed.files.map(({ path }) => path));
  },
  source: () => {
    const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
    return scanFiles(paths.filter((path) => existsSync(path)));
  },
};

function selftest() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const key = Buffer.concat([seed, publicHalfOf(seed)]);
  // As long as a key, like a signature.
  const other = Buffer.from(key.map((byte, index) => (index === 63 ? byte ^ 1 : byte)));
  // Put together here, or the scan of the source would find them.
  const bad = {
    'a private key in PEM form': `${'-'.repeat(5)}BEGIN PRIVATE KEY${'-'.repeat(5)}`,
    'a token': `${'ghp'}_${'a1B2'.repeat(9)}`,
    'an address with a key in it': `https://rpc.example/?${'api-key'}=0123456789`,
    'an address with a password': `https://user:${'secret'}@rpc.example`,
    'a key as numbers': `[${[...key].join(', ')}]`,
    'a key in base58': toBase58(key),
    'a key in hexadecimal': key.toString('hex'),
    'a mail address': ['someone', 'mail.test'].join('@'),
    'a local path': ['C:', 'Users', 'someone'].join('\\'),
  };
  const good = [
    'someone@users.noreply.github.com', 'git@v7.0.1', `[${[...other].join(', ')}]`, other.toString('hex'), toBase58(other)];
  let failed = 0;
  const check = (label, isGood) => {
    console.log(`${isGood ? 'ok    ' : 'FAILED'} ${label}`);
    if (!isGood) failed += 1;
  };
  for (const name of Object.keys(PATTERNS)) {
    check(name, finds(`x = ${bad[name]};`).some((found) => found.name === name));
  }
  good.forEach((text, index) => check(`passes: sample ${index + 1}`, finds(text).length === 0));
  return failed;
}

const [what] = process.argv.slice(2);
if (what === '--selftest') {
  process.exitCode = selftest() > 0 ? 1 : 0;
} else {
  const names = what === undefined ? Object.keys(SCANS) : [what];
  for (const name of names) {
    if (!(name in SCANS)) throw new Error(`give ${Object.keys(SCANS).join(', ')} or nothing`);
    const found = SCANS[name]();
    for (const line of found) console.log(`${name}: ${line}`);
    console.log(`${name}: ${found.length === 0 ? 'nothing found' : `${found.length} finds`}`);
    if (found.length > 0) process.exitCode = 1;
  }
}
