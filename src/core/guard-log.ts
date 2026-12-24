import { messageOf } from './wrap-error.js';

/** Where the SDK writes what an app may want to show or keep. */
export type Log = (message: string) => void;

interface WarningSink {
  readonly console?: { readonly warn?: (text: string) => void };
  readonly process?: { readonly emitWarning?: (text: string) => void };
}

/**
 * The same log, made safe for a payment: when it throws, or gives a promise that fails, the work goes on. The first
 * failure is told once, as a warning of the runtime.
 */
export function guardLog(log: (message: string) => unknown): Log {
  let isTold = false;
  const tell = (error: unknown): void => {
    if (isTold) return;
    isTold = true;
    warn(`the log function of the app failed, and the SDK went on without it: ${messageOf(error)}`);
  };

  return (message) => {
    try {
      // An async function fits the type too, and its failure would end a Node process.
      Promise.resolve(log(message)).catch(tell);
    } catch (error) {
      tell(error);
    }
  };
}

function warn(text: string): void {
  // Node has the first, a browser only the second, and some runtimes have neither.
  const { console, process } = globalThis as WarningSink;
  try {
    if (process?.emitWarning) process.emitWarning(text);
    else console?.warn?.(text);
  } catch {
    // An app can replace both, and then nobody is left who could be told.
    return;
  }
}
