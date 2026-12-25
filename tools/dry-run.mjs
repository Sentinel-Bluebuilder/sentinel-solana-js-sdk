// A release as far as it goes without publishing. Between the two steps the archive is installed as an app would do it.
//
//   node tools/dry-run.mjs pack <folder>   packs the last commit twice, from two copies; both have to be equal
//   (in the folder: npm install ./package.tgz typescript @types/node, and later the three optional peers of ./daemon)
//   node tools/dry-run.mjs look <folder>   what was installed: its files, its list of parts, each entry point, its types
//   node tools/dry-run.mjs selftest        the comparison of files
//
// ./daemon is looked at when its peers are installed; the last line names what was looked at.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ARCHIVE = 'package.tgz';
const PARTS = 'parts.cdx.json';
const PEER = '@connectrpc/connect';
/** These entry points need Node, so a page does not import them. */
const ONLY_NODE = ['./daemon', './keys', './node-transport'];
const TSC = join('node_modules', 'typescript', 'bin', 'tsc');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function run(command, args, cwd) {
  const { error, status, stderr, stdout } = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (error) throw error;
  if (status !== 0) throw new Error(`${command} ${args.join(' ')}: ${stdout}${stderr}`);
  return stdout;
}

/** What is different between two sets of files, each `path -> checksum`. */
export function differences(is, wanted) {
  const found = [];
  for (const [path, sum] of wanted) {
    if (!is.has(path)) found.push(`${path}: missing`);
    else if (is.get(path) !== sum) found.push(`${path}: other bytes`);
  }
  for (const path of is.keys()) if (!wanted.has(path)) found.push(`${path}: not expected`);
  return found;
}

function stopOn(found, what) {
  if (found.length > 0) throw new Error(`${what}:\n  ${found.slice(0, 20).join('\n  ')}`);
}

// ─── Pack ───

/** One archive from a fresh copy of the last commit. Only the installed tools are shared. */
function packCopy(folder, name) {
  const copy = join(folder, name);
  mkdirSync(copy);
  // By its short name: some versions of tar take a drive letter for a computer.
  run('tar', ['-xf', join('..', 'head.tar')], copy);
  symlinkSync(resolve('node_modules'), join(copy, 'node_modules'), 'junction');
  run(process.execPath, [TSC, '-p', 'tsconfig.build.json'], copy);
  // On Windows npm is a script, which only a shell can start.
  const said = execFileSync('npm pack --json --ignore-scripts', { cwd: copy, encoding: 'utf8', shell: true });
  const [{ filename }] = JSON.parse(said);
  return { bytes: readFileSync(join(copy, filename)), copy, path: join(copy, filename) };
}

function pack(folder) {
  if (existsSync(folder)) throw new Error(`${folder} is there already`);
  mkdirSync(folder, { recursive: true });
  run('git', ['archive', '--format=tar', '-o', join(resolve(folder), 'head.tar'), 'HEAD']);
  // Names of another length: a path that gets into the package shows.
  const [first, second] = [packCopy(folder, 'one'), packCopy(folder, 'another-copy')];
  if (!first.bytes.equals(second.bytes)) throw new Error('two copies of one commit give two archives');

  copyFileSync(first.path, join(folder, ARCHIVE));
  run(process.execPath, [join('tools', 'parts.mjs'), `--out=${join(resolve(folder), PARTS)}`], first.copy);
  const readme = readFileSync(join(first.copy, 'README.md'), 'utf8');
  for (const { copy } of [first, second]) {
    rmSync(join(copy, 'node_modules')); // the link alone, before the folder around it
    rmSync(copy, { recursive: true });
  }
  rmSync(join(folder, 'head.tar'));
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "type": "module" }\n');
  if (readme.includes('This is not the package.')) console.log('note: the README is the one of the test repository');
  console.log(`packed twice, equal: ${first.bytes.length} bytes, sha256 ${sha256(first.bytes)}`);
}

// ─── Look ───

function filesIn(folder) {
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return new Map(
    entries.map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [relative(folder, path).replaceAll('\\', '/'), sha256(readFileSync(path))];
    }),
  );
}

/** The package that was installed holds what the list says, and the parts that it needs are there. */
function lookAtParts(folder, installed) {
  const { components, metadata } = readJson(join(folder, PARTS));
  const listed = new Map(metadata.component.components.map(({ hashes, name }) => [name, hashes[0].content]));
  stopOn(differences(filesIn(installed), listed), 'the installed files are not those of the list');
  for (const { name, scope, version } of components.filter((one) => one.scope === 'required')) {
    const path = [join(installed, 'node_modules', name), join(folder, 'node_modules', name)].find(existsSync);
    if (path === undefined) throw new Error(`${name} is ${scope}, and was not installed`);
    const got = readJson(join(path, 'package.json')).version;
    // The package asks for a range here and there, so a newer one can come. It was not tested with that.
    if (got !== version) console.log(`note: ${name} ${got} was installed, the list has ${version}`);
  }
  return listed.size;
}

/** Strict, and also inside the declarations of the package. Wrong uses have to be refused, or the types are empty. */
function lookAtTypes(folder, names, options) {
  const imports = names.map(
    (name, i) => `import * as part${i} from '${name}';\nexport const has${i}: object = part${i};`,
  );
  const wrong = [
    "import { defaultRpcConfig, newSentinel } from 'sentinel-solana-js-sdk';",
    '// @ts-expect-error -- there is no such network',
    "defaultRpcConfig('nowhere');",
    '// @ts-expect-error -- it needs a network and a server',
    'newSentinel({});',
  ];
  writeFileSync(join(folder, 'app.ts'), `${[...imports, ...wrong].join('\n')}\n`);
  const compilerOptions = { noEmit: true, skipLibCheck: false, strict: true, target: 'ES2022', ...options };
  writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: ['app.ts'] }));
  run(process.execPath, [TSC, '-p', '.'], folder);
}

function look(folder) {
  const own = readJson('package.json').name;
  const installed = join(folder, 'node_modules', own);
  const files = lookAtParts(folder, installed);

  const hasPeers = existsSync(join(folder, 'node_modules', PEER));
  const entries = Object.keys(readJson(join(installed, 'package.json')).exports);
  const looked = entries.filter((entry) => hasPeers || entry !== './daemon');
  const nameOf = (entry) => own + entry.slice(1);
  for (const entry of looked) {
    // Each one in a Node of its own: none may need that another was loaded before.
    const code = `if (Object.keys(await import('${nameOf(entry)}')).length === 0) throw new Error('it is empty');`;
    run(process.execPath, ['--input-type=module', '-e', code], folder);
  }
  const node = { lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'NodeNext', types: ['node'] };
  lookAtTypes(folder, looked.map(nameOf), node);
  const page = { ...node, module: 'ESNext', moduleResolution: 'Bundler', types: [] };
  const inPage = looked.filter((entry) => !ONLY_NODE.includes(entry));
  lookAtTypes(folder, inPage.map(nameOf), page);
  const without = hasPeers ? '' : ', without ./daemon';
  console.log(`installed: ${files} files, ${looked.length} of ${entries.length} entry points${without}; types strict`);
}

// ─── Selftest ───

function selftest() {
  const wanted = new Map([
    ['a', '1'],
    ['b', '2'],
  ]);
  const cases = {
    'equal files': [differences(new Map([...wanted].reverse()), wanted), ''],
    'a file is missing': [differences(new Map([['a', '1']]), wanted), 'b: missing'],
    'a file has other bytes': [differences(new Map([...wanted, ['b', '3']]), wanted), 'b: other bytes'],
    'a file too many': [differences(new Map([...wanted, ['c', '3']]), wanted), 'c: not expected'],
  };
  const failed = Object.entries(cases).filter(([, [is, expected]]) => is.join() !== expected);
  for (const [name] of failed) console.log(`FAILED ${name}`);
  console.log(`selftest: ${Object.keys(cases).length - failed.length} of ${Object.keys(cases).length}`);
  if (failed.length > 0) process.exitCode = 1;
}

const [command, folder] = process.argv.slice(2);
if (command === 'selftest') selftest();
else if (command === 'pack' && folder) pack(folder);
else if (command === 'look' && folder) look(folder);
else throw new Error('usage: node tools/dry-run.mjs pack|look <folder>, or selftest');
