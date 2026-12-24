import { afterEach, describe, expect, it, vi } from 'vitest';

import { guardLog } from '../../src/core/guard-log.js';

const TEXT = 'the log function of the app failed, and the SDK went on without it: full';
const broken = (): never => {
  throw new Error('full');
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('T1/guard-log', () => {
  it('gives every message to the log, also after a failure', () => {
    vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    const heard: string[] = [];
    const log = guardLog((message) => {
      heard.push(message);
      return broken();
    });
    log('one');
    log('two');
    expect(heard).toEqual(['one', 'two']);
  });

  it('tells the first failure only', () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    const log = guardLog(broken);
    log('one');
    log('two');
    expect(warn.mock.calls).toEqual([[TEXT]]);
  });

  it('tells the failure of an async log', async () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    guardLog(() => Promise.reject(new Error('full')))('one');
    await vi.waitFor(() => {
      expect(warn.mock.calls).toEqual([[TEXT]]);
    });
  });

  it('says nothing about a log that works', async () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    guardLog(() => undefined)('one');
    guardLog(() => Promise.resolve())('one');
    await Promise.resolve();
    expect(warn).not.toHaveBeenCalled();
  });

  it('uses the console where there is no process, as in a browser', () => {
    const warn = vi.fn();
    vi.stubGlobal('process', undefined);
    vi.stubGlobal('console', { warn });
    guardLog(broken)('one');
    vi.unstubAllGlobals();
    expect(warn.mock.calls).toEqual([[TEXT]]);
  });

  it.each([
    ['nothing can be told', undefined],
    ['telling it fails too', { warn: broken }],
  ])('does not throw when %s', (_, console) => {
    vi.stubGlobal('process', undefined);
    vi.stubGlobal('console', console);
    const log = guardLog(broken);
    let error: unknown;
    try {
      log('one');
    } catch (thrown) {
      error = thrown;
    }
    vi.unstubAllGlobals();
    expect(error).toBeUndefined();
  });
});
