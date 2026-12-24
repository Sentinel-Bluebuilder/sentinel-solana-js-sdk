import { describe, expect, it } from 'vitest';

import { checkTime, InvalidConfigError, MAX_TIMER_MS } from '../../src/validate/validate.js';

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
