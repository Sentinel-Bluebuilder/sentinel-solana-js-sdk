import { describe, expect, it } from 'vitest';

import {
  checkAddress,
  checkFingerprint,
  checkNames,
  checkTime,
  InvalidConfigError,
  MAX_TIMER_MS,
} from '../../src/validate/validate.js';

function refusal(check: () => void): unknown {
  try {
    check();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('T1/check-address', () => {
  const PROGRAM = '11111111111111111111111111111111';

  it.each([undefined, null, 5, {}, '', PROGRAM.slice(1), `${PROGRAM} `])('refuses %j', (value) => {
    const error = refusal(() => {
      checkAddress('programId', value);
    });
    expect(error).toBeInstanceOf(InvalidConfigError);
    expect(error).toMatchObject({
      message: 'invalid configuration: programId is not an address',
      name: 'InvalidConfigError',
    });
  });

  it('takes an address', () => {
    expect(() => {
      checkAddress('programId', PROGRAM);
    }).not.toThrow();
  });
});

describe('T1/check-fingerprint', () => {
  const GOOD = '0123456789abcdef'.repeat(4);

  it.each([
    ['nothing', ''],
    ['a digit too few', GOOD.slice(1)],
    ['a digit too many in front', `0${GOOD}`],
    ['a digit too many at the end', `${GOOD}0`],
    ['a new line at the end', `${GOOD}\n`],
    ['capital letters', GOOD.toUpperCase()],
    ['a letter that is no digit', `${GOOD.slice(1)}g`],
  ])('refuses %s', (_, fingerprint) => {
    const check = (): void => {
      checkFingerprint(fingerprint);
    };
    expect(check).toThrow(InvalidConfigError);
    expect(check).toThrow('invalid configuration: fingerprint is not 64 small hex digits');
  });

  it('takes 64 small hex digits', () => {
    expect(() => {
      checkFingerprint(GOOD);
    }).not.toThrow();
  });
});

describe('T1/check-names', () => {
  const known = { signal: true, timeoutMs: true };

  it.each([
    ['a misspelled one after a known one', { signal: 1, timeoutMS: 5 }, 'timeoutMS'],
    ['one without a value', { signl: undefined }, 'signl'],
    ['one that every object has', { toString: 1 }, 'toString'],
  ])('refuses %s', (_, config, name) => {
    const check = (): void => {
      checkNames(config, known);
    };
    expect(check).toThrow(InvalidConfigError);
    expect(check).toThrow(`invalid configuration: ${name} is not known`);
  });

  it.each([{}, { timeoutMs: 5 }, { signal: undefined, timeoutMs: 5 }])('takes %j', (config) => {
    expect(() => {
      checkNames(config, known);
    }).not.toThrow();
  });
});

describe('T1/check-time', () => {
  it.each([
    [0, 'gt=0'],
    [-1, 'gt=0'],
    [Number.NaN, 'gt=0'],
    ['5', 'gt=0'],
    [undefined, 'gt=0'],
    [MAX_TIMER_MS + 1, 'max=2147483647'],
    [Infinity, 'max=2147483647'],
    [0.5, 'integer'],
  ])('refuses %j', (ms, rule) => {
    const check = (): void => {
      checkTime('waitMs', ms);
    };
    expect(check).toThrow(InvalidConfigError);
    expect(check).toThrow(`invalid configuration: waitMs ${rule}`);
  });

  it.each([1, MAX_TIMER_MS])('takes %d', (ms) => {
    expect(() => {
      checkTime('waitMs', ms);
    }).not.toThrow();
  });

  it('takes 0 only where it is allowed, and nothing below it', () => {
    expect(() => {
      checkTime('waitMs', 0, { mayBeZero: true });
    }).not.toThrow();
    expect(() => {
      checkTime('waitMs', -1, { mayBeZero: true });
    }).toThrow('waitMs gte=0');
  });
});
