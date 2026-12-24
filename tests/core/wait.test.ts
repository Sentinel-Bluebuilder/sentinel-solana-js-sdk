// The wait for a function of an app, which may look at no signal and may never end.
import { describe, expect, it, vi } from 'vitest';

import { untilAborted } from '../../src/core/wait.js';

const never = (): Promise<never> => new Promise(() => undefined);

describe('T1/until-aborted', () => {
  it('gives what the function gives, now or later, with a signal and without one', async () => {
    const { signal } = new AbortController();
    for (const given of [undefined, signal]) {
      expect(await untilAborted(given, () => 5)).toBe(5);
      expect(await untilAborted(given, () => Promise.resolve(6))).toBe(6);
    }
  });

  it('gives the error of the function, thrown or rejected', async () => {
    const error = new RangeError('no');
    const throws = (): never => {
      throw error;
    };
    const { signal } = new AbortController();
    await expect(untilAborted(signal, throws)).rejects.toBe(error);
    await expect(untilAborted(signal, () => Promise.reject(error))).rejects.toBe(error);
  });

  it('does not begin after an abort', async () => {
    const run = vi.fn(never);
    const reason = new Error('enough');
    await expect(untilAborted(AbortSignal.abort(reason), run)).rejects.toBe(reason);
    expect(run).not.toHaveBeenCalled();
  });

  it('ends with the reason of the abort when the function does not end', async () => {
    const stop = new AbortController();
    const reason = new Error('enough');
    const ended = untilAborted(stop.signal, never);
    stop.abort(reason);
    await expect(ended).rejects.toBe(reason);
  });

  it('gives one error, and loses none, when the function aborts and throws', async () => {
    const stop = new AbortController();
    const reason = new Error('enough');
    const error = new RangeError('no');
    const lost: unknown[] = [];
    const listen = (one: unknown): void => {
      lost.push(one);
    };
    process.on('unhandledRejection', listen);
    const ended = untilAborted(stop.signal, () => {
      stop.abort(reason);
      throw error;
    });
    await expect(ended).rejects.toBe(error);
    // Node names a lost rejection only after the microtasks.
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', listen);
    expect(lost).toEqual([]);
  });

  it('leaves no listener behind', async () => {
    const { signal } = new AbortController();
    const add = vi.spyOn(signal, 'addEventListener');
    const remove = vi.spyOn(signal, 'removeEventListener');
    await untilAborted(signal, () => 5);
    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0]?.[1]);
  });
});
