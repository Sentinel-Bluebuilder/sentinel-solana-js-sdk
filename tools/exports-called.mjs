// T10/every-export-called: which test uses each thing that the package offers.
//
//   node tools/exports-called.mjs           the exports that no test uses; exit 1 when there is one
//   node tools/exports-called.mjs --list    every export with its tests
//
// It reads the tests with the compiler and follows each name to its source, so an import from the entry point, from the
// source file and through a namespace all count. A function has to be called or handed over, a class made, handed over
// or compared with, a constant read. Types have nothing to run. That a test uses a name does not say that it checks it:
// that is what the red proofs are for.
import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..');

const { exports } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const sourceOf = (target) => resolve(ROOT, target.replace('./dist/', './src/').replace(/\.js$/, '.ts'));
const entries = Object.entries(exports).map(([name, target]) => ({ name, path: sourceOf(target) }));

const { config } = ts.readConfigFile(join(ROOT, 'tsconfig.json'), (path) => ts.sys.readFile(path));
const { fileNames, options } = ts.parseJsonConfigFileContent({ ...config, include: ['tests'] }, ts.sys, ROOT);
const program = ts.createProgram([...new Set([...fileNames, ...entries.map(({ path }) => path)])], options);
const checker = program.getTypeChecker();

const pathOf = (file) => relative(ROOT, file.fileName).replaceAll('\\', '/');
const targetOf = (symbol) => ((symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : checker.getAliasedSymbol(symbol));
const isModule = (symbol) => symbol.declarations?.some(ts.isSourceFile) ?? false;
const isGenerated = (symbol) =>
  symbol.declarations?.some((node) => {
    const file = node.getSourceFile();
    return pathOf(file).startsWith('src/generated/') || file.text.startsWith('// Written by tools/');
  }) ?? false;

/** Tests that go through a family of names, and check each. */
const FAMILIES = [{ test: 'tests/nodeapi/nodeapi.test.ts', names: /^\.\/nodeapi REASON_/ }];

// ─── What the package offers ───

/** Symbol → { names, tests }. One thing can have several names. */
const offered = new Map();
let types = 0;

function offer(symbol, name) {
  const target = targetOf(symbol);
  if (isModule(target)) {
    for (const member of checker.getExportsOfModule(target)) offer(member, `${name}.${member.name}`);
    return;
  }
  if ((target.flags & ts.SymbolFlags.Value) === 0) {
    types += 1;
    return;
  }
  const known = offered.get(target) ?? { names: [], tests: new Set() };
  known.names.push(name);
  offered.set(target, known);
}

for (const { name, path } of entries) {
  const module = checker.getSymbolAtLocation(program.getSourceFile(path));
  for (const symbol of checker.getExportsOfModule(module)) offer(symbol, `${name} ${symbol.name}`);
}

// ─── What the tests use ───

const isInImport = (node) =>
  ts.findAncestor(node, (at) => ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) !== undefined;

/** `typeof X` in a type, and a class that stands for the type of its objects. */
const isInType = (node) =>
  ts.isPartOfTypeNode(node) || ts.isTypeQueryNode(node.parent) || ts.findAncestor(node, ts.isTypeNode) !== undefined;

function symbolAt(node) {
  const { parent } = node;
  // `{ name }` is the name of a member and the value at the same time.
  if (ts.isShorthandPropertyAssignment(parent)) return checker.getShorthandAssignmentValueSymbol(parent);
  // `const { name } = module` and `const { name: other } = module`.
  if (
    ts.isBindingElement(parent) &&
    ts.isObjectBindingPattern(parent.parent) &&
    (parent.propertyName ?? parent.name) === node
  ) {
    return checker.getTypeAtLocation(parent.parent).getProperty(node.text);
  }
  return checker.getSymbolAtLocation(node);
}

function use(node, test) {
  const symbol = symbolAt(node);
  if (!symbol) return;

  const target = targetOf(symbol);
  offered.get(target)?.tests.add(test);

  // A whole module of generated code that is handed over, for a test that goes through all of it.
  const { parent } = node;
  const isPart =
    (ts.isPropertyAccessExpression(parent) && parent.expression === node) ||
    (ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name));
  if (!isModule(target) || isPart) return;
  for (const member of checker.getExportsOfModule(target)) {
    const inner = targetOf(member);
    if (isGenerated(inner)) offered.get(inner)?.tests.add(`${test} (all)`);
  }
}

for (const file of program.getSourceFiles()) {
  const test = pathOf(file);
  if (!test.startsWith('tests/')) continue;
  const visit = (node) => {
    if (ts.isIdentifier(node) && !isInImport(node) && !isInType(node)) use(node, test);
    ts.forEachChild(node, visit);
  };
  visit(file);
}

for (const { names, tests } of offered.values()) {
  for (const family of FAMILIES) if (names.some((name) => family.names.test(name))) tests.add(family.test);
}

// ─── Report ───

const all = [...offered.values()].sort((a, b) => (a.names[0] < b.names[0] ? -1 : 1));
const unused = all.filter(({ tests }) => tests.size === 0);
const shown = process.argv.includes('--list') ? all : unused;
for (const { names, tests } of shown) console.log(`${names.join(' = ')}: ${[...tests].sort().join(', ') || 'NO TEST'}`);
console.log(`${all.length} exports with a value, ${types} types; without a test: ${unused.length}`);
process.exitCode = unused.length > 0 ? 1 : 0;
