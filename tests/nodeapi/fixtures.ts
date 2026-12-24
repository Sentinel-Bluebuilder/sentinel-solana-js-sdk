import type { Address } from '@solana/kit';

import type { Metadata } from '../../src/nodeapi/api.js';
import { addressOf } from '../support/fake-accounts.js';

export const NODE = addressOf(2);
export const OWNER = addressOf(1);
export const PROGRAM = addressOf(77);
export const SESSION_ID = '00000000-0000-4000-8000-000000000000';

/** Above 2^53, so a reader that rounds is seen. */
export const LARGE = 9_007_199_254_740_993n;

export const CONSUMPTION =
  '{"owed_base_units":9007199254740993,"settled_base_units":0,"usage":{"rx_bytes":1,"seconds":2,"tx_bytes":3}}';
export const LEDGER =
  '{"basis":"per_gb","cumulative_base_units":0,"escrow_base_units":10,"opened_at":1,"price":5,' +
  '"redeemed_base_units":0,"status":"open"}';
export const POSITION = `{"consumption":${CONSUMPTION},"ledger":${LEDGER}}`;

export function metadataOf(operator: Address, now: Date, change: Partial<Metadata> = {}): Metadata {
  const issuedAt = BigInt(Math.floor(now.getTime() / 1000));
  return {
    api: { tlsSha256: '0'.repeat(64), urls: ['https://127.0.0.1:8443'] },
    bandwidth: { downloadBytesPerSecond: 0n, uploadBytesPerSecond: 0n },
    expiresAt: issuedAt + 3600n,
    handshakeDns: false,
    issuedAt,
    location: { country: 'DE' },
    node: NODE,
    operator,
    owner: OWNER,
    peers: { current: 0, max: 0 },
    programId: PROGRAM,
    sdkVersion: '0.0.0',
    service: { payload: {}, type: 'wireguard' },
    settlement: {
      heartbeatSeconds: 5n,
      minChannelPrepayBytes: 1n,
      minChannelPrepaySeconds: 1n,
      minLeasePrepaySeconds: 1n,
      prices: { channelPricePerGb: 1n, channelPricePerHour: 1n, leasePricePerHour: 1n },
    },
    version: 1,
    ...change,
  };
}

/** A name on the chain: a field of 128 bytes and the length that is used. */
export function uriField(text: string, uriLen?: number): { uri: Uint8Array; uriLen: number } {
  const uri = new Uint8Array(128);
  const { written } = new TextEncoder().encodeInto(text, uri);
  return { uri, uriLen: uriLen ?? written };
}
