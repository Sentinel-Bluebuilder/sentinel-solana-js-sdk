// Red proofs: breaks the code in one place at a time and notes which tests see it. The breaks are in
// tests/red/<list>.txt, one a line: name|file|perl expression|test files. A bar inside is written \x7c.
//
//   node tools/red-proofs.mjs --check       every break changes its file and can be read; runs no test
//   node tools/red-proofs.mjs --selftest
//   tools/red-proofs.sh <copy> <list> <first> <number>   runs them, on a copy of the folder in Linux
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import ts from 'typescript';

const LISTS = 'tests/red';
const FIELDS = 4;
/** One run of the tests of a break. */
const LIMIT_MS = 300_000;
const WIDTH = 'UNREADABLE'.length;

// ─── Lists ───

const listNames = () =>
  readdirSync(LISTS)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => name.slice(0, -'.txt'.length))
    .sort();

function parseLine(line) {
  const fields = line.split('|');
  if (fields.length !== FIELDS || fields.some((field) => field.trim() === '')) throw new Error(`not 4 fields: ${line}`);
  const [name, file, expression, tests] = fields;
  return { expression, file, name, tests: tests.trim().split(/\s+/) };
}

function readList(list) {
  if (!listNames().includes(list))
    throw new Error(`no list ${JSON.stringify(list)}; there are ${listNames().join(', ')}`);
  return readFileSync(join(LISTS, `${list}.txt`), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line !== '')
    .map(parseLine);
}

// ─── One break ───

/** The file after the break, or why it proves nothing. */
function breakFile({ expression, file }) {
  const whole = readFileSync(file, 'utf8').replaceAll('\r', '');
  // From a file: on Windows, perl loses some backslashes of its arguments.
  const folder = mkdtempSync(join(tmpdir(), 'red-'));
  const script = join(folder, 'break.pl');
  writeFileSync(script, `${expression}\n`);
  const perl = spawnSync('perl', ['-0p', script], { encoding: 'utf8', input: whole });
  rmSync(folder, { force: true, recursive: true });
  if (perl.error) throw perl.error;
  if (perl.status !== 0) return { state: 'unreadable', why: perl.stderr.trim() };
  const broken = perl.stdout.replaceAll('\r', '');
  if (broken === whole) return { state: 'no change' };
  const why = file.endsWith('.ts') ? syntaxError(broken, file) : undefined;
  return why === undefined ? { broken, whole } : { state: 'unreadable', why };
}

/** A source that cannot be read fails every test and proves nothing. */
function syntaxError(text, fileName) {
  const { diagnostics } = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    fileName,
    reportDiagnostics: true,
  });
  const [first] = diagnostics ?? [];
  return first && ts.flattenDiagnosticMessageText(first.messageText, ' ');
}

/** What the report of the test runner says: only a failed test is a red proof, a test file that does not load is none. */
function judge(report) {
  if (report === undefined) return { state: 'unreadable', why: 'the tests came to no end' };
  const tests = report.testResults.flatMap(({ assertionResults }) => assertionResults);
  const failed = tests.filter(({ status }) => status === 'failed');
  if (failed.length > 0) {
    const seenBy = [...new Set(failed.map(({ ancestorTitles, title }) => ancestorTitles.at(-1) ?? title))];
    return { failed: failed.length, seenBy, state: 'red' };
  }
  const isBroken = report.testResults.some(({ status }) => status === 'failed');
  if (isBroken) return { state: 'unreadable', why: 'a test file does not load' };
  if (!tests.some(({ status }) => status === 'passed')) return { state: 'unreadable', why: 'no test ran' };
  return { state: 'missed' };
}

function runTests(files) {
  const folder = mkdtempSync(join(tmpdir(), 'red-'));
  const output = join(folder, 'report.json');
  try {
    const vitest = join('node_modules', 'vitest', 'vitest.mjs');
    spawnSync(
      process.execPath,
      [vitest, 'run', ...files, '--maxWorkers=1', '--reporter=json', `--outputFile=${output}`],
      {
        killSignal: 'SIGKILL',
        stdio: 'ignore',
        timeout: LIMIT_MS,
      },
    );
    return existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : undefined;
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
}

function prove(row) {
  const { broken, whole, ...problem } = breakFile(row);
  if (broken === undefined) return problem;
  writeFileSync(row.file, broken);
  try {
    return judge(runTests(row.tests));
  } finally {
    writeFileSync(row.file, whole);
  }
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
  const date = new Date().toISOString().slice(0, 'yyyy-mm-dd'.length);
  const red = results.filter(({ state }) => state === 'red');
  const lines = red.map(
    ({ failed, file, name, seenBy }) =>
      `| ${date} | ${file.replace('src/', '')} | ${name} | ${failed} | ${seenBy.join(', ')} |\n`,
  );
  appendFileSync(join(folder, 'ledger.md'), lines.join(''));
  console.log(`${red.length} of ${results.length} red`);
  return red.length === results.length;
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
  const checks = {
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
  };
  const wrong = Object.entries(checks).filter(([, isRight]) => !isRight);
  for (const [name] of wrong) console.error(`wrong: ${name}`);
  console.log(`selftest: ${Object.keys(checks).length - wrong.length} of ${Object.keys(checks).length}`);
  return wrong.length === 0;
}

const COMMANDS = { '--check': check, '--run': run, '--selftest': selftest };
const [command, ...values] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? '')) throw new Error(`one of ${Object.keys(COMMANDS).join(', ')}`);
if (COMMANDS[command](...values) === false) process.exitCode = 1;
