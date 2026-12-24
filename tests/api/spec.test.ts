import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { API_ERRORS, MAX_ERROR_MESSAGE_BYTES } from '../../src/api/error.js';

// These two are newer than the public API files; a client reads any code that has the right form.
const NEWER_CODES = ['provider_unreachable', 'ticket_request_stale'];

describe.each(['nodeapi', 'providerapi'])('the public API file of %s', (name) => {
  const spec = readFileSync(new URL(`../../openapi/${name}.yaml`, import.meta.url), 'utf8').replaceAll('\r', '');
  const schema = (title: string): string => new RegExp(`\\n    ${title}:\\n((?:      .*\\n)+)`).exec(spec)?.[1] ?? '';
  const count = (pattern: RegExp): number => spec.match(pattern)?.length ?? 0;

  it(`T1/go/${name}/${name}/TestGetSpec_DefaultErrorResponses`, () => {
    const operations = count(/operationId:/g);
    expect(operations).toBeGreaterThan(0);
    expect(count(/ default:\n +\$ref: "#\/components\/responses\/Error"/g)).toBe(operations);
  });

  it(`T1/go/${name}/${name}/TestGetSpec_ErrorCodes`, () => {
    const codes = [...schema('ErrorCode').matchAll(/- ([a-z_]+)\n/g)].map(([, code = '']) => code);
    expect([...codes, ...NEWER_CODES].sort()).toEqual(Object.keys(API_ERRORS).sort());
  });

  it(`T1/go/${name}/${name}/TestGetSpec_ErrorMessageBound`, () => {
    expect(schema('ErrorResponse')).toContain(`maxLength: ${MAX_ERROR_MESSAGE_BYTES.toString()}\n`);
    expect(schema('ErrorResponse')).toContain("pattern: '^[\\x20-\\x7e]*$'\n");
  });
});
