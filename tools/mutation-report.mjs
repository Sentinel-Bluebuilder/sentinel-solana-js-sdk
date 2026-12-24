// The result of one mutation run: the score, and every change of the code that no test noticed.
// Usage: node tools/mutation-report.mjs <report.json>
import { readFileSync } from 'node:fs';
import process from 'node:process';

/** The goal for the money paths, in percent. */
const GOAL = 85;
const PERCENT = 100;
/** `a > b ? a : b`: with `>=` it gives the same, because then both are equal. No test can notice that. */
const LARGER_OR_SMALLER = /\b(\w+) [<>] (\w+) \? (?:\1 : \2|\2 : \1)(?![\w.(])/g;

/** Tells whether the change is one that no test can notice. */
function isSame({ location: { end, start }, mutatorName, replacement }, lines) {
  if (mutatorName !== 'EqualityOperator' || start.line !== end.line || !/[<>]=/.test(replacement)) return false;
  const from = start.column - 1;
  const matches = [...lines[start.line - 1].matchAll(LARGER_OR_SMALLER)];
  return matches.some(({ index }) => index === from);
}

const { files } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (Object.keys(files).length === 0) console.log('nothing was changed: the report names no file');
for (const [file, { mutants, source }] of Object.entries(files)) {
  const lines = source.split(/\r?\n/);
  const same = mutants.filter((one) => one.status === 'Survived' && isSame(one, lines));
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
      start.line === end.line ? first.slice(start.column - 1, end.column - 1) : `${first.slice(start.column - 1)} ...`;
    const note = status === 'NoCoverage' ? ' (no test comes here)' : '';
    console.log(`  ${start.line}: ${mutatorName}: ${before}  =>  ${replacement.replaceAll('\n', ' ')}${note}`);
  }
  if (score < GOAL) process.exitCode = 1;
}
