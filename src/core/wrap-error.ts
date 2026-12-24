const MAX_CAUSES = 32;

/** The error itself, then everything that caused it, also through an `AggregateError`. */
export function causesOf(error: unknown): readonly unknown[] {
  const found: unknown[] = [error];
  for (let i = 0; i < found.length && found.length < MAX_CAUSES; i += 1) {
    const current = found[i];
    if (!(current instanceof Error)) continue;
    if (current.cause !== undefined) found.push(current.cause);
    if (current instanceof AggregateError) found.push(...(current.errors as readonly unknown[]));
  }
  return found;
}

/** Finds an error of the given class in an error or in its causes. */
export function findCause<TError>(error: unknown, type: abstract new (...args: never[]) => TError): TError | undefined {
  return causesOf(error).find((cause): cause is TError => cause instanceof type);
}

/** Runs one step of several. Its error says which step it was. */
export async function inStep<T>(doing: string, run: () => Promise<T> | T): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw wrapError(doing, error);
  }
}

/** The text of anything that was thrown. */
export function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    // An object without a prototype has no text, and this must not hide what went wrong.
    return 'an error without a text';
  }
}

/** Says what was being done when the error came: "fetching the blockhash: no answer". */
export function wrapError(doing: string, cause: unknown): Error {
  return new Error(`${doing}: ${messageOf(cause)}`, { cause });
}
