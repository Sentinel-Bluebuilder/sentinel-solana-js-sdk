// T8/bundle-webpack: does a bundle parse as the classic script that a page loads? If not, shows the code at that place.
// node tests/environments/parse.mjs <file>...
/* global console, process */
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const AROUND = 200;

for (const file of process.argv.slice(2)) {
  const code = readFileSync(file, 'utf8');
  try {
    new Script(code);
    console.log(`ok     ${file}: ${String(code.length)} characters`);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.log(`FAILED ${file}: ${error.message}`);
    console.log(await placeOf(code));
    process.exitCode = 1;
  }
}

/** Node tells no place in a line as long as that of a small bundle. The parser that webpack brings does. */
async function placeOf(code) {
  const { parse } = await import('acorn');
  try {
    parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
  } catch (error) {
    const { message, pos } = error;
    if (typeof pos !== 'number') throw error;
    return `${message}\n${code.slice(Math.max(0, pos - AROUND), pos)} >>>HERE>>> ${code.slice(pos, pos + AROUND)}`;
  }
  return 'the other parser finds nothing wrong';
}
