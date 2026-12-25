// Finds what is planned or written and never runs: a case of docs/TEST-PLAN.md that no test, workflow or tool names, and a
// file of tests/environments that no workflow starts. tools/status.mjs calls this: its --check fails on any find, and its
// --selftest runs the cases below. A name proves only that somebody meant this case, not that the test is good: that is
// what the red proofs are for.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENVIRONMENTS = 'tests/environments/';
/** These speak about the ids and run nothing. */
const NO_PROOF = /^tools\/(?:break-names|mirror|plan-names|red-proofs|status|test-plan)\.mjs$/;

const ON_CHAIN = 'needs a real local chain; the live tests and T5/kora come near';
/** Cases that nothing names, and why that may be. `*` stands for one part. An entry that is not needed is a find too. */
export const ALLOWED = {
  'T1/go/paymaster/integration/TestSender_Send_OpensAndClosesGrantWithoutSOL': ON_CHAIN,
  'T1/go/program/integration/TestClient_OpenNodeAndDiscover': ON_CHAIN,
  'T1/go/tx/integration/TestSend_ConfirmsOverWebsocket': ON_CHAIN,
  'T1/go/tx/integration/TestSend_WithFixedPriorityFee': ON_CHAIN,
  'T2/*/account/*': 'open: no vectors of Go for accounts; T3 only reads accounts that the real program wrote',
  'T2/paid-seconds-edges': 'open: the Go original is not public yet',
};

/** Tools that find these files by themselves: a command on a line of a workflow that starts them. */
const FOUND_BY = [
  [/^vite\.config\.mjs$|^index\.html$/, /\bvite build\b/],
  [/^webpack\.config\.mjs$/, /\bnpx --no-install webpack\b/],
  [/^next\.config\.mjs$|^app\//, /\bnext build\b/],
];

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `$name`, `%s`, `${…}` and `*` stand for one part, as in the titles of the tests. */
function patternOf(name) {
  const parts = name.split(/(\$\{[^}]*\}|\$\w+|%[sidj]|\*)/);
  return new RegExp(`^${parts.map((part, i) => (i % 2 === 1 ? '[^/]+' : escaped(part))).join('')}$`);
}

/** The ids and patterns of ids in a text. */
const namesIn = (text) =>
  [...text.matchAll(/\bT\d+\/(?:\$\{[^}]*\}|[^\s'"`,;()|\\])+/g)].map(([name]) => name.replace(/[.:]+$/, ''));

/**
 * The cases, as id → what the plan says, that nothing names, and the entries of `allowed` that are not needed. A case may
 * have its proof in others: then the plan says `Proof:` and their ids, and all of them have to be there.
 */
export function unnamedCases(plan, texts, allowed = ALLOWED) {
  const ids = Object.keys(plan);
  const names = [...new Set(texts.flatMap(namesIn))];
  const exact = new Set(names);
  const patterns = names.filter((name) => /[$%*]/.test(name)).map(patternOf);
  const isNamed = (id) => exact.has(id) || (id in plan && patterns.some((pattern) => pattern.test(id)));
  const hasProof = (id) => {
    const others = plan[id].startsWith('Proof:') ? namesIn(plan[id]) : [];
    return others.length > 0 && others.every(isNamed);
  };
  const open = ids.filter((id) => !isNamed(id) && !hasProof(id));
  const reasons = Object.keys(allowed).map((name) => [name, patternOf(name)]);
  return {
    allowed: open.filter((id) => reasons.some(([, pattern]) => pattern.test(id))),
    needless: reasons.filter(([, pattern]) => !open.some((id) => pattern.test(id))).map(([name]) => name),
    unnamed: open.filter((id) => !reasons.some(([, pattern]) => pattern.test(id))),
  };
}

/** A comment names a file and does not start it. */
const withoutComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*(?:\/\/|#)/.test(line))
    .join('\n');

/** The files of tests/environments, as path → text, that no workflow starts, also not through another one of them. */
export function idleFiles(files, workflows) {
  const lines = withoutComments(workflows.join('\n'));
  const names = Object.keys(files);
  // A whole name only: open-browser.mjs is not browser.mjs.
  const has = (text, name) => new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`).test(text);
  const started = new Set(
    names.filter((name) => has(lines, name) || FOUND_BY.some(([file, by]) => file.test(name) && by.test(lines))),
  );
  // A file that is added here is looked at too.
  for (const name of started) {
    const text = withoutComments(files[name]);
    for (const other of names) if (has(text, other)) started.add(other);
  }
  return names.filter((name) => !started.has(name));
}

function filesIn(folder) {
  return readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(ROOT.length + 1)
        .replaceAll('\\', '/'),
    );
}

/**
 * What this repository has now. `titles` are those of the tests with their outer ones; some tests have their ids in a
 * table. A comment in a test names a case and tests nothing.
 */
export function findIdle(titles) {
  const read = (path) => readFileSync(join(ROOT, path), 'utf8').replaceAll('\r', '');
  const rows = read('docs/TEST-PLAN.md').matchAll(/^\| (T\d+\/[^|]+?) \| (.*) \|$/gm);
  const plan = Object.fromEntries([...rows].map(([, id, what]) => [id, what]));
  const workflows = filesIn('.github/workflows').map(read);
  const environments = filesIn(ENVIRONMENTS);
  const others = [...environments, ...filesIn('tools').filter((path) => !NO_PROOF.test(path))].map(read);
  const tests = filesIn('tests').filter((path) => path.endsWith('.test.ts'));
  const files = Object.fromEntries(environments.map((path) => [path.slice(ENVIRONMENTS.length), read(path)]));
  return {
    ...unnamedCases(plan, [...titles, ...tests.map((path) => withoutComments(read(path))), ...workflows, ...others]),
    idle: idleFiles(files, workflows),
    ids: Object.keys(plan).length,
  };
}

/** One line for each thing that is wrong. */
export const problemsOf = ({ idle, needless, unnamed }) => [
  ...unnamed.map((id) => `no test, workflow or tool names ${id}`),
  ...needless.map((name) => `ALLOWED in tools/plan-names.mjs has ${name}, which is not needed any more`),
  ...idle.map((name) => `no workflow starts ${ENVIRONMENTS}${name}`),
];

// ─── The self-test ───

/** Part of the self-test of tools/status.mjs. */
export function selfTests() {
  const planOf = (ids) => Object.fromEntries(ids.map((id) => [id, 'does it']));
  const unnamed = (ids, text, allowed = {}) => unnamedCases(planOf(ids), [text], allowed).unnamed.join();
  const proven = (text) => unnamedCases({ 'T1/a': 'Proof: T1/b, T2/c.' }, [text], {}).unnamed.join();
  const environments = {
    'a.mjs': "import './b.mjs';",
    'b.mjs': '// c.mjs is another one\n/* and\n d.mjs */',
    'c.mjs': '',
    'd.mjs': '',
  };
  const idle = (workflow, files = environments) => idleFiles(files, [workflow]).join();
  return {
    'a case that nothing names is found': unnamed(['T1/a', 'T1/b'], "it('T1/a: does it')") === 'T1/b',
    'a longer name is not the case': unnamed(['T1/a'], "it('T1/a-b')") === 'T1/a',
    'two cases in one title both count': unnamed(['T1/a', 'T1/b'], "it('T1/a, T1/b: do it')") === '',
    'a pattern names one part, and not two': unnamed(['T1/x/a', 'T1/x/y/a'], 'it(`T1/${name}/a`)') === 'T1/x/y/a',
    'an allowed case is no find': unnamed(['T1/a/b'], '', { 'T1/a/*': 'why' }) === '',
    'an allowed case that is named now is a find':
      unnamedCases(planOf(['T1/a']), ["it('T1/a')"], { 'T1/a': 'why' }).needless.join() === 'T1/a',
    'a case with its proof in others needs all of them': proven('T1/b') === 'T1/a' && proven('T1/b T2/c') === '',
    'a file that is started, and what it loads, are no finds': idle('- run: node a.mjs') === 'c.mjs,d.mjs',
    'a comment in a workflow starts nothing': idle('# node a.mjs') === 'a.mjs,b.mjs,c.mjs,d.mjs',
    'a longer file name is another file': idle('- run: node open-a.mjs', { 'a.mjs': '' }) === 'a.mjs',
    'a file that a tool finds by itself counts with that tool':
      idle('- run: npx vite build', { 'vite.config.mjs': '' }) === '' &&
      idle('- run: node x.mjs', { 'vite.config.mjs': '' }) === 'vite.config.mjs',
    'each kind of find gives a line': problemsOf({ idle: ['a'], needless: ['b'], unnamed: ['c'] }).length === 3,
  };
}
