// Compares the parts of the package with the public reports of faults, those that npm audit reads as well. It asks by
// name and version, so it needs no install, and it can look at the list of an older release.
//
//   node tools/advisories.mjs [--list=<file>]   the parts of the lock file, or of a list that tools/parts.mjs wrote
//   node tools/advisories.mjs --selftest        made-up reports on our parts; asks nobody
//
// A report on a part of ours is red, whatever its weight, until it is repaired or stands in tools/accepted-reports.json:
//   { "part": "<name>@<version>", "report": "GHSA-…", "reason": "why it does not reach us", "date": "YYYY-MM-DD" }
// The version belongs to it: a new version of the part needs a new look.
//
// The reports are about packages of npm. They say nothing about Node, about the Sentinel programs or about our own code.
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

import { npmParts } from './parts.mjs';

const ACCEPTED = 'tools/accepted-reports.json';
const FIELDS = ['date', 'part', 'reason', 'report'];
/** An old fault that everybody knows. A database that does not name it has not really answered. */
const KNOWN = { name: 'minimist', report: 'GHSA-xvch-5gv4-984h', version: '1.2.5' };
const SERVICE = 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk';
const TIMEOUT_MS = 30_000;
const TRIES = 3;
const TRY_PAUSE_MS = 10_000;

// ─── The parts ───

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const idOf = ({ id, url = '' }) => /GHSA(?:-[0-9a-z]{4}){3}/.exec(url)?.[0] ?? String(id);
const nameOf = (part) => part.slice(0, part.lastIndexOf('@'));

function partsOf(components) {
  const parts = components
    .filter(({ purl }) => purl?.startsWith('pkg:npm/'))
    .map((one) => `${one.name}@${one.version}`);
  if (parts.length === 0) throw new Error('the list has no part from npm');
  return [...new Set(parts)].sort();
}

const lockedParts = () =>
  partsOf(npmParts({ lock: readJson('package-lock.json').packages, manifest: readJson('package.json') }));

// ─── The database ───

/** Asks for the reports on some versions: `{ name: [versions] }` in, `{ name: [reports] }` out. */
async function askService(wanted) {
  for (let tries = 1; ; tries += 1) {
    try {
      const response = await fetch(SERVICE, {
        body: JSON.stringify(wanted),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      return await response.json();
    } catch (error) {
      if (tries === TRIES)
        throw new Error('the database of reports does not answer, so nothing is known', { cause: error });
      console.error(`try ${tries}: ${error.message}`);
      await wait(TRY_PAUSE_MS);
    }
  }
}

/** Every report on the parts. A name without a report is not in the answer, so silence alone proves nothing. */
async function reportsOn(parts, ask) {
  const known = await ask({ [KNOWN.name]: [KNOWN.version] });
  if (!known[KNOWN.name]?.some((report) => idOf(report) === KNOWN.report)) {
    throw new Error(`the database does not name ${KNOWN.report}, which is known, so its silence says nothing`);
  }
  const wanted = Object.groupBy(parts, nameOf);
  const versions = Object.entries(wanted).map(([name, all]) => [name, all.map((part) => part.slice(name.length + 1))]);
  const answer = await ask(Object.fromEntries(versions));
  // One question for each name: with two versions of it, the report is held against both.
  return Object.entries(wanted).flatMap(([name, all]) =>
    (answer[name] ?? []).flatMap((report) => all.map((part) => ({ part, report: idOf(report), what: report }))),
  );
}

// ─── The judgement ───

function reasonProblems(accepted, parts, today) {
  const seen = new Set();
  return accepted.flatMap((one) => {
    const { date, part, reason, report } = one;
    const which = `${ACCEPTED}: ${part} ${report}`;
    if (!isDeepStrictEqual(Object.keys(one).sort(), FIELDS))
      return [`${which}: it needs ${FIELDS.join(', ')} and nothing else`];
    const found = [];
    const isDay = /^\d{4}-\d\d-\d\d$/.test(date) && new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) === date;
    if (!isDay || date > today) found.push(`${which}: ${date} is no day until today`);
    if (reason.trim() === '') found.push(`${which}: no reason`);
    if (!parts.includes(part)) found.push(`${which}: we do not have this part any more`);
    if (seen.has(`${part} ${report}`)) found.push(`${which}: it is there twice`);
    seen.add(`${part} ${report}`);
    return found;
  });
}

async function look({ accepted, ask, parts, today }) {
  const problems = reasonProblems(accepted, parts, today);
  const isAccepted = (hit) => accepted.some(({ part, report }) => part === hit.part && report === hit.report);
  const hits = await reportsOn(parts, ask);
  for (const { part, report, what } of hits.filter((hit) => !isAccepted(hit))) {
    problems.push(`${part}: ${report}, ${what.severity}: ${what.title} (${what.vulnerable_versions})`);
  }
  return { accepted: hits.filter(isAccepted).length, problems };
}

// ─── Selftest ───

async function selftest() {
  const parts = lockedParts();
  const today = '2026-12-25';
  const [part] = parts.filter((one) => one.startsWith('ws@'));
  const madeUp = (id) => ({
    id: 1,
    severity: 'low',
    title: 'made up',
    url: `https://github.com/advisories/${id}`,
    vulnerable_versions: '*',
  });
  const ID = 'GHSA-aaaa-bbbb-cccc';
  const knownAnswer = { [KNOWN.name]: [madeUp(KNOWN.report)] };
  const service = (reports) => async (wanted) => (KNOWN.name in wanted ? knownAnswer : reports(wanted));
  const quiet = service(() => ({}));
  const onWs = service(() => ({ ws: [madeUp(ID)] }));
  const hit = `${part}: ${ID}, low: made up (*)`;
  const reason = { date: '2026-12-01', part, reason: 'the part of it is never called', report: ID };
  const which = `${ACCEPTED}: ${part} ${ID}`;
  const told = async (ask, ...accepted) => (await look({ accepted, ask, parts, today })).problems;
  const failure = async (ask) =>
    told(ask).then(
      () => 'none',
      (error) => error.message,
    );
  const asked = [];
  await told(
    service(
      (wanted) => (
        asked.push(...Object.entries(wanted).flatMap(([name, all]) => all.map((one) => `${name}@${one}`))),
        {}
      ),
    ),
  );

  const everyPart = await told(
    service((wanted) => Object.fromEntries(Object.keys(wanted).map((name) => [name, [madeUp(ID)]]))),
  );
  const cases = {
    'no report, no problem': [await told(quiet), []],
    'each part is asked about': [asked.sort(), parts],
    'also the peers and the programs that build': [
      ['@connectrpc/connect', '@codama/renderers-js', '@solana/kit'].filter(
        (name) => !parts.map(nameOf).includes(name),
      ),
      [],
    ],
    'a made-up report on any part is found': [everyPart.map((one) => one.split(': ')[0]), parts],
    'a report without a reason is red': [await told(onWs), [hit]],
    'a report with a reason is not': [await told(onWs, reason), []],
    'a reason counts for its own report': [await told(onWs, { ...reason, report: 'GHSA-dddd-eeee-ffff' }), [hit]],
    'a reason for a part that we do not have': [
      await told(quiet, { ...reason, part: 'ws@0.0.1' }),
      [`${ACCEPTED}: ws@0.0.1 ${ID}: we do not have this part any more`],
    ],
    'a reason without words': [await told(onWs, { ...reason, reason: ' ' }), [`${which}: no reason`]],
    'a reason without a date': [
      await told(onWs, { part, reason: 'x', report: ID }),
      [`${which}: it needs date, part, reason, report and nothing else`],
    ],
    'a reason with a day that does not exist': [
      await told(onWs, { ...reason, date: '2026-02-30' }),
      [`${which}: 2026-02-30 is no day until today`],
    ],
    'a reason from tomorrow': [
      await told(onWs, { ...reason, date: '2026-12-26' }),
      [`${which}: 2026-12-26 is no day until today`],
    ],
    'a reason that is there twice': [await told(onWs, reason, reason), [`${which}: it is there twice`]],
    'a database that names nothing is not believed': [
      await failure(async () => ({})),
      `the database does not name ${KNOWN.report}, which is known, so its silence says nothing`,
    ],
  };
  const failed = Object.entries(cases).filter(([, [is, wanted]]) => !isDeepStrictEqual(is, wanted));
  for (const [name, [is]] of failed) console.log(`FAILED ${name}: ${JSON.stringify(is).slice(0, 300)}`);
  console.log(`selftest: ${Object.keys(cases).length - failed.length} of ${Object.keys(cases).length}`);
  return failed.length === 0;
}

// ─── Main ───

async function main(args) {
  const [arg = ''] = args;
  if (args.length > 1 || !/^(?:|--selftest|--list=.+)$/.test(arg)) {
    throw new Error('usage: node tools/advisories.mjs [--list=<file> | --selftest]');
  }
  if (arg === '--selftest') return selftest();

  const parts = arg === '' ? lockedParts() : partsOf(readJson(arg.slice('--list='.length)).components);
  const today = new Date().toISOString().slice(0, 10);
  const { accepted, problems } = await look({ accepted: readJson(ACCEPTED), ask: askService, parts, today });
  for (const problem of problems) console.error(problem);
  console.log(`${parts.length} parts, ${accepted} accepted reports, ${problems.length} problems`);
  return problems.length === 0;
}

if (!(await main(process.argv.slice(2)))) process.exitCode = 1;
