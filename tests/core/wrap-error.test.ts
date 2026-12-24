import { describe, expect, it } from 'vitest';

import { causesOf, findCause, inStep, messageOf, wrapError } from '../../src/core/wrap-error.js';

class Wanted extends Error {
  readonly isWanted = true;
}

describe('T1/error-causes: causesOf', () => {
  it('gives the error, then its causes, also each one of a list', () => {
    const deep = new Error('deep');
    const first = new Error('first', { cause: deep });
    const second = new Wanted('second');
    const list = new AggregateError([first, second], 'both failed');
    const top = new Error('top', { cause: list });
    expect(causesOf(top)).toEqual([top, list, first, second, deep]);
    expect(findCause(top, Wanted)).toBe(second);
  });

  it('ends at what is no error', () => {
    const top = new Error('top', { cause: { cause: 'not looked at' } });
    expect(causesOf(top)).toEqual([top, top.cause]);
    expect(causesOf('a text')).toEqual(['a text']);
    expect(causesOf(new Error('alone'))).toHaveLength(1);
    expect(findCause(top, Wanted)).toBeUndefined();
  });

  it('ends when two errors name each other', () => {
    const [one, other] = [new Error('one'), new Error('other')];
    one.cause = other;
    other.cause = one;
    expect(causesOf(one).length).toBeLessThan(100);
    expect(findCause(one, Wanted)).toBeUndefined();
  });
});

describe('inStep', () => {
  it('names the step that failed and keeps the error', async () => {
    const cause = new Error('no answer');
    const failing = [
      (): Promise<never> => Promise.reject(cause),
      (): never => {
        throw cause;
      },
    ];
    for (const run of failing) {
      await expect(inStep('fetching', run)).rejects.toMatchObject({ cause, message: 'fetching: no answer' });
    }
    expect(await inStep('fetching', () => 5)).toBe(5);
  });

  it('has a text for anything that was thrown', () => {
    expect(wrapError('fetching', 'a text')).toMatchObject({ cause: 'a text', message: 'fetching: a text' });
    expect(messageOf(undefined)).toBe('undefined');
    expect(messageOf(Object.create(null))).toBe('an error without a text');
  });
});
