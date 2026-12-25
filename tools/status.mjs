// Writes docs/STATUS.md: what of the public API is proven, from the sources, the tests, the red proofs and the runs.
//
//   node tools/status.mjs              write it
//   node tools/status.mjs --check      exit 1 when it is old, or when README.md or an example calls what is not Verified
//   node tools/status.mjs --missing    print what is not Verified, and what each one needs
//   node tools/status.mjs --selftest   the rules refuse what they have to refuse
//
// Verified  a test calls it, a change that broke its file was seen by a test that calls it, and it ran against a real
//           program, server or chain in a run of proof/runs.jsonl that did not fail
//           "Verified (Go vectors)": in place of the run, its results equal the values that the public Go code printed
// Tested    a test calls it
// Exists    neither
//
// Calls are found by the compiler, also through the helpers of the tests. In doubt the lower state counts: a call that
// is not seen, or a red proof that does not say which test failed, proves nothing.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'docs', 'STATUS.md');
const BY_VECTORS = 'Verified (Go vectors)';
const STATES = ['Verified', BY_VECTORS, 'Tested', 'Exists'];
const GOOD_STATES = ['Verified', BY_VECTORS];
const LEDGERS = ['RED-PROOFS.md', 'RED-PROOFS-B.md', 'RED-PROOFS-LEAD.md'];
/** Of the generated clients only these are for the users of the SDK; the rest are the parts that they are made of. */
const GENERATED_FOR_USERS = /^(?:get\w+Instruction(?:Async)?|find\w+Pda|parse\w+Event|\w+Filter)$/;
/**
 * Calls that a run of the test need not have made, or saw refused: they came to the test later, or need more than it
 * has everywhere. They count only when the record of the run names them, by these ids.
 */
const ONLY_WHEN_NAMED = {
  'T5/dvpn/market': { splitPairs: 'T5/dvpn/market/splitPairs' },
  'T5/kora': { sign: 'T5/kora/sign' },
  'T7/live-daemon': {
    decodeEvent: 'T6/nodeapi/decodeEvent',
    getSession: 'T7/GetSession',
    releaseTickets: 'T6/nodeapi/releaseTickets',
    startSession: 'T7/StartSession',
    stopSession: 'T7/StopSession',
    watchSession: 'T7/WatchSession',
  },
};
/**
 * The parsers of single events: a test chain hands each event of the real program to its own one. A run before that did
 * not call them, and a few transactions of devnet do not hold every event.
 */
const OWN_PARSER = /^parse(?!Distributor|Dvpn)\w+Event$/;
const OWN_PARSERS_RUN = 'T3/own-parsers';
/** Real programs of others that need no devnet, by the id of their test, and how a run says that one was there. */
const REAL_SERVERS = {
  'T5/key-files-with-go': /real Go SDK/,
  'T5/kora': /real Kora/,
  'T6/local-node': /real node/,
  'T7/local-session': /real client and node/,
};
/**
 * These runs count for these names only. In `T6/local-node` both are answers of the node: its code is the public one, and of the chain it only
 * reads accounts, which the program with the bytes of devnet has written. For what the test sends to the chain, a run on
 * devnet still has to be there. In `T7/local-session` they are the four calls to a real client and its answers. That run
 * does not prove that the tunnel carries traffic: it has no way out, and the client's check of the tunnel is off.
 */
const ONLY_FOR = {
  'T6/local-node': ['decodeEvent', 'releaseTickets'],
  'T7/local-session': ['getSession', 'startSession', 'stopSession', 'watchSession'],
};
/** A test that goes through a whole area by a table, and fails when it leaves a name out. The compiler cannot see that. */
const WHOLE_AREAS = [
  [/^dvpn\/filters /, 'T2/%s/filters'],
  [/^dvpn\/filters /, 'T5/live-filters'],
  [/^(?:distributor|dvpn) parse\w+Event$/, 'T2/%s/events'],
  [/^daemon Daemon\.(?:client|daemon|node|provider)\./, 'T7/every-call'],
];
/** A run of these tests counts only when its record says that it went through as many names as the area has now. */
const COUNTED = { 'T5/live-filters': /\b(\d+) filters\b/ };
/** One line for each method: a break of one line says nothing about the next, so it has to name its method. */
const ONE_LINE_EACH = /^src\/sdk\/(?:admin|operator|user)\.ts$/;
/** The methods of the user that are more than one line. */
const CHECKS = /^(?:check|open)(?:Channel|Subscription)$/;
/** Classes that only the SDK makes. */
const MADE_BY_THE_SDK = new Set(['Checked', 'Door', 'NodeApi', 'ProviderApi']);
/** The test gives them a value of Go, but compares nothing that they give back with one. */
const ONLY_INPUT_FROM_GO = new Set(['auth.verifySignedMessage']);
/** Tests from a table of calls: their title says which call it is about. */
const TITLE_OF_A_CALL = /^T6\/(?:nodeapi|providerapi)\/(\w+)/;
/** Where the names of the main entry point belong, by the file that declares them. */
const AREAS = [
  [/^src\/sdk\/(?:user|check)\.ts/, 'sdk.user'],
  [/^src\/sdk\/operator\.ts/, 'sdk.operator'],
  [/^src\/sdk\/admin\.ts/, 'sdk.admin'],
  [/^src\/(?:program\/client|core\/fetch|core\/watch|sdk\/sdk)\.ts/, 'sdk.read'],
  [/^src\/tx\//, 'tx'],
  [/^src\/(?:door|lane)\//, 'rpc'],
  [/^src\/session\//, 'session'],
  [/^src\/voucher\//, 'voucher'],
  [/^src\/auth\//, 'auth'],
  [/^src\//, 'helpers'],
];

const read = (path) => readFileSync(join(ROOT, path), 'utf8').replaceAll('\r', '');
const short = (path) => relative(ROOT, path).replaceAll('\\', '/');
const cellsOf = (line) =>
  line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ─── The rules ───

/** The state of one name, and what the next one needs. `blocks` are the tests that call it. */
export function judge({ blocks, reds, runs }) {
  const missing = [];
  if (blocks.length === 0) missing.push('a test that calls it');
  if (reds.length === 0) missing.push('a red proof');
  // A function without a server or a chain has nothing real to run against, only the values of the Go code.
  const isByVectors = runs.length === 0 && blocks.some(({ hasVectors }) => hasVectors);
  if (runs.length === 0 && !isByVectors) missing.push('a real run');
  if (missing.length === 0) return { missing, state: isByVectors ? BY_VECTORS : 'Verified' };
  return { missing, state: blocks.length > 0 ? 'Tested' : 'Exists' };
}

/** Whether the run says that everything in it passed, and that something real answered. */
export function isGoodRun({ case: id = '', network = '', result = '', run = '' }) {
  if (/\b(?:failed|cancelled|refused by|not run)\b/i.test(result)) return false;
  const [, passed, all] = /(\d+) of (\d+)/.exec(result) ?? [];
  if (/^\d+ of \d+/.test(result) && passed !== all) return false;
  // The record may also name parts of that test, but no other one: its result would count for both.
  const isServer = ([server, says]) =>
    says.test(result) && id.split(', ').every((one) => one === server || one.startsWith(`${server}/`));
  if (Object.entries(REAL_SERVERS).some(isServer)) return true;
  return /devnet/.test(`${network} ${run}`) || (/^T3\//.test(id) && /real program/.test(result));
}

/** Whether the run made this call, as far as its record has to say so. */
export function hasCalled(run, title, method) {
  if (title in ONLY_FOR && !ONLY_FOR[title].includes(method)) return false;
  const id = OWN_PARSER.test(method) ? OWN_PARSERS_RUN : ONLY_WHEN_NAMED[title]?.[method];
  return id === undefined || run.case.split(', ').includes(id);
}

/** Whether the run went through all names of an area that has `size` of them now. */
export function hasCounted(run, title, size) {
  return !(title in COUNTED) || Number(COUNTED[title].exec(run.result)?.[1]) === size;
}

/** Whether the case of a run is about a test with this title. */
export function covers(run, title) {
  return run.case.split(', ').some((id) => title === id || title.startsWith(`${id}/`));
}

/**
 * A red proof counts for a name when it broke a file of the name and was seen by a test that calls the name. One that
 * says which function of the file it broke counts for that one only.
 */
export function isRedFor(
  { file, seenBy, seenText = '', tests, what = '' },
  { blocks, files, isAlone, method, others = [] },
) {
  if (!files.includes(file)) return false;
  const words = what.split(/\W+/);
  if (!words.includes(method) && (ONE_LINE_EACH.test(file) || others.some((other) => words.includes(other))))
    return false;
  if (seenBy.length === 0 && tests.length === 0) return isAlone;
  return blocks.some(
    (block) =>
      tests.includes(block.file) ||
      // The titles stand in a list with commas, and a title may have some of its own.
      (block.title.includes(', ') && seenText.includes(block.title)) ||
      seenBy.some((title) => isTitle(title, block.title) && (TITLE_OF_A_CALL.exec(title)?.[1] ?? method) === method),
  );
}

/** Test titles are templates: `$name`, `%s` and `${…}` stand for one part. */
function patternOf(title) {
  const parts = title.split(/(\$\{[^}]*\}|\$\w+|%[sidj]|\*)/);
  return new RegExp(`^${parts.map((part, i) => (i % 2 === 1 ? '[^/]+' : escaped(part))).join('')}$`);
}

function isTitle(seen, title) {
  // A title may have got the ids of the plan after the red proof was written.
  return (
    seen === title || seen.startsWith(`${title} `) || title.startsWith(`${seen} (T`) || patternOf(title).test(seen)
  );
}

// ─── The ledgers ───

/** The rows of all red proofs: the file that was broken, and the tests that saw it, by title or by file. */
function redProofs() {
  const rows = [];
  for (const name of LEDGERS) {
    if (!existsSync(join(ROOT, 'docs', name)))
      throw new Error(`docs/${name} is missing: the state cannot be told without it`);
    const byId = new Map();
    for (const line of read(`docs/${name}`)
      .split('\n')
      .filter((text) => text.startsWith('| '))) {
      const cells = cellsOf(line);
      const sourceOf = (file) => (/^(?:src|tests)\//.test(file) ? file : `src/${file}`);
      if (/^\d{4}-/.test(cells[0])) {
        const count = Number.parseInt(cells[3], 10);
        // A set of files in braces is one row for each of them.
        const [, before, set, after] = /^(.*)\{(.+)\}(.*)$/.exec(cells[1]) ?? [];
        const files = set ? set.split(',').map((part) => before + part + after) : [cells[1]];
        const seenBy = (cells[4] ?? '').split(', ').filter(Boolean);
        if (count > 0)
          rows.push(
            ...files.map((file) => ({ file: sourceOf(file), seenBy, seenText: cells[4], tests: [], what: cells[2] })),
          );
      } else if (/^[A-Z]+\d+$/.test(cells[0]) && cells.length === 4) {
        const isFile = cells[3].startsWith('tests/');
        const row = { file: sourceOf(cells[2]), seenBy: [], tests: isFile ? [cells[3]] : [], what: cells[1] };
        if (isFile || Number.parseInt(cells[3], 10) > 0) rows.push(row);
        byId.set(cells[0], row);
      } else if (cells.length === 2) {
        for (const id of cells[1].split(', ')) byId.get(id)?.seenBy.push(cells[0]);
      }
    }
  }
  return rows;
}

const runsOf = () =>
  read('proof/runs.jsonl')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

// ─── The sources ───

/** The code of README.md, as files that only the compiler sees. */
function readmeFiles() {
  const given = /const GIVEN = `([\s\S]*?)`;/.exec(read('tests/package/docs.test.ts'))?.[1];
  if (given === undefined) throw new Error('tests/package/docs.test.ts: GIVEN is not there any more');
  const blocks = [...read('README.md').matchAll(/^```ts\n([\s\S]*?)^```$/gm)];
  return new Map(blocks.map(([, code], i) => [resolve(ROOT, `README-${i + 1}.ts`), given + code]));
}

function load() {
  const { exports } = JSON.parse(read('package.json'));
  const entries = Object.entries(exports).map(([name, target]) => ({
    name: name.slice(2),
    path: resolve(ROOT, target.replace('./dist/', './src/').replace(/\.js$/, '.ts')),
  }));
  const { config } = ts.readConfigFile(join(ROOT, 'tsconfig.json'), (path) => ts.sys.readFile(path));
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, ROOT);
  const readme = readmeFiles();
  const host = ts.createCompilerHost(options);
  const virtual = new Map([...readme].map(([path, text]) => [short(path), text]));
  const { fileExists, getSourceFile, readFile } = host;
  host.fileExists = (path) => virtual.has(short(resolve(path))) || fileExists(path);
  host.readFile = (path) => virtual.get(short(resolve(path))) ?? readFile(path);
  host.getSourceFile = (path, language, ...rest) => {
    const text = virtual.get(short(resolve(path)));
    return text === undefined
      ? getSourceFile(path, language, ...rest)
      : ts.createSourceFile(path, text, language, true);
  };
  const program = ts.createProgram([...fileNames, ...readme.keys()], options, host);
  return { checker: program.getTypeChecker(), entries, program };
}

const fileOf = (node) => short(resolve(node.getSourceFile().fileName));
const keyOf = (node) => `${fileOf(node)}:${node.getStart()}`;
const isOwn = (node) => fileOf(node).startsWith('src/');
const isForTests = (node) => /^(?:tests|examples)\/|^README-/.test(fileOf(node));

/** Everything a user of the package can call: functions, classes, and the methods of what they give. */
function callables({ checker, entries, program }) {
  const found = new Map();
  let parts = 0;
  const targetOf = (symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);

  const add = (name, node, area) => {
    const files = [fileOf(node)];
    const key = keyOf(node);
    // `Build<typeof dvpn.getX>`: the function is the generated one.
    for (const [, inner] of (node.type?.getText() ?? '').matchAll(/typeof dvpn\.(\w+)/g)) {
      files.push(
        `src/generated/dvpn/instructions/${inner.replace(/^get|Instruction(?:Async)?$/g, '').replace(/^./, (c) => c.toLowerCase())}.ts`,
      );
    }
    if (files[0] === 'src/sdk/user.ts') {
      const method = name.split('.').at(-1);
      if (CHECKS.test(method)) files.push('src/sdk/check.ts');
      // Its type does not say which instruction it makes.
      if (method === 'openSubscription') files.push('src/generated/dvpn/instructions/openSubscription.ts');
    }
    if (!found.has(key)) found.set(key, { area, files, name });
  };
  const isError = (node) => /\bextends \w*Error\b/.test(node.getText().slice(0, node.getText().indexOf('{')));

  /** The methods of a type, and those of what it holds. */
  const walk = (type, name, area, seen) => {
    if (seen.has(type) || type.isUnion()) return;
    seen.add(type);
    const owner = name ?? type.symbol.name;
    for (const symbol of checker.getPropertiesOfType(type)) {
      const [node] = symbol.declarations ?? [];
      if (!node || !isOwn(node) || (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Private) !== 0) continue;
      if (node.name && ts.isPrivateIdentifier(node.name)) continue;
      // The build takes these out of the types.
      if (symbol.getJsDocTags(checker).some(({ name: tag }) => tag === 'internal')) continue;
      const inner = checker.getTypeOfSymbolAtLocation(symbol, node);
      const areaOfNode = area === 'main' ? areaOf(node) : area;
      if (inner.getCallSignatures().length > 0) add(`${owner}.${symbol.name}`, node, areaOfNode);
      else if (inner.flags & ts.TypeFlags.Object && !checker.isArrayType(inner)) {
        const service = /typeof (\w+)Service/.exec(node.type?.getText() ?? '')?.[1];
        walk(inner, service ? `Daemon.${symbol.name}` : (inner.symbol?.name ?? symbol.name), area, seen);
      }
    }
  };
  const areaOf = (node) => AREAS.find(([pattern]) => pattern.test(fileOf(node)))?.[1] ?? 'helpers';

  const visit = (symbol, entry, prefix, seen) => {
    const target = targetOf(symbol);
    const [node] = target.declarations ?? [];
    if (!node) return;
    if (ts.isSourceFile(node)) {
      for (const member of checker.getExportsOfModule(target)) visit(member, entry, `${symbol.name}.`, seen);
      return;
    }
    if (!isOwn(node)) return;
    const area = entry.name === '' ? 'main' : entry.name;
    const areaOfNode = area === 'main' ? areaOf(node) : area;
    const isVariant = checker.getExportsOfModule(entry.module).some(({ name }) => name === `${symbol.name}Async`);
    if (/^(?:dvpn|distributor)/.test(area) && (isVariant || !GENERATED_FOR_USERS.test(symbol.name))) {
      if (ts.isFunctionDeclaration(node)) parts += 1;
      return;
    }
    if (ts.isClassDeclaration(node)) {
      if (isError(node)) return;
      if (!MADE_BY_THE_SDK.has(symbol.name)) add(`new ${prefix}${symbol.name}`, node, areaOfNode);
      walk(checker.getDeclaredTypeOfSymbol(target), symbol.name, area, seen);
      return;
    }
    const signatures = checker.getTypeOfSymbolAtLocation(target, node).getCallSignatures();
    if (signatures.length === 0) return;
    add(prefix + symbol.name, node, areaOfNode);
    if (/^(?:new[A-Z]|connect)/.test(symbol.name))
      for (const each of signatures) walk(each.getReturnType(), undefined, area, seen);
  };

  const seen = new Set();
  for (const entry of entries) {
    if (entry.name === 'testing') continue;
    const module = checker.getSymbolAtLocation(program.getSourceFile(entry.path));
    if (!module) throw new Error(`${short(entry.path)}: no exports`);
    for (const symbol of checker.getExportsOfModule(module)) visit(symbol, { ...entry, module }, '', seen);
  }
  return { found, parts };
}

/** What is called inside a node of a test or an example, also through helpers; or only through those of the same file. */
function callsIn(nodes, checker, inFile) {
  const calls = new Set();
  const visited = new Set();
  const isCallee = (name) => {
    let at = name;
    if (ts.isPropertyAccessExpression(at.parent) && at.parent.name === at) at = at.parent;
    while (ts.isParenthesizedExpression(at.parent) || ts.isNonNullExpression(at.parent)) at = at.parent;
    const { parent } = at;
    // `for (const read of [nodeUri, providerUri])`: each of them is called.
    if (ts.isArrayLiteralExpression(parent) && ts.isForOfStatement(parent.parent)) return true;
    if (!ts.isCallExpression(parent) && !ts.isNewExpression(parent)) return false;
    // A function that is handed over is called too, but not by `expect`, which only looks at it.
    return parent.expression === at || parent.expression.getText() !== 'expect';
  };
  const symbolOf = (name) => {
    let symbol = ts.isShorthandPropertyAssignment(name.parent)
      ? checker.getShorthandAssignmentValueSymbol(name.parent)
      : checker.getSymbolAtLocation(name);
    const [binding] = symbol?.declarations ?? [];
    // `const { x } = y`: the x of y is meant.
    if (binding && ts.isBindingElement(binding) && ts.isObjectBindingPattern(binding.parent)) {
      const property = checker
        .getTypeAtLocation(binding.parent)
        .getProperty((binding.propertyName ?? binding.name).getText());
      if (property?.declarations?.some(isOwn)) symbol = property;
    }
    return symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  };
  const enter = (declaration) => {
    if (visited.has(declaration)) return;
    visited.add(declaration);
    // Of a class only what making one does; its methods are entered when they are called.
    if (ts.isClassDeclaration(declaration)) declaration.members.filter(ts.isConstructorDeclaration).forEach(look);
    else if (
      ts.isFunctionLike(declaration) ||
      ts.isVariableDeclaration(declaration) ||
      ts.isBindingElement(declaration) ||
      ts.isPropertyAssignment(declaration)
    )
      ts.forEachChild(declaration, look);
  };
  const look = (child) => {
    if (ts.isTypeNode(child)) return;
    if (ts.isIdentifier(child) || ts.isPrivateIdentifier(child)) {
      for (const declaration of symbolOf(child)?.declarations ?? []) {
        if (isForTests(declaration)) {
          if (inFile === undefined || fileOf(declaration) === inFile) enter(declaration);
        } else if (isOwn(declaration) && isCallee(child)) calls.add(keyOf(declaration));
      }
    }
    ts.forEachChild(child, look);
  };
  nodes.forEach(look);
  return calls;
}

const textOf = (node) =>
  ts.isStringLiteralLike(node) ? node.text : ts.isTemplateExpression(node) ? node.getText().slice(1, -1) : undefined;

/** The outermost `describe` of a test file, or an `it` outside of one, with all titles that it can have. */
function blocksOf(file, checker) {
  const blocks = [];
  const titles = [];
  /** The calls of a file to its functions that make tests: what they hand over belongs to those tests. */
  const handedOver = (node) => {
    const maker = ts.findAncestor(node, (one) => ts.isFunctionDeclaration(one));
    if (!maker) return [];
    const calls = file.statements
      .map((one) => ts.isExpressionStatement(one) && one.expression)
      .filter((one) => one && ts.isCallExpression(one));
    return calls
      .filter(({ expression }) => expression.getText() === maker.name?.text)
      .flatMap((one) => [...one.arguments]);
  };
  /** What the file does before each test belongs to all of them. */
  const hooks = file.statements.filter((one) => /^before(?:All|Each)\(/.test(one.getText()));
  /** The constants of the file that hold vectors of Go, or are made of such a one. */
  const holders = new Set(['readVectors']);
  const usesOne = (node) => [...holders].some((name) => new RegExp(`\\b${name}\\b`).test(node.getText()));
  for (const { declarationList } of file.statements.filter(ts.isVariableStatement))
    for (const one of declarationList.declarations) if (usesOne(one)) holders.add(one.name.getText());
  const look = (node, above) => {
    let next = above;
    if (ts.isCallExpression(node)) {
      const title = node.arguments[0] && textOf(node.arguments[0]);
      if (
        title !== undefined &&
        node.arguments.some((one) => ts.isArrowFunction(one) || ts.isFunctionExpression(one) || ts.isIdentifier(one))
      ) {
        const isTest =
          /^(?:describe|it|test)\b/.test(node.expression.getText()) || /^describe/.test(node.expression.getText());
        if (isTest) {
          if (above === undefined)
            blocks.push({
              calls: callsIn([node, ...handedOver(node), ...hooks], checker),
              direct: callsIn([node], checker, fileOf(file)),
              hasVectors: usesOne(node),
              file: fileOf(file),
              title,
            });
          // One title may carry several ids, and more words.
          for (const text of above === undefined ? [title] : [title, `${above}/${title}`])
            titles.push(text, ...(text.match(/\bT\d+\/(?:\$\{[^}]*\}|[^\s,:()])+/g) ?? []));
          next = above === undefined || /^T\d+\//.test(title) ? title : `${above}/${title}`;
        }
      }
    }
    ts.forEachChild(node, (child) => look(child, next));
  };
  look(file, undefined);
  return { blocks, titles };
}

// ─── The status ───

function build() {
  const loaded = load();
  const { checker, program } = loaded;
  const { found, parts } = callables(loaded);
  const sources = program.getSourceFiles().filter((file) => !file.isDeclarationFile);
  const tests = sources
    .filter((file) => /^tests\/.*\.test\.ts$/.test(short(resolve(file.fileName))))
    .map((file) => blocksOf(file, checker));
  const blocks = tests.flatMap((one) => one.blocks);
  const users = sources
    .filter((file) => /^examples\/|^README-/.test(fileOf(file)))
    .map((file) => ({ calls: callsIn([file], checker), direct: callsIn([file], checker), file: fileOf(file) }));
  const examples = users
    .filter(({ file }) => file.startsWith('examples/'))
    .map((one) => ({ ...one, title: `T12/example ${basename(one.file, '.ts')}` }));
  const reds = redProofs();
  const runs = runsOf().filter(isGoodRun);

  const keysOfBuilder = new Map(
    [...found]
      .filter(([, { area, files }]) => area === 'dvpn' && files[0].includes('/instructions/'))
      .map(([key, { files, name }]) => [`${files[0]} ${name}`, key]),
  );
  const namesIn = Map.groupBy(found.values(), ({ files }) => files[0]);
  // Only names that are no usual words, or "live" and "load" in a sentence would mean the functions.
  const methodsIn = (file) =>
    namesIn
      .get(file)
      .map(({ name }) => name.split(/[. ]/).at(-1))
      .filter((name) => /[a-z][A-Z]/.test(name));
  const rows = [...found].map(([key, { area, files, name }]) => {
    const keys = [key];
    // A generated instruction is also called when the function of the SDK that is made of it is.
    if (keysOfBuilder.has(`${files[0]} ${name}`))
      for (const [other, one] of found) if (one.files.slice(1).includes(files[0])) keys.push(other);
    const isIn = ({ calls }) => keys.some((one) => calls.has(one));
    const whole = WHOLE_AREAS.filter(([names]) => names.test(`${area} ${name}`)).map(([, title]) => title);
    const mine = blocks.filter((block) => isIn(block) || whole.includes(block.title));
    const size = [...found.values()].filter((one) => one.area === area).length;
    const method = name.split('.').at(-1);
    const isReal = (run) =>
      isListed(run, files) &&
      [...mine, ...examples.filter(isIn)].some(
        ({ direct, file, title }) =>
          // A helper such as the sweep sends an instruction only when there is something to do.
          (run.instructions ||
            run.case.startsWith('T3/') ||
            !instructionOf(files) ||
            keys.some((one) => direct.has(one))) &&
          // An instruction that a run lists did land; the test that sent it may have another title, such as the sweep.
          (covers(run, title) || (run.instructions && instructionOf(files) && file.startsWith('tests/live/'))) &&
          hasCounted(run, title, size) &&
          hasCalled(run, title, method),
      );
    const proof = {
      blocks: mine,
      reds: reds.filter((red) =>
        isRedFor(red, {
          blocks: mine,
          files,
          isAlone: namesIn.get(files[0]).length === 1,
          method,
          others: methodsIn(files[0]),
        }),
      ),
      runs: runs.filter(isReal),
    };
    if (ONLY_INPUT_FROM_GO.has(name)) proof.blocks = mine.map((block) => ({ ...block, hasVectors: false }));
    return { ...judge(proof), ...proof, area, key, name };
  });
  const usedBy = users.map(({ calls, file }) => ({
    file: file.replace(/^README-(\d+)\.ts$/, 'README.md, block $1'),
    names: rows.filter(({ key }) => calls.has(key)),
  }));
  return {
    parts,
    plan: planned(
      tests.flatMap(({ titles }) => titles),
      runs,
    ),
    rows,
    usedBy,
  };
}

/** A run that lists its instructions proves only those. */
function isListed({ instructions }, files) {
  const instruction = instructionOf(files);
  return !instructions || instruction === undefined || instructions.includes(instruction);
}

function instructionOf(files) {
  const file = files.find((path) => path.includes('/generated/dvpn/instructions/'));
  return file && basename(file, '.ts').replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** The ids of the plan that no test file has. */
function planned(titles, runs) {
  const ids = [...read('docs/TEST-PLAN.md').matchAll(/^\| (T\d+\/[^|]+?) \|/gm)].map(([, id]) => id);
  const exact = new Set(titles);
  // A pattern has to say its layer, or it would fit everything.
  const patterns = [...exact].filter((title) => /^T\d+\/.*(?:\$|%|\*)/.test(title)).map(patternOf);
  const onDevnet = new Set(runs.flatMap(({ instructions = [] }) => instructions.map((name) => `T5/dvpn/${name}`)));
  const open = [];
  let byPattern = 0;
  for (const id of ids) {
    if (exact.has(id) || onDevnet.has(id)) continue;
    if (patterns.some((pattern) => pattern.test(id))) byPattern += 1;
    else open.push(id);
  }
  return { byPattern, ids: ids.length, open };
}

const lowest = (states) => STATES.findLast((state) => states.includes(state));
const some = (list, most = 3) =>
  list.length === 0
    ? '–'
    : list.slice(0, most).join('<br>') + (list.length > most ? `<br>and ${list.length - most} more` : '');
const unique = (list) => [...new Set(list)];
const runText = ({ case: id, date, network, run }) => `${id} (${date}, ${network ?? run})`;

function textFor({ parts, plan, rows, usedBy }) {
  const areas = [...Map.groupBy(rows, ({ area }) => area)].sort(([a], [b]) => (a < b ? -1 : 1));
  const count = (list, state) => list.filter((row) => row.state === state).length;
  const lines = [
    '# Status',
    '',
    'Written by `node tools/status.mjs` from the sources, the tests, the red proofs and `proof/runs.jsonl`. Do not edit it.',
    '',
    '- **Verified**: a test calls it, a deliberate break was seen by such a test, and it ran against a real program, server or chain.',
    '- **Verified (Go vectors)**: the same, but in place of the run its results equal the values that the public Go code printed.',
    '- **Tested**: a test calls it.',
    '- **Exists**: neither.',
    '',
    `The state of an area is that of its weakest name. Types, constants and errors are not judged, nor are ${parts} generated parts`,
    '(encoders, decoders, sizes and the like) that the names below are made of.',
    '',
    '| Area | State | Names | Verified | Go vectors | Tested | Exists |',
    '|---|---|---|---|---|---|---|',
    ...areas.map(
      ([area, list]) =>
        `| ${area} | ${lowest(list.map(({ state }) => state))} | ${list.length} | ${STATES.map((state) => count(list, state)).join(' | ')} |`,
    ),
    `| **all** | | ${rows.length} | ${STATES.map((state) => count(rows, state)).join(' | ')} |`,
    '',
    '## Used in README.md and the examples, and not Verified',
    '',
    ...unverified(usedBy).map((text) => `- ${text}`),
    ...(unverified(usedBy).length === 0 ? ['Nothing.'] : []),
    '',
    '## Ids of the test plan',
    '',
    `${plan.ids} ids, ${plan.open.length} open: no test file has them. ${plan.byPattern} are there only as a pattern, such as \`T3/$name\`.`,
    '',
    ...[...Map.groupBy(plan.open, (id) => id.split('/')[0])].map(
      ([layer, ids]) => `- ${layer}: ${ids.length}: ${ids.map((id) => `\`${id}\``).join(', ')}`,
    ),
  ];
  for (const [area, list] of areas) {
    lines.push(
      '',
      `## ${area}`,
      '',
      '| Name | State | Tests | Red proof | Real run | Missing |',
      '|---|---|---|---|---|---|',
    );
    for (const { blocks, missing, name, reds, runs, state } of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const cells = [
        `\`${name}\``,
        state,
        some(unique(blocks.map(({ title }) => title))),
        some(unique(reds.map(({ what }) => what)), 1),
        some(runs.map(runText), 2),
        missing.join(', ') || '–',
      ];
      lines.push(`| ${cells.map((cell) => cell.replaceAll('|', '\\|')).join(' | ')} |`);
    }
  }
  return `${lines.join('\n')}\n`;
}

const unverified = (usedBy) =>
  usedBy.flatMap(({ file, names }) =>
    names
      .filter(({ state }) => !GOOD_STATES.includes(state))
      .map(({ missing, name, state }) => `${file}: \`${name}\` is ${state}; missing: ${missing.join(', ')}`),
  );

/** What is wrong with a STATUS.md and its use; nothing when it may stay. */
export function problems(written, expected, usedBy) {
  return [
    ...(written === expected ? [] : ['docs/STATUS.md is old, or was changed by hand: run node tools/status.mjs']),
    ...unverified(usedBy),
  ];
}

// ─── The self-test ───

function selftest() {
  const block = { file: 'tests/a.test.ts', title: 'T1/a' };
  const mine = { blocks: [block], files: ['src/a.ts'], isAlone: false };
  const red = { file: 'src/a.ts', seenBy: ['T1/a'], tests: [] };
  const run = { case: 'T5/a', network: 'devnet', result: '3 of 3' };
  const good = { blocks: [block], reds: [red], runs: [run] };
  const page = '| `a` | Tested |\n';
  const cases = {
    'a full proof is Verified': judge(good).state === 'Verified',
    'without a red proof only Tested': judge({ ...good, reds: [] }).state === 'Tested',
    'without a run only Tested': judge({ ...good, runs: [] }).state === 'Tested',
    'Go vectors stand for the run, and say so':
      judge({ ...good, blocks: [{ hasVectors: true }], runs: [] }).state === BY_VECTORS,
    'Go vectors do not stand for the red proof':
      judge({ ...good, blocks: [{ hasVectors: true }], reds: [], runs: [] }).state === 'Tested',
    'without a test only Exists': judge({ ...good, blocks: [] }).state === 'Exists',
    'a run of 2 of 3 is not good': !isGoodRun({ ...run, result: '2 of 3' }) && isGoodRun(run),
    'a run that failed is not good': !isGoodRun({ ...run, result: 'counts as failed' }),
    'a local run without the program is not real': !isGoodRun({ case: 'T6/a', result: '3 of 3', run: 'local Linux' }),
    'a real server on a local chain counts by its id, and no other test there does':
      isGoodRun({ case: 'T5/kora', result: '5 of 5 with a real Kora', run: 'local chain' }) &&
      isGoodRun({ case: 'T5/kora, T5/kora/sign', result: '6 of 6 with a real Kora', run: 'local chain' }) &&
      !isGoodRun({ case: 'T5/kora, T5/other', result: '6 of 6 with a real Kora', run: 'local chain' }) &&
      !isGoodRun({ case: 'T5/kora', result: '4 of 5 with a real Kora', run: 'local chain' }) &&
      !isGoodRun({ case: 'T5/kora', result: '5 of 5', run: 'local chain' }) &&
      isGoodRun({ case: 'T5/key-files-with-go', result: '4 of 4 with the real Go SDK', run: 'public run' }) &&
      !isGoodRun({ case: 'T5/key-files-with-go', result: '4 of 4 with a real Kora', run: 'public run' }) &&
      !isGoodRun({ case: 'T5/other', result: '5 of 5 with a real Kora', run: 'local chain' }),
    'the parser of one event counts only when the record names those parsers':
      !hasCalled({ case: 'T3/dvpn' }, 'T3/dvpn/grants', 'parseGrantOpenedEvent') &&
      !hasCalled({ case: 'T5/live-events' }, 'T5/live-events', 'parseGrantOpenedEvent') &&
      hasCalled({ case: 'T3/dvpn, T3/own-parsers' }, 'T3/dvpn/grants', 'parseGrantOpenedEvent') &&
      hasCalled({ case: 'T3/dvpn' }, 'T3/dvpn/grants', 'parseDvpnEvent'),
    'a call that a run may have left out counts only when its record names it':
      !hasCalled({ case: 'T7/live-daemon' }, 'T7/live-daemon', 'startSession') &&
      !hasCalled({ case: 'T7/StopSession, T7/live-daemon' }, 'T7/live-daemon', 'startSession') &&
      hasCalled({ case: 'T7/StartSession, T7/live-daemon' }, 'T7/live-daemon', 'startSession') &&
      hasCalled({ case: 'T7/live-daemon' }, 'T7/live-daemon', 'getVersion'),
    'a market run from before splitPairs does not count for it':
      !hasCalled({ case: 'T5/dvpn/market' }, 'T5/dvpn/market', 'splitPairs') &&
      hasCalled({ case: 'T5/dvpn/market, T5/dvpn/market/splitPairs' }, 'T5/dvpn/market', 'splitPairs') &&
      hasCalled({ case: 'T5/dvpn/market' }, 'T5/dvpn/market', 'splitBatches'),
    'a run with a node on a local chain counts only when a real node was there, and only for its two names':
      isGoodRun({ case: 'T6/local-node', result: '2 of 2 with a real node', run: 'public run' }) &&
      !isGoodRun({ case: 'T6/local-node', result: '2 of 2', run: 'public run' }) &&
      hasCalled({ case: 'T6/local-node' }, 'T6/local-node', 'decodeEvent') &&
      hasCalled({ case: 'T6/local-node' }, 'T6/local-node', 'releaseTickets') &&
      !hasCalled({ case: 'T6/local-node' }, 'T6/local-node', 'openLease'),
    'a run with a client and a node on a local chain counts only when both were real, and only for its four names':
      isGoodRun({ case: 'T7/local-session', result: '2 of 2 with a real client and node', run: 'public run' }) &&
      !isGoodRun({ case: 'T7/local-session', result: '2 of 2 with a real node', run: 'public run' }) &&
      ['getSession', 'startSession', 'stopSession', 'watchSession'].every((name) =>
        hasCalled({ case: 'T7/local-session' }, 'T7/local-session', name),
      ) &&
      !hasCalled({ case: 'T7/local-session' }, 'T7/local-session', 'getNodeSession') &&
      !hasCalled({ case: 'T7/local-session' }, 'T7/local-session', 'openNode'),
    'a run over all filters counts only when it went through as many as there are':
      hasCounted({ result: '12 of 12: 138 filters in 149 searches' }, 'T5/live-filters', 138) &&
      !hasCounted({ result: '12 of 12: 137 filters in 148 searches' }, 'T5/live-filters', 138) &&
      !hasCounted({ result: '12 of 12' }, 'T5/live-filters', 138) &&
      hasCounted({ result: '12 of 12' }, 'T5/live-reads', 138),
    'a run is about its own tests only': covers(run, 'T5/a') && covers(run, 'T5/a/b') && !covers(run, 'T5/ab'),
    'a red proof of its file and test counts': isRedFor(red, mine),
    'a red proof of another file does not': !isRedFor({ ...red, file: 'src/b.ts' }, mine),
    'a red proof seen by another test does not': !isRedFor({ ...red, seenBy: ['T1/b'] }, mine),
    'a red proof of another call in the same table does not': !isRedFor(
      { ...red, seenBy: ['T6/nodeapi/getLease ok'] },
      { ...mine, blocks: [{ ...block, title: 'T6/${name}/%s' }], method: 'getHealth' },
    ),
    'a red proof that names another function does not': !isRedFor(
      { ...red, what: 'getLease asks another path' },
      { ...mine, method: 'getHealth', others: ['getHealth', 'getLease'] },
    ),
    'a break of one method of the user does not count for the next': !isRedFor(
      { ...red, file: 'src/sdk/user.ts', what: 'the rent has no receiver' },
      { ...mine, files: ['src/sdk/user.ts'], method: 'closeGrant' },
    ),
    'a title with a comma is found whole': isRedFor(
      { ...red, seenBy: ['T1/b (x', 'y)'], seenText: 'T1/b (x, y)' },
      { ...mine, blocks: [{ ...block, title: 'T1/b (x, y)' }] },
    ),
    'a red proof without a test does not': !isRedFor({ ...red, seenBy: [] }, mine),
    'a row changed by hand is refused': problems(page.replace('Tested', 'Verified'), page, []).length === 1,
    'the right page is not refused': problems(page, page, []).length === 0,
    'an example with a Tested name is refused':
      problems(page, page, [
        { file: 'examples/a.ts', names: [{ missing: ['a real run'], name: 'a', state: 'Tested' }] },
      ]).length === 1,
  };
  const wrong = Object.entries(cases).filter(([, isRight]) => !isRight);
  for (const [name] of wrong) console.log(`WRONG  ${name}`);
  console.log(`selftest: ${Object.keys(cases).length - wrong.length} of ${Object.keys(cases).length}`);
  return wrong.length === 0;
}

// ─── Start ───

const [flag] = process.argv.slice(2);
if (flag !== undefined && !['--check', '--missing', '--selftest'].includes(flag)) throw new Error(`unknown: ${flag}`);
if (flag === '--selftest') process.exit(selftest() ? 0 : 1);

const status = build();
const text = textFor(status);
if (flag === '--check') {
  const found = problems(existsSync(OUT) ? readFileSync(OUT, 'utf8').replaceAll('\r', '') : '', text, status.usedBy);
  console.log(found.length === 0 ? 'docs/STATUS.md: up to date' : found.join('\n'));
  process.exit(found.length === 0 ? 0 : 1);
}
if (flag === '--missing') {
  for (const { area, missing, name, state } of status.rows)
    if (!GOOD_STATES.includes(state)) console.log(`${area}\t${name}\t${state}\t${missing.join(', ')}`);
} else {
  writeFileSync(OUT, text);
  console.log(text.slice(0, text.indexOf('## Ids')));
}
