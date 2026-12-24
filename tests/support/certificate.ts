// Makes a certificate as a node does: P-256, signed by itself, new for each test.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';

export interface Certificate {
  readonly cert: string;
  readonly fingerprint: string;
  readonly key: string;
}

const [BIT_STRING, INTEGER, OBJECT_ID, SEQUENCE, SET, UTC_TIME, UTF8, VERSION] = [
  0x03, 0x02, 0x06, 0x30, 0x31, 0x17, 0x0c, 0xa0,
];

function der(tag: number, ...parts: readonly Uint8Array[]): Buffer {
  const content = Buffer.concat(parts);
  const size = content.length;
  const length = size < 0x80 ? [size] : size < 0x100 ? [0x81, size] : [0x82, size >> 8, size & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), content]);
}

export function newCertificate(): Certificate {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const algorithm = der(SEQUENCE, der(OBJECT_ID, Buffer.from('2a8648ce3d040302', 'hex'))); // ecdsa-with-SHA256
  const commonName = der(OBJECT_ID, Buffer.from('550403', 'hex'));
  const name = der(SEQUENCE, der(SET, der(SEQUENCE, commonName, der(UTF8, Buffer.from('sentinel-dvpn')))));
  const times = ['250101000000Z', '490101000000Z'].map((time) => der(UTC_TIME, Buffer.from(time)));
  const content = der(
    SEQUENCE,
    der(VERSION, der(INTEGER, Buffer.from([2]))),
    der(INTEGER, Buffer.from([1])),
    algorithm,
    name,
    der(SEQUENCE, ...times),
    name,
    publicKey.export({ format: 'der', type: 'spki' }),
  );
  const signature = der(BIT_STRING, Buffer.from([0]), sign('sha256', content, privateKey));
  const whole = der(SEQUENCE, content, algorithm, signature);
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${whole.toString('base64')}\n-----END CERTIFICATE-----\n`,
    fingerprint: createHash('sha256').update(whole).digest('hex'),
    key: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  };
}
