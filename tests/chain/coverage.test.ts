// Every instruction, event and error of the program has a test on the real program, or a reason why it cannot. This
// looks at the text of those tests; whether the transactions do what they should is for them to show.
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';

/** Errors that no transaction can cause, and why. */
const UNREACHABLE: Readonly<Record<string, string>> = {
  VaultNotImmutable:
    'the vault has to be the associated token account, and that program gives every Token-2022 account a fixed owner',
};
const HERE = 'tests/chain/';
const tests = readdirSync(HERE)
  .filter((name) => name.endsWith('.test.ts') && name !== 'coverage.test.ts')
  .map((name) => readFileSync(HERE + name, 'utf8'))
  .join('\n');
// The market sends some of the instructions for them.
const senders = tests + readFileSync('tests/support/market.ts', 'utf8');
const idl = JSON.parse(readFileSync('idl/dvpn.json', 'utf8')) as {
  readonly errors: readonly { readonly code: number; readonly name: string }[];
  readonly events: readonly { readonly name: string }[];
  readonly instructions: readonly { readonly name: string }[];
};
const camel = (name: string): string => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
const constantOf = (name: string): string =>
  `DVPN_ERROR_${name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}`;

describe('T3/dvpn/instruction', () => {
  it.each(idl.instructions)('T3/dvpn/instruction/$name', ({ name }) => {
    const method = camel(name).replace('withdrawUserBalance', 'withdrawBalance');
    expect(senders).toContain(`.${method}(`);
  });
});

describe('T3/dvpn/event', () => {
  it.each(idl.events)('T3/dvpn/event/$name', ({ name }) => {
    expect(tests).toContain(`name: '${name}'`);
  });
});

describe('T3/dvpn/error', () => {
  it.each(idl.errors)('T3/dvpn/error/$code-$name', ({ code, name }) => {
    const constant = constantOf(name);
    expect(dvpn[constant as keyof typeof dvpn]).toBe(code);
    const isCaused = new RegExp(`dvpn\\.${constant}\\b`).test(tests);
    // An error that can be caused after all has to leave the list.
    expect(isCaused).toBe(!(name in UNREACHABLE));
  });
});
