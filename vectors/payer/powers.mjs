// Tells how often, and by how much, the power that lowers the measured speed differs from that of Go. It judges nothing:
// whether a decision differs is the matter of tests/session/go-payer.test.ts.
// Usage: node vectors/payer/powers.mjs <folder with powers.json>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const NS_PER_SECOND = 1_000_000_000n;

const [, , folder = '.'] = process.argv;
const { vectors } = JSON.parse(readFileSync(join(folder, 'powers.json'), 'utf8'));

function bitsOf(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0);
}

/** How many numbers lie between the two, by how many of the 10,000 times. */
const counts = new Map();
for (const { bits, nanoseconds } of vectors) {
  const gap = BigInt(nanoseconds);
  const seconds = Number(gap / NS_PER_SECOND) + Number(gap % NS_PER_SECOND) / Number(NS_PER_SECOND);
  const difference = bitsOf(0.5 ** (seconds / 2)) - BigInt(bits);
  const steps = String(difference < 0n ? -difference : difference);
  counts.set(steps, (counts.get(steps) ?? 0) + 1);
}

const rows = [...counts].sort(([a], [b]) => Number(a) - Number(b));
process.stdout.write(`powers of a half, ${String(vectors.length)} times, Node ${process.version}\n\n`);
process.stdout.write('| last bits apart | times |\n|---|---|\n');
for (const [steps, times] of rows) process.stdout.write(`| ${steps} | ${String(times)} |\n`);
