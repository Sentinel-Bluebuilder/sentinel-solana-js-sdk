import { findCause } from '../../src/core/wrap-error.js';

type ErrorClass = abstract new (...args: never[]) => unknown;

/** For `toSatisfy`: the error is of this class or was caused by one, as `ErrorIs` in the tests of Go. */
export const causedBy =
  (type: ErrorClass) =>
  (error: unknown): boolean =>
    findCause(error, type) !== undefined;
