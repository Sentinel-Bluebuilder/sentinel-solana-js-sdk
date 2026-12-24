// What a server sends can be anything. It is read, or left out, or one of our errors: never a crash and never a wait.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createKeyPairSignerFromPrivateKeyBytes, type Address, type ReadonlyUint8Array } from '@solana/kit';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';

import { parseEvents } from '../../src/core/logs.js';
import { decodeTxError, TxError } from '../../src/core/tx-error.js';
import * as distributor from '../../src/generated/distributor/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import * as key from '../../src/key/key.js';
import { InvalidCountryError, InvalidIdError, nodeUri, parseCountry, parseId } from '../../src/program/program.js';
import { enough, tryAll } from './limits.js';

const PROGRAM = dvpn.DVPN_PROGRAM_ADDRESS;
const OTHER = distributor.DISTRIBUTOR_PROGRAM_ADDRESS;
const marks = Object.entries(dvpn)
  .filter(([name]) => name.endsWith('_EVENT_DISCRIMINATOR'))
  .map(([, bytes]) => bytes as ReadonlyUint8Array);
const lineOf = (bytes: ArrayLike<number>): string =>
  `Program data: ${Buffer.from(Uint8Array.from(bytes)).toString('base64')}`;

// The beginning of a real event, and then anything.
const event = fc
  .tuple(fc.constantFrom(...marks), fc.uint8Array({ maxLength: 300 }))
  .map(([mark, rest]) => lineOf([...mark, ...rest]));
const program = fc.constantFrom<Address[]>(PROGRAM, OTHER);
const line = fc.oneof(
  event,
  fc.string(),
  fc.string().map((text) => `Program data: ${text}`),
  fc.string().map((text) => `Program log: ${text}`),
  fc.tuple(program, fc.integer({ max: 9, min: -1 })).map(([id, depth]) => `Program ${id} invoke [${String(depth)}]`),
  program.map((id) => `Program ${id} success`),
  fc.tuple(program, fc.string()).map(([id, why]) => `Program ${id} failed: ${why}`),
  fc.nat(0xffff).map((code) => `Program ${PROGRAM} failed: custom program error: 0x${code.toString(16)}`),
  fc
    .nat(9_999)
    .map(
      (code) => `Program log: AnchorError occurred. Error Code: X. Error Number: ${String(code)}. Error Message: y.`,
    ),
);
const logs = fc.array(line, { maxLength: 30 });

describe('T9/property-events', () => {
  it('reads the good events of a transaction, whatever is between them', async () => {
    const good = dvpn.getTreasurySetEventEncoder().encode({ treasury: OTHER });
    const calm = fc.array(
      fc.oneof(
        event,
        fc.string().map((text) => `Program log: ${text}`),
      ),
      { maxLength: 10 },
    );
    await tryAll(
      fc.property(calm, calm, (before, after) => {
        const all = [`Program ${PROGRAM} invoke [1]`, ...before, lineOf(good), ...after, `Program ${PROGRAM} success`];
        expect(parseEvents(all, PROGRAM, dvpn.parseDvpnEvent)).toContainEqual({
          data: expect.objectContaining({ treasury: OTHER }) as unknown,
          name: 'TreasurySet',
        });
      }),
      300,
    );
  });

  it.each([
    ['an event that is cut off', lineOf(marks[0] ?? [])],
    ['a program at depth 0', `Program ${PROGRAM} invoke [0]`],
  ])('leaves out %s and reads the next event', (_name, odd) => {
    const good = lineOf(dvpn.getTreasurySetEventEncoder().encode({ treasury: OTHER }));
    expect(parseEvents([`Program ${PROGRAM} invoke [1]`, odd, good], PROGRAM, dvpn.parseDvpnEvent)).toHaveLength(1);
  });

  it('reads any logs without an error', async () => {
    await tryAll(
      fc.property(logs, (lines) => {
        expect(Array.isArray(parseEvents(lines, PROGRAM, dvpn.parseDvpnEvent))).toBe(true);
        expect(Array.isArray(parseEvents(lines, OTHER, distributor.parseDistributorEvent))).toBe(true);
      }),
      500,
    );
  });

  it.each([
    ['one line of 4 MB', [`Program data: ${'A'.repeat(4_000_000)}!`]],
    ['100,000 lines that open programs', Array.from({ length: 100_000 }, () => `Program ${PROGRAM} invoke [1]`)],
    ['100,000 lines of spaces', Array.from({ length: 100_000 }, () => ' '.repeat(40))],
  ])('is quick with %s', (_name, lines) => {
    const start = performance.now();
    parseEvents(lines, PROGRAM, dvpn.parseDvpnEvent);
    decodeTxError({ InstructionError: [0, { Custom: 6000 }] }, lines, [PROGRAM]);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe('T9/property-errors', () => {
  it('names any failure of a transaction, whatever the logs say', async () => {
    const custom = fc.record({ Custom: fc.oneof(fc.nat(7_000), fc.nat(7_000), fc.double(), fc.bigInt(), fc.string()) });
    const inner = fc.oneof(custom, custom, fc.string(), fc.jsonValue());
    const index = fc.oneof(fc.nat(2), fc.nat(2), fc.nat(2), fc.jsonValue());
    const failure = fc.oneof(
      fc.tuple(fc.nat(1), custom).map((pair) => ({ InstructionError: pair })),
      fc.tuple(index, inner).map((pair) => ({ InstructionError: pair })),
      fc.jsonValue(),
      fc.record({ InstructionError: fc.jsonValue() }),
    );
    let named = 0;
    await tryAll(
      fc.property(failure, logs, (failed, lines) => {
        const error = decodeTxError(failed, lines, [PROGRAM, OTHER]);
        expect(error).toBeInstanceOf(TxError);
        expect(typeof error.message).toBe('string');
        if (error.code === undefined) return;
        named += 1;
        expect(Number.isInteger(error.code) && error.code >= 0 && error.code <= 0xffff_ffff).toBe(true);
      }),
      1_000,
    );
    expect(named).toBeGreaterThan(enough(50));
  });
});

describe('T9/property-texts', () => {
  it('reads an id and a country, or says that it is none', async () => {
    const hex = fc.string({
      maxLength: 66,
      minLength: 62,
      unit: fc.constantFrom(...Array.from('0123456789abcdefABCDEF')),
    });
    await tryAll(
      fc.property(fc.oneof(hex, fc.string()), (text) => {
        if (/^[0-9a-f]{64}$/i.test(text)) {
          expect(Buffer.from(parseId(text)).toString('hex')).toBe(text.toLowerCase());
        } else expect(() => parseId(text)).toThrow(InvalidIdError);
      }),
    );
    await tryAll(
      fc.property(fc.string({ maxLength: 3 }), (text) => {
        if (/^[a-z]{2}$/i.test(text)) expect(Buffer.from(parseCountry(text)).toString()).toBe(text.toUpperCase());
        else expect(() => parseCountry(text)).toThrow(InvalidCountryError);
      }),
    );
  });

  it('gives the address of a node from any bytes', async () => {
    await tryAll(
      fc.property(fc.uint8Array({ maxLength: 128, minLength: 128 }), fc.nat(255), (uri, uriLen) => {
        const text = nodeUri({ uri, uriLen });
        expect(text).toBe(
          uriLen > uri.length ? '' : new TextDecoder('utf-8', { ignoreBOM: true }).decode(uri.slice(0, uriLen)),
        );
      }),
    );
  });
});

describe('T9/property-key-files', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sjs-property-'));
  let files = 0;
  const next = (): string => {
    files += 1;
    return join(folder, `${String(files)}.json`);
  };
  afterAll(() => {
    rmSync(folder, { recursive: true });
  });

  it('reads back the key that was written', async () => {
    await tryAll(
      fc.property(fc.uint8Array({ maxLength: 32, minLength: 32 }), async (seed) => {
        const signer = await createKeyPairSignerFromPrivateKeyBytes(seed, true);
        const path = next();
        await key.create(path, signer);
        expect((await key.load(path)).address).toBe(signer.address);
      }),
      25,
    );
  });

  it('refuses any other file with its own error', async () => {
    const numbers = fc.array(fc.integer({ max: 260, min: -1 }), { maxLength: 66, minLength: 60 });
    const contents = fc.oneof(
      fc.string(),
      fc.json(),
      numbers.map((list) => JSON.stringify(list)),
    );
    await tryAll(
      fc.property(contents, async (text) => {
        const path = next();
        writeFileSync(path, text, { mode: 0o600 });
        await expect(key.load(path)).rejects.toSatisfy((error) =>
          [key.KeyFileEmptyError, key.KeyInvalidError, key.KeyLockedError].some((type) => error instanceof type),
        );
      }),
      100,
    );
  });
});
