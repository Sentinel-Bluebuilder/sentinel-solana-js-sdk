import { describe, expect, it } from 'vitest';

import { checkNetworkName, UnknownNetworkError } from '../../src/version/version.js';

describe('checkNetworkName', () => {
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
