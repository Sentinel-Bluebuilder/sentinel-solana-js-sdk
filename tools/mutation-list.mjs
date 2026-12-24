// The sources that have tests in the folder of the same name, as a matrix for a workflow. It names only what is in the
// checkout, so the workflow needs no list of its own.
// Usage: node tools/mutation-list.mjs [folder]
import { existsSync, readdirSync } from 'node:fs';
import process from 'node:process';

const wanted = process.argv[2] ?? '';
if (!/^[a-z]*$/.test(wanted)) throw new Error('the folder has only small letters');

const include = readdirSync('src', { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'generated' && (wanted === '' || entry.name === wanted))
  .flatMap(({ name: folder }) => {
    if (!existsSync(`tests/${folder}`)) return [];
    const tests = readdirSync(`tests/${folder}`).filter((name) => name.endsWith('.test.ts'));
    if (tests.length === 0) return [];
    return readdirSync(`src/${folder}`)
      .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
      .map((name) => ({
        name: `${folder}-${name.replace(/\.ts$/, '')}`,
        source: `src/${folder}/${name}`,
        tests: tests.map((test) => `tests/${folder}/${test}`).join(' '),
      }));
  });
if (include.length === 0) throw new Error('no source with tests is here');
console.log(JSON.stringify({ include }));
