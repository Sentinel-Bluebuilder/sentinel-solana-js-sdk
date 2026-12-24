// Writes docs/api.md: everything that each entry point offers, from the types and their comments.
//
//   node tools/api-report.mjs           write it
//   node tools/api-report.mjs --check   exit 1 when the file is not what the sources offer now
//
// A change of the public API therefore shows as a change of this file, and has to be looked at.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'docs', 'api.md');
const PACKAGE = 'sentinel-solana-js-sdk';
/** Generated from the interface of a program: names are enough. */
const NAMES_ONLY = /^\.\/(?:dvpn|distributor)/;
const HEAD = `# API of the Sentinel Solana JS SDK

Written by \`tools/api-report.mjs\`; do not edit it. Built on Sentinel. <https://sentinel.co>
`;

const { exports } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const sourceOf = (target) => resolve(ROOT, target.replace('./dist/', './src/').replace(/\.js$/, '.ts'));
const entries = Object.entries(exports).map(([name, target]) => ({ name, path: sourceOf(target) }));

const { config } = ts.readConfigFile(join(ROOT, 'tsconfig.json'), (path) => ts.sys.readFile(path));
const { options } = ts.parseJsonConfigFileContent({ ...config, include: [] }, ts.sys, ROOT);
const program = ts.createProgram(entries.map(({ path }) => path), options);
const checker = program.getTypeChecker();
const printer = ts.createPrinter({ removeComments: true });

const isAlias = (symbol) => (symbol.flags & ts.SymbolFlags.Alias) !== 0;
const targetOf = (symbol) => (isAlias(symbol) ? checker.getAliasedSymbol(symbol) : symbol);
const byName = (a, b) => (a.name < b.name ? -1 : 1);
const print = (node) => printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());

/** Exports of our own that say nothing about themselves. */
const silent = new Set();
const isGenerated = (node) => /^\/\/ Written by tools/.test(node.getSourceFile().text) || /\/generated\//.test(node.getSourceFile().fileName);

const isHidden = (member) =>
  (member.name && ts.isPrivateIdentifier(member.name)) ||
  (ts.getCombinedModifierFlags(member) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) !== 0;

/** The members of a class that its users see, without their code. */
function classText(node) {
  const heritage = (node.heritageClauses ?? []).map((clause) => print(clause).trim()).join(' ');
  const members = node.members.filter((member) => !isHidden(member) && !isOverload(member)).map((member) => {
    if (ts.isPropertyDeclaration(member) && !member.type) {
      const type = checker.typeToString(checker.getTypeAtLocation(member), member, ts.TypeFormatFlags.NoTruncation);
      return `${member.modifiers?.map(print).join(' ') ?? ''} ${member.name.getText()}: ${type};`.trim();
    }
    return withoutBody(member);
  });
  const parameters = node.typeParameters ? `<${node.typeParameters.map(print).join(', ')}>` : '';
  return `class ${node.name.text}${parameters}${heritage ? ` ${heritage}` : ''} {\n${members.map((text) => `  ${text}`).join('\n')}\n}`;
}

/** The code of a function that has overloads is not for its users. */
function isOverload(node) {
  if (!node.body || !node.name) return false;
  const symbol = checker.getSymbolAtLocation(node.name);
  return (symbol?.declarations?.length ?? 0) > 1 && !ts.isAccessor(node);
}

function withoutBody(node) {
  if (!node.body) return print(node);
  const text = print(node);
  return `${text.slice(0, text.length - print(node.body).length).replace(/\basync /, '').trim()};`;
}

function declarationText(node) {
  if (ts.isClassDeclaration(node)) return classText(node);
  if (ts.isFunctionDeclaration(node)) return isOverload(node) ? '' : withoutBody(node).replace(/^export /, '');
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return node.getText().replace(/^export /, '');
  if (ts.isVariableDeclaration(node)) {
    const type = checker.typeToString(checker.getTypeAtLocation(node), node, ts.TypeFormatFlags.NoTruncation);
    return `const ${node.name.getText()}: ${type};`;
  }
  throw new Error(`${node.getSourceFile().fileName}: a kind of export that is not understood: ${ts.SyntaxKind[node.kind]}`);
}

/** One export with its comment. A name of a namespace is written in front. */
function describe(symbol, prefix = '') {
  const target = targetOf(symbol);
  const [first] = target.declarations ?? [];
  if (!first) throw new Error(`${symbol.name}: no declaration`);
  if (ts.isSourceFile(first)) return membersOf(target).flatMap((member) => describe(member, `${symbol.name}.`));

  const from = /\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(first.getSourceFile().fileName)?.[1];
  if (from) return [`### ${prefix}${symbol.name}\n\nFrom \`\`.\n`];

  const comment = ts.displayPartsToString(target.getDocumentationComment(checker)).replaceAll('\n', ' ');
  if (!comment && !ts.isVariableDeclaration(first) && !isGenerated(first)) silent.add(`  ${first.getSourceFile().fileName.slice(ROOT.length + 1)}: ${symbol.name}`);
  const code = target.declarations.map(declarationText).filter(Boolean).join('\n');
  return [`### ${prefix}${symbol.name}\n\n${comment ? `${comment}\n\n` : ''}\`\`\`typescript\n${code}\n\`\`\`\n`];
}

const membersOf = (module) => checker.getExportsOfModule(module).sort(byName);

function section({ name, path }) {
  const file = program.getSourceFile(path);
  const module = file && checker.getSymbolAtLocation(file);
  if (!module) throw new Error(`${path}: no exports`);
  const members = membersOf(module);
  const title = `## ${name.replace('.', PACKAGE)}\n`;
  if (!NAMES_ONLY.test(name)) return [title, ...members.flatMap((member) => describe(member))].join('\n');
  return [title, `${members.length} names, generated:\n`, `${members.map((member) => `\`${member.name}\``).join(' ')}\n`].join('\n');
}

const text = [HEAD, ...entries.map(section)].join('\n').replaceAll('\r', '');
if (silent.size > 0) {
  console.log(`exports without a comment:\n${[...silent].join('\n')}`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  const isSame = existsSync(OUT) && readFileSync(OUT, 'utf8').replaceAll('\r', '') === text;
  console.log(isSame ? 'docs/api.md: up to date' : 'docs/api.md is old: look at the change, then run node tools/api-report.mjs');
  process.exit(isSame ? 0 : 1);
}
writeFileSync(OUT, text);
console.log(`docs/api.md: ${text.split('\n').length} lines, ${text.length} bytes`);
