import { describe, expect, it } from 'vitest';

import { Client } from '../../src/program/client.js';
import { Sender } from '../../src/tx/tx.js';
import { InvalidConfigError } from '../../src/validate/validate.js';
import { checkNetworkName, UnknownNetworkError, validateNetwork } from '../../src/version/version.js';
import type { Network } from '../../src/version/version.js';
import { addressOf } from '../support/fake-accounts.js';

describe('checkNetworkName (T1/go/version/version/TestCheckNetwork)', () => {
  it.each(['mainnet', 'devnet', 'localnet'])('accepts %j', (name) => {
    expect(() => {
      checkNetworkName(name);
    }).not.toThrow();
  });

  it.each(['', 'main', 'Mainnet', 'mainnet ', 'mainnet-beta', 'testnet'])('refuses %j', (name) => {
    expect(() => {
      checkNetworkName(name);
    }).toThrow(UnknownNetworkError);
    expect(() => {
      checkNetworkName(name);
    }).toThrow('mainnet, devnet or localnet');
  });
});

describe('validateNetwork (T1/go/version/version/TestParseProgramID)', () => {
  const good: Network = { mint: addressOf(1), name: 'devnet', programId: addressOf(2) };
  const wrong: [string, object, string][] = [
    ['no program', { mint: good.mint, name: 'devnet' }, 'programId is not an address'],
    ['an empty program', { ...good, programId: '' }, 'programId is not an address'],
    ['a program that is no address', { ...good, programId: 'SentineLDVPN' }, 'programId is not an address'],
    ['no token', { name: 'devnet', programId: good.programId }, 'mint is not an address'],
  ];

  it('accepts a whole one', () => {
    expect(() => {
      validateNetwork(good);
    }).not.toThrow();
  });

  // Else the generated functions take the program that they know, and the payment goes to a program nobody chose.
  it.each(wrong)('is asked by Client and Sender: %s', (_, network, message) => {
    const makers = [
      (): unknown => new Client({ network: network as Network, rpc: {} as never }),
      (): unknown =>
        new Sender({ client: { transport: () => Promise.reject(new Error('no')) }, network: network as Network }),
    ];
    for (const make of makers) {
      expect(make).toThrow(InvalidConfigError);
      expect(make).toThrow(message);
    }
  });

  it('the name too, and the distributor of a sender when it is given', () => {
    const client = { transport: () => Promise.reject(new Error('no')) };
    expect(() => new Sender({ client, network: { ...good, name: 'main' as never } })).toThrow(UnknownNetworkError);
    expect(() => new Sender({ client, distributorId: '' as never, network: good })).toThrow(
      'distributorId is not an address',
    );
    expect(() => new Sender({ client, distributorId: addressOf(3), network: good })).not.toThrow();
  });
});
