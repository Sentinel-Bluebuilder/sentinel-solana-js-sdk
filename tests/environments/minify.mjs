// T8/bundle-webpack: which code the minifier of webpack breaks, by which of its options, and in which versions.
// node minify.mjs [name=folder of another terser]...
//
// One line for each trial. Every small bundle is also run, with a chain server that answers 7: code that parses can still
// have lost a value. The exit code is 1 only when webpack as it comes breaks the package as it is.
/* global console, process, Response */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Script } from 'node:vm';

import webpack from 'webpack';

const WORK = join(import.meta.dirname, 'minify');
const PACKAGE = join(import.meta.dirname, 'node_modules', 'sentinel-solana-js-sdk', 'dist');
const CLIENT = join(PACKAGE, 'door', 'rpc.js');
const ANSWER = 7n;
const FROM_KIT = "from '@solana/kit'";
const READ = 'globalThis.answer = rpc.getSlot().send();';

const ofWebpack = createRequire(createRequire(import.meta.url).resolve('webpack'));
/** The name of the plugin in webpack 5.114; before that it was terser-webpack-plugin. */
const PLUGIN = 'minimizer-webpack-plugin';
const Minimizer = ofWebpack(PLUGIN);
const own = createRequire(ofWebpack.resolve(PLUGIN))('terser');

const PAGES = {
  'Kit alone, createSolanaRpc(url)': `import { createSolanaRpc } ${FROM_KIT};
const rpc = createSolanaRpc('http://127.0.0.1:8899');
${READ}`,
  'Kit alone, createRpc({ api: createSolanaRpcApi() })': `import { createDefaultRpcTransport, createRpc, createSolanaRpcApi, DEFAULT_RPC_CONFIG } ${FROM_KIT};
const transport = createDefaultRpcTransport({ url: 'http://127.0.0.1:8899' });
const rpc = createRpc({ api: createSolanaRpcApi(DEFAULT_RPC_CONFIG), transport });
${READ}`,
  'Kit alone, the api in a constant, in a function': `import { createDefaultRpcTransport, createRpc, createSolanaRpcApi, DEFAULT_RPC_CONFIG } ${FROM_KIT};
function newClient(url, defaultCommitment) {
  const transport = createDefaultRpcTransport({ url });
  const api = createSolanaRpcApi({ ...DEFAULT_RPC_CONFIG, defaultCommitment });
  return { rpc: createRpc({ api, transport }), transport };
}
const { rpc } = newClient('http://127.0.0.1:8899', 'confirmed');
${READ}`,
  'the package, newClient': `import { defaultRpcConfig, newClient } from 'sentinel-solana-js-sdk';
const { rpc } = newClient(defaultRpcConfig('localnet'));
${READ}`,
};

const API = 'const api = createSolanaRpcApi({ ...DEFAULT_RPC_CONFIG, defaultCommitment: config.commitment });';
const RETURN = 'return { door, rpc: createRpc({ api, transport }), transport };';
/** Other ways to write newClient, as changes of the built file. */
const FORMS = {
  'as it is': (code) => code,
  'the api made inside the object': (code) =>
    change(change(code, API, ''), 'createRpc({ api,', `createRpc({ api: ${API.slice('const api = '.length, -1)},`),
  'the api from a function of our own': (code) =>
    `${change(code, API, 'const api = apiFor(config.commitment);')}
function apiFor(defaultCommitment) {
    return createSolanaRpcApi({ ...DEFAULT_RPC_CONFIG, defaultCommitment });
}
`,
  'the client in a constant': (code) =>
    change(code, RETURN, 'const rpc = createRpc({ api, transport });\n    return { door, rpc, transport };'),
  'the client from a function of our own': (code) =>
    `${change(code, 'createRpc({ api, transport })', 'rpcOf(api, transport)')}
function rpcOf(api, transport) {
    return createRpc({ api, transport });
}
`,
};

// Each option that is on by itself, turned off alone.
// prettier-ignore
const OFF = [
  'arrows', 'booleans', 'collapse_vars', 'comparisons', 'computed_props', 'conditionals', 'dead_code', 'evaluate',
  'hoist_props', 'if_return', 'inline', 'join_vars', 'loops', 'negate_iife', 'properties', 'reduce_funcs', 'reduce_vars',
  'sequences', 'side_effects', 'switches', 'typeofs', 'unused',
];

function change(code, from, to) {
  if (code.split(from).length !== 2) throw new Error(`not once in the built file: ${from}`);
  return code.replace(from, () => to);
}

/** Builds with the minimizer that webpack takes by itself, or with the one that is given. */
function build(entry, minimizer) {
  const path = join(WORK, 'out');
  const optimization = minimizer === undefined ? {} : { minimizer: [minimizer] };
  const options = {
    context: import.meta.dirname,
    entry,
    mode: 'production',
    optimization,
    performance: { hints: false },
  };
  return new Promise((done, fail) => {
    webpack({ ...options, output: { filename: 'main.js', path } }, (error, stats) => {
      // A bundle that does not parse is a result here, and webpack does not see it.
      if (error || stats.hasErrors()) fail(error ?? new Error(stats.toString('errors-only')));
      else done(readFileSync(join(path, 'main.js'), 'utf8'));
    });
  });
}

/** What webpack hands to its minifier. */
async function inputOf(entry) {
  let seen;
  const minify = (files, _map, options) => {
    const [code] = Object.values(files);
    seen = { code, options };
    return { code };
  };
  // The options are those that webpack gives by itself.
  const terserOptions = { compress: { passes: 2 } };
  await build(entry, new Minimizer({ extractComments: false, minify, parallel: false, terserOptions }));
  return seen;
}

async function minifyWith(terser, { code, options }, more = {}, others = {}) {
  const known = Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined && value !== null),
  );
  const compress = { ...known.compress, ...more };
  return (await terser.minify(code, { ...known, format: { comments: false }, ...others, compress })).code;
}

/** Says whether the code parses and, for a small page, whether its read gives the answer. */
async function judge(code, isRun) {
  let script;
  try {
    script = new Script(code);
  } catch (error) {
    return `BROKEN (${error.message})`;
  }
  if (!isRun) return 'good';

  const { fetch } = globalThis;
  globalThis.answer = undefined;
  globalThis.fetch = () => Promise.resolve(new Response(`{"jsonrpc":"2.0","id":"1","result":${String(ANSWER)}}`));
  try {
    script.runInThisContext();
    const answer = await globalThis.answer;
    return answer === ANSWER ? 'good, and it runs' : `WRONG (${String(answer)})`;
  } catch (error) {
    return `WRONG (${error.message})`;
  } finally {
    globalThis.fetch = fetch;
  }
}

function say(name, result) {
  console.log(`${name.padEnd(68)} ${result}`);
}

mkdirSync(WORK, { recursive: true });
const others = process.argv.slice(2).map((text) => {
  const [name, folder] = text.split('=');
  return [name, createRequire(import.meta.url)(folder)];
});
const pages = Object.entries(PAGES).map(([name, code], index) => {
  const path = join(WORK, `page-${String(index)}.mjs`);
  writeFileSync(path, `${code}\n`);
  return { isRun: true, name, path };
});
pages.push({ isRun: false, name: 'the whole check, page.mjs', path: join(import.meta.dirname, 'page.mjs') });
const whole = pages.at(-1);

console.log(`\n── webpack ${webpack.version} as it comes`);
for (const { isRun, name, path } of pages) say(name, await judge(await build(path), isRun));

console.log('\n── other ways to write newClient, webpack as it comes');
const built = readFileSync(CLIENT, 'utf8');
try {
  for (const [name, form] of Object.entries(FORMS)) {
    writeFileSync(CLIENT, form(built));
    for (const page of [pages.at(-2), whole]) {
      const result = await judge(await build(page.path), page.isRun);
      say(`${name}: ${page.name}`, result);
      if (name === 'as it is' && !result.startsWith('good')) process.exitCode = 1;
    }
  }
} finally {
  writeFileSync(CLIENT, built);
}

const input = await inputOf(whole.path);
console.log(`\n── ${whole.name}, the minifier alone with ${JSON.stringify(input.options)}`);
say('before the minifier', await judge(input.code, false));
say('the version of webpack, the same options', await judge(await minifyWith(own, input), false));
for (const [name, terser] of others) say(`version ${name}`, await judge(await minifyWith(terser, input), false));

console.log('\n── one option changed');
for (const name of OFF) say(`${name}: false`, await judge(await minifyWith(own, input, { [name]: false }), false));
for (const passes of [1, 3])
  say(`passes: ${String(passes)}`, await judge(await minifyWith(own, input, { passes }), false));
say('mangle: false', await judge(await minifyWith(own, input, {}, { mangle: false }), false));
