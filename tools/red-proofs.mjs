// Red proofs: breaks the code in one place at a time and notes which tests see it. The breaks are in
// tests/red/<list>.txt, one a line: name|file|perl expression|test files. A bar inside is written \x7c, and a line that
// starts with # is a remark. The names say what is wrong then, so the lists stay in this repo; see `--neutral`.
//
//   node tools/red-proofs.mjs --check       every break, and each part of it, changes its file and can be read; runs no test
//   node tools/red-proofs.mjs --selftest
//   node tools/red-proofs.mjs --neutral     writes tests/breaks.txt for the public repo: no names, only public files
//   node tools/red-proofs.mjs --take <results...>   writes the rows of a public run to .work/red-results/ledger.md
//   tools/red-proofs.sh <copy> <list> <first> <number>   runs them, on a copy of the folder in Linux
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { breakFile, BREAKS, judge, parseLine, parseList, prove, runTests, syntaxError } from './breaks.mjs';

const LISTS = 'tests/red';
const RESULTS = '.work/red-results';
const ID_LENGTH = 12;
/** The mirror tool refuses an address that it does not know, so such a break stays here. */
const ADDRESS = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
const WIDTH = 'UNREADABLE'.length;

// ─── Lists ───

const listNames = () =>
  readdirSync(LISTS)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => name.slice(0, -'.txt'.length))
    .sort();

function readList(list) {
  if (!listNames().includes(list))
    throw new Error(`no list ${JSON.stringify(list)}; there are ${listNames().join(', ')}`);
  return parseList(readFileSync(join(LISTS, `${list}.txt`), 'utf8'));
}

/** Follows from the change and the tests only, so it tells nothing about the name. */
const idOf = ({ expression, file, tests }) =>
  createHash('sha256')
    .update([file, expression, tests.join(' ')].join('|'))
    .digest('hex')
    .slice(0, ID_LENGTH);

function rowsOf(results) {
  const date = new Date().toISOString().slice(0, 'yyyy-mm-dd'.length);
  return results
    .filter(({ state }) => state === 'red')
    .map(
      ({ failed, file, name, seenBy }) =>
        `| ${date} | ${file.replace('src/', '')} | ${name} | ${failed} | ${seenBy.join(', ')} |\n`,
    )
    .join('');
}
// ─── Commands ───

function check() {
  const problems = [];
  let count = 0;
  for (const list of listNames()) {
    const names = new Set();
    for (const row of readList(list)) {
      count += 1;
      const missing = [row.file, ...row.tests].filter((path) => !existsSync(path));
      const { state, why = '' } = missing.length > 0 ? { state: 'missing', why: missing.join(', ') } : breakFile(row);
      if (state !== undefined) problems.push(`${list}: ${row.name}: ${state} ${why}`);
      if (names.has(row.name)) problems.push(`${list}: ${row.name}: twice`);
      names.add(row.name);
    }
  }
  for (const problem of problems) console.error(problem);
  console.log(`${count} breaks in ${listNames().length} lists, ${problems.length} problems`);
  return problems.length === 0;
}

function run(list, first, count, folder) {
  // It breaks the files in place, so it must not run where somebody works.
  if (existsSync('.git')) throw new Error('not in the working folder: use tools/red-proofs.sh, it makes a copy');
  const rows = readList(list).slice(Number(first) - 1, Number(first) - 1 + Number(count));
  if (rows.length === 0) throw new Error(`the list ${list} has no line ${first}`);
  // Where a test fails already, a red one says nothing.
  const control = judge(runTests([...new Set(rows.flatMap(({ tests }) => tests))]));
  if (control.state !== 'missed') throw new Error(`a test fails without a break: ${JSON.stringify(control)}`);
  console.log('without a break every test passes');
  const results = rows.map(({ file, name, ...row }) => {
    const result = { file, name, ...prove({ file, ...row }) };
    console.log([result.state.toUpperCase().padEnd(WIDTH), name, result.failed ?? result.why ?? ''].join(' '));
    return result;
  });
  writeFileSync(join(folder, `${list}-${first}.json`), `${JSON.stringify(results, undefined, 2)}\n`);
  const red = results.filter(({ state }) => state === 'red');
  appendFileSync(join(folder, 'ledger.md'), rowsOf(results));
  console.log(`${red.length} of ${results.length} red`);
  return red.length === results.length;
}
async function neutral() {
  // Only here: the public copy has no such tool.
  const { ALLOWED, selectFiles } = await import('./mirror.mjs');
  const files = selectFiles(ALLOWED);
  const isPublic = (path) => Boolean(files.get(path));
  const all = listNames().flatMap(readList);
  const rows = all.filter(
    ({ expression, file, tests }) => [file, ...tests].every(isPublic) && !ADDRESS.test(expression),
  );
  const lines = rows.map((row) => [idOf(row), row.file, row.expression, row.tests.join(' ')].join('|'));
  writeFileSync(BREAKS, `${[...new Set(lines)].sort().join('\n')}\n`);
  console.log(`${new Set(lines).size} of ${all.length} breaks written to ${BREAKS}`);
  return true;
}

/** Gives the results of a public run their names back. */
function take(...paths) {
  const known = new Map(listNames().flatMap((list) => readList(list).map((row) => [idOf(row), row])));
  const results = paths.flatMap((path) => JSON.parse(readFileSync(path, 'utf8')));
  if (results.length === 0) throw new Error('no results');
  const named = results.map(({ id, ...result }) => ({ ...known.get(id), ...result, id }));
  mkdirSync(RESULTS, { recursive: true });
  appendFileSync(join(RESULTS, 'ledger.md'), rowsOf(named.filter(({ name }) => name !== undefined)));
  for (const { id, name = 'not in the lists any more', state, why = '' } of named)
    if (state !== 'red' || !known.has(id)) console.log(`${state} ${id} ${name} ${why}`);
  const red = named.filter(({ id, state }) => state === 'red' && known.has(id)).length;
  console.log(`${red} of ${results.length} red and taken`);
  return red === results.length;
}
function selftest() {
  const report = (status, tests) => ({
    testResults: [
      { assertionResults: tests.map((one) => ({ ancestorTitles: ['T1/x'], status: one, title: 'y' })), status },
    ],
  });
  const throws = (line) => {
    try {
      parseLine(line);
      return false;
    } catch (error) {
      return error instanceof Error;
    }
  };
  const folder = mkdtempSync(join(tmpdir(), 'red-selftest-'));
  const file = join(folder, 'source.txt');
  writeFileSync(file, 'one two; three\n');
  const broken = (expression) => {
    const { broken: text, state, why } = breakFile({ expression, file });
    return state === undefined ? text.trim() : `${state} ${why}`;
  };
  const parts = {
    'all parts change it': broken('s/one/1/; s/three/3/') === '1 two; 3',
    'a part sees what the one before it left': broken('s/one/1/; s/1 two/x/') === 'x; three',
    'the first part changes nothing': broken('s/none/1/; s/two/2/; s/three/3/') === 'no change by 1 of 3',
    'every idle part is named': broken('s/none/1/; s/two/2/; s/one/one/') === 'no change by 1, 3 of 3',
    'a part that fitted only before the one in front of it': broken('s/one/1/; s/one two/x/') === 'no change by 2 of 2',
    'two parts that undo each other': broken('s/one/1/; s/1/one/') === 'no change one takes back what another did',
    'a semicolon inside is no end': broken('s/two; three/a; b/') === 'one a; b',
    'another sign, and one that is escaped': broken('s#one#a/b#; s/a\\/b/c/') === 'c two; three',
    'code in the second half': broken('s/(two); (three)/my $x = $2; "$x$1"/e') === 'one threetwo',
    'what is no substitution is refused': broken('s/one/1/; y/a/b/').startsWith('unreadable not only substitutions: y/'),
  };
  rmSync(folder, { recursive: true });
  const checks = {
    ...parts,
    'a failed test is red': judge(report('failed', ['passed', 'failed'])).state === 'red',
    'a test file that does not load is not red': judge(report('failed', ['passed'])).state === 'unreadable',
    'no report is not red': judge(undefined).state === 'unreadable',
    'no test is not red': judge(report('passed', [])).state === 'unreadable',
    'only skipped tests are not red': judge(report('passed', ['skipped'])).state === 'unreadable',
    'tests that pass miss it': judge(report('passed', ['passed'])).state === 'missed',
    'a source that cannot be read is seen': syntaxError('const a = ;', 'a.ts') !== undefined,
    'a source that can be read passes': syntaxError('const a: number = 1;', 'a.ts') === undefined,
    'a line of three fields is refused': throws('a|b|c'),
    'a line of five fields is refused': throws('a|b|c|d|e'),
    'a line without a test file is refused': throws('a|b|c|\\'),
    'a remark is no break': parseList('# a|b\n').length === 0,
    'an id does not follow the name':
      idOf(parseLine('a|b|c|tests/x.test.ts')) === idOf(parseLine('z|b|c|tests/x.test.ts')),
  };
  const wrong = Object.entries(checks).filter(([, isRight]) => !isRight);
  for (const [name] of wrong) console.error(`wrong: ${name}`);
  console.log(`selftest: ${Object.keys(checks).length - wrong.length} of ${Object.keys(checks).length}`);
  return wrong.length === 0;
}

const COMMANDS = { '--check': check, '--neutral': neutral, '--run': run, '--selftest': selftest, '--take': take };
const [command, ...values] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? '')) throw new Error(`one of ${Object.keys(COMMANDS).join(', ')}`);
if ((await COMMANDS[command](...values)) === false) process.exitCode = 1;
