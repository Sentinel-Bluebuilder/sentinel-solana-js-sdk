// Breaks the code in one place at a time and tells whether a test sees it. The breaks are in tests/breaks.txt, one a line:
// id|file|perl expression|test files. A bar inside is written \x7c.
//
//   node tools/breaks.mjs <part> <parts> <folder> [list]   runs one part and writes the results to the folder; the
//                                                          list is another file than tests/breaks.txt
//
// It breaks the files in place, so it must not run where somebody works.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

export const BREAKS = 'tests/breaks.txt';
const FIELDS = 4;
/** One run of the tests of a break. */
const LIMIT_MS = 300_000;
/** One `s/…/…/` with any sign in place of the bar, up to the semicolon behind it. A sign after \ ends nothing. */
const SUBSTITUTION = /^\s*(s([^\w\s\\([{<])(?:(?:\\.|(?!\2)[^\\])*\2){2}[a-z]*)\s*(?:;|$)/s;
const TEST_FILE = /^tests\/[\w./-]+\.test\.ts$/;

// ─── The list ───

export function parseLine(line) {
  const fields = line.split('|');
  if (fields.length !== FIELDS || fields.some((field) => field.trim() === '')) throw new Error(`not 4 fields: ${line}`);
  const [name, file, expression, text] = fields;
  const tests = text.trim().split(/\s+/);
  // Anything else could name every test, as a part of a path does.
  if (!tests.every((test) => TEST_FILE.test(test))) throw new Error(`no test file: ${line}`);
  return { expression, file, name, tests };
}

export const parseList = (text) =>
  text
    .split(/\r?\n/)
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map(parseLine);
// ─── One break ───

/** The substitutions of an expression, in the order in which they run. */
export function stepsOf(expression) {
  const steps = [];
  for (let rest = expression; rest.trim() !== ''; ) {
    const [whole, step] = SUBSTITUTION.exec(rest) ?? [];
    if (whole === undefined) throw new Error(`not only substitutions: ${rest.trim()}`);
    steps.push(step);
    rest = rest.slice(whole.length);
  }
  return steps;
}

/**
 * The file after the break, or why it proves nothing. Every substitution has to change what the ones before it left:
 * when one does not fit the source any more, the others can make a break that nobody meant.
 */
export function breakFile({ expression, file }) {
  let steps;
  try {
    steps = stepsOf(expression);
  } catch (error) {
    return { state: 'unreadable', why: error.message };
  }
  const whole = readFileSync(file, 'utf8').replaceAll('\r', '');
  // From a file: on Windows, perl loses some backslashes of its arguments.
  const folder = mkdtempSync(join(tmpdir(), 'red-'));
  const script = join(folder, 'break.pl');
  const told = steps.map((step, i) => `$before = $_;\n${step};\nprint STDERR "same ${i + 1}\\n" if $_ eq $before;\n`);
  writeFileSync(script, told.join(''));
  const perl = spawnSync('perl', ['-0p', script], { encoding: 'utf8', input: whole });
  rmSync(folder, { force: true, recursive: true });
  if (perl.error) throw perl.error;
  if (perl.status !== 0) return { state: 'unreadable', why: perl.stderr.trim() };
  const broken = perl.stdout.replaceAll('\r', '');
  const idle = [...perl.stderr.matchAll(/^same (\d+)\r?$/gm)].map(([, number]) => number);
  if (idle.length > 0) return { state: 'no change', why: `by ${idle.join(', ')} of ${steps.length}` };
  if (broken === whole) return { state: 'no change', why: 'one takes back what another did' };
  const why = file.endsWith('.ts') ? syntaxError(broken, file) : undefined;
  return why === undefined ? { broken, whole } : { state: 'unreadable', why };
}

/** A source that cannot be read fails every test and proves nothing. */
export function syntaxError(text, fileName) {
  const { diagnostics } = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    fileName,
    reportDiagnostics: true,
  });
  const [first] = diagnostics ?? [];
  return first && ts.flattenDiagnosticMessageText(first.messageText, ' ');
}

/** What the report of the test runner says: only a failed test is a red proof, a test file that does not load is none. */
export function judge(report) {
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

export function runTests(files) {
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

export function prove(row) {
  const { broken, whole, ...problem } = breakFile(row);
  if (broken === undefined) return problem;
  writeFileSync(row.file, broken);
  try {
    return judge(runTests(row.tests));
  } finally {
    writeFileSync(row.file, whole);
  }
}

// ─── One part ───

/** Breaks with the same tests stay together, so that those run once without a break. */
export function partOf(rows, part, parts) {
  const groups = [...Map.groupBy(rows, ({ tests }) => tests.join(' ')).values()].flatMap((group) => {
    const size = Math.ceil(rows.length / parts / 2);
    return Array.from({ length: Math.ceil(group.length / size) }, (_, i) => group.slice(i * size, (i + 1) * size));
  });
  const filled = Array.from({ length: parts }, () => ({ groups: [], weight: 0 }));
  const weightOf = (group) => group.length * group[0].tests.length;
  for (const group of groups.sort((a, b) => weightOf(b) - weightOf(a))) {
    const least = filled.reduce((a, b) => (b.weight < a.weight ? b : a));
    least.groups.push(group);
    least.weight += weightOf(group);
  }
  return filled[part - 1].groups;
}

function run({ folder, list, part, parts }) {
  if (existsSync('.git')) throw new Error('not in a working folder: the files are broken in place');
  mkdirSync(folder, { recursive: true });
  const results = [];
  for (const group of partOf(parseList(readFileSync(list, 'utf8')), part, parts)) {
    // Where a test fails already, a red one says nothing.
    const control = judge(runTests(group[0].tests));
    for (const row of group) {
      const result =
        control.state === 'missed' ? prove(row) : { state: 'not run', why: 'a test fails without a break' };
      results.push({ id: row.name, ...result });
      console.log(`${result.state} ${row.name} ${result.failed ?? result.why ?? ''}`);
      // After each one: a job that is cut off keeps what it has.
      writeFileSync(join(folder, `breaks-${part}.json`), `${JSON.stringify(results, undefined, 2)}\n`);
    }
  }
  const red = results.filter(({ state }) => state === 'red').length;
  console.log(`${red} of ${results.length} breaks were noticed`);
  return red === results.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [part, parts, folder, list = BREAKS] = process.argv.slice(2);
  if (!(Number(part) >= 1 && Number(part) <= Number(parts)) || !folder)
    throw new Error('usage: node tools/breaks.mjs <part> <parts> <folder> [list]');
  if (!run({ folder, list, part: Number(part), parts: Number(parts) })) process.exitCode = 1;
}
