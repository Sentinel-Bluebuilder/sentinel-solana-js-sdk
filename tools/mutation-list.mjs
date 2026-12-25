// The sources that have tests in the folder of the same name, shared out to a few jobs of a workflow. It names only what
// is in the checkout, so the workflow needs no list of its own.
//   node tools/mutation-list.mjs [folder]          the jobs, as a matrix; -folder means all but this one
//   node tools/mutation-list.mjs --tests <source>  the tests of one source, one a line
import { existsSync, readdirSync, statSync } from 'node:fs';
import process from 'node:process';

const JOBS = 8;
/** The tests of these folders wait for real seconds, so a source of them takes about so many times as long. */
const SLOWER = { tx: 8 };

/**
 * Written by tools/generate-api.mjs from openapi/. A change by hand shows in `node tools/generate-api.mjs --check`, which
 * compares every byte, so the tests are not asked to see it too.
 */
const GENERATED = ['src/nodeapi/api.ts', 'src/providerapi/api.ts'];

/** Sources that tests of another folder go through. One that is gone is an error: the score would fall without a word. */
const TESTED_ELSEWHERE = {
  'src/core/wait.ts': ['tests/api/validated-transport.test.ts', 'tests/door/door-limit.test.ts', 'tests/tx/stop.test.ts'],
  'src/validate/validate.ts': ['tests/tx/tx.test.ts'],
};

const testsIn = (folder) =>
  existsSync(`tests/${folder}`)
    ? readdirSync(`tests/${folder}`)
        .filter((name) => name.endsWith('.test.ts'))
        .map((name) => `tests/${folder}/${name}`)
    : [];

const folderOf = (path) => path.split('/')[1];

function testsOf(source) {
  const elsewhere = TESTED_ELSEWHERE[source] ?? [];
  const gone = elsewhere.filter((path) => !existsSync(path));
  if (gone.length > 0) throw new Error(`${source}: not here: ${gone.join(', ')}`);
  return [...testsIn(folderOf(source)), ...elsewhere];
}

const weightOf = (source) =>
  statSync(source).size * Math.max(...testsOf(source).map((path) => SLOWER[folderOf(path)] ?? 1));

function jobsOf(wanted) {
  const all = readdirSync('src');
  const name = wanted.replace('-', '');
  if (name !== '' && !all.includes(name)) throw new Error(`no folder ${name}`);
  const isWanted = (folder) => name === '' || (folder === name) !== wanted.startsWith('-');
  const sources = readdirSync('src', { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'generated' && isWanted(entry.name))
    .filter(({ name }) => testsIn(name).length > 0)
    .flatMap(({ name: folder }) =>
      readdirSync(`src/${folder}`)
        .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
        .map((name) => `src/${folder}/${name}`)
        .filter((source) => !GENERATED.includes(source))
        .map((source) => ({ source, weight: weightOf(source) })),
    )
    .sort((a, b) => b.weight - a.weight);
  if (sources.length === 0) throw new Error('no source with tests is here');

  // The heaviest first, each to the job that has the least: the slow ones get a place of their own that way.
  const jobs = Array.from({ length: Math.min(JOBS, sources.length) }, () => ({ sources: [], weight: 0 }));
  for (const { source, weight } of sources) {
    const least = jobs.reduce((a, b) => (b.weight < a.weight ? b : a));
    // The light ones run first, so that a job that is cut off has given most of its results.
    least.sources.unshift(source);
    least.weight += weight;
  }
  return jobs.map((job, i) => ({ name: String(i + 1), sources: job.sources.join(' ') }));
}

const [first = '', second = ''] = process.argv.slice(2);
if (first === '--tests') {
  const tests = /^src\/[a-z]+\/[\w-]+\.ts$/.test(second) ? testsOf(second) : [];
  if (tests.length === 0) throw new Error(`no tests for ${JSON.stringify(second)}`);
  console.log(tests.join('\n'));
} else {
  if (!/^-?[a-z]*$/.test(first)) throw new Error('the folder has only small letters');
  console.log(JSON.stringify({ include: jobsOf(first) }));
}
