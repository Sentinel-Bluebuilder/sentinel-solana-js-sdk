import { describe, expect, it } from 'vitest';

import { InvalidPeerUrlError, parsePeerUrl, peerAddr, peerUrlText } from '../../src/api/peer-url.js';
import { AddrNotPublicError, InvalidHostnameError } from '../../src/api/public-addr.js';
import { parseAddr, validateHostname, validatePublicAddr } from '../../src/api/public-addr.js';

const LONGEST = `https://${'a'.repeat(63)}.${'b'.repeat(56)}`; // 128 bytes

describe('T1/go/api/peer_url/TestParsePeerURL', () => {
  it.each([
    ['default port', 'https://node.example', { host: 'node.example', port: 443 }],
    ['ipv4', 'https://203.0.113.5:8443', { host: '203.0.113.5', port: 8443 }],
    ['ipv6', 'https://[2001:db8::1]:8443', { host: '2001:db8::1', port: 8443 }],
    ['lowercased with port', 'https://Node.Example:8443', { host: 'node.example', port: 8443 }],
    ['trailing slash', 'https://node.example/', { host: 'node.example', port: 443 }],
    ['scheme in capitals', 'HTTPS://node.example', { host: 'node.example', port: 443 }],
    ['largest port', 'https://node.example:65535', { host: 'node.example', port: 65_535 }],
    ['longest', LONGEST, { host: LONGEST.slice(8), port: 443 }],
  ])('takes: %s', (_, raw, want) => {
    expect(parsePeerUrl(raw)).toEqual(want);
  });

  it.each([
    ['empty', '', 'syntax'],
    ['missing scheme', 'node.example:443', 'syntax'],
    ['scheme', 'http://node.example', 'scheme'],
    ['user info', 'https://user:@node.example', 'user info'],
    ['user without a password', ['https://user', 'node.example'].join('@'), 'user info'],
    ['query', 'https://node.example/?x=1', 'query'],
    ['empty query', 'https://node.example?', 'query'],
    ['fragment', 'https://node.example#f', 'fragment'],
    ['path', 'https://node.example/v1', 'path'],
    ['no host', 'https://', 'host'],
    ['host label', 'https://-bad.example', 'host'],
    ['ipv6 zone', 'https://[fe80::1%25eth0]:8443', 'host'],
    ['ipv6 without brackets', 'https://2001:db8::1', 'port'],
    ['ipv4 in brackets', 'https://[203.0.113.5]', 'host'],
    ['space', 'https://node.example ', 'host'],
    ['escape', 'https://node%2eexample', 'host'],
    ['empty port', 'https://node.example:', 'port'],
    ['port zero', 'https://node.example:0', 'port'],
    ['port too large', 'https://node.example:65536', 'port'],
    ['port with a sign', 'https://node.example:+443', 'port'],
    ['raw too long', `${LONGEST}b`, 'length'],
  ])('refuses: %s', (_, raw, part) => {
    expect(() => parsePeerUrl(raw)).toThrow(InvalidPeerUrlError);
    expect(() => parsePeerUrl(raw)).toThrow(`invalid peer url: ${part}`);
  });
});

describe('T1/go/api/peer_url/TestParsePeerURL_QuotesInput', () => {
  it('shows no control characters', () => {
    expect(() => parsePeerUrl('http://a.example/\u001b[31m\n')).toThrow('"http://a.example/\\u001b[31m\\n"');
  });
});

describe('T1/go/api/peer_url/TestPeerURL_Addr', () => {
  it('writes the host and the port', () => {
    expect(peerAddr({ host: '2001:db8::1', port: 8443 })).toBe('[2001:db8::1]:8443');
    expect(peerAddr({ host: 'node.example', port: 443 })).toBe('node.example:443');
  });
});

describe('T1/go/api/peer_url/TestPeerURL_String', () => {
  it('writes the address', () => {
    expect(peerUrlText({ host: '2001:db8::1', port: 8443 })).toBe('https://[2001:db8::1]:8443');
    expect(peerUrlText({ host: 'node.example', port: 443 })).toBe('https://node.example:443');
  });
});

describe('T1/go/api/fuzz/FuzzParsePeerURL', () => {
  it.each([
    ['https://node.example.com', 'node.example.com:443'],
    ['https://node.example.com:8443/', 'node.example.com:8443'],
    ['https://[2001:db8::1]:443', '[2001:db8::1]:443'],
    ['https://192.0.2.1:1', '192.0.2.1:1'],
    ['https://a@b', undefined],
    ['https://a:0', undefined],
    ['https://a:', undefined],
    ['https://[fe80::1%25eth0]', undefined],
    ['https://a?', undefined],
    ['https://a#b', undefined],
    ['http://a', undefined],
    ['https://', undefined],
    ['https://a:65536', undefined],
    ['https://A.example', 'a.example:443'],
    ['https://%41', undefined],
    ['https://a/../b', undefined],
  ])('%s is %s', (raw, want) => {
    if (want === undefined) expect(() => parsePeerUrl(raw)).toThrow(InvalidPeerUrlError);
    else expect(peerAddr(parsePeerUrl(raw))).toBe(want);
  });

  it('gives an address that it takes again, or refuses with its own error', () => {
    const random = (end: number): number => Math.floor(Math.random() * end);
    const seeds = ['https://node.example:8443/', 'https://[2001:db8::1]:1', 'https://203.0.113.5'];
    const letters = 'aZ0.-:/[]@?#% \n';
    let taken = 0;
    for (let round = 0; round < 20_000; round += 1) {
      const seed = seeds[round % seeds.length] ?? '';
      const at = random(seed.length + 1);
      const raw = seed.slice(0, at) + letters.charAt(random(letters.length)) + seed.slice(at + random(2));
      let url;
      try {
        url = parsePeerUrl(raw);
      } catch (error) {
        if (!(error instanceof InvalidPeerUrlError)) throw error;
        continue;
      }
      taken += 1;
      if (url.host === '' || url.port === 0) expect.fail(raw);
      if (JSON.stringify(parsePeerUrl(peerUrlText(url))) !== JSON.stringify(url)) expect.fail(raw);
    }
    expect(taken).toBeGreaterThan(1000);
  });
});

describe('T1/go/api/public_addr/TestValidatePublicAddr', () => {
  it.each([
    ['public ipv4', '8.8.8.8'],
    ['public ipv4 second', '1.1.1.1'],
    ['public ipv6', '2606:4700::1111'],
    ['ipv4-mapped public', '::ffff:8.8.8.8'],
    ['nat64 public', '64:ff9b::8.8.8.8'],
    ['nat64 public in hexadecimal', '64:ff9b::808:808'],
    ['6to4 public', '2002:808:808::1'],
    ['6to4 public, with a private address behind it that leads nowhere', '2002:808:808::10.0.0.1'],
    ['after 64:ff9b:1::/48', '64:ff9b:2::1'],
    ['before 100.64/10', '100.63.255.255'],
    ['after 100.64/10', '100.128.0.0'],
    ['before 172.16/12', '172.15.255.255'],
    ['after 172.16/12', '172.32.0.0'],
    ['after 198.18/15', '198.20.0.0'],
    ['after 2001:db8::/32', '2001:db9::'],
  ])('takes: %s', (_, addr) => {
    expect(() => {
      validatePublicAddr(addr);
    }).not.toThrow();
  });

  it.each([
    ['loopback ipv4', '127.0.0.1'],
    ['private 10/8', '10.1.2.3'],
    ['private 172.16/12', '172.16.0.1'],
    ['end of 172.16/12', '172.31.255.255'],
    ['private 192.168/16', '192.168.1.1'],
    ['link-local ipv4', '169.254.1.1'],
    ['multicast ipv4', '224.0.0.1'],
    ['unspecified ipv4', '0.0.0.0'],
    ['0/8', '0.1.2.3'],
    ['cgnat 100.64/10', '100.64.0.1'],
    ['192.0.0/24', '192.0.0.1'],
    ['test-net-1', '192.0.2.1'],
    ['benchmark 198.18/15', '198.18.0.1'],
    ['test-net-2', '198.51.100.1'],
    ['test-net-3', '203.0.113.1'],
    ['reserved 240/4', '240.0.0.1'],
    ['broadcast', '255.255.255.255'],
    ['loopback ipv6', '::1'],
    ['unspecified ipv6', '::'],
    ['link-local ipv6', 'fe80::1'],
    ['unique local fc00::/7', 'fc00::1'],
    ['unique local fd00::', 'fd00::1'],
    ['multicast ipv6', 'ff02::1'],
    ['documentation 2001:db8::/32', '2001:db8::1'],
    ['ipv4-mapped private', '::ffff:10.0.0.1'],
    ['ipv4-mapped private in hexadecimal', '::ffff:a00:1'],
    ['nat64 private', '64:ff9b::10.0.0.1'],
    ['nat64 loopback in hexadecimal', '64:ff9b::7f00:1'],
    ['nat64 metadata of a cloud', '64:ff9b::169.254.169.254'],
    ['nat64 for private use', '64:ff9b:1::8.8.8.8'],
    ['6to4 private', '2002:a00:1::1'],
    ['the old form with an ipv4 address at the end', '::10.0.0.1'],
    ['the old form with a public one, which nothing leads to any more', '::8.8.8.8'],
    ['6to4 private, with a public address behind it', '2002:c0a8:101::8.8.8.8'],
    ['a name', 'node.example'],
  ])('refuses: %s', (_, addr) => {
    expect(() => {
      validatePublicAddr(addr);
    }).toThrow(new AddrNotPublicError(addr));
  });
});

describe('parseAddr', () => {
  it.each([
    ['1.2.3.4', [1, 2, 3, 4]],
    ['1::', [0, 1, ...Array<number>(14).fill(0)]],
    ['1:2:3:4:5:6:7:8', [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 8]],
    ['::ffff:1.2.3.4', [...Array<number>(10).fill(0), 255, 255, 1, 2, 3, 4]],
    ['1:2:3:4:5:6:1.2.3.4', [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 1, 2, 3, 4]],
  ])('%s', (text, want) => {
    expect(parseAddr(text)).toEqual(want);
  });

  it.each([
    '',
    '1.2.3',
    '1.2.3.4.5',
    '1.2.3.256',
    '01.2.3.4',
    '0x1.2.3.4',
    ':',
    ':::',
    '1::2::3',
    '1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4::5:6:7:8',
    '12345::',
    '1.2.3.4::',
    '::1%eth0',
    'g::',
  ])('is no address: %j', (text) => {
    expect(parseAddr(text)).toBeUndefined();
  });
});

describe('validateHostname', () => {
  const label = 'a'.repeat(63);
  const longest = [label, label, label, 'a'.repeat(61)].join('.'); // 253 bytes

  it.each(['a', 'node.example', 'xn--bcher-kva.example', '1.example', label, longest])('takes %s', (host) => {
    expect(() => {
      validateHostname(host);
    }).not.toThrow();
  });

  it.each(['', '.', 'a.', 'a..b', '-a', 'a-', 'a_b', 'bücher.example', `${label}a`, `${longest}a`])(
    'refuses %j',
    (host) => {
      expect(() => {
        validateHostname(host);
      }).toThrow(InvalidHostnameError);
    },
  );
});
