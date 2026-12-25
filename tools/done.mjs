#!/usr/bin/env node
// Is the SDK done? Prints the fifteen conditions of docs/PARITY-PLAN.md, each as yes or no, from files and run records.
//
//   node tools/done.mjs             exit 1 as long as one of them says no
//   node tools/done.mjs --selftest  each condition says no when its proof is taken away
//
// A run counts only when its record names a commit ("on 0e2769e") whose src is, byte for byte, the src of today.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const DAY_HOURS = 24;
const DAYS = 2;
const LEAST_MUTATION = 85;
const RANDOM_INPUTS = 10_000;

/** One full set: what has to be green on two dates. */
const FULL_SET = [
  ...['suite', 'T2/vectors', 'T5/kora', 'T5/local-chain', 'T5/reads', 'T5/side-by-side-sending'],
  ...['T5/payer-sessions-with-go', 'T6/local-node', 'T6/local-payer', 'T7/daemon-found', 'T7/local-session'],
  ...['T8/bundle-webpack', 'T8/environments', 'T9/breaks', 'T9/mutation', 'T13/advisories', 'T15/drift'],
];
const SIDE_BY_SIDE = ['sending', 'settling', 'api', 'private'].map((area) => `T5/side-by-side-${area}`);

const numberIn = (pattern, text) => Number(pattern.exec(text)?.[1]?.replaceAll(',', '') ?? Number.NaN);

/** Whether a record says that all went well. "0 failed" and "0 lost" do. */
function isGood({ result = '' }) {
  const rest = result.replaceAll(/\b0 (?:failed|lost|problems|finds)\b/g, '');
  if (/\b(?:failed|cancelled|refused|not run|not noticed|lost|red)\b/i.test(rest)) return false;
  return [...rest.matchAll(/\b(\d+) of (\d+)\b(?! in \d+ files)/g)].every(([, some, all]) => some === all);
}

/** The commits that a record names. */
const commitsOf = ({ result = '', run = '' }) =>
  [...`${result} ${run}`.matchAll(/(?:\bon |^)([0-9a-f]{7,40})\b/g)].map(([, commit]) => commit);

/** `isToday` tells whether the src of a commit is that of today. Each answer is [yes or no, why]. */
function judge({ goTests, instructions, isToday, names, parity, runs }) {
  const today = runs.filter((run) => isGood(run) && commitsOf(run).some((commit) => isToday(commit)));
  const having = (id) => today.filter((run) => run.case.split(', ').includes(id));
  /** The ids without a good run on the code of today. */
  const missing = (ids) => ids.filter((id) => having(id).length === 0);
  const need = (...ids) => {
    const open = missing(ids);
    return [open.length === 0, open.length === 0 ? `on this code: ${ids.join(', ')}` : `no run yet: ${open.join(', ')}`];
  };
  const last = (id) => having(id).at(-1)?.result ?? '';

  const unknown = numberIn(/^\| \*{0,2}total\*{0,2} \|(?:[^|\n]*\|){4} *\*{0,2}(\d+)/m, parity);
  const postponed = parity.split('\n').filter((line) => line.startsWith('|') && /\bbacklog\b|\bB\d\d\b/.test(line));
  const withoutCase = numberIn(/^Without a case or a reason: (\d+)$/m, goTests);
  const notLanded = names.filter((name) => !instructions[name]);

  const random = numberIn(/([\d,]+) random inputs/, last('T5/side-by-side-random'));
  const [hasRandom, whyRandom] = need('T2/vectors', 'T5/side-by-side-random', 'T5/payer-sessions-with-go');
  const lowest = numberIn(/lowest \S+ ([\d.]+)/, last('T9/mutation'));
  const [hasBreaks, whyBreaks] = need('T9/breaks', 'T9/mutation');
  const soak = last('T11/soak');
  const hours = numberIn(/([\d.]+) h in one piece/, soak);
  const dates = [...new Set(today.map(({ date }) => date))].filter((date) => {
    const thatDay = today.filter((run) => run.date === date).flatMap((run) => run.case.split(', '));
    return FULL_SET.every((id) => thatDay.includes(id));
  });
  // Also those that found something: the last two in a row have to be without a find.
  const reads = runs.filter((run) => run.case === 'H5/fresh-read').slice(-2);
  const areClean = reads.map((run) => /\b0 finds\b/.test(run.result) && today.includes(run));

  return [
    [unknown === 0 && postponed.length === 0, `docs/PARITY.md: ${unknown} unknown, ${postponed.length} postponed`],
    [withoutCase === 0, `docs/GO-TESTS.md: ${goTests === '' ? 'not there' : `${withoutCase} without a case or a reason`}`],
    [hasRandom && random >= RANDOM_INPUTS, hasRandom ? `${random} random inputs for each function` : whyRandom],
    need(...SIDE_BY_SIDE),
    [names.length > 0 && notLanded.length === 0, `${names.length - notLanded.length} of ${names.length} in proof/instructions.json`],
    need('T6/local-payer'),
    [hasBreaks && lowest >= LEAST_MUTATION, hasBreaks ? `the lowest file has ${lowest} %` : whyBreaks],
    [
      hours >= DAY_HOURS && /\b0 lost, 0 paid twice\b/.test(soak),
      soak === '' ? 'no run yet: T11/soak' : `${hours} hours in one piece`,
    ],
    need('T12/first-result'),
    [dates.length >= DAYS, `${dates.length} of ${DAYS} full days on this code`],
    need('H1/real-wallet'),
    [/\b0 lost, 0 paid twice\b/.test(last('H2/bad-network')), need('H2/bad-network')[1]],
    need('H3/go-named-tests', 'H4/unnoticed-changes'),
    [areClean.length === 2 && areClean.every(Boolean), `${areClean.filter(Boolean).length} of the last 2 fresh reads without a find`],
    need('H6/stranger'),
  ];
}

const TITLES = [
  'each exported Go name is ported, or has a reason',
  'each Go test has a JS test, or a reason',
  'bytes and maths equal Go, also for random inputs',
  'Go and JS come to the same end in each situation',
  'all instructions landed through a real RPC server',
  'a real node is paid by the payer for a whole session',
  'each deliberate break is noticed, and most small changes',
  '24 hours of payments: none lost, none paid twice',
  '"First result" of the README works on devnet',
  'the full set is green on two dates',
  'a real browser wallet pays and signs',
  'none lost or paid twice on a bad network',
  'tests named after Go compared; unnoticed changes judged',
  'two fresh reads in a row find nothing',
  'a stranger builds an app from the package and README',
];

// ─── The files ───
const read = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8').replaceAll('\r', '') : '');

function treeOf(folder, commit) {
  try {
    const args = ['-C', folder, 'rev-parse', '--verify', '--quiet', `${commit}:src`];
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (error) {
    if (error.status === undefined) throw error; // git itself did not start
    return ''; // no such commit in this repository
  }
}

function load() {
  const now = treeOf(ROOT, 'HEAD');
  const isChanged = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--', 'src'], { encoding: 'utf8' }) !== '';
  const known = new Map();
  const isToday = (commit) => {
    if (!known.has(commit)) {
      known.set(commit, [ROOT, join(ROOT, '.work', 'public')].some((folder) => treeOf(folder, commit) === now));
    }
    return !isChanged && known.get(commit);
  };
  const idl = JSON.parse(read('idl/dvpn.json') || '{"instructions":[]}');
  return {
    goTests: read('docs/GO-TESTS.md'),
    instructions: JSON.parse(read('proof/instructions.json') || '{}'),
    isToday,
    names: idl.instructions.map(({ name }) => name),
    parity: read('docs/PARITY.md'),
    runs: read('proof/runs.jsonl')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  };
}

// ─── Self-test ───
function selftest() {
  const good = (id, result = 'success', date = '2026-01-01') => ({ case: id, date, result: `${result} on abcdef1`, run: 'x' });
  const day = (date) =>
    FULL_SET.map((id) => good(id, id === 'T9/mutation' ? '90 of 100 in 3 files, lowest a.ts 88.0' : '3 of 3', date));
  const complete = {
    goTests: 'Without a case or a reason: 0\n',
    instructions: { one: 'x' },
    isToday: (commit) => commit === 'abcdef1',
    names: ['one'],
    parity: '| total | 9 | 5 | 1 | 3 | 0 | 2 |\n',
    runs: [
      ...day('2026-01-01'),
      ...day('2026-01-02'),
      ...SIDE_BY_SIDE.map((id) => good(id)),
      good('T5/side-by-side-random', '10,000 random inputs'),
      good('T11/soak', '720 payments, 24.1 h in one piece, 0 lost, 0 paid twice'),
      good('H2/bad-network', '1000 payments, 0 lost, 0 paid twice'),
      ...['T12/first-result', 'H1/real-wallet', 'H3/go-named-tests', 'H4/unnoticed-changes', 'H6/stranger'].map((id) => good(id)),
      ...['a', 'b'].map((reader) => good('H5/fresh-read', `${reader}: 0 finds`)),
    ],
  };
  const answers = (change) => judge({ ...complete, ...change }).map(([isYes]) => isYes);
  const noes = (change) => answers(change).flatMap((isYes, index) => (isYes ? [] : [index + 1]));
  const without = (id) => ({ runs: complete.runs.filter((run) => run.case !== id) });
  const saying = (id, result) => ({ runs: complete.runs.map((run) => (run.case === id ? { ...run, result } : run)) });
  const checks = [
    ['all is there', {}, []],
    ['another code', { isToday: () => false }, [3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]],
    ['a name is unknown', { parity: complete.parity.replace('| 0 |', '| 1 |') }, [1]],
    ['a name is postponed', { parity: `${complete.parity}| x | backlog B01 |\n` }, [1]],
    ['no table of names', { parity: '' }, [1]],
    ['a Go test is open', { goTests: 'Without a case or a reason: 2\n' }, [2]],
    ['no list of Go tests', { goTests: '' }, [2]],
    ['too few random inputs', saying('T5/side-by-side-random', '500 random inputs on abcdef1'), [3]],
    ...SIDE_BY_SIDE.slice(1).map((id) => [`without ${id}`, without(id), [4]]),
    ['without T5/side-by-side-sending', without('T5/side-by-side-sending'), [4, 10]],
    ['an instruction is missing', { names: ['one', 'two'] }, [5]],
    ['no instructions', { names: [] }, [5]],
    ['no paid session', without('T6/local-payer'), [6, 10]],
    ['a break was not noticed', saying('T9/breaks', '2 of 3 on abcdef1'), [7, 10]],
    ['a file is too low', saying('T9/mutation', '90 of 100 in 3 files, lowest a.ts 84.9 on abcdef1'), [7]],
    ['a day with a stop', saying('T11/soak', '720 payments, 13 h in one piece, 0 lost, 0 paid twice on abcdef1'), [8]],
    ['one paid twice', saying('T11/soak', '24 h in one piece, 0 lost, 1 paid twice on abcdef1'), [8]],
    ['no first result', without('T12/first-result'), [9]],
    ['only one day', { runs: complete.runs.filter(({ date }) => date === '2026-01-01') }, [10]],
    ['no wallet', without('H1/real-wallet'), [11]],
    ['one lost', saying('H2/bad-network', '1000 payments, 1 lost, 0 paid twice on abcdef1'), [12]],
    ['changes not judged', without('H4/unnoticed-changes'), [13]],
    ['a new find', { runs: [...complete.runs, good('H5/fresh-read', 'c: 1 finds')] }, [14]],
    ['no stranger', without('H6/stranger'), [15]],
    ['a run failed', saying('H6/stranger', 'failed on abcdef1'), [15]],
    ['a run names no commit', saying('H6/stranger', 'success'), [15]],
  ];
  const wrong = checks.filter(([, change, expected]) => noes(change).join() !== expected.join());
  for (const [name, change, expected] of wrong) console.log(`WRONG ${name}: [${noes(change)}], expected [${expected}]`);
  console.log(wrong.length === 0 ? `selftest passed: ${checks.length}` : 'selftest FAILED');
  return wrong.length === 0;
}

if (process.argv.includes('--selftest')) {
  process.exitCode = selftest() ? 0 : 1;
} else {
  const answers = judge(load());
  for (const [index, [isYes, why]] of answers.entries()) {
    console.log(`${String(index + 1).padStart(2)} ${isYes ? 'yes' : 'NO '} ${TITLES[index]}\n       ${why}`);
  }
  const count = answers.filter(([isYes]) => isYes).length;
  console.log(`${count} of ${answers.length}: ${count === answers.length ? 'done' : 'not done'}`);
  process.exitCode = count === answers.length ? 0 : 1;
}
