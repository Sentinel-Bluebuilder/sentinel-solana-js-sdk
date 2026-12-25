// The list of parts of a release, in the CycloneDX form: what the package holds, what it needs at run time, and what was
// copied or generated into it. It is made from package-lock.json and from the packed files, so build first.
//
//   node tools/parts.mjs [--out=<file>]   writes the list, to the screen without a file
//   node tools/parts.mjs --check          fails when a part is missing, has no licence, or came in without a decision
//   node tools/parts.mjs --selftest       one bad sample for each problem
//
// The same input gives the same bytes. CycloneDX needs neither a time nor a serial number, so there is none. The checksum
// of the archive is not in it either: it depends on the npm that packs, and the registry names it.
// `npm sbom` is not enough: it writes a time and a random number, and npm 11.9.0 gives an empty list with --omit=dev.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const REGISTRY = 'https://registry.npmjs.org/';
const UPSTREAM_LICENCE = 'Sentinel dVPN License';

// ─── Decisions ───

/** Why each part may be there, and the licence that it had when that was decided. A new part needs a line here. */
const DECISIONS = [
  { name: /^@solana\//, licence: 'MIT', like: '@solana/kit', why: 'Kit and its own parts, all of one version' },
  { name: /^chalk$/, licence: 'MIT', why: 'colours for the command line of @solana/errors' },
  { name: /^commander$/, licence: 'MIT', why: 'arguments for the command line of @solana/errors' },
  { name: /^undici-types$/, licence: 'MIT', why: 'types only, for the http transport of Kit' },
  { name: /^ws$/, licence: 'MIT', why: 'the websocket of Kit in Node' },
  { name: /^typescript$/, licence: 'Apache-2.0', why: 'optional for Kit; the compiler of whoever uses types' },
  {
    name: /^@bufbuild\/protobuf$/,
    licence: '(Apache-2.0 AND BSD-3-Clause)',
    why: 'messages of the daemon, for ./daemon',
  },
  { name: /^@connectrpc\/connect(?:-node)?$/, licence: 'Apache-2.0', why: 'calls to the daemon, for ./daemon' },
];

/** What is generated into the package, and from which file. `original` is its name in tests/drift/originals.json. */
const GENERATED = [
  {
    file: 'idl/distributor.json',
    into: 'dist/generated/distributor/',
    notes: 'idl/SOURCE.md',
    original: 'sentinel-programs/idl/distributor.json',
    with: '@codama/renderers-js',
  },
  {
    file: 'idl/dvpn.json',
    into: 'dist/generated/dvpn/',
    notes: 'idl/SOURCE.md',
    original: 'sentinel-programs/idl/dvpn.json',
    with: '@codama/renderers-js',
  },
  {
    file: 'openapi/nodeapi.yaml',
    into: 'dist/nodeapi/api.',
    notes: 'openapi/SOURCE.md',
    original: 'sentinel-go-sdk/nodeapi/openapi.yaml',
    with: 'tools/generate-api.mjs',
  },
  {
    file: 'openapi/providerapi.yaml',
    into: 'dist/providerapi/api.',
    notes: 'openapi/SOURCE.md',
    original: 'sentinel-go-sdk/providerapi/openapi.yaml',
    with: 'tools/generate-api.mjs',
  },
  {
    file: 'proto/daemon.proto',
    into: 'dist/generated/daemon/',
    original: 'sentinel-go-sdk/daemon/v1/daemon.proto',
    with: '@bufbuild/protoc-gen-es',
  },
];

/** Programs that make what is shipped. They are not in the package, but a fault of theirs could be. */
const BUILT_WITH = ['@bufbuild/protoc-gen-es', '@codama/renderers-js', 'typescript'];

// ─── Reading ───

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const hash = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');
/** The name that git gives a file by its bytes. */
const blobOf = (bytes) => hash('sha1', Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes]));
const nameOf = (path) => path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);

function readInput() {
  const read = (path) => readFileSync(path);
  // On Windows npm is a script, which only a shell can start.
  const packed = execFileSync('npm pack --dry-run --json --ignore-scripts', { encoding: 'utf8', shell: true });
  const paths = JSON.parse(packed)[0].files.map(({ path }) => path);
  const originals = JSON.parse(read('tests/drift/originals.json'));
  const sources = GENERATED.map((one) => ({ ...one, bytes: read(one.file), text: one.notes && `${read(one.notes)}` }));
  return {
    files: new Map(paths.map((path) => [path, read(path)])),
    lock: JSON.parse(read('package-lock.json')).packages,
    manifest: JSON.parse(read('package.json')),
    originals,
    sources,
  };
}

/** Where Node finds a package that `from` asks for. */
function find(lock, from, name) {
  for (let base = from; ; base = base.slice(0, Math.max(base.lastIndexOf('/node_modules/'), 0))) {
    const path = `${base === '' ? '' : `${base}/`}node_modules/${name}`;
    if (lock[path] !== undefined) return path;
    if (base === '') return undefined;
  }
}

/** The packages that one asks for; the optional ones only when they are wanted. */
function asksFor(lock, from, withOptional) {
  const { dependencies = {}, optionalDependencies = {}, peerDependencies = {}, peerDependenciesMeta = {} } = lock[from];
  const isOptional = (name) => name in optionalDependencies || peerDependenciesMeta[name]?.optional === true;
  const names = Object.keys({ ...dependencies, ...optionalDependencies, ...peerDependencies });
  return [...new Set(names)].flatMap((name) => {
    if (isOptional(name) && !withOptional) return [];
    const path = find(lock, from, name);
    if (path === undefined && !isOptional(name))
      throw new Error(`${from || 'the package'}: ${name} is not in the lock file`);
    return path === undefined ? [] : [path];
  });
}

function reach(lock, withOptional) {
  const seen = new Set();
  const open = [''];
  while (open.length > 0) {
    for (const path of asksFor(lock, open.pop(), withOptional)) {
      if (!seen.has(path)) open.push(path);
      seen.add(path);
    }
  }
  return seen;
}

// ─── The list ───

const property = (name, value) => ({ name: `sentinel:${name}`, value });
const propertyOf = (component, name) => component.properties?.find((one) => one.name === `sentinel:${name}`)?.value;
const refOf = (lock, path) => `pkg:npm/${nameOf(path).replace('@', '%40')}@${lock[path].version}`;

function licencesOf(licence) {
  if (licence === undefined) return undefined;
  return / (?:AND|OR|WITH) /.test(licence) ? [{ expression: licence }] : [{ license: { id: licence } }];
}

function npmPart(lock, path, { properties, scope }) {
  const { integrity, license, resolved, version } = lock[path];
  const sha512 = /^sha512-(\S+)$/.exec(integrity ?? '')?.[1];
  const ref = refOf(lock, path);
  return {
    'bom-ref': ref,
    type: 'library',
    name: nameOf(path),
    version,
    scope,
    hashes: sha512 && [{ alg: 'SHA-512', content: Buffer.from(sha512, 'base64').toString('hex') }],
    licenses: licencesOf(license),
    purl: ref,
    externalReferences: resolved && [{ type: 'distribution', url: resolved }],
    properties,
  };
}

function runtimeParts({ lock, manifest }) {
  const needed = reach(lock, false);
  return [...reach(lock, true)].map((path) => {
    const range = manifest.peerDependencies?.[nameOf(path)];
    const scope = needed.has(path) ? 'required' : 'optional';
    const inner = scope === 'required' ? 'run time' : 'optional peer of another part';
    const role = range === undefined ? inner : 'peer: whoever uses it installs it';
    const properties = [property('role', role), ...(range === undefined ? [] : [property('range', range)])];
    return npmPart(lock, path, { properties, scope });
  });
}

function buildParts({ lock }) {
  return BUILT_WITH.map((name) => {
    const part = npmPart(lock, `node_modules/${name}`, {
      properties: [property('role', 'builds it')],
      scope: 'excluded',
    });
    return { ...part, 'bom-ref': `build:${part.purl}` };
  });
}

/** Everything in the list that comes from npm. It needs the lock file and package.json, and nothing built. */
export const npmParts = (input) => [...runtimeParts(input), ...buildParts(input)];

/** The commit of a copy: the one of the public originals when the bytes are equal, else the first that its notes name. */
function sourceOf({ bytes, original, text = '' }, { commit, interfaces, repository }) {
  if (interfaces[original] === blobOf(bytes)) return { commit, url: `https://github.com/${repository}` };
  return { commit: /\b[0-9a-f]{40}\b/.exec(text)?.[0] };
}

function sourceParts({ originals, sources }) {
  const licenses = [{ license: { name: UPSTREAM_LICENCE } }];
  const translated = {
    'bom-ref': 'source:go',
    type: 'library',
    name: originals.repository,
    version: originals.commit,
    licenses,
    externalReferences: [{ type: 'vcs', url: `https://github.com/${originals.repository}` }],
    properties: [property('role', 'translated by hand from Go to TypeScript')],
  };
  const copied = sources.map((one) => {
    const { commit, url } = sourceOf(one, originals);
    return {
      'bom-ref': `source:${one.file}`,
      type: 'file',
      name: one.original,
      version: commit,
      hashes: [{ alg: 'SHA-256', content: hash('sha256', one.bytes) }],
      licenses,
      externalReferences: url && [{ type: 'vcs', url }],
      properties: [
        property('role', 'generated from this file'),
        property('into', one.into),
        property('with', one.with),
      ],
    };
  });
  return [translated, ...copied];
}

export function makeList(input) {
  const { files, lock, manifest } = input;
  const own = `pkg:npm/${manifest.name}@${manifest.version}`;
  const inside = [...files].map(([path, bytes]) => ({
    'bom-ref': `file:${path}`,
    type: 'file',
    name: path,
    hashes: [{ alg: 'SHA-256', content: hash('sha256', bytes) }],
  }));

  const byRef = (a, b) => compare(a['bom-ref'], b['bom-ref']);
  const edges = ['', ...reach(lock, true)].map((path) => ({
    ref: path === '' ? own : refOf(lock, path),
    dependsOn: [...new Set(asksFor(lock, path, true).map((other) => refOf(lock, other)))].sort(compare),
  }));
  const list = {
    $schema: 'http://cyclonedx.org/schema/bom-1.5.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      component: {
        'bom-ref': own,
        type: 'library',
        name: manifest.name,
        version: manifest.version,
        licenses: [{ license: { name: UPSTREAM_LICENCE } }],
        purl: own,
        components: inside.sort(byRef),
      },
    },
    components: [...npmParts(input), ...sourceParts(input)].sort(byRef),
    dependencies: edges.sort((a, b) => compare(a.ref, b.ref)),
  };
  // As it is written: without the fields that have no value.
  return JSON.parse(JSON.stringify(list));
}

// ─── The check ───

/** An import or export from another file, over one line or the last of several; `import('…')`; and a bare import. */
const IMPORT = /^(?:import|export|\}).*\bfrom ['"]([^'"]+)['"]|\bimport\(['"]([^'"]+)['"]\)|^import ['"]([^'"]+)['"]/gm;

/** The packages that the built files name. */
function importsOf(files, own) {
  const names = new Set();
  for (const [path, bytes] of files) {
    if (!/\.(?:js|d\.ts)$/.test(path)) continue;
    for (const [, first, second, third] of `${bytes}`.matchAll(IMPORT)) {
      const name = first ?? second ?? third;
      if (name.startsWith('.') || name.startsWith('node:')) continue;
      const bare = name
        .split('/')
        .slice(0, name.startsWith('@') ? 2 : 1)
        .join('/');
      if (bare !== own) names.add(bare);
    }
  }
  return names;
}

function decisionProblem({ name, version }, licence, lock) {
  const decision = DECISIONS.find((one) => one.name.test(name));
  if (decision === undefined) return `${name}: nobody has decided about it`;
  if (licence !== decision.licence)
    return `${name}: the decision was about the licence ${decision.licence}, not ${licence}`;
  const like = decision.like && lock[`node_modules/${decision.like}`]?.version;
  if (like !== undefined && version !== like) return `${name}: ${version}, and ${decision.like} has ${like}`;
  return undefined;
}

function partProblems(part, lock) {
  const [first] = part.licenses ?? [];
  const licence = first?.expression ?? first?.license?.id;
  const found = [];
  if (licence === undefined) found.push(`${part.name}: no licence`);
  else found.push(decisionProblem(part, licence, lock));
  if (part.hashes === undefined) found.push(`${part.name}: no checksum`);
  if (!part.externalReferences?.[0].url.startsWith(REGISTRY)) found.push(`${part.name}: not from the registry of npm`);
  return found.filter((one) => one !== undefined);
}

/**
 * What is wrong with a list. It does not follow the packages as `makeList` does: it asks what npm wrote about each one in
 * the lock file, and what the built files import.
 */
export function problemsOf(list, { files, lock, manifest }) {
  const found = [];
  const parts = list.components.filter((one) => one.purl !== undefined && one.scope !== 'excluded');
  const has = new Set(parts.map(({ name, version }) => `${name}@${version}`));
  const names = new Set(parts.map(({ name }) => name));
  for (const [path, { dev, version }] of Object.entries(lock)) {
    if (path !== '' && dev !== true && !has.has(`${nameOf(path)}@${version}`))
      found.push(`${nameOf(path)}: not in the list`);
  }
  for (const name of Object.keys(manifest.peerDependencies ?? {})) {
    if (!names.has(name)) found.push(`${name}: a peer, and not in the list`);
  }
  for (const name of importsOf(files, manifest.name)) {
    if (!names.has(name)) found.push(`${name}: imported by the package, and not in the list`);
    if (!(name in { ...manifest.dependencies, ...manifest.peerDependencies }))
      found.push(`${name}: imported, and not in package.json`);
  }
  for (const part of parts) found.push(...partProblems(part, lock));

  const sources = list.components.filter((one) => one['bom-ref'].startsWith('source:'));
  for (const { licenses, name, version } of sources) {
    if (version === undefined) found.push(`${name}: no commit`);
    if (licenses === undefined) found.push(`${name}: no licence`);
  }
  const folders = sources.map((one) => propertyOf(one, 'into')).filter((into) => into !== undefined);
  for (const into of folders) {
    if (![...files.keys()].some((path) => path.startsWith(into)))
      found.push(`${into}: named as generated, and not packed`);
  }
  for (const path of files.keys()) {
    const isGenerated = path.startsWith('dist/generated/');
    if (isGenerated && !folders.some((into) => path.startsWith(into)))
      found.push(`${path}: generated from nothing in the list`);
  }
  const inside = new Map(list.metadata.component.components.map(({ hashes, name }) => [name, hashes[0].content]));
  for (const [path, bytes] of files) {
    if (inside.get(path) !== hash('sha256', bytes))
      found.push(`${path}: packed, and not in the list with its checksum`);
  }
  for (const path of inside.keys()) if (!files.has(path)) found.push(`${path}: in the list, and not packed`);
  return [...new Set(found)];
}

// ─── Selftest ───

/** A small package with one part of each kind. */
function sample() {
  const from = (name, more = {}) => ({
    integrity: `sha512-${Buffer.from(name).toString('base64')}`,
    license: 'MIT',
    resolved: `${REGISTRY}${name}/-/x.tgz`,
    version: '1.0.0',
    ...more,
  });
  const peers = {
    peerDependencies: { '@connectrpc/connect': '^1.0.0' },
    peerDependenciesMeta: { '@connectrpc/connect': { optional: true } },
  };
  const manifest = { dependencies: { '@solana/kit': '1.0.0' }, name: 'sample', version: '0.0.1', ...peers };
  const lock = {
    '': { ...manifest },
    'node_modules/@bufbuild/protoc-gen-es': from('gen', { dev: true }),
    'node_modules/@codama/renderers-js': from('codama', { dev: true }),
    'node_modules/@connectrpc/connect': from('connect', { dev: true, license: 'Apache-2.0' }),
    'node_modules/@solana/errors': from('errors', { dependencies: { chalk: '1.0.0' } }),
    'node_modules/@solana/errors/node_modules/chalk': from('chalk'),
    'node_modules/@solana/kit': from('kit', { dependencies: { '@solana/errors': '1.0.0', ws: '1.0.0' } }),
    'node_modules/chalk': from('other-chalk', { dev: true, version: '9.0.0' }),
    'node_modules/typescript': from('typescript', { dev: true, license: 'Apache-2.0' }),
    'node_modules/ws': from('ws'),
  };
  const files = new Map([
    ['LICENSE', Buffer.from('words')],
    [
      'dist/a.js',
      Buffer.from("import {\n  x,\n} from '@solana/kit';\nimport { y } from './b.js';\nimport 'node:fs';\n"),
    ],
    ['dist/c.js', Buffer.from('import { z } from "@connectrpc/connect/protocol";\n')],
    ['dist/generated/dvpn/index.js', Buffer.from('export {};\n')],
  ]);
  const dvpn = GENERATED.find(({ file }) => file === 'idl/dvpn.json');
  const bytes = Buffer.from('{}');
  const originals = {
    commit: 'a'.repeat(40),
    interfaces: { [dvpn.original]: blobOf(bytes) },
    repository: 'some/where',
  };
  return { files, lock, manifest, originals, sources: [{ ...dvpn, bytes }] };
}

function selftest() {
  const told = (change, spoil = () => {}) => {
    const input = sample();
    change(input);
    const list = makeList(input);
    spoil(list);
    return problemsOf(list, input);
  };
  const isOnly = (problems, ...wanted) => isDeepStrictEqual(problems, wanted);
  const without = (name) => (list) => (list.components = list.components.filter((one) => one.name !== name));
  const partOf = (list, name) => list.components.find((one) => one.name === name);
  const list = makeList(sample());
  const shuffled = sample();
  shuffled.lock = Object.fromEntries(Object.entries(shuffled.lock).reverse());
  shuffled.files = new Map([...shuffled.files].reverse());

  const cases = {
    'a good list has no problem': isOnly(told(() => {})),
    'another order of the input gives the same bytes': JSON.stringify(makeList(shuffled)) === JSON.stringify(list),
    'no time and no serial number': !/"(?:timestamp|serialNumber)"/.test(JSON.stringify(list)),
    'the version is the one that Node finds from there': partOf(list, 'chalk').version === '1.0.0',
    'a peer that is optional is marked so':
      partOf(list, '@connectrpc/connect').scope === 'optional' &&
      propertyOf(partOf(list, '@connectrpc/connect'), 'range') === '^1.0.0' &&
      partOf(list, 'ws').scope === 'required',
    'a part that is missing': isOnly(
      told(() => {}, without('ws')),
      'ws: not in the list',
    ),
    'a peer that is missing': isOnly(
      told(() => {}, without('@connectrpc/connect')),
      '@connectrpc/connect: a peer, and not in the list',
      '@connectrpc/connect: imported by the package, and not in the list',
    ),
    'an import that nobody declared': isOnly(
      told(({ files }) => files.set('dist/d.js', Buffer.from("export * from 'left';\n"))),
      'left: imported by the package, and not in the list',
      'left: imported, and not in package.json',
    ),
    'a part without a licence': isOnly(
      told(({ lock }) => delete lock['node_modules/ws'].license),
      'ws: no licence',
    ),
    'a part with another licence than decided': isOnly(
      told(({ lock }) => (lock['node_modules/ws'].license = 'GPL-3.0-only')),
      'ws: the decision was about the licence MIT, not GPL-3.0-only',
    ),
    'a part that nobody decided about': isOnly(
      told(({ lock }) => {
        lock['node_modules/@solana/kit'].dependencies.left = '1.0.0';
        lock['node_modules/left'] = { ...lock['node_modules/ws'] };
      }),
      'left: nobody has decided about it',
    ),
    'a part of Kit with another version': isOnly(
      told(({ lock }) => (lock['node_modules/@solana/errors'].version = '1.0.1')),
      '@solana/errors: 1.0.1, and @solana/kit has 1.0.0',
    ),
    'a part without a checksum': isOnly(
      told(({ lock }) => delete lock['node_modules/ws'].integrity),
      'ws: no checksum',
    ),
    'a part from somewhere else': isOnly(
      told(({ lock }) => (lock['node_modules/ws'].resolved = 'https://example.com/ws.tgz')),
      'ws: not from the registry of npm',
    ),
    'a copy without a commit': isOnly(
      told(({ sources }) => (sources[0].bytes = Buffer.from('changed'))),
      'sentinel-programs/idl/dvpn.json: no commit',
    ),
    'a changed copy has the commit of its notes': isOnly(
      told(({ sources }) => Object.assign(sources[0], { bytes: Buffer.from('changed'), text: `at ${'b'.repeat(40)}` })),
    ),
    'generated code without a source': isOnly(
      told(({ files }) => files.set('dist/generated/new/index.js', Buffer.from(''))),
      'dist/generated/new/index.js: generated from nothing in the list',
    ),
    'a source of nothing': isOnly(
      told(({ files }) => files.delete('dist/generated/dvpn/index.js')),
      'dist/generated/dvpn/: named as generated, and not packed',
    ),
    'a packed file with another checksum': isOnly(
      told(
        () => {},
        ({ metadata }) => (metadata.component.components[0].hashes[0].content = '00'),
      ),
      'LICENSE: packed, and not in the list with its checksum',
    ),
  };
  const failed = Object.entries(cases).filter(([, isRight]) => !isRight);
  for (const [name] of failed) console.log(`FAILED ${name}`);
  console.log(`selftest: ${Object.keys(cases).length - failed.length} of ${Object.keys(cases).length}`);
  return failed.length === 0;
}

// ─── Main ───

function main(args) {
  const unknown = args.filter((arg) => !/^--(?:check|selftest|out=.+)$/.test(arg));
  if (unknown.length > 0 || args.length > 1)
    throw new Error('usage: node tools/parts.mjs [--out=<file> | --check | --selftest]');
  const [arg = ''] = args;
  if (arg === '--selftest') return selftest();

  const input = readInput();
  const list = makeList(input);
  // A list with a problem is never written.
  const problems = problemsOf(list, input);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) return false;

  const text = `${JSON.stringify(list, undefined, 2)}\n`;
  if (arg === '--check')
    console.log(`${list.components.length} parts, ${input.files.size} files, sha256 ${hash('sha256', text)}`);
  else if (arg === '') process.stdout.write(text);
  else writeFileSync(arg.slice('--out='.length), text);
  return true;
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/parts.mjs') && !main(process.argv.slice(2)))
  process.exitCode = 1;
