// Every instruction, event and error of the programs has a test on the real program, or a reason why it cannot. This
// looks at the text of those tests; whether the transactions do what they should is for them to show.
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { MISSING } from '../support/drop.js';

interface Idl {
  readonly errors: readonly { readonly code: number; readonly name: string }[];
  readonly events: readonly { readonly name: string }[];
  readonly instructions: readonly { readonly name: string }[];
}

interface Program {
  readonly codes: Readonly<Record<string, unknown>>;
  /** How a test sends an instruction. */
  readonly callOf: (name: string) => string;
  /** Sends some of the instructions for the tests. */
  readonly helper: string;
  readonly isMine: (file: string) => boolean;
  readonly name: 'distributor' | 'dvpn';
  /** Errors that no transaction can cause, and why. */
  readonly unreachable: Readonly<Record<string, string>>;
}

const HERE = 'tests/chain/';
const camel = (name: string): string => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

const PROGRAMS: readonly Program[] = [
  {
    callOf: (name) => `.${camel(name).replace('withdrawUserBalance', 'withdrawBalance')}(`,
    codes: dvpn,
    helper: 'tests/support/market.ts',
    isMine: (file) => !file.startsWith('distributor'),
    name: 'dvpn',
    unreachable: {
      VaultNotImmutable:
        'the vault has to be the associated token account, and that program gives every Token-2022 account a fixed owner',
    },
  },
  {
    callOf: (name) => `.get${camel(`_${name}`)}InstructionAsync(`,
    codes: distributor,
    helper: 'tests/support/drop.ts',
    isMine: (file) => file.startsWith('distributor'),
    name: 'distributor',
    unreachable: {
      BitmapSizeMismatch:
        'the size is made from the same number that it is compared with, and a number above the limit is refused before',
      InvalidMint: 'the framework reads the mint as a mint before the program does, and has its own error',
      InvalidStoredSchedule: 'the claim checks a schedule before it stores it, and nothing changes it afterwards',
    },
  },
];

describe.each(PROGRAMS)('T3/$name', ({ callOf, codes, helper, isMine, name: program, unreachable }) => {
  const tests = readdirSync(HERE)
    .filter((file) => file.endsWith('.test.ts') && file !== 'coverage.test.ts' && isMine(file))
    .map((file) => readFileSync(HERE + file, 'utf8'))
    .join('\n');
  const senders = tests + readFileSync(helper, 'utf8');
  const idl = JSON.parse(readFileSync(`idl/${program}.json`, 'utf8')) as Idl;
  // The text of tests that do not run here proves nothing.
  const cannotRun = program === 'distributor' && MISSING !== undefined;

  it.skipIf(cannotRun).each(idl.instructions)(`T3/${program}/instruction/$name`, ({ name }) => {
    expect(senders).toContain(callOf(name));
  });

  it.skipIf(cannotRun).each(idl.events)(`T3/${program}/event/$name`, ({ name }) => {
    expect(tests).toContain(`name: '${name}'`);
  });

  it.skipIf(cannotRun).each(idl.errors)(`T3/${program}/error/$code-$name`, ({ code, name }) => {
    const words = name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase();
    const constant = `${program.toUpperCase()}_ERROR_${words}`;
    expect(codes[constant]).toBe(code);
    const isCaused = new RegExp(`${program}\\.${constant}\\b`).test(tests);
    // An error that can be caused after all has to leave the list.
    expect(isCaused).toBe(!(name in unreachable));
  });
});
