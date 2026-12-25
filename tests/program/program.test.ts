import { describe, expect, it } from 'vitest';

import * as dvpn from '../../src/generated/dvpn/index.js';
import * as program from '../../src/program/program.js';
import { readVectors, toHex } from '../vectors.js';

describe('T1/go/program/program/TestLive', () => {
  it('ends with the time of the listing', () => {
    const config = { nodeListingTtlSeconds: 300 };
    expect(program.live({ listedAt: 1000n }, config, 1299n)).toBe(true);
    expect(program.live({ listedAt: 1000n }, config, 1300n)).toBe(false);
    expect(program.live({ listedAt: 0n }, config, 100n)).toBe(false);
  });
});

describe('T1/go/program/program/TestStreamAccrued', () => {
  it.each([
    ['ninety seconds', { escrow: 100_000_000n, startedAt: 0n, streamBase: 0n }, 90n, 250_000n],
    ['capped at escrow', { escrow: 100_000_000n, startedAt: 0n, streamBase: 0n }, 54_000n, 100_000_000n],
    [
      'clock regression keeps the stream base',
      { escrow: 100_000_000n, startedAt: 1000n, streamBase: 7_000_000n },
      900n,
      7_000_000n,
    ],
  ])('%s', (_, stream, now, want) => {
    expect(program.streamAccrued({ ...stream, ratePerHour: 10_000_000n }, now)).toBe(want);
  });
});

describe('T2/stream-accrued-edges', () => {
  it('equals Go', () => {
    const vectors = readVectors<Record<keyof program.Stream | 'now' | 'result', string>>('stream-accrued');
    expect(vectors).toHaveLength(840);
    for (const vector of vectors) {
      const stream = {
        escrow: BigInt(vector.escrow),
        ratePerHour: BigInt(vector.ratePerHour),
        startedAt: BigInt(vector.startedAt),
        streamBase: BigInt(vector.streamBase),
      };
      expect(program.streamAccrued(stream, BigInt(vector.now)), JSON.stringify(vector)).toBe(BigInt(vector.result));
    }
  });
});

describe('T1/program-texts', () => {
  it('reads a country in either case and nothing else', () => {
    expect(toHex(program.parseCountry('de'))).toBe('4445');
    expect(toHex(program.parseCountry('DE'))).toBe('4445');
    for (const text of ['', 'D', 'DEU', 'D1', 'ÄÖ', 'ß', 'DE\n']) {
      expect(() => program.parseCountry(text)).toThrow(program.InvalidCountryError);
    }
  });

  it('reads an id of 64 hexadecimal characters and nothing else', () => {
    const id = 'aB'.repeat(32);
    expect(toHex(program.parseId(id))).toBe(id.toLowerCase());
    for (const text of ['', id.slice(2), `${id}00`, `0x${id.slice(2)}`, `${id}\n`, id.replace('a', 'g')]) {
      expect(() => program.parseId(text)).toThrow(program.InvalidIdError);
    }
  });

  it('takes an address of the API only as long as it says', () => {
    const uri = new Uint8Array(128);
    uri.set(new TextEncoder().encode('https://example.invalid'));
    for (const read of [program.nodeUri, program.providerUri]) {
      expect(read({ uri, uriLen: 23 })).toBe('https://example.invalid');
      expect(read({ uri, uriLen: 7 })).toBe('https:/');
      expect(read({ uri, uriLen: 0 })).toBe('');
      expect(read({ uri, uriLen: 128 })).toHaveLength(128);
      expect(read({ uri, uriLen: 129 })).toBe('');
    }
  });

  it('leaves out no mark at the beginning of an address, as it is on the chain', () => {
    const uri = Uint8Array.of(0xef, 0xbb, 0xbf, 0x61);
    expect(program.nodeUri({ uri, uriLen: 4 })).toBe('\uFEFFa');
  });
});

describe('T1/program-permissions', () => {
  it('are those of Go', () => {
    expect(program.PERM_ISSUE_TICKETS).toBe(dvpn.PERM_OPEN_LEASE);
    expect(program.PERM_SIGN_NODE_METADATA).toBe(dvpn.PERM_UPDATE_NODE);
    expect(program.PERM_SIGN_PROVIDER_METADATA).toBe(dvpn.PERM_UPDATE_PROVIDER);
    expect(program.PERM_USE_CHANNEL).toBe(dvpn.PERM_OPEN_CHANNEL);
    expect(program.PERM_USE_LEASE).toBe(dvpn.PERM_OPEN_LEASE);
    expect(program.PERM_USE_SUBSCRIPTION).toBe(dvpn.PERM_OPEN_SUBSCRIPTION);
    expect(program.PERMS_CLIENT).toBe(16777216n + 33554432n + 67108864n + 134217728n + 536870912n);
    expect(program.PERMS_NODE).toBe(4n + 2n);
    expect(program.PERMS_PROVIDER).toBe(256n + 1048576n + 2097152n + 4194304n + 8388608n);
  });
});
