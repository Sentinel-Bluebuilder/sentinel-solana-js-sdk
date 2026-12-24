// The names and the words of the errors: an app shows them, and a log is searched for them.
import { describe, expect, it } from 'vitest';

import * as auth from '../../src/auth/auth.js';

const cause = new Error('lost');

describe('T1/auth-error-texts', () => {
  it.each([
    [new auth.GrantUnreadError(), 'GrantUnreadError', 'checking grant: grant could not be read'],
    [new auth.GrantUnreadError({ cause }), 'GrantUnreadError', 'checking grant: grant could not be read: lost'],
    [new auth.InvalidSignatureError(), 'InvalidSignatureError', 'invalid signature'],
    [new auth.MetadataExpiredError(), 'MetadataExpiredError', 'metadata expired'],
    [new auth.MetadataMismatchError(), 'MetadataMismatchError', 'metadata does not match the on-chain subject'],
    [
      new auth.MetadataMismatchError('version 2'),
      'MetadataMismatchError',
      'metadata does not match the on-chain subject: version 2',
    ],
    [new auth.MetadataNotYetValidError(), 'MetadataNotYetValidError', 'metadata issued in the future'],
    [new auth.MetadataWindowTooLongError(), 'MetadataWindowTooLongError', 'metadata validity window exceeds the ttl'],
    [new auth.PayloadDecodeError(), 'PayloadDecodeError', 'decoding payload'],
    [new auth.PayloadDecodeError({ cause }), 'PayloadDecodeError', 'decoding payload: lost'],
    [new auth.UnauthorizedError(), 'UnauthorizedError', 'signer is not the owner and holds no grant'],
    [new auth.UnauthorizedError('expired'), 'UnauthorizedError', 'signer is not the owner and holds no grant: expired'],
  ])('%s', (error, name, message) => {
    expect(error).toMatchObject({ message, name });
  });
});
