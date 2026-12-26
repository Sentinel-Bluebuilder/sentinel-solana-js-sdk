// The result of one mutation run: the score, and every change of the code that no test noticed.
//   node tools/mutation-report.mjs <report.json>
//   node tools/mutation-report.mjs --selftest   which changes count as "change nothing", and which do not
import { readFileSync } from 'node:fs';
import process from 'node:process';

/** The goal for the money paths, in percent. */
const GOAL = 85;
const PERCENT = 100;
/** `a > b ? a : b`: with `>=` it gives the same, because then both are equal. No test can notice that. */
const LARGER_OR_SMALLER = /\b(\w+) [<>] (\w+) \? (?:\1 : \2|\2 : \1)(?![\w.(])/g;
/** A list of names for checkNames: not exported, and with nothing in it but `name: true` and the names of another list. */
const NAME_LIST =
  /^const (\w+): Readonly<Record<keyof \w+, true>> = \{(?:\s*(?:\w+: true|\.\.\.\w+)(?:,|(?=\s*\})))*\s*\};$/gm;

/** The names that `changer` of src/sdk/build.ts gets beside the fields that may stay. It hands them to checkNames only. */
const OTHER_NAMES = /(\bchanger\(client, [\w.]+, \{\n\s+others: )\{ (?:\w+: true(?:, | (?=\})))+\},\n\s+unchanged: \{/g;
const CHANGER = /^import \{[^}]*\bchanger\b[^}]*\} from '\.\/build\.js';$/m;

/** Where those names stand, in a file that has `changer` from the SDK. */
function otherNames(text) {
  if (!CHANGER.test(text)) return [];
  return [...text.matchAll(OTHER_NAMES)].map(({ 0: whole, 1: before, index }) => {
    const start = index + before.length;
    return { end: start + whole.slice(before.length).indexOf('}'), start };
  });
}

/**
 * Where the lists of names stand. checkNames reads only the names, so no test can notice that a value is false. If one
 * list of the file is used for anything else, none of them counts: it could have its values from another one.
 */
function nameLists(text) {
  const lists = [...text.matchAll(NAME_LIST)];
  const rest = text.replace(NAME_LIST, '');
  const isOnlyRead = ([, name]) => {
    const uses = rest.match(new RegExp(`\\b${name}\\b`, 'g'))?.length ?? 0;
    return uses > 0 && uses === (rest.match(new RegExp(`\\bcheckNames\\(\\w+, ${name}\\);`, 'g'))?.length ?? 0);
  };
  const spread = new Set(lists.flatMap(([list]) => [...list.matchAll(/\.\.\.(\w+)/g)].map(([, name]) => name)));
  const isFine = (list) => isOnlyRead(list) || (spread.has(list[1]) && !new RegExp(`\\b${list[1]}\\b`).test(rest));
  return lists.every(isFine) ? lists.map(({ 0: list, index }) => ({ end: index + list.length, start: index })) : [];
}

/** Tells whether the change is one that no test can notice. */
function isSame({ location: { end, start }, mutatorName, replacement }, text) {
  if (start.line !== end.line) return false;
  const line = text.split('\n')[start.line - 1];
  const from = start.column - 1;
  if (mutatorName === 'EqualityOperator' && /[<>]=/.test(replacement)) {
    return [...line.matchAll(LARGER_OR_SMALLER)].some(({ index }) => index === from);
  }
  if (mutatorName !== 'BooleanLiteral' || replacement !== 'false') return false;
  if (line.slice(from, end.column - 1) !== 'true' || !/\w: $/.test(line.slice(0, from))) return false;
  const at = text.split('\n', start.line - 1).join('\n').length + (start.line > 1 ? 1 : 0) + from;
  return [...nameLists(text), ...otherNames(text)].some((list) => list.start < at && at < list.end);
}

function report(path) {
  const { files } = JSON.parse(readFileSync(path, 'utf8'));
  if (Object.keys(files).length === 0) console.log('nothing was changed: the report names no file');
  for (const [file, { mutants, source }] of Object.entries(files)) {
    const text = source.replaceAll('\r', '');
    const lines = text.split('\n');
    const same = mutants.filter((one) => one.status === 'Survived' && isSame(one, text));
    const count = (...states) => mutants.filter((one) => states.includes(one.status) && !same.includes(one)).length;
    const seen = count('Killed', 'Timeout');
    const all = seen + count('Survived', 'NoCoverage');
    if (all === 0) {
      console.log(`${file}: nothing in it can be changed`);
      continue;
    }
    const score = (seen / all) * PERCENT;
    const notRun = count('CompileError', 'RuntimeError', 'Ignored', 'Pending');
    console.log(
      `${file}: ${score.toFixed(1)} % (${seen} of ${all} changes noticed, ${same.length} change nothing, ${notRun} could not run), goal ${GOAL} %`,
    );
    for (const one of mutants) {
      const { location, mutatorName, replacement, status } = one;
      if (same.includes(one)) continue;
      if (status !== 'Survived' && status !== 'NoCoverage') continue;
      const { end, start } = location;
      const first = lines[start.line - 1];
      const before =
        start.line === end.line
          ? first.slice(start.column - 1, end.column - 1)
          : `${first.slice(start.column - 1)} ...`;
      const note = status === 'NoCoverage' ? ' (no test comes here)' : '';
      console.log(`  ${start.line}: ${mutatorName}: ${before}  =>  ${replacement.replaceAll('\n', ' ')}${note}`);
    }
    if (score < GOAL) process.exitCode = 1;
  }
}

function selftest() {
  const list = 'const NAMES: Readonly<Record<keyof Options, true>> = {\n  a: true,\n  signal: true,\n};\n';
  const use = 'checkNames(options, NAMES);\n';
  const short = 'const NAMES: Readonly<Record<keyof Options, true>> = { a: true, b: true };\n';
  const more = 'const MORE: Readonly<Record<keyof Other, true>> = {\n  ...NAMES,\n  b: true,\n};\n';

  const taken = "import { builder, changer } from './build.js';\n";
  const change = 'x: changer(client, dvpn.getX, {\n  others: { a: true, b: true },\n  unchanged: { uri: null },\n}),\n';

  /** Counts the changes of a `true` in the text that are said to change nothing. */
  const counted = (text, replacement = 'false', mutatorName = 'BooleanLiteral') =>
    [...text.matchAll(/\btrue\b/g)].filter(({ index }) => {
      const before = text.slice(0, index).split('\n');
      const column = before.at(-1).length + 1;
      const [end, start] = [column + 'true'.length, column].map((one) => ({ column: one, line: before.length }));
      return isSame({ location: { end, start }, mutatorName, replacement }, text);
    }).length;
  const compared = (text) => {
    const location = { end: { column: 6, line: 1 }, start: { column: 1, line: 1 } };
    return isSame({ location, mutatorName: 'EqualityOperator', replacement: 'a >= b' }, text);
  };

  const wrong = Object.entries({
    'a list of names': counted(list + use) === 2,
    'a list on one line': counted(short + use) === 2,
    'a list that takes the names of another': counted(`${list}${more}checkNames(other, MORE);\n`) === 3,
    'only the list, not what stands around it': counted(`const x = { a: true };\n${list}${use}y({ b: true });\n`) === 2,
    'not a list that nobody reads': counted(list) === 0,
    'not a list whose values are read': counted(`${list}${use}if (NAMES.a) go();\n`) === 0,
    'not one whose values are read through another': counted(`${list}${more}if (MORE.a) go();\n`) === 0,
    'not one that is exported': counted(`export ${list}${use}`) === 0,
    'not one of another type': counted(list.replace(', true>', ', boolean>') + use) === 0,
    'not one with another value in it': counted(list.replace('a: true', 'a: true, b: false') + use) === 0,
    'not another change of the same place': counted(list + use, 'null') + counted(list + use, 'false', 'Other') === 0,
    'the names beside the fields that stay': counted(taken + change) === 2,
    'not those of another function with that name': counted(change) === 0,
    'not the fields that stay': counted(taken + change.replace('uri: null', 'uri: true')) === 2,
    'not a list of another function': counted(taken + change.replace('changer(', 'builder(')) === 0,
    'not one with another value beside the names': counted(taken + change.replace('b: true', 'b: false')) === 0,
    'the larger of two': compared('a > b ? a : b') && !compared('a > b ? a : c'),
  }).filter(([, isRight]) => !isRight);
  for (const [name] of wrong) console.log(`  WRONG  ${name}`);
  console.log(wrong.length === 0 ? 'selftest passed' : `selftest FAILED: ${wrong.length}`);
  if (wrong.length > 0) process.exitCode = 1;
}

const [what] = process.argv.slice(2);
if (what === '--selftest') selftest();
else report(what);
