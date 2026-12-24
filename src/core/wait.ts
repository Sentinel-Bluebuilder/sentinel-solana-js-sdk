/** Kit wants the signal left out, not undefined. */
export function abortable(signal: AbortSignal | undefined): { readonly abortSignal?: AbortSignal } {
  return signal === undefined ? {} : { abortSignal: signal };
}

/** Waits until the time is over, the signal is aborted, or a function in `wakers` is called. An abort is no error. */
export function sleep(ms: number, signal?: AbortSignal, wakers?: Set<() => void>): Promise<void> {
  if (signal?.aborted === true) return Promise.resolve();
  return new Promise((resolve) => {
    const wake = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', wake);
      wakers?.delete(wake);
      resolve();
    };
    const timer = setTimeout(wake, Math.ceil(ms));
    signal?.addEventListener('abort', wake);
    wakers?.add(wake);
  });
}

/**
 * Runs what an app gave us, and ends the wait for it with the signal: it may look at none. What it gives after that is
 * dropped. The error is the reason of the abort, and that can be any error of the app, also one of our own classes.
 */
export async function untilAborted<T>(signal: AbortSignal | undefined, run: () => Promise<T> | T): Promise<T> {
  if (signal === undefined) return run();

  signal.throwIfAborted();
  let stop = (): void => undefined;
  const aborted = new Promise<never>((_, reject) => {
    stop = (): void => {
      reject(signal.reason as Error);
    };
  });
  signal.addEventListener('abort', stop);
  // Inside a promise, so that a function that aborts and then throws leaves no rejection that nobody handles.
  const done = new Promise<T>((resolve) => {
    resolve(run());
  });
  try {
    return await Promise.race([done, aborted]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
