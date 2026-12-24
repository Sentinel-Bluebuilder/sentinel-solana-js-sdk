// Finds the breaks of tests/breaks.txt that use a name that is not there. Such code only throws, whatever the tests look
// at, so a red test proves nothing about it. It runs no test and changes no file: the broken text stays in memory.
//
//   node tools/break-names.mjs <part> <parts>   the same breaks as this part of tools/breaks.mjs
//   node tools/break-names.mjs --selftest
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

import ts from 'typescript';

import { breakFile, BREAKS, parseList, partOf } from './breaks.mjs';

/** What TypeScript says about a name, an export, a module or a private field that is not there while the code runs. */
const UNKNOWN = new Set([
  1111, 1361, 1362, 2304, 2305, 2307, 2318, 2459, 2460, 2503, 2552, 2580, 2582, 2583, 2584, 2591, 2592, 2593, 2614, 2662,
  2663, 2693, 2724, 18004,
]);
/** A property that is not there. It counts only for `this`: elsewhere many breaks leave a type behind on purpose. */
const NO_PROPERTY = new Set([2339, 2551]);

// ─── One program for all breaks ───

/** Keeps one language service. `texts` holds what a file contains instead of what is on the disk. */
function newChecker(files) {
  const { config, error } = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, ' '));
  const { options } = ts.parseJsonConfigFileContent({ ...config, files, include: [] }, ts.sys, process.cwd());

  const texts = new Map();
  const versions = new Map();
  const roots = files.map((file) => resolve(file).replaceAll('\\', '/'));
  const service = ts.createLanguageService({
    directoryExists: ts.sys.directoryExists,
    fileExists: (path) => texts.has(path) || ts.sys.fileExists(path),
    getCompilationSettings: () => options,
    getCurrentDirectory: () => process.cwd(),
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    getDirectories: ts.sys.getDirectories,
    getScriptFileNames: () => roots,
    getScriptSnapshot: (path) => {
      const text = texts.get(path) ?? ts.sys.readFile(path);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getScriptVersion: (path) => String(versions.get(path) ?? 0),
    readDirectory: ts.sys.readDirectory,
    readFile: (path) => texts.get(path) ?? ts.sys.readFile(path),
    realpath: ts.sys.realpath,
  });

  /** The unknown names of a file that holds this text, or what is on the disk when there is none. */
  return (file, text) => {
    const path = resolve(file).replaceAll('\\', '/');
    if (text === undefined) texts.delete(path);
    else texts.set(path, text);
    versions.set(path, (versions.get(path) ?? 0) + 1);
    const source = service.getProgram().getSourceFile(path);
    if (!source) throw new Error(`${file}: not in the program`);
    const found = service.getSemanticDiagnostics(path).filter((one) => isUnknown(one, source));
    texts.delete(path);
    versions.set(path, versions.get(path) + 1);
    return found.map(({ messageText, start }) => {
      const { line } = source.getLineAndCharacterOfPosition(start);
      return `${file}:${line + 1} ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
    });
  };
}

function isUnknown({ code, start }, source) {
  if (!UNKNOWN.has(code) && !NO_PROPERTY.has(code)) return false;
  const node = nodeAt(source, start);
  if (NO_PROPERTY.has(code)) {
    return ts.isPropertyAccessExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ThisKeyword;
  }
  return !isOnlyType(node);
}

/** A type is gone before the code runs, so a wrong name in one changes nothing. */
function isOnlyType(node) {
  for (let one = node; one !== undefined; one = one.parent) {
    if (ts.isTypeNode(one) || ts.isInterfaceDeclaration(one) || ts.isTypeAliasDeclaration(one)) {
      // `extends Name<T>` of a class has the form of a type, and the name in it is a value.
      if (!ts.isExpressionWithTypeArguments(one)) return true;
      if (one.parent.token === ts.SyntaxKind.ImplementsKeyword) return true;
    }
    if ((ts.isImportSpecifier(one) || ts.isExportSpecifier(one) || ts.isImportClause(one)) && one.isTypeOnly) return true;
    if (ts.isExportDeclaration(one) && one.isTypeOnly) return true;
    if (ts.isImportDeclaration(one) && one.importClause?.isTypeOnly) return true;
  }
  return false;
}

function nodeAt(source, position) {
  let found = source;
  const visit = (node) => {
    if (node.getStart(source) > position || position >= node.getEnd()) return;
    found = node;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  return found;
}

// ─── One part ───

function run(part, parts) {
  const rows = partOf(parseList(readFileSync(BREAKS, 'utf8')), part, parts)
    .flat()
    .filter(({ file }) => file.endsWith('.ts'))
    .sort((a, b) => (a.file < b.file ? -1 : 1));
  const files = [...new Set(rows.map(({ file }) => file))];
  const unknownNames = newChecker(files);
  let problems = 0;
  const tell = (line) => {
    problems += 1;
    console.log(line);
  };

  // Where a name is unknown already, a new one says nothing.
  for (const file of files) for (const what of unknownNames(file)) tell(`unknown name without a break ${what}`);
  for (const row of rows) {
    const { broken, state, why = '' } = breakFile(row);
    if (broken === undefined) tell(`${state} ${row.name} ${why}`);
    else for (const what of unknownNames(row.file, broken)) tell(`unknown name ${row.name} ${what}`);
  }
  console.log(`${rows.length} breaks in ${files.length} sources looked at for unknown names, ${problems} problems`);
  return problems === 0;
}

// ─── Self-test ───

function selftest() {
  const file = 'src/tx/prepare.ts';
  const made = 'src/break-names-selftest.ts';
  if (existsSync(made)) throw new Error(`${made} is there already`);
  const unknownNames = newChecker([file, made]);
  const countOf = (text) => unknownNames(made, text).length;
  const ofBreak = (expression) => {
    const { broken, state, why } = breakFile({ expression, file });
    if (broken === undefined) throw new Error(`the break of the selftest: ${state} ${why}`);
    return unknownNames(file, broken);
  };
  const use = String.raw`s/error instanceof NotHandedOverError;/findCause(error, NotHandedOverError) !== undefined;/`;
  const take = String.raw`s/import \{ inStep, /import { findCause, inStep, /`;
  const bad = ofBreak(use);
  const start = 'export class Box {\n  size = 1;\n  open(): void {\n    ';
  const inBox = (line) => countOf(`${start}${line}\n  }\n}\n`);

  const checks = {
    'the source without a break has none': unknownNames(file).length === 0,
    'a break that forgot its import': bad.length === 1 && bad[0].includes("'findCause'"),
    'the same one with its import': ofBreak(`${use}; ${take}`).length === 0,
    'nothing is left of the break before': unknownNames(file).length === 0,
    'an import that is not exported': countOf("import { none } from './core/wait.js';\nnone();\n") === 1,
    'a file that is not there': countOf("import { sleep } from './core/none.js';\nvoid sleep(1);\n") === 1,
    'a type that is used as a value': countOf("import type { sleep } from './core/wait.js';\nvoid sleep(1);\n") === 1,
    'a member written short': countOf('export const box = { none };\n') === 1,
    'a class that is not there': countOf('export class Box extends None<string> {}\n') === 1,
    'a member of this': inBox('this.none();') === 1,
    'a private member of this': inBox('this.#none();') === 1,
    'a member of this that is there': inBox('this.size = 2;') === 0,
    'a member of something else passes': inBox('[1].none();') === 0,
    'a value of another type passes': inBox("this.size = 'x';") === 0,
    'a wrong name in a type passes': countOf("export const one = 'x' as None;\nexport type Two = None[];\n") === 0,
  };
  const wrong = Object.keys(checks).filter((name) => !checks[name]);
  for (const name of wrong) console.error(`wrong: ${name}`);
  console.log(`selftest: ${Object.keys(checks).length - wrong.length} of ${Object.keys(checks).length}`);
  return wrong.length === 0;
}

const [part, parts] = process.argv.slice(2);
if (part === '--selftest') process.exitCode = selftest() ? 0 : 1;
else if (Number(part) >= 1 && Number(part) <= Number(parts)) process.exitCode = run(Number(part), Number(parts)) ? 0 : 1;
else throw new Error('usage: node tools/break-names.mjs <part> <parts> | --selftest');
